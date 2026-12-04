// Self owner «นัดดูห้อง» (Jom 2 Dec 2026): the owner reads the viewings of their own rooms, confirmed and done only,
// one row per person (the deal's viewing when the person has a deal, else the request), first names only.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require('reflect-metadata');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, experimentalDecorators: true,
    emitDecoratorMetadata: true, esModuleInterop: true }, fileName: filename }).outputText, filename);
const { Module } = require('@nestjs/common');
const { NestFactory } = require('@nestjs/core');
const V = require('../src/self-owner/viewings/self-owner-viewings.ts');
const { AuthService } = require('../src/auth/auth.service.ts');

const rooms = [{ id: 15, title: 'QA เรือนจันทรา', roomNumber: 'QA-VW-05' }, { id: 11, title: 'QA วิมานไพลิน', roomNumber: 'QA-VW-01' }];
const at = (iso) => new Date(iso);

// Review R4 (Jom 4 Dec 2026): the owner sees the visitor's full name, as on the deal offers (landlord and self owner alike).
test('visitor name: the full name, else the first name', () => {
  assert.equal(V.visitorNameOf('มานพ ดีงาม', 'มานพ'), 'มานพ ดีงาม');
  assert.equal(V.visitorNameOf('  QA Super Admin ', ''), 'QA Super Admin');
  assert.equal(V.visitorNameOf('', 'Anna'), 'Anna');
  assert.equal(V.visitorNameOf(null, null), '');
});

test('confirmed and done only; a person with a deal viewing is read from the deal, not the queue', () => {
  const deals = [
    { id: 3, roomId: 15, leadPhone: '099-396-3808', leadFirstName: 'QA', leadName: 'QA Super Admin', scheduledAt: at('2026-12-31T04:30:00Z'), status: 'done' },
    { id: 4, roomId: 15, leadPhone: '0811111111', leadFirstName: '', leadName: 'Somchai Jaidee', scheduledAt: at('2026-12-10T03:00:00Z'), status: 'cancelled' },
  ];
  const requests = [
    // Same person as deal viewing 3 (phone written differently): left out.
    { id: 3, roomId: 15, contactPhone: '0993963808', contactName: 'QA Super Admin', scheduledAt: at('2026-12-31T04:30:00Z'), status: 'viewed' },
    // Their deal viewing was cancelled: the deal wins, the queue row is left out too.
    { id: 7, roomId: 15, contactPhone: '0811111111', contactName: 'Somchai Jaidee', scheduledAt: at('2026-12-10T03:00:00Z'), status: 'scheduled' },
    // No deal yet: read from the request.
    { id: 8, roomId: 11, contactPhone: '0822222222', contactName: 'Mana Rakdee', scheduledAt: at('2026-12-05T07:00:00Z'), status: 'scheduled' },
    // Not confirmed yet, or no time: never shown.
    { id: 9, roomId: 11, contactPhone: '0833333333', contactName: 'Wait Ing', scheduledAt: null, status: 'scheduled' },
    { id: 10, roomId: 11, contactPhone: '0844444444', contactName: 'New Req', scheduledAt: at('2026-12-06T07:00:00Z'), status: 'admin_handling' },
    // A room that is not the owner's: never shown.
    { id: 11, roomId: 99, contactPhone: '0855555555', contactName: 'Other Room', scheduledAt: at('2026-12-07T07:00:00Z'), status: 'scheduled' },
  ];
  assert.deepEqual(V.mergeOwnerViewings(rooms, deals, requests), [
    { key: 'request-8', roomId: 11, roomTitle: 'QA วิมานไพลิน', roomNumber: 'QA-VW-01', scheduledAt: '2026-12-05T07:00:00.000Z', status: 'scheduled', visitorName: 'Mana Rakdee' },
    { key: 'deal-3', roomId: 15, roomTitle: 'QA เรือนจันทรา', roomNumber: 'QA-VW-05', scheduledAt: '2026-12-31T04:30:00.000Z', status: 'done', visitorName: 'QA Super Admin' },
  ]);
});

