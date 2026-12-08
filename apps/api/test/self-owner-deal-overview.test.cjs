// C2 (admin web, Jom 1 Dec 2026): the admin's self owner deal page reads one overview; its steps follow the QA flow
// viewing → booking → broker appointment → reservation letter → lease → NESTYK's review, and say what to do next.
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
const O = require('../src/agent/leads/self-owner-deal-overview.ts');
const admin = require('../src/agent/admin-self-owner.controllers.ts');
const { AgentLeadsService } = require('../src/agent/leads/agent-leads.service.ts');
const { AuthService } = require('../src/auth/auth.service.ts');

const fullTenant = { id: 30, email: 't@example.test', identityNumber: '1100000000001' };
const steps = (input) => O.selfOwnerDealSteps({ leadStatus: 'inprogress', tenant: null, viewingStatuses: [], documents: {}, ...input });
const states = (r) => Object.fromEntries(r.steps.map((s) => [s.key, s.state]));

test('steps run in the QA order, one current step, the later ones blocked by the step before', () => {
  const r = steps({ leadStatus: 'new' });
  assert.deepEqual(r.steps.map((s) => s.key), ['viewing', 'booking', 'broker_appointment', 'reservation', 'lease', 'nestyk_review']);
  assert.deepEqual(states(r), { viewing: 'current', booking: 'blocked', broker_appointment: 'blocked', reservation: 'blocked', lease: 'blocked', nestyk_review: 'blocked' });
  assert.deepEqual(r.steps.map((s) => s.reason), [null, 'needs_viewing', 'needs_booking', 'needs_broker_appointment', 'needs_reservation', 'needs_lease']);
  assert.deepEqual(r.next, { kind: 'schedule_viewing' });
});

test('a viewing (scheduled or done, not cancelled) opens booking', () => {
  assert.deepEqual(steps({ viewingStatuses: ['cancelled'] }).next, { kind: 'schedule_viewing' });
  for (const status of ['scheduled', 'done']) {
    const r = steps({ viewingStatuses: ['cancelled', status] });
    assert.equal(states(r).viewing, 'done');
    assert.equal(states(r).booking, 'current');
    assert.deepEqual(r.next, { kind: 'book' });
  }
});

test('booked: the broker appointment comes first, and only an active one opens the reservation letter', () => {
  const booked = { leadStatus: 'booked', tenant: fullTenant, viewingStatuses: ['done'] };
  assert.deepEqual(steps(booked).next, { kind: 'create_document', formKind: 'broker_appointment', tenantId: 30 });
  const signing = steps({ ...booked, documents: { broker_appointment: { id: 40, status: 'awaiting_signatures' } } });
  assert.equal(states(signing).broker_appointment, 'current');
  assert.equal(states(signing).reservation, 'blocked');
  assert.deepEqual(signing.next, { kind: 'open_document', formKind: 'broker_appointment', tenantId: 30, contractId: 40 });
  const active = steps({ ...booked, documents: { broker_appointment: { id: 40, status: 'active' } } });
  assert.equal(states(active).reservation, 'current');
  assert.deepEqual(active.next, { kind: 'create_document', formKind: 'reservation', tenantId: 30 });
});

test('a reservation letter needs the tenant\'s email and ID or passport number first', () => {
  for (const tenant of [{ ...fullTenant, email: null }, { ...fullTenant, identityNumber: null }]) {
    const r = steps({ leadStatus: 'booked', tenant, viewingStatuses: ['done'], documents: { broker_appointment: { id: 40, status: 'active' } } });
    assert.deepEqual(r.next, { kind: 'complete_tenant_profile', tenantId: 30 });
    assert.equal(r.steps.find((s) => s.key === 'reservation').reason, 'needs_tenant_profile');
  }
});

