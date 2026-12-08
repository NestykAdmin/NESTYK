// C2.2 (Project plans/2026-11-30-self-owner-admin-deals-c2.md): NESTYK (any admin) works a deal on a self owner room
// through the agent services: lead, viewing, offer, the self owner's confirmation, booking. Agents never reach it.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require('reflect-metadata');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, experimentalDecorators: true,
    emitDecoratorMetadata: true, esModuleInterop: true }, fileName: filename }).outputText, filename);
const { nestykActor } = require('../src/agent/deal-scope.ts');
const room = require('../src/agent/deal-room.ts');
const { AgentLeadsService } = require('../src/agent/leads/agent-leads.service.ts');
const { LeadViewingsService } = require('../src/agent/leads/lead-viewings.service.ts');
const { DealOffersService } = require('../src/agent/contracts/deal-offers.service.ts');
const { AgentTenantsService } = require('../src/agent/tenants/agent-tenants.service.ts');
const { LeadEntity } = require('../src/entities/lead.entity.ts');
const { LeadLocationEntity } = require('../src/entities/lead-location.entity.ts');
const { LeadViewingEntity } = require('../src/entities/lead-viewing.entity.ts');
const { DealOfferEntity, DealOfferRevisionEntity } = require('../src/entities/deal-offer.entity.ts');
const { LeaseContractEntity } = require('../src/entities/lease-contract.entity.ts');
const { RentRoomEntity } = require('../src/entities/rent-room.entity.ts');
const { SelfOwnerRoomEntity } = require('../src/entities/self-owner-room.entity.ts');
const { TenantEntity } = require('../src/entities/tenant.entity.ts');
const { UserEntity } = require('../src/entities/user.entity.ts');
const { ViewingRequestEntity } = require('../src/entities/viewing-request.entity.ts');

const ADMIN = 900, OTHER_ADMIN = 901, AGENT = 7, SELF_OWNER = 60;
const terms = {
  monthlyRent: '15,000', termMonths: 12, startDate: '2026-12-01', depositAmount: 30000, contractDate: '2026-11-30',
  rentDueDay: 1, graceDay: 5, lateFeePerDay: '200', renewalNoticeDays: null, coBroke: false, coBrokeAgentName: null,
};

