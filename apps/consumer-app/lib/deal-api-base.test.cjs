// C2.4: the agent deal calls go to /admin/self-owner while the admin web is on; nothing else moves.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function load(file, deps = {}) {
  const loaded = { exports: {} };
  const source = ts.transpileModule(fs.readFileSync(path.join(__dirname, file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  new Function('module', 'exports', 'require', source)(loaded, loaded.exports, (id) => {
    if (!(id in deps)) throw new Error(`Unexpected dependency: ${id}`);
    return deps[id];
  });
  return loaded.exports;
}

test('deal paths map to the admin routes; other paths stay', () => {
  const calls = [];
  const base = load('deal-api-base.ts', {
    './api': { setApiPathRewrite: (fn) => calls.push(['rewrite', fn]) },
    './agent-session': { setDealSessionRole: (role) => calls.push(['role', role]) },
  });
  const map = base.nestykDealPath;
  assert.equal(map('/agent/contracts'), '/admin/self-owner/contracts');
  assert.equal(map('/agent/contracts/5/attachments'), '/admin/self-owner/contracts/5/attachments');
  assert.equal(map('/agent/leads?status=new'), '/admin/self-owner/leads?status=new');
  assert.equal(map('/agent/leads/3/deal-offers'), '/admin/self-owner/leads/3/deal-offers');
  assert.equal(map('/agent/deal-offers/4/send'), '/admin/self-owner/deal-offers/4/send');
  assert.equal(map('/agent/viewings?from=a&to=b'), '/admin/self-owner/viewings?from=a&to=b');
  assert.equal(map('/agent/tenants/rooms?q=x'), '/admin/self-owner/tenants/rooms?q=x');
  assert.equal(map('/bills/agent/7/confirm'), '/admin/self-owner/bills/agent/7/confirm');
  for (const same of ['/agent/rooms', '/agent/listings', '/agent/leadsx', '/bills/mine', '/contracts/mine', '/agent/dashboard', '/auth/sync'])
    assert.equal(map(same), same);
  assert.equal(base.isNestykDeals(), false);
  base.setNestykDeals(true);
  assert.equal(base.isNestykDeals(), true);
  assert.deepEqual(calls, [['rewrite', map], ['role', 'admin']]);
  base.setNestykDeals(false);
  assert.deepEqual(calls.slice(2), [['rewrite', null], ['role', 'agent']]);
});

test('the agent check asks for the admin role while NESTYK deals are on', async () => {
  let roles = ['admin'];
  const session = load('agent-session.ts', { './api': { apiPost: async () => ({ id: 1, email: 'a', roles }) } });
  session.setDealSessionRole('admin');
  assert.deepEqual((await session.ensureAgentSession()).roles, ['admin']);
  roles = ['agent'];
  session.resetAgentSession();
  await assert.rejects(() => session.ensureAgentSession(), (e) => e.code === session.AGENT_ROLE_REQUIRED, 'an agent is not NESTYK');
  session.setDealSessionRole('agent');
  session.resetAgentSession();
  assert.deepEqual((await session.ensureAgentSession()).roles, ['agent']);
});

test('"สร้างดีล" shows for a self owner room request the admins took, and posts to the admin lead route', async () => {
  const posts = [];
  const api = load('admin-viewing-requests-api.ts', { './api': { apiGet: async () => [], apiPost: async (url, body) => { posts.push([url, body]); return { id: 3 }; } } });
  const taken = { status: 'admin_handling', handledBy: 'admin', room: { publicId: 'so-40' } };
  assert.equal(api.canCreateDeal(taken), true);
  assert.equal(api.canCreateDeal({ ...taken, status: 'scheduled' }), true);
  assert.equal(api.canCreateDeal({ ...taken, status: 'viewed' }), true);
  for (const other of [{ status: 'new' }, { status: 'cancelled' }, { status: 'closed' }, { handledBy: 'agent' }, { handledBy: null },
    { room: { publicId: '40' } }, { room: { publicId: null } }])
    assert.equal(api.canCreateDeal({ ...taken, ...other }), false, JSON.stringify(other));
  assert.deepEqual(await api.createDealFromViewingRequest(12), { id: 3 });
  assert.deepEqual(posts, [['/admin/self-owner/leads/from-viewing-request/12', {}]]);
});
