// C1 Tasks 3-5 (Jom 30 Nov 2026): the other deal modules reach leases, leads, deal offers, viewings and tenants through
// deal-scope.ts too, and the agent's bill lists never include a self owner lease (Mos review 27 Nov 2026, item 2).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (rel) => fs.readFileSync(path.join(__dirname, '..', 'src', rel), 'utf8');
const SCOPED = ['LeaseContractEntity', 'LeadEntity', 'DealOfferEntity', 'LeadViewingEntity', 'lead', 'viewing', 'c', 'leads', 'viewings'];
const FILES = ['agent/contracts/agreement-attachments.service.ts', 'agent/contracts/deal-offers.service.ts', 'agent/contracts/deal-cancellation.ts',
  'agent/contracts/contract-closure.ts', 'agent/contracts/offer-drafts.ts', 'agent/leads/agent-leads.service.ts', 'agent/leads/lead-matching.service.ts',
  'agent/leads/lead-viewings.service.ts', 'agent/tenants/agent-tenants.service.ts', 'agent/dashboard/agent-dashboard.service.ts'];

test('no lease, lead, offer or viewing lookup is keyed on the agent as creator alone', () => {
  for (const file of FILES) {
    const lines = read(file).split('\n');
    lines.forEach((line, i) => {
      if (!/created_by_user_id(: agentId| = :agentId)/.test(line) || /^\s*created_by_user_id: agentId,$/.test(line)) return;
      if (/forParty \?/.test(line)) return; // the party path, checked by contractForParty (review fix)
      if (/\.\.\.leadColumns|created_by_user_id: agentId, (r|status|terms)|revision: 1, created_by_user_id/.test(line)) return; // inserts
      const own = /(\w+)\.created_by_user_id/.exec(line);
      const ctx = lines.slice(Math.max(0, i - 4), i + 1).join(' ');
      const names = own ? [own[1]] : [...ctx.matchAll(/(\w+Entity)|this\.(leads|viewings)\b|createQueryBuilder\(['"](\w+)['"]\)/g)].map((m) => m[1] || m[2] || m[3]);
      const entity = names.at(-1) ?? '?';
      const ok = !SCOPED.includes(entity) || /self_owner_room_id IS NULL/.test(line) || /a\.rent_room_id = :roomId/.test(line);
      assert.ok(ok, `${file}:${i + 1} ${entity}: ${line.trim()}`);
    });
  }
});

test('tenants come through tenantScopeSql in the tenant list and the dashboard', () => {
  assert.match(read('agent/tenants/agent-tenants.service.ts'), /tenantScopeSql\(agentId, "tenant"\)/);
  assert.match(read('agent/dashboard/agent-dashboard.service.ts'), /tenantScopeSql\(agentId, 'tenant'\)/);
});

test('billing: the agent bill queue and tenant page leave self owner leases out', () => {
  const billing = read('billing/tenant-billing.service.ts');
  assert.match(billing, /\(c\.created_by_user_id = :agentId OR tenant\.created_by_user_id = :agentId\) AND c\.self_owner_room_id IS NULL/);
  // C2.3: the agent's tenant page keeps AGENT_ROOM_ONLY; NESTYK's (admin routes) lists only self owner leases.
  assert.match(billing, /const roomsOnly = isNestyk\(agentId\) \? "c\.self_owner_room_id IS NOT NULL" : AGENT_ROOM_ONLY;/);
  assert.match(billing, /activeLeases\(\)\.andWhere\('c\.tenant_id = :tenantId', \{ tenantId \}\)\.andWhere\(roomsOnly\)/);
  assert.match(billing, /\.where\('c\.tenant_id = :tenantId', \{ tenantId \}\)\n\s+\.andWhere\(roomsOnly\)/);
  assert.match(billing, /\.where\(isNestyk\(agentId\) \? "c\.self_owner_room_id IS NOT NULL"/);
});

// ---- Final review fixes (30 Nov 2026) ----
const ts = require('typescript');
require('reflect-metadata');
require.extensions['.ts'] = (module, filename) => {
  module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
      experimentalDecorators: true, emitDecoratorMetadata: true, esModuleInterop: true }, fileName: filename,
  }).outputText, filename);
};

/** A query builder double that keeps the SQL it is given. */
function recordingDb(rows = []) {
  const calls = [];
  const qb = new Proxy({}, { get: (_t, key) => (...args) => {
    calls.push([key, ...args]);
    return key === 'getRawMany' ? Promise.resolve(rows) : qb;
  } });
  return { calls, db: { getRepository: () => ({ createQueryBuilder: () => qb }) } };
}

// C2.2: the appointment of a self owner room is NESTYK's, whichever admin made it (was: its creator's, C1 review fix 1).
test('fix 1: a self owner reservation looks for NESTYK\'s appointment on the self owner room, not on agent rooms', async () => {
  const { AgentContractsService } = require('../src/agent/contracts/agent-contracts.service.ts');
  const own = recordingDb([{ roomId: '40', tenantId: '9' }]);
  const found = await new AgentContractsService(own.db).activeBrokerAppointments(1, { roomIds: [40], tenantIds: [9], source: 'self_owner' });
  assert.equal(found.size, 1);
  const where = own.calls.filter(([k]) => k === 'where' || k === 'andWhere').map(([, sql]) => sql).join(' | ');
  assert.doesNotMatch(where, /self_owner_room_id IS NULL/);
  assert.doesNotMatch(where, /created_by_user_id/);
  assert.match(where, /\(c\.self_owner_room_id IS NOT NULL\)/);
  assert.match(where, /c\.self_owner_room_id IN \(:\.\.\.roomIds\)/);
  const agent = recordingDb();
  await new AgentContractsService(agent.db).activeBrokerAppointments(7, { roomIds: [3], tenantIds: [9] });
  assert.match(agent.calls.filter(([k]) => k === 'where').map(([, sql]) => sql).join(' '), /c\.self_owner_room_id IS NULL/);
});

test('fix 2: a party uploading to a self owner contract reloads it by id and creator, not through the agent scope', async () => {
  const { AgreementAttachmentsService } = require('../src/agent/contracts/agreement-attachments.service.ts');
  const asked = [];
  const manager = {
    findOne: async (_entity, options) => { asked.push(options.where); return null; },
    findOneBy: async () => null,
  };
  const service = new AgreementAttachmentsService({ transaction: (fn) => fn(manager) }, {});
  await assert.rejects(() => service['insert'](1, 40, { documentTypeCode: 'x' }, { path: 'p', mimeType: 'application/pdf', size: 1 }, 'n', null, 900));
  assert.deepEqual(asked[0], { id: 40, created_by_user_id: 1 }, 'party path: the contract was checked by contractForParty');
  asked.length = 0;
  await assert.rejects(() => service['insert'](7, 41, { documentTypeCode: 'x' }, { path: 'p', mimeType: 'application/pdf', size: 1 }, 'n', null));
  assert.equal(asked[0].self_owner_room_id._type, 'isNull', 'agent path keeps the agent scope');
});

test('fix 3: early-end files opened as the agent go through the agent scope', () => {
  const src = read('agent/contracts/agent-contracts.service.ts');
  assert.match(src, /findOneBy\(\{ id, \.\.\.roomRowScope\(userId\) \}\)/);
  assert.doesNotMatch(src, /LeaseContractEntity\)\.findOneBy\(\{ id, created_by_user_id: userId \}\)/);
});