/** Rows by entity; where clauses with In / IsNull / Not / MoreThan and arrays (OR), as TypeORM reads them. */
function memoryDb() {
  const tables = new Map([
    [SelfOwnerRoomEntity, [
      { id: 40, owner_user_id: SELF_OWNER, room_name: 'Sky Loft', room_number: '7A', properties_id: 1, property: { name: 'Sky Place' } },
      { id: 41, owner_user_id: 61, room_name: 'Other room', room_number: '1', properties_id: 1, property: null },
    ]],
    [RentRoomEntity, [{ id: 40, created_by_user_id: AGENT, owner_id: 50, room_id: '4001', property: { name: 'Agent tower' } },
      // A rent room whose creator id is also an admin's: NESTYK still never reads agent rooms.
      { id: 42, created_by_user_id: ADMIN, owner_id: 50, room_id: '1', property: null }]],
    [LeadEntity, [{ id: 1, name: 'Agent lead', created_by_user_id: AGENT, status: 'viewing', rent_room_id: null, self_owner_room_id: null, booking_released_at: null, tenant_id: null }]],
    [UserEntity, [{ id: ADMIN, first_name: 'Admin', last_name: 'One' }, { id: OTHER_ADMIN, first_name: 'Admin', last_name: 'Two' }, { id: SELF_OWNER, first_name: 'Self', last_name: 'Owner', identity_number: null }]],
  ]);
  const rows = (entity) => { if (!tables.has(entity)) tables.set(entity, []); return tables.get(entity); };
  const matches = (row, where = {}) => Array.isArray(where) ? where.some((w) => matches(row, w)) : Object.entries(where).every(([key, value]) => {
    if (value && typeof value === 'object' && '_type' in value) {
      if (value._type === 'in') return value._value.includes(row[key]);
      if (value._type === 'isNull') return row[key] == null;
      if (value._type === 'not') return value._value?._type === 'isNull' ? row[key] != null
        : value._value?._type === 'in' ? !value._value._value.includes(row[key]) : row[key] !== value._value;
      if (value._type === 'moreThan') return row[key] > value._value;
      assert.fail(`unsupported ${value._type}`);
    }
    return row[key] === value;
  });
  let nextId = 100;
  const locks = [];
  const copy = (row) => (row ? structuredClone(row) : null);
  const repo = (entity) => ({
    manager,
    findOne: async ({ where, lock }) => { if (lock) locks.push(entity.name); return copy(rows(entity).find((r) => matches(r, where))); },
    findOneBy: async (where) => copy(rows(entity).find((r) => matches(r, where))),
    findOneByOrFail: async (where) => copy(rows(entity).find((r) => matches(r, where))) ?? assert.fail(`missing ${entity.name}`),
    find: async ({ where } = {}) => rows(entity).filter((r) => matches(r, where)).map(copy),
    create: (value) => ({ ...value }),
    save: async (value) => manager.save(entity, value),
    insert: async (values) => { for (const v of [].concat(values)) rows(entity).push({ id: nextId++, ...v }); },
    update: async (where, patch) => manager.update(entity, where, patch),
    delete: async (where) => { const t = rows(entity); for (const r of t.filter((x) => matches(x, where))) t.splice(t.indexOf(r), 1); },
    // Only the lead's "next viewing" read uses a query builder here; none are upcoming in these tests.
    createQueryBuilder: () => { const qb = new Proxy({}, { get: (_t, key) => (key === 'getMany' || key === 'getRawMany' ? async () => [] : () => qb) }); return qb; },
  });
  const manager = {
    getRepository: repo,
    findOne: (entity, options) => repo(entity).findOne(options),
    findOneBy: (entity, where) => repo(entity).findOneBy(where),
    findOneByOrFail: (entity, where) => repo(entity).findOneByOrFail(where),
    find: async (entity, options) => repo(entity).find(options),
    create: (_entity, value) => ({ ...value }),
    save: async (entity, value) => {
      const t = rows(entity);
      const existing = value.id != null ? t.find((r) => r.id === value.id) : null;
      if (existing) { Object.assign(existing, value); return copy(existing); }
      const row = { created_at: new Date('2026-11-30T03:00:00Z'), updated_at: new Date('2026-11-30T03:00:00Z'), ...value, id: nextId++ };
      t.push(row); return copy(row);
    },
    update: async (entity, where, patch) => { for (const r of rows(entity).filter((x) => matches(x, where))) Object.assign(r, patch); return { affected: 1 }; },
  };
  manager.transaction = (fn) => fn(manager);
  const db = { manager, getRepository: repo, transaction: (fn) => fn(manager) };
  return { db, rows, locks };
}

test('deal-room: refs, columns and where clauses for either room', () => {
  assert.deepEqual(room.dealRoomRef({ rent_room_id: 3, self_owner_room_id: null }), { kind: 'agent', id: 3 });
  assert.deepEqual(room.dealRoomRef({ rent_room_id: null, self_owner_room_id: 40 }), { kind: 'self_owner', id: 40 });
  assert.equal(room.dealRoomRef({ rent_room_id: null }), null);
  assert.throws(() => room.requireDealRoomRef({ rent_room_id: null, self_owner_room_id: null }), (e) => e.getStatus() === 500);
  assert.deepEqual(room.roomColumns({ kind: 'self_owner', id: 40 }), { rent_room_id: null, self_owner_room_id: 40 });
  assert.deepEqual(room.roomWhere({ kind: 'agent', id: 3 }), { rent_room_id: 3 });
  assert.deepEqual(room.roomColumnSql({ kind: 'self_owner', id: 40 }, 'c'), { sql: 'c.self_owner_room_id = :roomId', params: { roomId: 40 } });
  assert.deepEqual(room.actorRoomRef(nestykActor(ADMIN), 40), { kind: 'self_owner', id: 40 });
  assert.deepEqual(room.actorRoomRef(AGENT, 40), { kind: 'agent', id: 40 });
  assert.equal(room.sameDealRoom({ kind: 'agent', id: 40 }, { kind: 'self_owner', id: 40 }), false, 'same id, other table');
  assert.deepEqual(room.dealCreatorWhere({ created_by_user_id: 7, self_owner_room_id: null }), { created_by_user_id: 7 });
  assert.deepEqual(room.dealCreatorWhere({ created_by_user_id: ADMIN, self_owner_room_id: 40 }), {});
  assert.throws(() => room.assertLeadRoom({ rent_room_id: null, self_owner_room_id: 40 }, { kind: 'self_owner', id: 41 }),
    (e) => e.getStatus() === 400 && e.getResponse().code === 'LEAD_ROOM_MISMATCH');
});

