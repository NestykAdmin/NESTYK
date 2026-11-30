// Self owner rooms on the guest web (round A, Jom 30 Nov 2026): public ids "so-<id>", the same card and detail as
// agent rooms, never the owner's contacts. Project plans/2026-11-30-self-owner-public-listing.md.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
require('reflect-metadata');
require.extensions['.ts'] = (module, filename) => {
  module._compile(ts.transpileModule(require('node:fs').readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
      experimentalDecorators: true, emitDecoratorMetadata: true, esModuleInterop: true }, fileName: filename,
  }).outputText, filename);
};
const { publicRoomRef, selfOwnerPublicId } = require('../src/public-listings/public-room-ref.ts');
const so = require('../src/public-listings/public-self-owner-rooms.ts');

const NOW = new Date('2026-11-30T03:00:00.000Z');

/** A published self owner room as TypeORM loads it, every private field filled so a leak is visible. */
function soRow(overrides = {}) {
  return {
    id: 41, owner_user_id: 900, visibility: 'published',
    room_name: 'PRIVATE owner name for the room', room_number: '12/345',
    bedrooms: 1, bathrooms: 1, size_sqm: '32.50', floor: '18', building: 'B',
    available_from_date: '2026-11-01', advance_rent_months: 1, deposit_months: 2,
    latitude: '13.7368123', longitude: '100.5602456',
    nearby_places: [{ placeId: 'p3', name: 'Asok', type: 'train_station', vicinity: 'BTS Skytrain', distanceMeters: 250 }],
    custom_facilities: ['PRIVATE custom facility'],
    promo_title: '  คอนโดใกล้ BTS อโศก  ', listing_description: ' ห้องสวย ',
    contact_name: 'SECRET Owner Name', contact_phone: '0811111111', contact_line_id: 'secretline', contact_facebook: 'secretfb',
    created_at: new Date('2026-11-25T00:00:00.000Z'),
    property: { id: 5, name: 'The Line Asoke', district: 'วัฒนา', latitude: '13.7', longitude: '100.5', property_type: { code: 'condo' } },
    room_type: { bedroom_count: 1 },
    prices: [
      { price: '18000.00', contract_type: { term_months: 12 } },
      { price: '20000.00', contract_type: { term_months: 6 } },
      { price: '0.00', contract_type: { term_months: 3 } },
    ],
    medias: [
      { id: 2, media_url: 'https://cdn/x2.jpg', is_cover: false, sort_order: 1 },
      { id: 1, media_url: 'https://cdn/x1.jpg', is_cover: true, sort_order: 5 },
    ],
    facilities: [{ facility: { code: 'pet_friendly' } }, { facility: { code: 'pool' } }],
    ...overrides,
  };
}

test('publicRoomRef: agent ids stay numbers, self owner ids are "so-<id>", anything else is not a room', () => {
  assert.deepEqual(publicRoomRef('6'), { kind: 'agent', id: 6 });
  assert.deepEqual(publicRoomRef('so-6'), { kind: 'self_owner', id: 6 });
  assert.deepEqual(publicRoomRef('so-2147483647'), { kind: 'self_owner', id: 2147483647 });
  for (const bad of ['so-', 'so-0', 'SO-6', 'so-6abc', ' so-6', 'so-6 ', 'so-2147483648', '6.0', '0', '', 'so--6', 'so-06', null, undefined, 6]) {
    assert.equal(publicRoomRef(bad), null, String(bad));
  }
  assert.equal(selfOwnerPublicId(41), 'so-41');
});

