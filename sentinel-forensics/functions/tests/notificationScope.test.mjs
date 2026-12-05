import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

const routes = { alpha: { email_to_address_default: 'team@example.invalid', slack_webhook_url: 'https://hooks.slack.com/services/synthetic' } };
let callback, client, sends, writes, queries;
globalThis.Deno = {
  serve(fn) { callback = fn; },
  env: { get(name) {
    if (name === 'SENTINEL_NOTIFICATION_ROUTES') return JSON.stringify(routes);
    if (name === 'SMTP_PASSWORD') return 'synthetic';
  } }
};
globalThis.fetch = async (url, options) => {
  sends.push({ url, body: JSON.parse(options.body) });
  return new Response(null, { status: 200 });
};
globalThis.notificationClient = () => client;
registerHooks({ resolve(name, context, next) {
  if (name === 'npm:@base44/sdk@0.8.4') return {
    url: 'data:text/javascript,export const createClientFromRequest=globalThis.notificationClient', shortCircuit: true
  };
  return next(name, context);
} });

for (const name of ['sendEmailNotification', 'sendSlackNotification', 'dispatchAlertNotifications']) {
  await import('../' + name + '.ts');
  const handler = callback;
  function run(org, id, extra = {}) {
    sends = []; writes = []; queries = [];
    const alert = { id, organization_id: 'alpha', severity: 'low', title: 'Synthetic', source: 'fixture' };
    const user = { organization_id: org, email: 'user@example.invalid' };
    const log = { create(row) { writes.push(row); return row; } };
    client = { auth: { me: () => user }, asServiceRole: { entities: {
      Alert: { filter(q) { queries.push(q); return q.organization_id === alert.organization_id ? [alert] : []; } },
      User: { filter: () => [user] }, NotificationLog: log, SentNotification: log
    } } };
    return handler(new Request('https://example.invalid', { method: 'POST', body: JSON.stringify({ alert_id: id, ...extra }) }));
  }
  test(name + ' denies missing and foreign organization before delivery or logging', async () => {
    for (const org of [null, '  ', 'beta']) {
      const response = await run(org, 'example');
      assert.equal(response.status, org === 'beta' ? 404 : 403);
      assert.deepEqual(queries, org === 'beta' ? [{ id: 'example', organization_id: 'beta' }] : []);
      assert.deepEqual(sends, []); assert.deepEqual(writes, []);
    }
  });
  test(name + ' scopes successful delivery and receipts', async () => {
    const response = await run('alpha', 'example', { recipient: 'other@example.invalid', webhook_url: 'https://hooks.slack.com/services/other' });
    assert.equal(response.status, 200);
    assert.deepEqual(queries, [{ id: 'example', organization_id: 'alpha' }]);
    if (name === 'sendEmailNotification') assert.equal(sends[0].body.personalizations[0].to[0].email, routes.alpha.email_to_address_default);
    if (name === 'sendSlackNotification') assert.equal(sends[0].url, routes.alpha.slack_webhook_url);
    assert.ok(writes.length && writes.every(row => row.organization_id === 'alpha'));
    assert.ok(!JSON.stringify(writes).includes('hooks.slack.com'));
  });
}
