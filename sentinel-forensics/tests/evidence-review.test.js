import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

function handler(name, entities, integrations = {}) {
  const source = readFileSync(new URL('../functions/' + name + '.ts', import.meta.url), 'utf8');
  let run;
  const client = { entities, integrations, asServiceRole: { entities },
    auth: { me: async () => ({ organization_id: 'org', email: 'owner@example.test' }) },
    functions: { invoke: async () => {} } };
  vm.runInNewContext(source.replace(/^import .*;$/gm, ''), {
    Deno: { serve: fn => { run = fn; }, env: { get: () => undefined } },
    createClientFromRequest: () => client, crypto, Response, TextEncoder, TextDecoder,
    createHash, requireOrgContext: user => user.organization_id, validateOrgAccess: () => {}
  });
  return async request => {
    const response = await run(request);
    const body = await response.json();
    assert.equal(response.status, 200, JSON.stringify(body));
    return body;
  };
}

test('standard upload ID supports metadata editing and preserves verification', async () => {
  let record;
  const entities = { EvidenceV2: {
    create: data => (record = { ...data, id: 'provider-id' }),
    filter: ({ id }) => id === record.id ? [record] : [],
    update: (_, changes) => Object.assign(record, changes)
  }, AuditLog: { create() {} }, ChainOfCustodyLog: { create() {} } };
  const form = new FormData();
  form.set('file', new Blob(['fixture']), 'sample.txt');
  const upload = await handler('secureFileUpload', entities, {
    Core: { UploadPrivateFile: () => ({ file_uri: 'fixture' }) }
  })({ formData: () => form });
  const original = { ...record };
  await handler('secureEvidenceUpdate', entities)({ json: () => ({
    evidence_id: upload.evidence_id, updates: { title: 'Edited', file_hash_sha256: 'changed',
      is_verified: false, verified_by: 'changed', verification_timestamp: 'changed' }
  }) });
  assert.equal(record.title, 'Edited');
  for (const key of ['file_hash_sha256', 'is_verified', 'verified_by', 'verification_timestamp'])
    assert.equal(record[key], original[key]);
});

test('snapshot digest survives reversed provider order and detects edits', async () => {
  let snapshot;
  const rows = [];
  const empty = { filter: () => [] };
  const run = handler('manageEvidenceSnapshots', {
    Case: empty, EvidenceTag: empty, ExhibitAssignment: empty, AuditLog: { create() {} },
    EvidenceV2: { filter: ({ id }) => [{ id, title: id }] },
    EvidenceSnapshot: { create: data => (snapshot = { ...data, id: 'snap' }), filter: () => [snapshot] },
    EvidenceSnapshotItem: { create: item => rows.push(item), filter: () => [...rows].reverse() }
  });
  await run({ json: () => ({ action: 'create_snapshot', caseId: 'case', evidenceIds: ['b', 'a'] }) });
  const verify = () => run({ json: () => ({ action: 'verify_snapshot', snapshotId: 'snap' }) });
  assert.equal((await verify()).valid, true);
  rows[0].frozen_state.title = 'Changed';
  assert.equal((await verify()).valid, false);
});

test('audit export includes a top-level case association', async () => {
  const run = handler('exportCaseAuditLog', {
    Case: { filter: () => [{ case_number: 'CASE-1' }] },
    AuditLog: { create() {}, filter: () => [{ id: 'yes', case_id: '1' }, { id: 'no', case_id: '2' }] }
  });
  const result = await run({ json: () => ({ caseId: '1', format: 'json' }) });
  assert.deepEqual(result.audit_entries.map(row => row.id), ['yes']);
});
