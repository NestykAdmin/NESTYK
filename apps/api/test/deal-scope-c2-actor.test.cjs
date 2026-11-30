// C2.1: the deal services take a DealActor. A NESTYK actor (any admin) reaches self owner leases and never an
// agent's lease; values written into rows, JSON and SQL parameters are the actor's user id, never the actor object.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
require('reflect-metadata');
require.extensions['.ts'] = (module, filename) => {
  module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
      experimentalDecorators: true, emitDecoratorMetadata: true, esModuleInterop: true }, fileName: filename,
  }).outputText, filename);
};
const src = (rel) => fs.readFileSync(path.join(__dirname, '..', 'src', rel), 'utf8');
const scope = require('../src/agent/deal-scope.ts');

test('userIdOf gives the user behind an actor and passes numbers through', () => {
  assert.equal(scope.userIdOf(7), 7);
  assert.equal(scope.userIdOf(scope.agentActor(7)), 7);
  assert.equal(scope.userIdOf(scope.nestykActor(900)), 900);
  assert.equal(scope.userIdOf(undefined), undefined);
});

test('ownsDealRow: the deal\'s own agent on an agent room, or NESTYK on a self owner room', () => {
  const agentLease = { created_by_user_id: 7, self_owner_room_id: null };
  const ownerLease = { created_by_user_id: 900, self_owner_room_id: 40 };
  assert.equal(scope.ownsDealRow(7, agentLease), true);
  assert.equal(scope.ownsDealRow(8, agentLease), false);
  assert.equal(scope.ownsDealRow(900, ownerLease), false, 'an agent id never owns a self owner lease');
  assert.equal(scope.ownsDealRow(scope.nestykActor(901), ownerLease), true, 'any admin works a self owner lease');
  assert.equal(scope.ownsDealRow(scope.nestykActor(7), agentLease), false);
});

/** A lease query builder over rows in memory; it understands the two scope clauses deal-scope.ts writes. */
function leaseDb(rows) {
  const where = [];
  let params = {};
  const qb = new Proxy({}, { get: (_t, key) => (...args) => {
    if (key === 'where' || key === 'andWhere') { where.push(args[0]); params = { ...params, ...(args[1] ?? {}) }; }
    if (key === 'getOne') {
      const sql = where.join(' AND ');
      return Promise.resolve(rows.find((r) =>
        (!/c\.id = :id/.test(sql) || r.id === params.id)
        && (!/c\.self_owner_room_id IS NOT NULL/.test(sql) || r.self_owner_room_id != null)
        && (!/c\.created_by_user_id = :agentId AND c\.self_owner_room_id IS NULL/.test(sql)
          || (r.created_by_user_id === params.agentId && r.self_owner_room_id == null))) ?? null);
    }
    return qb;
  } });
  return { where, params: () => params, db: { getRepository: () => ({ createQueryBuilder: () => qb }) } };
}

test('a NESTYK actor opens a self owner lease and not an agent lease; an agent the reverse', async () => {
  const { AgentContractsService } = require('../src/agent/contracts/agent-contracts.service.ts');
  const rows = [
    { id: 1, created_by_user_id: 7, self_owner_room_id: null },
    { id: 2, created_by_user_id: 900, self_owner_room_id: 40 },
  ];
  const open = (actor, id) => new AgentContractsService(leaseDb(rows).db).contractForAgent(actor, id);
  assert.equal((await open(scope.nestykActor(901), 2)).id, 2);
  await assert.rejects(() => open(scope.nestykActor(901), 1), /ไม่พบสัญญา/);
  assert.equal((await open(7, 1)).id, 1);
  await assert.rejects(() => open(7, 2), /ไม่พบสัญญา/);
  await assert.rejects(() => open(900, 2), /ไม่พบสัญญา/, 'the admin\'s own id as an agent does not reach it either');
  const nestyk = leaseDb(rows);
  await new AgentContractsService(nestyk.db).contractForAgent(scope.nestykActor(901), 2);
  assert.equal(nestyk.params().agentId, undefined, 'no actor object or admin id as a scope parameter');
});

test('attachments: an admin uploading to a self owner contract stays on the NESTYK scope', async () => {
  const { AgreementAttachmentsService } = require('../src/agent/contracts/agreement-attachments.service.ts');
  const asked = [];
  const manager = { findOne: async (_e, options) => { asked.push(options.where); return null; }, findOneBy: async () => null };
  const service = new AgreementAttachmentsService({ transaction: (fn) => fn(manager) }, {});
  await assert.rejects(() => service['insert'](scope.nestykActor(901), 2, { documentTypeCode: 'x' }, { path: 'p', mimeType: 'application/pdf', size: 1 }, 'n', null));
  assert.equal(asked[0].id, 2);
  assert.equal(asked[0].created_by_user_id, undefined);
  assert.equal(asked[0].self_owner_room_id._type, 'not');
});

const DEAL_FILES = [
  'agent/contracts/agent-contracts.service.ts', 'agent/contracts/contract-closure.ts', 'agent/contracts/deal-cancellation.ts',
  'agent/contracts/offer-drafts.ts', 'agent/contracts/deal-offers.service.ts', 'agent/contracts/agreement-attachments.service.ts',
  'agent/contracts/deposit-settlement.ts', 'agent/contracts/handover.service.ts', 'agent/leads/agent-leads.service.ts',
  'agent/leads/lead-matching.service.ts', 'agent/leads/lead-viewings.service.ts', 'agent/tenants/agent-tenants.service.ts',
  'agent/dashboard/agent-dashboard.service.ts', 'billing/tenant-billing.service.ts',
];

test('the deal services never write, compare or bind the actor object itself', () => {
  for (const file of DEAL_FILES) {
    const s = src(file);
    assert.doesNotMatch(s, /agentId: number\b/, `${file}: parameters take DealActor | number`);
    assert.doesNotMatch(s, /\{ agentId \}|\{ agentId, /, `${file}: SQL parameters bind userIdOf(agentId)`);
    assert.doesNotMatch(s, /\[[^\]\n]*\bagentId\]/, `${file}: positional parameters bind userIdOf(agentId)`);
    assert.doesNotMatch(s, /(By|by|_user_id): agentId\b/, `${file}: rows and JSON record userIdOf(agentId)`);
    assert.doesNotMatch(s, /[!=]== agentId\b/, `${file}: comparisons use userIdOf(agentId) or ownsDealRow`);
    assert.doesNotMatch(s, /:userIdOf\(/, `${file}: SQL placeholders stay :agentId`);
  }
});

test('per-contract files and settlements are keyed on the contract creator, not the acting admin', () => {
  const settlement = src('agent/contracts/deposit-settlement.ts');
  assert.equal((settlement.match(/created_by_user_id: c\.created_by_user_id/g) ?? []).length, 4);
  assert.match(settlement, /uploadPaymentSlip\(c\.created_by_user_id, received\)/);
  const attachments = src('agent/contracts/agreement-attachments.service.ts');
  assert.doesNotMatch(attachments, /uploadAttachment\(userIdOf\(agentId\)/);
  assert.doesNotMatch(attachments, /assertPath\(\w+, agentId\)/);
  assert.match(src('billing/tenant-billing.service.ts'), /if \(!ownsDealRow\(agentId, bill\.lease_contract\)\)/);
});