test('findDealRoom: an agent reads its own rent room only; NESTYK reads any self owner room only', async () => {
  const { db } = memoryDb();
  assert.equal((await room.findDealRoom(db.manager, AGENT, { kind: 'agent', id: 40 })).id, 40);
  assert.equal(await room.findDealRoom(db.manager, 8, { kind: 'agent', id: 40 }), null, 'another agent');
  assert.equal(await room.findDealRoom(db.manager, AGENT, { kind: 'self_owner', id: 40 }), null);
  assert.equal(await room.findDealRoom(db.manager, nestykActor(ADMIN), { kind: 'agent', id: 40 }), null);
  assert.equal(await room.findDealRoom(db.manager, nestykActor(ADMIN), { kind: 'agent', id: 42 }), null);
  const so = await room.findDealRoom(db.manager, nestykActor(OTHER_ADMIN), { kind: 'self_owner', id: 40 });
  assert.deepEqual([so.kind, so.owner_id, so.room_id, so.listing_title, so.property_owner_id, so.rentRoom], ['self_owner', SELF_OWNER, '7A', 'Sky Loft', null, null]);
});

test('NESTYK works the deal on a self owner room: lead, viewing, offer, the self owner confirms, booking', async () => {
  const { db, rows, locks } = memoryDb();
  const admin = nestykActor(ADMIN), other = nestykActor(OTHER_ADMIN);
  // Lead: opened for one self owner room; an agent's selfOwnerRoomId is ignored.
  const catalog = { findOne: async () => ({ id: 1 }) };
  const leads = new AgentLeadsService(db.getRepository(LeadEntity), catalog, catalog, catalog);
  await assert.rejects(() => leads.create(admin, { name: 'Tenant', phone: '0812345678' }), (e) => e.getStatus() === 400);
  await assert.rejects(() => leads.create(admin, { name: 'Tenant', phone: '0812345678', selfOwnerRoomId: 99 }), (e) => e.getStatus() === 404);
  const lead = await leads.create(admin, { name: 'Tenant', phone: '0812345678', selfOwnerRoomId: 40 });
  assert.equal(lead.selfOwnerRoomId, 40);
  const leadRow = rows(LeadEntity).find((r) => r.id === lead.id);
  assert.deepEqual([leadRow.created_by_user_id, leadRow.rent_room_id, leadRow.self_owner_room_id], [ADMIN, null, 40]);
  const agentLead = await leads.create(AGENT, { name: 'Agent tenant', phone: '0812345679', selfOwnerRoomId: 40 });
  assert.equal(rows(LeadEntity).find((r) => r.id === agentLead.id).self_owner_room_id, null, 'agents cannot open NESTYK leads');

  // Viewing: on the lead's room only; any admin sees it.
  const viewings = new LeadViewingsService(db.getRepository(LeadEntity), db.getRepository(LeadViewingEntity));
  const at = new Date(Date.now() + 86400000).toISOString();
  await assert.rejects(() => viewings.create(admin, lead.id, { rentRoomId: 41, scheduledAt: at }), (e) => e.getResponse().code === 'LEAD_ROOM_MISMATCH');
  await assert.rejects(() => viewings.create(AGENT, lead.id, { rentRoomId: 40, scheduledAt: at }), (e) => e.getStatus() === 404, 'agent never reaches it');
  const viewingId = (await db.getRepository(LeadViewingEntity).find({})).length;
  assert.equal(viewingId, 0);
  viewings.view = async () => null;
  await viewings.create(admin, lead.id, { rentRoomId: 40, scheduledAt: at });
  const viewing = rows(LeadViewingEntity)[0];
  assert.deepEqual([viewing.rent_room_id, viewing.self_owner_room_id, viewing.created_by_user_id], [null, 40, ADMIN]);

  // Offer: another admin makes it; lead then room locked; the self owner always has the app.
  const offers = new DealOffersService(db);
  await assert.rejects(() => offers.create(other, { ...terms, leadId: lead.id, rentRoomId: 41 }), (e) => e.getResponse().code === 'LEAD_ROOM_MISMATCH');
  await assert.rejects(() => offers.create(AGENT, { ...terms, leadId: lead.id, rentRoomId: 40 }), (e) => e.getStatus() === 404);
  await assert.rejects(() => offers.create(other, { ...terms, leadId: 1, rentRoomId: 40 }), (e) => e.getStatus() === 404, 'an agent lead');
  locks.length = 0;
  const offer = await offers.create(other, { ...terms, leadId: lead.id, rentRoomId: 40 });
  assert.deepEqual(locks, ['LeadEntity', 'SelfOwnerRoomEntity']);
  assert.deepEqual([offer.rentRoomId, offer.roomKind, offer.roomLabel, offer.landlordInApp], [40, 'self_owner', 'Sky Place · ห้อง 7A', false],
    'Jom with QA, 4 Dec 2026: the self owner does not confirm in the app');
  const offerRow = rows(DealOfferEntity)[0];
  assert.deepEqual([offerRow.rent_room_id, offerRow.self_owner_room_id, offerRow.created_by_user_id], [null, 40, OTHER_ADMIN]);
  assert.deepEqual((await offers.listForLead(admin, lead.id)).map((o) => o.id), [offer.id], 'any admin lists it');
  await assert.rejects(() => offers.listForLead(AGENT, lead.id), (e) => e.getStatus() === 404);

  // Jom with QA, 4 Dec 2026: the self owner only views and signs. The offer is not sent to it or listed to it, and it
  // cannot confirm it under any role; NESTYK confirms with the owner and records that.
  await assert.rejects(() => offers.send(admin, offer.id, { revision: 1 }), (e) => e.getStatus() === 400 && e.getResponse().code === 'OFFER_NO_LANDLORD_APP');
  const landlordOnly = { agentRooms: true, selfOwnerRooms: false }, selfOwnerOnly = { agentRooms: false, selfOwnerRooms: true };
  for (const scope of [landlordOnly, selfOwnerOnly, { agentRooms: true, selfOwnerRooms: true }]) {
    assert.deepEqual(await offers.listForLandlord(SELF_OWNER, scope), [], JSON.stringify(scope));
    await assert.rejects(() => offers.confirmAsLandlord(SELF_OWNER, offer.id, { revision: 1 }, scope), (e) => e.getStatus() === 404, JSON.stringify(scope));
  }
  const recorded = await offers.recordConfirmation(admin, offer.id, { revision: 1, method: 'phone', note: 'เจ้าของยืนยันทางโทรศัพท์' });
  assert.deepEqual([recorded.status, recorded.confirmationChannel], ['confirmed', 'agent_recorded']);

  // Booking: the tenant is made by whichever admin; the lead keeps its room and is booked.
  const tenants = new AgentTenantsService(db, {});
  tenants.view = async (_actor, id) => rows(TenantEntity).find((t) => t.id === id);
  const booking = { leadId: lead.id, name: 'ผู้เช่าทดสอบ', phone: '0812345678', email: '', note: '', identityNumber: '', nationality: '' };
  await assert.rejects(() => tenants.create(admin, { ...booking, rentRoomId: 41 }), (e) => e.getResponse().code === 'LEAD_ROOM_MISMATCH');
  await assert.rejects(() => tenants.create(AGENT, { ...booking, rentRoomId: 40 }), (e) => e.getStatus() === 404);
  const tenant = await tenants.create(admin, { ...booking, rentRoomId: 40 });
  assert.equal(tenant.created_by_user_id, ADMIN);
  const booked = rows(LeadEntity).find((r) => r.id === lead.id);
  assert.deepEqual([booked.status, booked.tenant_id, booked.rent_room_id, booked.self_owner_room_id], ['booked', tenant.id, null, 40]);
  // A second NESTYK lead cannot book the same room.
  const second = await leads.create(other, { name: 'Second', phone: '0812345670', selfOwnerRoomId: 40 });
  await assert.rejects(() => offers.create(other, { ...terms, leadId: second.id, rentRoomId: 40 }), (e) => e.getResponse().code === 'ROOM_ALREADY_BOOKED');
});

