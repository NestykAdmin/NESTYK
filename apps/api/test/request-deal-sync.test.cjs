// QA Aof 2 Dec 2026 (known issues #1): a self owner request keeps its deal's viewing in step — confirmed time,
// viewed and cancelled reach the deal in the request's own transaction.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require('reflect-metadata');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, experimentalDecorators: true,
    emitDecoratorMetadata: true, esModuleInterop: true }, fileName: filename }).outputText, filename);
const S = require('../src/viewing-requests/request-deal-sync.ts');
const { ViewingRequestsStore } = require('../src/viewing-requests/viewing-requests.store.ts');

const at = (iso) => new Date(iso);
const soRow = { self_owner_room_id: 15, status: 'admin_handling', scheduled_at: null };

test('which request changes reach the deal: schedule, viewed and cancel on a self owner room only', () => {
  assert.deepEqual(S.dealViewingSyncFor(soRow, { status: 'scheduled', scheduled_at: at('2026-12-31T04:30:00Z') }), { kind: 'schedule', at: at('2026-12-31T04:30:00Z') });
  assert.deepEqual(S.dealViewingSyncFor({ ...soRow, status: 'scheduled', scheduled_at: at('2026-12-31T04:30:00Z') }, { status: 'viewed' }), { kind: 'done', at: at('2026-12-31T04:30:00Z') });
  assert.deepEqual(S.dealViewingSyncFor(soRow, { status: 'cancelled', cancelled_by: 'admin' }), { kind: 'cancel' });
  for (const patch of [{ status: 'admin_handling', handled_by: 'admin' }, { status: 'closed', close_reason: 'x' }, {}])
    assert.equal(S.dealViewingSyncFor(soRow, patch), null, JSON.stringify(patch));
  // Agent rooms are not deals of NESTYK: untouched.
  assert.equal(S.dealViewingSyncFor({ ...soRow, self_owner_room_id: null }, { status: 'scheduled', scheduled_at: at('2026-12-31T04:30:00Z') }), null);
  assert.equal(S.requestViewingNote(3), 'จากคำร้องนัดดูห้อง #3');
});

/** Just enough of an EntityManager for the sync: leads and lead viewings in memory. */
function fakeEm({ leads = [], viewings = [] } = {}) {
  const matches = (row, where) => Object.entries(where).every(([k, v]) => (v && typeof v === 'object' && v._type === 'in') ? v._value.includes(row[k]) : row[k] === v);
  const pick = (rows, o) => rows.filter((r) => matches(r, o.where)).sort((a, b) => b.id - a.id)[0] ?? null;
  let seq = 100;
  const viewingRepo = {
    findOne: async (o) => pick(viewings, o),
    update: async ({ id }, values) => Object.assign(viewings.find((v) => v.id === id), values),
    insert: async (row) => { viewings.push({ id: ++seq, ...row }); },
  };
  return {
    viewings,
    findOne: async (_entity, o) => pick(leads, o),
    getRepository: () => viewingRepo,
  };
}

const request = { id: 3, self_owner_room_id: 15, contact_phone: '0993963808' };
const lead = { id: 21, self_owner_room_id: 15, phone: '0993963808', status: 'new' };

test('deal made before the time was confirmed: confirming adds the viewing, viewed marks it done', async () => {
  const em = fakeEm({ leads: [lead] });
  assert.equal(await S.syncDealViewing(em, request, { kind: 'schedule', at: at('2026-12-31T04:30:00Z') }, 12), 'inserted');
  assert.deepEqual(em.viewings.map(({ lead_id, self_owner_room_id, rent_room_id, created_by_user_id, status, note, scheduled_at }) =>
    ({ lead_id, self_owner_room_id, rent_room_id, created_by_user_id, status, note, scheduled_at: scheduled_at.toISOString() })), [
    { lead_id: 21, self_owner_room_id: 15, rent_room_id: null, created_by_user_id: 12, status: 'scheduled', note: 'จากคำร้องนัดดูห้อง #3', scheduled_at: '2026-12-31T04:30:00.000Z' },
  ]);
  assert.equal(await S.syncDealViewing(em, request, { kind: 'done', at: at('2026-12-31T04:30:00Z') }, 12), 'updated');
  assert.equal(em.viewings.length, 1);
  assert.equal(em.viewings[0].status, 'done');
});