test('lease, then NESTYK reviews it, takes the deposit and hands over; a running lease ends the flow', () => {
  const base = { leadStatus: 'booked', tenant: fullTenant, viewingStatuses: ['done'] };
  const docs = { broker_appointment: { id: 40, status: 'active' }, reservation: { id: 41, status: 'active' } };
  assert.deepEqual(steps({ ...base, documents: docs }).next, { kind: 'create_document', formKind: 'lease', tenantId: 30 });
  const signing = steps({ ...base, documents: { ...docs, lease: { id: 42, status: 'awaiting_signatures' } } });
  assert.equal(states(signing).lease, 'current');
  assert.deepEqual(signing.next, { kind: 'open_document', formKind: 'lease', tenantId: 30, contractId: 42 });
  for (const status of ['awaiting_agent_review', 'awaiting_deposit', 'awaiting_handover']) {
    const r = steps({ ...base, documents: { ...docs, lease: { id: 42, status } } });
    assert.equal(states(r).lease, 'done', status);
    assert.equal(states(r).nestyk_review, 'current', status);
    assert.deepEqual(r.next, { kind: 'open_document', formKind: 'lease', tenantId: 30, contractId: 42 });
  }
  const running = steps({ ...base, documents: { ...docs, lease: { id: 42, status: 'active' } } });
  assert.ok(running.steps.every((s) => s.state === 'done'));
  assert.equal(running.next, null);
  // The reservation letter the lease took over has ended (reservation_fulfilled): still done.
  const fulfilled = steps({ ...base, documents: { ...docs, reservation: { id: 41, status: 'expired' }, lease: { id: 42, status: 'active' } } });
  assert.equal(states(fulfilled).reservation, 'done');
});

test('a step the deal went past counts as done: no going back to make an earlier document', () => {
  // QA seed deals: a running lease without a broker appointment or reservation letter.
  const base = { leadStatus: 'booked', tenant: fullTenant, viewingStatuses: [] };
  const running = steps({ ...base, documents: { lease: { id: 42, status: 'active' } } });
  assert.ok(running.steps.every((s) => s.state === 'done'));
  assert.equal(running.next, null);
  // An ended stay (booking released) is over too.
  assert.equal(steps({ ...base, documents: { lease: { id: 36, status: 'expired' } } }).next, null);
  // Past the reservation letter, a missing appointment is not asked for.
  const lease = steps({ ...base, documents: { reservation: { id: 41, status: 'active' } } });
  assert.equal(states(lease).broker_appointment, 'done');
  assert.deepEqual(lease.next, { kind: 'create_document', formKind: 'lease', tenantId: 30 });
});

test('every step done but a document still open: the button follows that document', () => {
  const base = { leadStatus: 'booked', tenant: fullTenant, viewingStatuses: ['done'] };
  const renewal = steps({ ...base, documents: { lease: { id: 37, status: 'active' }, renewal: { id: 38, status: 'awaiting_signatures' } } });
  assert.ok(renewal.steps.every((s) => s.state === 'done'));
  assert.deepEqual(renewal.next, { kind: 'open_document', formKind: 'renewal', tenantId: 30, contractId: 38 });
  const broker = steps({ ...base, documents: { lease: { id: 39, status: 'active' }, broker_appointment: { id: 40, status: 'awaiting_signatures' } } });
  assert.deepEqual(broker.next, { kind: 'open_document', formKind: 'broker_appointment', tenantId: 30, contractId: 40 });
  // Ended or running documents need nothing.
  assert.equal(steps({ ...base, documents: { lease: { id: 39, status: 'active' }, broker_appointment: { id: 40, status: 'expired' } } }).next, null);
});

test('a lost deal has no next step and its open steps say the deal is closed', () => {
  const r = steps({ leadStatus: 'lost', viewingStatuses: ['done'] });
  assert.equal(r.next, null);
  assert.equal(states(r).viewing, 'done');
  assert.ok(r.steps.filter((s) => s.key !== 'viewing').every((s) => s.state === 'blocked' && s.reason === 'deal_closed'));
});

/** Just enough of an EntityManager for the filters and selected fields this service uses. */
function fakeDb(tables) {
  const ok = (row, where) => Object.entries(where).every(([k, want]) => {
    if (want && typeof want === 'object' && '_type' in want) {
      if (want._type === 'not') {
        const inner = want._value;
        if (inner && typeof inner === 'object' && inner._type === 'isNull') return row[k] != null;
        return row[k] !== inner;
      }
      if (want._type === 'in') return want._value.includes(row[k]);
      throw new Error('operator ' + want._type);
    }
    return row[k] === want;
  });
  const rows = (entity, opts = {}) => {
    let list = (tables.get(entity) ?? []).filter((r) => ok(r, opts.where ?? {}));
    if (opts.order) {
      const [[key, dir]] = Object.entries(opts.order);
      list = [...list].sort((a, b) => (a[key] > b[key] ? 1 : -1) * (dir === 'DESC' ? -1 : 1));
    }
    return opts.select ? list.map((row) => Object.fromEntries(Object.keys(opts.select).map((key) => [key, row[key]]))) : list;
  };
  return { manager: { find: async (e, o) => rows(e, o), findOne: async (e, o) => rows(e, o)[0] ?? null } };
}