test('the agent flow keeps its rooms: a source scan finds no rent room lookup left outside deal-room.ts', () => {
  const read = (rel) => fs.readFileSync(require('node:path').join(__dirname, '..', 'src', rel), 'utf8');
  for (const file of ['agent/contracts/agent-contracts.service.ts', 'agent/contracts/deal-offers.service.ts', 'agent/contracts/contract-closure.ts',
    'agent/contracts/deal-cancellation.ts', 'agent/contracts/reservation-fulfilment.ts', 'agent/leads/lead-viewings.service.ts', 'agent/tenants/agent-tenants.service.ts']) {
    const s = read(file);
    assert.doesNotMatch(s, /requireRentRoomId\(/, `${file}: rooms come from deal-room.ts`);
    assert.doesNotMatch(s, /findOne\(RentRoomEntity, \{\s*where: \{ id: [^}]*created_by_user_id/, `${file}: the actor's room comes from findDealRoom`);
    assert.doesNotMatch(s, /^\s+rent_room_id: room\.id,$/m, `${file}: written through roomColumns`);
  }
  // An edit keeps the draft's creator, so its files stay in that folder whichever admin edits.
  assert.match(read('agent/contracts/agent-contracts.service.ts'), /created_by_user_id: existing\?\.created_by_user_id \?\? userIdOf\(agentId\)/);
});

test('C2.3: an admin opens the lead from a viewing request the admins took, once per room and phone', async () => {
  const { db, rows } = memoryDb();
  const request = { id: 12, self_owner_room_id: 40, rent_room_id: null, contact_name: 'Guest Viewer', contact_phone: '0811111111',
    contact_email: 'guest@example.invalid', message: 'evening please', status: 'admin_handling', handled_by: 'admin' };
  rows(ViewingRequestEntity).push(request,
    { ...request, id: 13, status: 'new', handled_by: null },
    { ...request, id: 14, self_owner_room_id: null, rent_room_id: 40 });
  const catalog = { findOne: async () => ({ id: 1 }) };
  const leads = new AgentLeadsService(db.getRepository(LeadEntity), catalog, catalog, catalog);
  await assert.rejects(() => leads.createFromViewingRequest(AGENT, 12), (e) => e.getStatus() === 404, 'agents cannot');
  await assert.rejects(() => leads.createFromViewingRequest(nestykActor(ADMIN), 13), (e) => e.getResponse().code === 'VIEWING_REQUEST_NOT_TAKEN');
  await assert.rejects(() => leads.createFromViewingRequest(nestykActor(ADMIN), 14), (e) => e.getStatus() === 404, 'an agent room request');
  await assert.rejects(() => leads.createFromViewingRequest(nestykActor(ADMIN), 99), (e) => e.getStatus() === 404);
  const lead = await leads.createFromViewingRequest(nestykActor(ADMIN), 12);
  assert.deepEqual([lead.name, lead.phone, lead.email, lead.selfOwnerRoomId, lead.notes],
    ['Guest Viewer', '0811111111', 'guest@example.invalid', 40, 'จากคำร้องนัดดูห้อง #12 · evening please']);
  const again = await leads.createFromViewingRequest(nestykActor(OTHER_ADMIN), 12);
  assert.equal(again.id, lead.id, 'the open lead is reused');
  assert.equal(rows(LeadEntity).filter((r) => r.self_owner_room_id === 40).length, 1);
});

// ---- Final review fixes (C2, 30 Nov 2026) ----
const { AgentContractsService } = require('../src/agent/contracts/agent-contracts.service.ts');
const { AgentInvoiceEntity } = require('../src/entities/agent-invoice.entity.ts');
const { cancellationOf } = require('../src/agent/contracts/deal-cancellation.ts');

test('review #1: a cancellation is found by NESTYK whichever admin made it, and an agent never finds a self owner one', async () => {
  const asked = [];
  const qb = new Proxy({}, { get: (_t, key) => (...args) => { if (key === 'where') asked.push(args); return key === 'getOne' ? Promise.resolve(null) : qb; } });
  const manager = { getRepository: () => ({ createQueryBuilder: () => qb }) };
  await cancellationOf(manager, nestykActor(OTHER_ADMIN), 5);
  assert.match(asked[0][0], /dc\.self_owner_room_id IS NOT NULL/);
  assert.doesNotMatch(asked[0][0], /agent_user_id/);
  await cancellationOf(manager, AGENT, 5);
  assert.match(asked[1][0], /dc\.agent_user_id = :agentId AND dc\.self_owner_room_id IS NULL/);
  assert.equal(asked[1][1].agentId, AGENT);
});

test('review #1: a second admin issues the receipt and returns the deposit slip of an invoice another admin made', async () => {
  const { db, rows } = memoryDb();
  rows(LeaseContractEntity).push(
    { id: 50, created_by_user_id: ADMIN, rent_room_id: null, self_owner_room_id: 40, status: 'awaiting_deposit', data: {} },
    { id: 51, created_by_user_id: AGENT, rent_room_id: 40, self_owner_room_id: null, status: 'active', data: {} });
  rows(AgentInvoiceEntity).push(
    { id: 70, created_by_user_id: ADMIN, lease_contract_id: 50, tenant_bill_id: null, invoice_kind: 'deposit', document_no: 'INV-1', data: {}, receipt_data: null, receipt_document_no: null, payment_slip_path: '900/50/slip.png' },
    { id: 71, created_by_user_id: AGENT, lease_contract_id: 51, tenant_bill_id: null, invoice_kind: 'deposit', document_no: 'INV-2', data: {}, receipt_data: null, receipt_document_no: null });
  const service = new AgentContractsService(db);
  const defaults = await service.receiptDefaults(nestykActor(OTHER_ADMIN), 70);
  assert.ok(defaults.documentNo, 'the receipt defaults open for the other admin');
  await assert.rejects(() => service.receiptDefaults(nestykActor(OTHER_ADMIN), 71), (e) => e.getStatus() === 404, 'never an agent\'s invoice');
  const src = fs.readFileSync(require('node:path').join(__dirname, '..', 'src/agent/contracts/agent-contracts.service.ts'), 'utf8');
  assert.match(src, /where: \{ lease_contract_id: lease\.id, invoice_kind: "deposit", \.\.\.creatorOf\(agentId\) \}/, 'deposit slip return');
  const billing = fs.readFileSync(require('node:path').join(__dirname, '..', 'src/billing/tenant-billing.service.ts'), 'utf8');
  assert.equal((billing.match(/invoice_kind: "late_fee", \.\.\.creatorOf\(agentId\)/g) ?? []).length, 2, 'late fee return and document');
});

test('review #2: a self owner booking letter has no commission confirmation (plan default 1: NESTYK bills none in C2)', () => {
  const service = new AgentContractsService({});
  const letter = { reservationLetter: { issueDate: '2026-11-30', monthlyRent: '15000', termMonths: '12', commissionFee: '', commissionMonths: '' } };
  const base = { template: { form_kind: 'reservation' }, status: 'draft', created_at: new Date('2026-11-30T03:00:00Z'), monthly_rent: '15000', data: letter };
  assert.equal(service['reservationTerms']({ ...base, self_owner_room_id: 40, rent_room_id: null }, () => null).commission, null);
  const src = fs.readFileSync(require('node:path').join(__dirname, '..', 'src/agent/contracts/agent-contracts.service.ts'), 'utf8');
  assert.match(src, /const commission = letter && c\.self_owner_room_id == null\s*\n?\s*\? reservationCommissionInput/);
  assert.match(src, /if \(letter && !commission && c\.self_owner_room_id == null\)/);
});

test('review #3: "สร้างดีล" reuses only an open lead, never a booked one, and locks the request first', async () => {
  const { db, rows, locks } = memoryDb();
  const request = { id: 12, self_owner_room_id: 40, rent_room_id: null, contact_name: 'Back Again', contact_phone: '0811111111',
    contact_email: null, message: null, status: 'admin_handling', handled_by: 'admin' };
  rows(ViewingRequestEntity).push(request);
  rows(LeadEntity).push({ id: 60, name: 'Back Again', phone: '0811111111', created_by_user_id: ADMIN, status: 'booked',
    rent_room_id: null, self_owner_room_id: 40, booking_released_at: new Date('2026-10-01'), tenant_id: 5 });
  const catalog = { findOne: async () => ({ id: 1 }) };
  const leads = new AgentLeadsService(db.getRepository(LeadEntity), catalog, catalog, catalog);
  locks.length = 0;
  const lead = await leads.createFromViewingRequest(nestykActor(ADMIN), 12);
  assert.notEqual(lead.id, 60, 'the finished deal stays closed; a new lead is made');
  assert.equal(lead.status, 'new');
  assert.equal(locks[0], 'ViewingRequestEntity', 'the request is locked before the lookup, so two clicks make one lead');
  assert.equal((await leads.createFromViewingRequest(nestykActor(OTHER_ADMIN), 12)).id, lead.id);
});

test('creating a deal carries over its scheduled viewing once, inside the request transaction', async () => {
  const { db, rows } = memoryDb();
  const scheduledAt = new Date(Date.now() + 60 * 60 * 1000);
  rows(ViewingRequestEntity).push({
    id: 12, self_owner_room_id: 40, contact_name: 'Guest Viewer', contact_phone: '0811111111',
    handled_by: 'admin', status: 'scheduled', scheduled_at: scheduledAt,
  });
  let transactions = 0;
  const transaction = db.manager.transaction;
  db.manager.transaction = (fn) => {
    transactions++;
    return transaction(fn);
  };
  const catalog = { findOne: async () => ({ id: 1 }) };
  const leads = new AgentLeadsService(db.getRepository(LeadEntity), catalog, catalog, catalog);
  const lead = await leads.createFromViewingRequest(nestykActor(ADMIN), 12);
  const copied = rows(LeadViewingEntity);
  assert.equal(copied.length, 1);
  const { id, ...viewing } = copied[0];
  assert.deepEqual(viewing, {
    lead_id: lead.id, rent_room_id: null, self_owner_room_id: 40, created_by_user_id: ADMIN,
    scheduled_at: scheduledAt, status: 'scheduled', note: 'จากคำร้องนัดดูห้อง #12',
  });
  assert.equal(transactions, 1, 'the lead and viewing share the transaction holding the request lock');
  assert.equal((await leads.createFromViewingRequest(nestykActor(OTHER_ADMIN), 12)).id, lead.id);
  assert.deepEqual(copied.map((row) => row.id), [id]);
});

// Review R3 #3 (Mos 4 Dec 2026): a time that has passed is not a viewing done; it stays scheduled until the request is viewed.
test('creating a deal carries over completed and elapsed viewings, and skips requests without a viewing time', async () => {
  const { db, rows } = memoryDb();
  const past = new Date(Date.now() - 60 * 60 * 1000);
  const request = { self_owner_room_id: 40, contact_name: 'Guest Viewer', handled_by: 'admin' };
  rows(ViewingRequestEntity).push(
    { ...request, id: 12, contact_phone: '0811111111', status: 'viewed', scheduled_at: past },
    { ...request, id: 13, contact_phone: '0822222222', status: 'scheduled', scheduled_at: past },
    { ...request, id: 14, contact_phone: '0833333333', status: 'admin_handling', scheduled_at: null },
  );
  const catalog = { findOne: async () => ({ id: 1 }) };
  const leads = new AgentLeadsService(db.getRepository(LeadEntity), catalog, catalog, catalog);
  const actor = nestykActor(ADMIN);
  const viewed = await leads.createFromViewingRequest(actor, 12);
  const elapsed = await leads.createFromViewingRequest(actor, 13);
  await leads.createFromViewingRequest(actor, 14);
  assert.deepEqual(
    rows(LeadViewingEntity).map((row) => [row.lead_id, row.status, row.scheduled_at]),
    [[viewed.id, 'done', past], [elapsed.id, 'scheduled', past]],
  );
});