test('the deal\'s viewing from this request moves with a new time; other viewings of the deal are left alone', async () => {
  const em = fakeEm({ leads: [lead], viewings: [
    { id: 1, lead_id: 21, self_owner_room_id: 15, status: 'scheduled', note: 'จากคำร้องนัดดูห้อง #3', scheduled_at: at('2026-12-20T03:00:00Z') },
    { id: 2, lead_id: 21, self_owner_room_id: 15, status: 'scheduled', note: 'นัดเพิ่มโดยแอดมิน', scheduled_at: at('2026-12-22T03:00:00Z') },
  ] });
  assert.equal(await S.syncDealViewing(em, request, { kind: 'schedule', at: at('2026-12-31T04:30:00Z') }, 12), 'updated');
  assert.equal(em.viewings[0].scheduled_at.toISOString(), '2026-12-31T04:30:00.000Z');
  assert.equal(em.viewings[1].scheduled_at.toISOString(), '2026-12-22T03:00:00.000Z');
});

test('cancel calls off a scheduled viewing; one already done stays done; no viewing, nothing', async () => {
  const scheduled = fakeEm({ leads: [lead], viewings: [{ id: 1, lead_id: 21, self_owner_room_id: 15, status: 'scheduled', note: 'จากคำร้องนัดดูห้อง #3', scheduled_at: at('2026-12-31T04:30:00Z') }] });
  assert.equal(await S.syncDealViewing(scheduled, request, { kind: 'cancel' }, 12), 'updated');
  assert.equal(scheduled.viewings[0].status, 'cancelled');
  const done = fakeEm({ leads: [lead], viewings: [{ id: 1, lead_id: 21, self_owner_room_id: 15, status: 'done', note: 'จากคำร้องนัดดูห้อง #3', scheduled_at: at('2026-12-31T04:30:00Z') }] });
  assert.equal(await S.syncDealViewing(done, request, { kind: 'cancel' }, 12), 'none');
  assert.equal(done.viewings[0].status, 'done');
  assert.equal(await S.syncDealViewing(fakeEm({ leads: [lead] }), request, { kind: 'cancel' }, 12), 'none');
});

test('no deal for this person (or only a lost one): nothing changes; the deal copies the viewing when made', async () => {
  const none = fakeEm();
  assert.equal(await S.syncDealViewing(none, request, { kind: 'schedule', at: at('2026-12-31T04:30:00Z') }, 12), 'none');
  const lost = fakeEm({ leads: [{ ...lead, status: 'lost' }] });
  assert.equal(await S.syncDealViewing(lost, request, { kind: 'schedule', at: at('2026-12-31T04:30:00Z') }, 12), 'none');
  const otherPhone = fakeEm({ leads: [{ ...lead, phone: '0800000000' }] });
  assert.equal(await S.syncDealViewing(otherPhone, request, { kind: 'schedule', at: at('2026-12-31T04:30:00Z') }, 12), 'none');
  assert.equal(none.viewings.length + lost.viewings.length + otherPhone.viewings.length, 0);
});

test('the store syncs the deal inside the request\'s transaction (same manager, before the event)', async () => {
  const order = [];
  const row = { id: 3, self_owner_room_id: 15, rent_room_id: null, status: 'admin_handling', scheduled_at: null, contact_phone: '0993963808',
    contact_name: 'QA', requester_user_id: 12, handled_by: 'admin', created_at: new Date(), updated_at: new Date(), preferred_at: at('2026-12-31T04:30:00Z') };
  const em = fakeEm({ leads: [lead] });
  const innerEm = {
    ...em,
    findOne: async (entity, o) => (entity.name === 'ViewingRequestEntity' ? row : entity.name === 'SelfOwnerRoomEntity' ? { id: 15, property: { name: 'P' }, room_number: 'R' } : em.findOne(entity, o)),
    getRepository: (entity) => entity.name === 'ViewingRequestEntity'
      ? { update: async (_w, values) => { order.push('request'); Object.assign(row, values); } }
      : entity.name === 'ViewingRequestEventEntity'
        ? { insert: async () => order.push('event') }
        : { ...em.getRepository(), insert: async (v) => { order.push('deal'); em.viewings.push({ id: 9, ...v }); } },
  };
  const store = new ViewingRequestsStore({ manager: { transaction: async (fn) => { order.push('begin'); const r = await fn(innerEm); order.push('commit'); return r; } } }, {}, {}, {});
  await store.mutate(3, () => ({ patch: { status: 'scheduled', scheduled_at: at('2026-12-31T04:30:00Z') }, event: { actorUserId: 12, from: 'admin_handling', to: 'scheduled', note: null } }));
  assert.deepEqual(order, ['begin', 'request', 'deal', 'event', 'commit']);
  assert.equal(em.viewings[0].status, 'scheduled');
});