test('the service reads one self owner deal: room, owner, tenant, documents and steps; an agent deal is not found', async () => {
  const E = (p) => require(`../src/entities/${p}.entity.ts`);
  const tables = new Map([
    [E('lead').LeadEntity, [
      { id: 21, self_owner_room_id: 15, status: 'booked', name: 'QA Super Admin', phone: '099', email: 'a@x.test', notes: 'จากคำร้อง #3', created_at: new Date('2026-12-01T08:11:24Z'), tenant_id: 30 },
      { id: 5, self_owner_room_id: null, status: 'new', name: 'Agent deal' },
    ]],
    [E('self-owner-room').SelfOwnerRoomEntity, [{ id: 15, owner_user_id: 60, owner: { first_name: 'Som', last_name: 'Owner', phone: '081', email: 'o@x.test' },
      property: { name: 'QA เรือนจันทรา' }, room_name: 'QA ห้องจันทรา', room_number: 'QA-VW-05', building: 'A', floor: '12', size_sqm: '34.50',
      bedrooms: 1, bathrooms: 1, deposit_months: 2, advance_rent_months: 1, water_rate_per_unit: '18.00', electric_rate_per_unit: null,
      available_from_date: '2026-12-01', visibility: 'published' }]],
    [E('tenant').TenantEntity, [{ id: 30, first_name: 'QA', last_name: 'Tenant', name: 'QA Tenant', phone: '099', email: 't@x.test', identity_number: null }]],
    [E('lead-viewing').LeadViewingEntity, [{ id: 3, lead_id: 21, self_owner_room_id: 15, scheduled_at: new Date('2026-12-31T04:30:00Z'), status: 'done', note: 'x' }]],
    [E('deal-offer').DealOfferEntity, [{ id: 8, lead_id: 21, self_owner_room_id: 15, status: 'confirmed', monthly_rent: '18000.00', term_months: 12,
      start_date: '2027-01-01', deposit_amount: '36000.00', confirmed_at: new Date('2026-12-01T09:00:00Z') }]],
    [E('lease-contract').LeaseContractEntity, [
      { id: 50, lead_id: 21, self_owner_room_id: 15, status: 'active', contract_no: 'BA-1', template: { form_kind: 'broker_appointment' }, created_at: new Date('2026-12-01T10:00:00Z'), owner_signed_at: new Date('2026-12-01T10:05:00Z'), tenant_signed_at: null, agent_signed_at: new Date('2026-12-01T10:06:00Z') },
      { id: 49, lead_id: 21, self_owner_room_id: 15, status: 'active', contract_no: 'BA-0', template: { form_kind: 'broker_appointment' }, created_at: new Date('2026-11-30T10:00:00Z') },
      { id: 51, lead_id: 21, self_owner_room_id: 15, status: 'cancelled', contract_no: 'RS-0', template: { form_kind: 'reservation' }, created_at: new Date('2026-12-01T11:00:00Z') },
    ]],
    [E('self-owner-room-price').SelfOwnerRoomPriceEntity, [
      { id: 1, room_id: 15, contract_type_id: 6, price: '20000.00', deposit_months: 1, advance_rent_months: 1 },
      { id: 2, room_id: 15, contract_type_id: 12, price: '18000.00', deposit_months: 2, advance_rent_months: 1 },
    ]],
    [E('self-owner-room-media').SelfOwnerRoomMediaEntity, [{ room_id: 15, is_cover: true, media_url: 'https://cdn/x.jpg' }]],
    [E('master-contract-type').MasterContractTypeEntity, [{ id: 6, term_months: 6 }, { id: 12, term_months: 12 }]],
    // QA Aof 2 Dec 2026: the person's latest request on the room (other phones and rooms are not theirs).
    [E('viewing-request').ViewingRequestEntity, [
      { id: 2, self_owner_room_id: 15, contact_phone: '099', status: 'cancelled', preferred_at: new Date('2026-12-20T03:00:00Z'), scheduled_at: null },
      { id: 7, self_owner_room_id: 15, contact_phone: '099', status: 'admin_handling', preferred_at: new Date('2026-12-31T02:00:00Z'), scheduled_at: null },
      { id: 8, self_owner_room_id: 15, contact_phone: '081', status: 'new', preferred_at: new Date('2026-12-31T05:00:00Z'), scheduled_at: null },
      { id: 9, self_owner_room_id: 11, contact_phone: '099', status: 'new', preferred_at: new Date('2026-12-31T06:00:00Z'), scheduled_at: null },
    ]],
  ]);
  const service = new O.SelfOwnerDealOverviewService(fakeDb(tables));
  const o = await service.overview(21);
  assert.deepEqual(o.room, { id: 15, publicPath: '/rooms/so-15', published: true, project: 'QA เรือนจันทรา', title: 'QA ห้องจันทรา', roomNumber: 'QA-VW-05',
    building: 'A', floor: '12', sizeSqm: 34.5, bedrooms: 1, bathrooms: 1, monthlyRent: 18000, depositMonths: 2, advanceRentMonths: 1,
    waterRatePerUnit: 18, electricRatePerUnit: null, availableFrom: '2026-12-01', coverUrl: 'https://cdn/x.jpg' });
  assert.deepEqual(o.owner, { userId: 60, name: 'Som Owner', phone: '081', email: 'o@x.test' });
  assert.deepEqual(o.tenant, { id: 30, name: 'QA Tenant', phone: '099', email: 't@x.test', hasIdentityNumber: false });
  assert.deepEqual(o.offer, { id: 8, status: 'confirmed', monthlyRent: 18000, termMonths: 12, startDate: '2027-01-01', depositAmount: 36000, confirmedAt: '2026-12-01T09:00:00.000Z' });
  assert.deepEqual(o.documents.map((d) => [d.kind, d.contract?.contractNo ?? null]), [['broker_appointment', 'BA-1'], ['reservation', null], ['lease', null], ['renewal', null]]);
  assert.equal(o.documents[0].contract.ownerSignedAt, '2026-12-01T10:05:00.000Z');
  assert.deepEqual(o.viewings, [{ id: 3, scheduledAt: '2026-12-31T04:30:00.000Z', status: 'done', note: 'x' }]);
  assert.deepEqual(o.request, { id: 7, status: 'admin_handling', preferredAt: '2026-12-31T02:00:00.000Z', scheduledAt: null });
  // The cancelled letter is not counted; the tenant has no ID number yet.
  assert.deepEqual(o.next, { kind: 'complete_tenant_profile', tenantId: 30 });
  await assert.rejects(service.overview(5), /Lead not found/);
  await assert.rejects(service.overview(99), /Lead not found/);
});

