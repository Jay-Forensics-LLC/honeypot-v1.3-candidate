import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

// Load the real Deno handlers and shared query. Replace only the SDK boundaries.
let client;
let registered;
globalThis.Deno = { serve(handler) { registered = handler; } };
const sdk = 'export const createClientFromRequest = () => globalThis.dashboardClient()';
const browser = 'export const base44 = { get functions() { return globalThis.dashboardClient().functions } }';
globalThis.dashboardClient = () => client;
registerHooks({
  resolve(name, context, next) {
    if (name.startsWith('npm:@base44/sdk@') || name === '@/api/base44Client') {
      return { url: 'data:text/javascript,' + encodeURIComponent(name.startsWith('npm:') ? sdk : browser), shortCircuit: true };
    }
    return next(name, context);
  }
});
async function loadHandler(file) {
  await import(file);
  return registered;
}
const list = await loadHandler('../dashboardLayoutList.ts');
const save = await loadHandler('../dashboardLayoutSave.ts');
const setDefault = await loadHandler('../dashboardLayoutSetDefault.ts');
const metrics = await loadHandler('../dashboardMetrics.ts');
const { dashboardMetricsQuery } = await import('../../src/components/dashboard/dashboardMetricsQuery.js');

const me = { email: 'owner@example.invalid', organization_id: 'org-a', role: 'admin' };
const request = body => new Request('https://unit.invalid', { method: 'POST', body: JSON.stringify(body) });

test('saved default and team layouts restore their grid and filters within the organization', async () => {
  const layout = { version: '2.0', grid: [{ widgetKey: 'alertTrend', x: 0, y: 0 }], globalFilters: { timeRange: '24h' } };
  const team = { ...layout, globalFilters: { timeRange: '30d' } };
  const rows = [
    { id: 'team', organization_id: 'org-a', owner_user_id: 'teammate', visibility: 'team', layout_json: JSON.stringify(team) },
    { id: 'private', organization_id: 'org-a', owner_user_id: 'teammate', visibility: 'personal' },
    { id: 'other-org', organization_id: 'org-b', owner_user_id: me.email, visibility: 'team' }
  ];
  client = {
    auth: { me: async () => me },
    entities: { DashboardLayout: {
      async create(row) { rows.push({ ...row, id: 'mine' }); return rows.at(-1); },
      async update(id, changes) { Object.assign(rows.find(row => row.id === id), changes); },
      async filter(query) { return rows.filter(row => Object.entries(query).every(([k, v]) => row[k] === v)); }
    } }
  };
  const saved = await save(request({ name: 'My team layout', visibility: 'team', layout_json: JSON.stringify(layout) }));
  assert.equal(saved.status, 200);
  assert.equal((await setDefault(request({ layout_id: 'mine' }))).status, 200);
  const response = await list(request({}));
  assert.equal(response.status, 200);
  const { personal, team: shared } = await response.json();
  assert.deepEqual(personal.map(row => row.id), ['mine']);
  assert.deepEqual(shared.map(row => row.id), ['team']);
  assert.deepEqual(JSON.parse(personal.find(row => row.is_default).layout_json), layout);
  assert.deepEqual(JSON.parse(shared[0].layout_json), team);
});

test('metrics query key and handler use the selected filters and omit all-severity', async () => {
  const alertFilters = [];
  const empty = { filter: async () => [] };
  client = {
    auth: { me: async () => me },
    functions: { async invoke(name, body) {
      assert.equal(name, 'dashboardMetrics');
      const response = await metrics(request(body));
      assert.equal(response.status, 200);
      return { data: await response.json() };
    } },
    entities: {
      Alert: { async filter(query) { alertFilters.push(query); return []; } },
      ThreatDetection: empty, MobileDevice: empty, SecurityPolicy: empty, EvidenceV2: empty, SecurityAuditLog: empty
    }
  };
  const high = dashboardMetricsQuery({ timeRange: '1h', severity: 'HIGH', search: 'local only', device_ids: ['device-a'] });
  assert.deepEqual(high.queryKey, ['dashboard-metrics', { time_range: '1h', severity_filter: 'HIGH', device_ids: ['device-a'] }]);
  const result = await high.queryFn();
  assert.equal(result.time_range, '1h');
  assert.equal(result.filters_applied.severity_filter, 'HIGH');
  assert.deepEqual(alertFilters[0], {
    organization_id: 'org-a', severity: 'HIGH', device_id: { $in: ['device-a'] },
    created_date: { $gte: new Date(Date.parse(result.generated_at) - 3600000).toISOString() }
  });
  const all = dashboardMetricsQuery({ timeRange: '24h', severity: 'all' }, 2);
  assert.deepEqual(all.queryKey, ['dashboard-metrics', { time_range: '24h' }, 2]);
  assert.equal((await all.queryFn()).time_range, '24h');
  assert.equal(Object.hasOwn(alertFilters[1], 'severity'), false);
  assert.deepEqual(dashboardMetricsQuery().queryKey, ['dashboard-metrics', { time_range: '7d' }]);
});

test('dashboard handlers stop before entity access on missing identity, organization, or RBAC grant', async () => {
  for (const handler of [metrics, save]) {
    for (const [user, status] of [
      [null, 401],
      [{ email: me.email, role: 'admin' }, 403],
      [{ ...me, role: 'user' }, 403],
      [{ ...me, role: 'unknown' }, 403]
    ]) {
      client = { auth: { me: async () => user } };
      assert.equal((await handler(request({ role: 'admin' }))).status, status);
    }
  }
});
