// C2.3: NESTYK's admins reach the agent deal routes under /admin/self-owner with the admin role; the services get
// nestykActor(admin id). Agents, self owners and guests get 403 there, and the agent routes stay the agent's.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
require('reflect-metadata');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, experimentalDecorators: true,
    emitDecoratorMetadata: true, esModuleInterop: true }, fileName: filename }).outputText, filename);
const { Module } = require('@nestjs/common');
const { NestFactory } = require('@nestjs/core');
const admin = require('../src/agent/admin-self-owner.controllers.ts');
const { AdminSelfOwnerBillsController } = require('../src/billing/admin-self-owner-bills.controller.ts');
const { AgentLeadsController } = require('../src/agent/leads/agent-leads.controller.ts');
const { AgentContractsService } = require('../src/agent/contracts/agent-contracts.service.ts');
const { DealOffersService } = require('../src/agent/contracts/deal-offers.service.ts');
const { AgreementAttachmentsService } = require('../src/agent/contracts/agreement-attachments.service.ts');
const { AgentLeadsService } = require('../src/agent/leads/agent-leads.service.ts');
const { LeadViewingsService } = require('../src/agent/leads/lead-viewings.service.ts');
const { AgentTenantsService } = require('../src/agent/tenants/agent-tenants.service.ts');
const { TenantBillingService } = require('../src/billing/tenant-billing.service.ts');
const { AuthService } = require('../src/auth/auth.service.ts');

const ADMIN = 900, AGENT = 7, SELF_OWNER = 60, GUEST = 9;

test('nestykServices passes a leading number as nestykActor and leaves the rest', async () => {
  const seen = [];
  const service = { id: 1, call(...args) { seen.push(args); return this.id; } };
  const wrapped = admin.nestykServices(service);
  assert.equal(wrapped.call(900, 5, 'x'), 1, 'this is the service');
  assert.equal(wrapped.call('code'), 1);
  wrapped.call();
  assert.deepEqual(seen, [[{ kind: 'nestyk', userId: 900 }, 5, 'x'], ['code'], []]);
  assert.equal(wrapped.id, 1);
  assert.equal(admin.nestykServices(undefined), undefined);
});

test('every service call in the reused agent controllers passes the caller first, or no number first', () => {
  // nestykServices turns a leading number into the actor: a controller passing another number first would be wrong.
  for (const file of ['contracts/agent-contracts.controller.ts', 'contracts/deal-offers.controller.ts', 'contracts/agreement-attachments.controller.ts',
    'leads/agent-leads.controller.ts', 'leads/lead-viewings.controller.ts', 'tenants/agent-tenants.controller.ts', '../billing/agent-bills.controller.ts']) {
    const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'agent', file), 'utf8');
    const calls = [...src.matchAll(/this\.(\w+)(?:\(\))?\.(\w+)\(\s*([^,)\s]*)/g)].map((m) => [m[2], m[3]]);
    assert.ok(calls.length > 0, file);
    for (const [method, first] of calls)
      assert.ok(['user.id', 'u.id', '', 'code'].includes(first), `${file}: ${method}(${first}, ...)`);
  }
});

test('admin routes: admin only, the services see NESTYK; the agent routes stay the agent\'s', async (t) => {
  const previous = process.env.ALLOW_DEV_AUTH; process.env.ALLOW_DEV_AUTH = 'true';
  t.after(() => { if (previous === undefined) delete process.env.ALLOW_DEV_AUTH; else process.env.ALLOW_DEV_AUTH = previous; });
  const calls = [];
  const stub = (names) => Object.fromEntries(names.map((name) => [name, async (...args) => { calls.push([name, ...args]); return { ok: name }; }]));
  class TestModule {}
  Module({
    controllers: [...admin.ADMIN_SELF_OWNER_CONTROLLERS, AdminSelfOwnerBillsController, AgentLeadsController],
    providers: [
      { provide: AgentContractsService, useValue: stub(['list', 'view']) },
      { provide: DealOffersService, useValue: stub(['listForLead', 'create']) },
      { provide: AgreementAttachmentsService, useValue: stub(['list']) },
      { provide: AgentLeadsService, useValue: stub(['list', 'create', 'view', 'createFromViewingRequest']) },
      { provide: LeadViewingsService, useValue: stub(['listForLead']) },
      { provide: AgentTenantsService, useValue: stub(['list', 'roomOptions']) },
      { provide: TenantBillingService, useValue: stub(['listForAgent', 'confirmForAgent']) },
      { provide: AuthService, useValue: { findBySupabaseUserId: async (id) => ({ id: Number(id) }),
        loadUserWithRoles: async (id) => ({ id, roleNames: id === ADMIN ? ['admin'] : id === AGENT ? ['agent'] : id === SELF_OWNER ? ['self_owner'] : ['guest'] }) } },
    ],
  })(TestModule);
  const app = await NestFactory.create(TestModule, { logger: false }); await app.listen(0, '127.0.0.1'); t.after(() => app.close());
  const base = await app.getUrl();
  const as = (id, method = 'GET', body) => ({ method, headers: { Authorization: `Bearer dev|${id}|u@example.invalid`, 'Content-Type': 'application/json' },
    body: method === 'GET' ? undefined : JSON.stringify(body ?? {}) });
  const routes = [
    ['GET', '/admin/self-owner/contracts', 'list'], ['GET', '/admin/self-owner/contracts/5', 'view'],
    ['GET', '/admin/self-owner/leads/3/deal-offers', 'listForLead'], ['POST', '/admin/self-owner/deal-offers', 'create'],
    ['GET', '/admin/self-owner/contracts/5/attachments', 'list'],
    ['GET', '/admin/self-owner/leads', 'list'], ['POST', '/admin/self-owner/leads', 'create'], ['GET', '/admin/self-owner/leads/3', 'view'],
    ['POST', '/admin/self-owner/leads/from-viewing-request/12', 'createFromViewingRequest'],
    ['GET', '/admin/self-owner/leads/3/viewings', 'listForLead'],
    ['GET', '/admin/self-owner/tenants', 'list'], ['GET', '/admin/self-owner/tenants/rooms', 'roomOptions'],
    ['GET', '/admin/self-owner/bills/agent', 'listForAgent'], ['POST', '/admin/self-owner/bills/agent/4/confirm', 'confirmForAgent'],
  ];
  for (const [method, url, name] of routes) {
    assert.equal((await fetch(base + url, { method })).status, 401, `${url} anonymous`);
    for (const who of [AGENT, SELF_OWNER, GUEST]) assert.equal((await fetch(base + url, as(who, method))).status, 403, `${url} as ${who}`);
    calls.length = 0;
    const res = await fetch(base + url, as(ADMIN, method));
    assert.ok([200, 201].includes(res.status), `${url}: ${res.status}`);
    assert.equal(calls[0]?.[0], name, url);
    assert.deepEqual(calls[0][1], { kind: 'nestyk', userId: ADMIN }, `${url} runs as NESTYK`);
  }
  // The agent's own route is unchanged: the agent's id, and no admin.
  calls.length = 0;
  assert.equal((await fetch(base + '/agent/leads', as(AGENT))).status, 200);
  assert.deepEqual(calls[0].slice(0, 2), ['list', AGENT]);
  assert.equal((await fetch(base + '/agent/leads', as(ADMIN))).status, 403);
});