test('overview attributes each recorded action, including a request older than the latest request on the room', async () => {
  const E = (p) => require(`../src/entities/${p}.entity.ts`);
  const beforeDeal = new Date('2026-12-01T08:00:00Z');
  const created = new Date('2026-12-01T09:00:00Z');
  const lead = { id: 21, self_owner_room_id: 15, tenant_id: 30, created_by_user_id: 2,
    created_at: created, status: 'booked', phone: '099', notes: 'จากคำร้องนัดดูห้อง #7 · นัดเช้า' };
  const offer = { id: 8, lead_id: 21, self_owner_room_id: 15, status: 'confirmed', created_by_user_id: 3,
    confirmed_at: created, confirmed_by_user_id: 4, confirmation_channel: 'agent_recorded' };
  const request = { id: 7, self_owner_room_id: 15, contact_phone: '099', status: 'closed', handled_by: 'admin',
    handled_by_user_id: 1, message: ' นัดเช้า ', created_at: beforeDeal, preferred_at: beforeDeal };
  const when = new Date('2026-12-02T08:00:00Z');
  const viewings = [{ id: 61, lead_id: 21, self_owner_room_id: 15, scheduled_at: when,
    status: 'done', note: 'จากคำร้องนัดดูห้อง #7' }];
  const doc = (id, formKind, actor, status = 'draft') => ({ id, lead_id: 21, self_owner_room_id: 15,
    created_by_user_id: actor, status, template: { form_kind: formKind }, created_at: created });
  const tables = new Map([
    [E('lead').LeadEntity, [lead]],
    [E('self-owner-room').SelfOwnerRoomEntity, [{ id: 15 }]],
    [E('tenant').TenantEntity, [{ id: 30, lead_id: 21, created_by_user_id: 5 }]],
    [E('deal-offer').DealOfferEntity, [offer]],
    [E('lead-viewing').LeadViewingEntity, viewings],
    [E('lease-contract').LeaseContractEntity, [
      doc(40, 'broker_appointment', 6), doc(41, 'reservation', 1), doc(42, 'lease', 7), doc(43, 'renewal', 8),
      doc(44, 'reservation', 4, 'cancelled'), doc(39, 'lease', 2),
    ]],
    [E('viewing-request').ViewingRequestEntity, [
      request,
      { ...request, id: 9, handled_by_user_id: 2, created_at: when },
    ]],
    [E('user').UserEntity, [
      ...['Intake', 'Lead', 'Offer', 'Confirm', 'Booking', 'Draft'].map((first_name, i) => ({
        id: i + 1, first_name, last_name: 'Admin', email: 'private@example.invalid',
      })),
      { id: 7, first_name: 'private@example.invalid', last_name: '', email: 'private@example.invalid' },
    ]],
  ]);
  const service = new O.SelfOwnerDealOverviewService(fakeDb(tables));
  const overview = await service.overview(21);
  assert.equal(overview.request.id, 9, 'the latest request still supplies the requested-time panel');
  assert.deepEqual(overview.actors, {
    requestHandler: 'Intake Admin', dealCreator: 'Lead Admin', offerCreator: 'Offer Admin',
    offerConfirmationRecorder: 'Confirm Admin', bookingCreator: 'Booking Admin',
    documentCreators: { broker_appointment: 'Draft Admin', reservation: 'Intake Admin', lease: null, renewal: null },
  });
  assert.doesNotMatch(JSON.stringify(overview.actors), /@/);

  offer.confirmation_channel = 'app';
  viewings.push({ ...viewings[0], id: 62, note: 'จากคำร้องนัดดูห้อง #9' });
  const ambiguous = (await service.overview(21)).actors;
  assert.equal(ambiguous.requestHandler, null, 'conflicting linked requests do not identify the source');
  assert.equal(ambiguous.offerConfirmationRecorder, null, 'an old in-app confirmation is not an admin recording');

  viewings.length = 0;
  assert.equal((await service.overview(21)).actors.requestHandler, 'Intake Admin', 'a taken request can create a lead before any time is scheduled');
  lead.notes = 'ข้อมูลที่แก้ไขภายหลัง';
  assert.equal((await service.overview(21)).actors.requestHandler, null, 'same room and phone alone do not identify the source');
  lead.notes = 'จากคำร้องนัดดูห้อง #9 · นัดเช้า';
  assert.equal((await service.overview(21)).actors.requestHandler, null, 'a request created after the deal cannot be its source');
  lead.notes = 'จากคำร้องนัดดูห้อง #7 · นัดเช้า';
  request.contact_phone = '098';
  assert.equal((await service.overview(21)).actors.requestHandler, null, 'the original request must match the lead phone and room');
});