test('no phone or email leaves the API', () => {
  const rows = V.mergeOwnerViewings(rooms,
    [{ id: 1, roomId: 15, leadPhone: '0999', leadFirstName: 'Anna', leadName: 'Anna Smith', scheduledAt: at('2026-12-01T00:00:00Z'), status: 'scheduled' }],
    [{ id: 2, roomId: 11, contactPhone: '0888', contactName: 'Ben Jones', scheduledAt: at('2026-12-02T00:00:00Z'), status: 'scheduled' }]);
  const text = JSON.stringify(rows);
  for (const secret of ['0999', '0888', 'phone', 'email']) assert.ok(!text.includes(secret), secret);
  assert.deepEqual(rows.map((r) => r.visitorName), ['Anna Smith', 'Ben Jones']);
  assert.deepEqual(Object.keys(rows[0]).sort(), ['key', 'roomId', 'roomNumber', 'roomTitle', 'scheduledAt', 'status', 'visitorName']);
});

test('the service reads only the caller\'s rooms', async () => {
  const seen = [];
  const manager = {
    find: async (entity, options) => {
      seen.push([entity.name, options.where]);
      if (entity.name === 'SelfOwnerRoomEntity') return options.where.owner_user_id === 1 ? [{ id: 15, room_name: 'ห้อง', room_number: 'QA-VW-05', properties_id: 4 }] : [];
      if (entity.name === 'PropertyEntity') return [{ id: 4, name: 'QA เรือนจันทรา' }];
      if (entity.name === 'LeadViewingEntity') return [{ id: 3, self_owner_room_id: 15, scheduled_at: at('2026-12-31T04:30:00Z'), status: 'scheduled', lead: { phone: '0993963808', first_name: 'QA', name: 'QA Super Admin' } }];
      if (entity.name === 'ViewingRequestEntity') return [];
      throw new Error(entity.name);
    },
  };
  const service = new V.SelfOwnerViewingsService({ manager });
  assert.deepEqual(await service.list({ id: 2 }), [], 'an owner with no rooms sees nothing');
  const rows = await service.list({ id: 1 });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].visitorName, 'QA Super Admin');
  const viewingWhere = seen.find(([name]) => name === 'LeadViewingEntity')[1];
  assert.deepEqual(viewingWhere.self_owner_room_id._value, [15]);
  const requestWhere = seen.find(([name]) => name === 'ViewingRequestEntity')[1];
  assert.deepEqual(requestWhere.self_owner_room_id._value, [15]);
});

test('GET /self-owner/viewings: self owners only, as themselves; read only', async (t) => {
  const previous = process.env.ALLOW_DEV_AUTH; process.env.ALLOW_DEV_AUTH = 'true';
  t.after(() => { if (previous === undefined) delete process.env.ALLOW_DEV_AUTH; else process.env.ALLOW_DEV_AUTH = previous; });
  const calls = [];
  class TestModule {}
  Module({
    controllers: [V.SelfOwnerViewingsController],
    providers: [
      { provide: V.SelfOwnerViewingsService, useValue: { list: async (user) => { calls.push(user.id); return []; } } },
      { provide: AuthService, useValue: { findBySupabaseUserId: async (id) => ({ id: Number(id) }),
        loadUserWithRoles: async (id) => ({ id, roleNames: id === 60 ? ['self_owner'] : id === 7 ? ['agent'] : id === 900 ? ['admin'] : ['guest'] }) } },
    ],
  })(TestModule);
  const app = await NestFactory.create(TestModule, { logger: false }); await app.listen(0, '127.0.0.1'); t.after(() => app.close());
  const base = await app.getUrl();
  const call = (who, method = 'GET') => fetch(`${base}/self-owner/viewings`, { method, headers: { Authorization: `Bearer dev|${who}|u@example.invalid` } });
  assert.equal((await call(60)).status, 200);
  for (const who of [7, 900, 9]) assert.equal((await call(who)).status, 403, `user ${who}`);
  for (const method of ['POST', 'PATCH', 'DELETE']) assert.equal((await call(60, method)).status, 404, method);
  assert.deepEqual(calls, [60]);
});