test('public rule: published, available, a price, and no active tenant on the room', () => {
  const calls = [];
  const qb = new Proxy({}, { get: (_t, key) => (...args) => { calls.push([key, ...args]); return qb; } });
  so.selfOwnerPublicRooms({ createQueryBuilder: (alias) => { calls.push(['createQueryBuilder', alias]); return qb; } });
  const sql = JSON.stringify(calls);
  assert.match(sql, /createQueryBuilder","room"/);
  assert.match(sql, /room\.visibility = :published/);
  assert.match(sql, /"published":"published"/);
  assert.match(sql, /roomStatus\.code = :available/);
  assert.match(sql, /self_owner_room_prices[^"]*price > 0/);
  assert.match(sql, /NOT EXISTS \(SELECT 1 FROM room_tenancies[^"]*self_owner_room_id = room\.id[^"]*status = 'active'/);
});

test('card and detail: same shape as agent rooms, id so-<id>, cover first, prices by months', () => {
  const card = so.toPublicSelfOwnerRoomCard(soRow(), NOW);
  assert.equal(card.id, 'so-41');
  assert.equal(card.title, 'คอนโดใกล้ BTS อโศก');
  assert.equal(card.propertyType, 'condo');
  assert.equal(card.projectName, 'The Line Asoke');
  assert.equal(card.district, 'วัฒนา');
  assert.equal(card.priceFrom, 18000);
  assert.equal(card.bedrooms, 1);
  assert.equal(card.bathrooms, 1);
  assert.equal(card.areaSqm, 32.5);
  assert.equal(card.coverImageUrl, 'https://cdn/x1.jpg');
  assert.equal(card.latitude, 13.737);
  assert.equal(card.longitude, 100.56);
  assert.deepEqual(card.nearestStation, { type: 'BTS', name: 'Asok', distanceMeters: 250 });
  assert.equal(card.availableFrom, '2026-11-01');
  assert.equal(card.petFriendly, true);
  assert.equal(card.shortTermAvailable, true);
  assert.equal(card.isNew, true);
  assert.equal(so.toPublicSelfOwnerRoomCard(soRow({ promo_title: '   ' }), NOW).title, null);
  assert.equal(so.toPublicSelfOwnerRoomCard(soRow({ created_at: new Date('2026-10-01T00:00:00Z') }), NOW).isNew, false);

  const detail = so.toPublicSelfOwnerRoomDetail(soRow(), NOW);
  assert.equal(detail.id, 'so-41');
  assert.equal(detail.description, 'ห้องสวย');
  assert.deepEqual(detail.imageUrls, ['https://cdn/x1.jpg', 'https://cdn/x2.jpg']);
  assert.deepEqual(detail.amenityCodes, ['pet_friendly', 'pool']);
  assert.deepEqual(detail.priceOptions, [
    { durationMonths: 6, pricePerMonth: 20000, depositAmount: 40000 },
    { durationMonths: 12, pricePerMonth: 18000, depositAmount: 36000 },
  ]);
  assert.equal(detail.floor, 18);
  assert.equal(so.toPublicSelfOwnerRoomDetail(soRow({ floor: 'G' }), NOW).floor, null);
});

test('no private fields: contacts, room number, owner, internal name and custom facilities never reach the public', () => {
  const json = JSON.stringify([so.toPublicSelfOwnerRoomCard(soRow(), NOW), so.toPublicSelfOwnerRoomDetail(soRow(), NOW)]);
  for (const secret of ['SECRET', '0811111111', 'secretline', 'secretfb', '12/345', 'PRIVATE', '900', '13.7368123', '100.5602456']) {
    assert.ok(!json.includes(secret), secret);
  }
});

test('search rows use the agent summary aliases, so the same filters apply', () => {
  const calls = [];
  const qb = new Proxy({}, { get: (_t, key) => (...args) => {
    calls.push([key, ...args]);
    return key === 'getRawMany' ? Promise.resolve([]) : qb;
  } });
  return so.selfOwnerSearchRows({ createQueryBuilder: () => qb }).then(() => {
    const aliases = calls.filter(([key]) => key === 'select' || key === 'addSelect').map((call) => call[2]);
    for (const alias of ['id', 'created_at', 'price_from', 'bedroom_layout', 'bedroom_count', 'room_lat', 'room_lng', 'property_lat',
      'property_lng', 'nearby_places', 'available_from', 'pet_friendly', 'short_term', 'has_cover', 'property_type', 'durations',
      'project_name', 'district', 'subdistrict', 'promo_title']) assert.ok(aliases.includes(alias), alias);
  });
});

// ---- Task 2: PublicRoomsService reads both sources ----
const { NotFoundException } = require('@nestjs/common');
const { PublicRoomsService } = require('../src/public-listings/public-rooms.service.ts');

function agentRow(overrides = {}) {
  return {
    id: 6, promo_title: 'Agent room', listing_description: '', available_from_date: '2026-11-01',
    latitude: '13.7', longitude: '100.5', nearby_places: [], deposit_months: 2,
    created_at: new Date('2026-11-20T00:00:00.000Z'),
    property: { name: 'Agent Tower', district: 'วัฒนา', property_type: { code: 'condo' } },
    price_rows: [{ price: '15000', contract_type: { term_months: 12 } }],
    medias: [{ id: 1, media_type: 'image', media_url: 'https://cdn/a.jpg', is_cover: true, sort_order: 0 }],
    layout_values: [], facilities: [], ...overrides,
  };
}

/** Repository double: getRawMany gives `raw` (or the ids of `rows`), getRawOne the first, find() the rows by id. */
function repoOf(rows, { raw } = {}) {
  const calls = [];
  const qb = {};
  for (const method of ['innerJoin', 'leftJoin', 'where', 'andWhere', 'orderBy', 'addOrderBy', 'take', 'limit', 'select', 'addSelect']) {
    qb[method] = (...args) => { calls.push([method, ...args]); return qb; };
  }
  const rawRows = () => raw ?? rows.map((row) => ({ id: row.id }));
  qb.getRawMany = async () => rawRows();
  qb.getRawOne = async () => { const where = calls.filter(([m]) => m === 'andWhere').map(([, , p]) => p).find((p) => p && 'id' in p);
    return rawRows().find((row) => !where || Number(row.id) === Number(where.id)); };
  return {
    calls,
    repo: {
      createQueryBuilder: (alias) => { calls.push(['createQueryBuilder', alias]); return qb; },
      find: async (options) => { const ids = options.where.id.value.map(Number); return rows.filter((row) => ids.includes(Number(row.id))); },
    },
  };
}

const summary = (row, extra = {}) => ({
  id: row.id, created_at: row.created_at, price_from: 15000, bedroom_layout: null, bedroom_count: 1, room_lat: '13.7', room_lng: '100.5',
  property_lat: null, property_lng: null, nearby_places: [], available_from: '2026-11-01', pet_friendly: false, short_term: false,
  has_cover: true, property_type: 'condo', durations: [12], project_name: row.property.name, district: 'วัฒนา', subdistrict: null,
  promo_title: row.promo_title, ...extra,
});

test('detail so-6 reads the self owner room, never the agent table', async () => {
  const agent = repoOf([agentRow()]);
  const owner = repoOf([soRow({ id: 6 })]);
  const detail = await new PublicRoomsService(agent.repo, () => NOW, owner.repo).detail('so-6');
  assert.equal(detail.id, 'so-6');
  assert.equal(agent.calls.length, 0);
});

test('same number: agent room 6 and self owner room 6 each answer their own link', async () => {
  const service = new PublicRoomsService(repoOf([agentRow()]).repo, () => NOW, repoOf([soRow({ id: 6 })]).repo);
  assert.equal((await service.detail('6')).title, 'Agent room');
  assert.equal((await service.detail('so-6')).title, 'คอนโดใกล้ BTS อโศก');
});

test('hidden rooms: a self owner room outside the public rule, or no self owner table, is not found', async () => {
  const hidden = repoOf([soRow({ id: 6 })], { raw: [] });
  await assert.rejects(() => new PublicRoomsService(repoOf([]).repo, () => NOW, hidden.repo).detail('so-6'), NotFoundException);
  await assert.rejects(() => new PublicRoomsService(repoOf([]).repo, () => NOW).detail('so-6'), NotFoundException);
  for (const bad of ['so-0', 'SO-6', 'so-6abc']) {
    await assert.rejects(() => new PublicRoomsService(repoOf([]).repo, () => NOW, hidden.repo).detail(bad), NotFoundException, bad);
  }
  assert.match(JSON.stringify(hidden.calls), /NOT EXISTS \(SELECT 1 FROM room_tenancies/);
});

test('featured merges both sources newest first', async () => {
  const service = new PublicRoomsService(repoOf([agentRow()]).repo, () => NOW, repoOf([soRow({ id: 6 })]).repo);
  const cards = await service.featured('new', 10);
  assert.deepEqual(cards.map((card) => card.id), ['so-6', '6']);
  const agentOnly = await new PublicRoomsService(repoOf([agentRow()]).repo, () => NOW).featured('new', 10);
  assert.deepEqual(agentOnly.map((card) => card.id), ['6']);
});

test('search merges: filters apply to both, total counts both, pages do not repeat', async () => {
  const a = agentRow(), s = soRow({ id: 6 });
  const service = new PublicRoomsService(
    repoOf([a], { raw: [summary(a)] }).repo, () => NOW,
    repoOf([s], { raw: [summary(s, { price_from: 18000, bedroom_count: 1 }), summary(soRow({ id: 7 }), { price_from: 30000, bedroom_count: 3 })] }).repo,
  );
  const first = await service.search({ limit: '1', beds: '1' });
  const second = await service.search({ limit: '1', beds: '1', page: '2' });
  assert.equal(first.total, 2);
  assert.equal(second.total, 2);
  assert.deepEqual([first.items[0].id, second.items[0].id].sort(), ['6', 'so-6']);
  const keyword = await service.search({ q: 'line asoke' });
  assert.deepEqual(keyword.items.map((card) => card.id), ['so-6']);
});

test('areas count both sources', async () => {
  const service = new PublicRoomsService(
    repoOf([], { raw: [{ id: 6, district: 'วัฒนา', price_from: '15000', cover: 'https://cdn/a.jpg' }] }).repo, () => NOW,
    repoOf([], { raw: [{ id: 6, district: 'วัฒนา', price_from: '12000', cover: null }] }).repo,
  );
  const [area] = (await service.areas(6)).filter((row) => row.roomCount > 0);
  assert.equal(area.roomCount, 2);
  assert.equal(area.priceFrom, 12000);
  assert.equal(area.coverImageUrl, 'https://cdn/a.jpg');
});

// ---- Final review fixes (30 Nov 2026) ----
test('self owner rooms load each list in its own query (joining them all multiplies the rows, R1)', async () => {
  const finds = [];
  const owner = repoOf([soRow({ id: 6 })]);
  const find = owner.repo.find;
  owner.repo.find = (options) => { finds.push(options.relations); return find(options); };
  const detail = await new PublicRoomsService(repoOf([]).repo, () => NOW, owner.repo).detail('so-6');
  assert.equal(detail.id, 'so-6');
  assert.deepEqual(finds.map((relations) => [...relations].sort().join(',')).sort(), [
    'facilities,facilities.facility', 'medias', 'prices,prices.contract_type', 'property,property.property_type,room_type',
  ]);
});

test('deposit: a price keeps its own deposit months, else the room\'s', () => {
  const detail = so.toPublicSelfOwnerRoomDetail(soRow({
    prices: [{ price: '18000', deposit_months: 1, contract_type: { term_months: 12 } }, { price: '20000', contract_type: { term_months: 6 } }],
  }), NOW);
  assert.deepEqual(detail.priceOptions, [
    { durationMonths: 6, pricePerMonth: 20000, depositAmount: 40000 },
    { durationMonths: 12, pricePerMonth: 18000, depositAmount: 18000 },
  ]);
});

test('a failing self owner query leaves the agent rooms as they were', async () => {
  const broken = { createQueryBuilder: () => new Proxy({}, { get: (_t, key) => (key === 'getRawMany' || key === 'getRawOne')
    ? () => Promise.reject(new Error('relation does not exist')) : () => broken.qb }) };
  broken.qb = broken.createQueryBuilder();
  const a = agentRow();
  const service = new PublicRoomsService(repoOf([a], { raw: [summary(a)] }).repo, () => NOW, broken);
  assert.deepEqual((await service.search({})).items.map((card) => card.id), ['6']);
  const featured = new PublicRoomsService(repoOf([a]).repo, () => NOW, broken);
  assert.deepEqual((await featured.featured('new', 10)).map((card) => card.id), ['6']);
  const areas = new PublicRoomsService(repoOf([], { raw: [{ id: 6, district: 'วัฒนา', price_from: '15000', cover: null }] }).repo, () => NOW, broken);
  assert.equal((await areas.areas(6)).filter((row) => row.roomCount > 0)[0].roomCount, 1);
});

// ---- Round B Task 2: ref helpers for saved rooms and viewing requests ----
test('publicRefsAmong keeps public refs of both kinds in order and drops the rest', async () => {
  const service = new PublicRoomsService(repoOf([agentRow()]).repo, () => NOW, repoOf([soRow({ id: 6 })]).repo);
  assert.deepEqual(await service.publicRefsAmong(['so-6', '6', 'so-9', '9', 'x', 'so-0', 'so-6']), ['so-6', '6', 'so-6']);
  assert.deepEqual(await service.publicRefsAmong([]), []);
  assert.deepEqual(await new PublicRoomsService(repoOf([agentRow()]).repo, () => NOW).publicRefsAmong(['so-6', '6']), ['6']);
});

test('cardsForRefs gives the cards in the given order', async () => {
  const service = new PublicRoomsService(repoOf([agentRow()]).repo, () => NOW, repoOf([soRow({ id: 6 })]).repo);
  assert.deepEqual((await service.cardsForRefs(['6', 'so-6'])).map((card) => card.id), ['6', 'so-6']);
  assert.deepEqual((await service.cardsForRefs(['so-6', '6', 'bad'])).map((card) => card.id), ['so-6', '6']);
});