test('GET /admin/self-owner/leads/:id/overview: admins only', async (t) => {
  const previous = process.env.ALLOW_DEV_AUTH; process.env.ALLOW_DEV_AUTH = 'true';
  t.after(() => { if (previous === undefined) delete process.env.ALLOW_DEV_AUTH; else process.env.ALLOW_DEV_AUTH = previous; });
  const seen = [];
  class TestModule {}
  Module({
    controllers: [admin.AdminSelfOwnerLeadsController],
    providers: [
      { provide: AgentLeadsService, useValue: {} },
      { provide: O.SelfOwnerDealOverviewService, useValue: { overview: async (id) => {
        seen.push(id);
        return { ok: id, actors: { dealCreator: 'Admin Example' } };
      } } },
      { provide: AuthService, useValue: { findBySupabaseUserId: async (id) => ({ id: Number(id) }),
        loadUserWithRoles: async (id) => ({ id, roleNames: [{
          900: 'admin', 7: 'agent', 60: 'self_owner', 61: 'landlord', 62: 'tenant', 63: 'guest',
        }[id]] }) } },
    ],
  })(TestModule);
  const app = await NestFactory.create(TestModule, { logger: false }); await app.listen(0, '127.0.0.1'); t.after(() => app.close());
  const base = await app.getUrl();
  const get = (who, id = 21) => fetch(`${base}/admin/self-owner/leads/${id}/overview`, { headers: { Authorization: `Bearer dev|${who}|u@example.invalid` } });
  const ok = await get(900);
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { ok: 21, actors: { dealCreator: 'Admin Example' } });
  for (const nonAdmin of [7, 60, 61, 62, 63]) {
    const denied = await get(nonAdmin);
    assert.equal(denied.status, 403);
    assert.doesNotMatch(await denied.text(), /Admin Example|dealCreator/);
  }
  assert.equal((await get(900, 'abc')).status, 400);
  assert.deepEqual(seen, [21]);
});
