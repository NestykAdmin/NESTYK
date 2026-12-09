const { test } = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
require('reflect-metadata');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(require('node:fs').readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, experimentalDecorators: true, emitDecoratorMetadata: true, esModuleInterop: true }, fileName: filename }).outputText, filename);
const { AgentRoomsService } = require('../src/agent/rooms/agent-rooms.service.ts');
const body = {
  visibility: 'private', contactId: 3, listingTitle: 'Updated title', roomTypeId: 1, listingSourceCode: 'owner',
  property: { name: 'Same property', propertyTypeId: 1, address: 'A', district: 'D', province: 'P' },
  prices: [{ contractTypeId: 1, price: 18000 }], layout: [{ code: 'bedroom', value: '1' }, { code: 'bathroom', value: '1' }],
  medias: Array.from({ length: 5 }, (_, i) => ({ mediaUrl: `https://legacy.example/${i}.jpg`, category: 'room', isCover: i === 1 })),
};
function setup(found = true, { scoutProperties = [5], selfOwnerProperties = [], usedElsewhere = [], visibility = 'private' } = {}) {
  const saved = [], removed = [], checkedPhotos = [];
  const manager = {
    findOne: async (entity, options) => {
      switch (entity.name) {
        case 'RentRoomEntity':
          // QA addendum 3: is the building one of this agent's scout rooms / still used by another room?
          if ('properties_id' in options.where) {
            const id = options.where.properties_id;
            if ('created_by_user_id' in options.where) {
              assert.deepEqual(options.where, { properties_id: id, created_by_user_id: 7, is_scout_room: true });
              return scoutProperties.includes(id) ? { id: 1 } : null;
            }
            return usedElsewhere.includes(id) ? { id: 2 } : null;
          }
          assert.deepEqual(options.where, { id: 9, created_by_user_id: 7, is_scout_room: true });
          assert.equal(options.lock.mode, 'pessimistic_write');
          return found ? { id: 9, visibility, properties_id: 5, room_status_id: 2, view_count: 42, listing_description: 'Keep description', available_from_date: '2026-12-01', custom_facilities: ['Keep'], nearby_other: 'Keep nearby', nearby_places: [] } : null;
        case 'SelfOwnerRoomEntity': return selfOwnerProperties.includes(options.where.properties_id) ? { id: 3 } : null;
        case 'ContactEntity': return { id: 3 };
        case 'PropertyEntity': return { id: 5, name: 'Same property', property_type_id: 1, address: 'A', district: 'D', province: 'P', subdistrict: '-', postal_code: '-', latitude: null, longitude: null };
        case 'MasterPropertyTypeEntity': return { id: 1 };
        case 'MasterRoomTypeEntity': return { id: 1 };
        case 'MasterListingSourceEntity': return { id: 1, code: 'owner' };
        case 'MasterRoomStatusEntity': return { id: 1 };
        case 'MasterFacilityEntity': return options.where.code === 'air_conditioner' ? { id: 11, group_id: 2 } : null;
        case 'MasterLayoutEntity': return { id: options.where.code === 'bedroom' ? 1 : 2 };
        case 'RentRoomContactEntity': return { id: 6 };
        default: throw new Error(entity.name);
      }
    },
    find: async (entity) => entity.name === 'RoomMediaEntity' ? body.medias.map((m) => ({ media_url: m.mediaUrl })) : [{ id: 1, code: 'monthly_12' }],
    create: (entity, data) => Object.assign(new entity(), data),
    save: async (row) => { if (row.constructor.name === 'PropertyEntity') row.id = 6; saved.push(row); return row; },
    delete: async (entity, where) => { removed.push([entity.name, where]); },
    update: async () => {},
  };
  const service = new AgentRoomsService({ validateRoomPhotos: async (_, medias) => checkedPhotos.push(...medias) }, { transaction: async (fn) => fn(manager) });
  return { service, saved, removed, checkedPhotos };
}
test('editing saves the same room and preserves status, stats, description and unchanged property', async () => {
  const { service, saved, removed, checkedPhotos } = setup();
  const response = await service.createScoutRoom({ id: 7 }, body, 'http://localhost:4000', 9);
  assert.equal(response.id, 9);
  assert.equal(response.propertyId, 5);
  const room = saved.find((row) => row.constructor.name === 'RentRoomEntity');
  assert.equal(room.room_status_id, 2); assert.equal(room.view_count, 42);
  assert.equal(room.listing_description, 'Keep description'); assert.equal(room.available_from_date, '2026-12-01');
  assert.equal(room.listing_title, 'Updated title'); assert.equal(room.prices[0].price, 18000);
  assert.equal(saved.filter((row) => row.constructor.name === 'RoomMediaEntity').length, 5);
  assert.equal(saved.filter((row) => row.constructor.name === 'RoomMediaEntity' && row.is_cover).length, 1);
  assert.equal(saved.filter((row) => row.constructor.name === 'PropertyEntity').length, 0);
  assert.equal(checkedPhotos.length, 0); // Existing URLs may be retained; new URLs still go through ownership validation.
  assert.ok(removed.every(([, where]) => Object.values(where)[0] === 9));
});
test('editing a missing/foreign room never writes', async () => {
  const { service, saved } = setup(false);
  await assert.rejects(service.createScoutRoom({ id: 7 }, body, 'http://localhost:4000', 9), (error) => error.status === 404);
  assert.equal(saved.length, 0);
});

test('lease conditions are persisted independently in price metadata', async () => {
  const { service, saved } = setup();
  await service.createScoutRoom({ id: 7 }, { ...body, prices: [
    { contractTypeId: 1, price: 18000, advanceRentMonths: 0, depositMonths: 3 },
  ] }, 'http://localhost:4000', 9);
  const room = saved.find((row) => row.constructor.name === 'RentRoomEntity');
  assert.equal(room.prices[0].advanceRentMonths, 0);
  assert.equal(room.prices[0].depositMonths, 3);
});

test('invalid lease-specific months are rejected before writes', async () => {
  for (const value of [-1, 1.5, 13, '2']) {
    const { service, saved } = setup();
    await assert.rejects(service.createScoutRoom({ id: 7 }, { ...body, prices: [
      { contractTypeId: 1, price: 18000, advanceRentMonths: value },
    ] }, 'http://localhost:4000', 9), /integer between 0 and 12/);
    assert.equal(saved.length, 0);
  }
});

test('editing replaces optional details, facilities and documents, including explicit removal', async () => {
  const { service, saved, removed } = setup();
  await service.createScoutRoom({ id: 7 }, { ...body, listingDescription: 'Bright corner room', availableFromDate: '2028-02-29', nearbyOther: 'BTS 500 m', customFacilities: ['Desk'], facilities: [], documents: [{ kind: 'ownership', mediaUrl: 'https://example.com/ownership.pdf' }] }, 'http://localhost:4000', 9);
  const room = saved.find((row) => row.constructor.name === 'RentRoomEntity');
  assert.equal(room.listing_description, 'Bright corner room');
  assert.equal(room.available_from_date, '2028-02-29');
  assert.equal(room.nearby_other, 'BTS 500 m');
  assert.deepEqual(room.custom_facilities, ['Desk']);
  assert.ok(removed.some(([entity]) => entity === 'RoomFacilityEntity'));
  assert.ok(removed.some(([entity]) => entity === 'RentRoomDocumentEntity'));
  assert.equal(saved.find((row) => row.constructor.name === 'RentRoomDocumentEntity').kind, 'ownership');
  const empty = setup();
  await empty.service.createScoutRoom({ id: 7 }, { ...body, listingDescription: '', nearbyOther: '', customFacilities: [], facilities: [], documents: [] }, 'http://localhost:4000', 9);
  const cleared = empty.saved.find((row) => row.constructor.name === 'RentRoomEntity');
  assert.equal(cleared.listing_description, ''); assert.equal(cleared.nearby_other, '');
  assert.deepEqual(cleared.custom_facilities, []);
  assert.ok(empty.removed.some(([entity]) => entity === 'RentRoomDocumentEntity'));
});

test('omitting optional collections preserves the existing collections', async () => {
  const { service, saved, removed } = setup();
  await service.createScoutRoom({ id: 7 }, body, 'http://localhost:4000', 9);
  assert.ok(!removed.some(([entity]) => ['RoomFacilityEntity', 'RentRoomDocumentEntity'].includes(entity)));
  assert.deepEqual(saved.find((row) => row.constructor.name === 'RentRoomEntity').custom_facilities, ['Keep']);
});

for (const invalid of [
  { availableFromDate: '2026-02-29' }, { availableFromDate: '2026-13-01' },
  { availableFromDate: '2026-09-09T00:00:00Z' }, { listingDescription: 'x'.repeat(10001) },
  { nearbyOther: 'x'.repeat(501) }, { customFacilities: [null] }, { facilities: [null] },
  { documents: [{ kind: 'other', mediaUrl: 'javascript:alert(1)' }] },
  { documents: [{ kind: 'invalid', mediaUrl: 'https://example.com/doc' }] },
  { facilities: [{ code: 'ac', groupCode: 'room' }, { code: 'ac', groupCode: 'room' }] },
]) test(`invalid additional details rejected before writing: ${Object.keys(invalid)[0]} ${JSON.stringify(invalid).slice(0, 70)}`, async () => {
  const { service, saved } = setup();
  await assert.rejects(service.createScoutRoom({ id: 7 }, { ...body, ...invalid }, 'http://localhost:4000', 9), (error) => error.status === 400);
  assert.equal(saved.length, 0);
});

test('existing rooms can replace catalog facilities and unknown codes are rejected', async () => {
  const { service, saved } = setup();
  await service.createScoutRoom({ id: 7 }, { ...body, facilities: [{ code: 'air_conditioner', groupCode: 'room' }] }, 'http://localhost:4000', 9);
  const facility = saved.find((row) => row.constructor.name === 'RoomFacilityEntity');
  assert.equal(facility.f_id, 11); assert.equal(facility.rent_room_id, 9);
  await assert.rejects(setup().service.createScoutRoom({ id: 7 }, { ...body, facilities: [{ code: 'unknown', groupCode: 'room' }] }, 'http://localhost:4000', 9), (error) => error.status === 400);
});

test('nearby pins round-trip with server-calculated distance and explicit clearing', async () => {
  const context = setup();
  await context.service.createScoutRoom({ id: 7 }, { ...body, latitude: 13.75, longitude: 100.5, nearbyPlaces: [{ placeId: 'custom-1', name: ' Market ', type: 'custom_nearby', latitude: 13.751, longitude: 100.5, distanceMeters: 99999 }] }, 'http://localhost:4000', 9);
  const saved = context.saved.find((row) => row.constructor.name === 'RentRoomEntity');
  assert.equal(saved.nearby_places[0].name, 'Market');
  assert.equal(saved.nearby_places[0].distanceMeters, 111);
  const cleared = setup();
  await cleared.service.createScoutRoom({ id: 7 }, { ...body, nearbyPlaces: [] }, 'http://localhost:4000', 9);
  assert.deepEqual(cleared.saved.find((row) => row.constructor.name === 'RentRoomEntity').nearby_places, []);
});

for (const medias of [[], undefined]) test(`private room can be created without photos (${medias ? 'empty' : 'omitted'})`, async () => {
  const { service, saved, checkedPhotos } = setup();
  await service.createScoutRoom({ id: 7 }, { ...body, propertyId: 5, medias }, 'http://localhost:4000');
  assert.ok(saved.some((row) => row.constructor.name === 'RentRoomEntity'));
  assert.equal(saved.filter((row) => row.constructor.name === 'RoomMediaEntity').length, 0);
  assert.equal(checkedPhotos.length, 0);
});
test('private room without photos can be edited later', async () => {
  const { service, saved } = setup();
  await service.createScoutRoom({ id: 7 }, { ...body, medias: [], listingDescription: 'Added later' }, 'http://localhost:4000', 9);
  assert.equal(saved.find((row) => row.constructor.name === 'RentRoomEntity').listing_description, 'Added later');
});
// S56 (9 Dec 2026): listing is its own step (setVisibility); the form never lists a room and a listed room is read-only.
test('a new room is always saved unlisted, even when the body asks to publish it without photos', async () => {
  const { service, saved } = setup();
  const response = await service.createScoutRoom({ id: 7 }, { ...body, propertyId: 5, visibility: 'published', medias: [] }, 'http://localhost:4000');
  assert.equal(response.visibility, 'private');
  assert.equal(saved.find((row) => row.constructor.name === 'RentRoomEntity').visibility, 'private');
});
test('older clients may omit visibility; an unknown value is still refused', async () => {
  const { service } = setup();
  const { visibility, ...withoutVisibility } = body;
  assert.equal((await service.createScoutRoom({ id: 7 }, { ...withoutVisibility, propertyId: 5 }, 'http://localhost:4000')).visibility, 'private');
  await assert.rejects(setup().service.createScoutRoom({ id: 7 }, { ...body, visibility: 'everyone' }, 'http://localhost:4000'), (error) => error.status === 400);
});
test('editing a listed room is refused with ROOM_PUBLISHED_LOCKED and writes nothing', async () => {
  const { service, saved, removed } = setup(true, { visibility: 'published' });
  await assert.rejects(service.createScoutRoom({ id: 7 }, { ...body, visibility: 'private' }, 'http://localhost:4000', 9),
    (error) => error.status === 409 && error.getResponse().code === 'ROOM_PUBLISHED_LOCKED');
  assert.equal(saved.length, 0); assert.equal(removed.length, 0);
});
test('editing an unlisted room keeps it unlisted even when the body says published', async () => {
  const { service, saved } = setup();
  await service.createScoutRoom({ id: 7 }, { ...body, visibility: 'published' }, 'http://localhost:4000', 9);
  assert.equal(saved.find((row) => row.constructor.name === 'RentRoomEntity').visibility, 'private');
});

function visibilitySetup({ found = true, visibility = 'private', statusCode = 'available', roomPhotos = 5 } = {}) {
  const updates = [], counted = [];
  const manager = {
    findOne: async (entity, options) => {
      if (entity.name === 'RentRoomEntity') {
        assert.deepEqual(options.where, { id: 9, created_by_user_id: 7, is_scout_room: true });
        assert.equal(options.lock.mode, 'pessimistic_write');
        return found ? { id: 9, visibility, room_status_id: 2 } : null;
      }
      if (entity.name === 'MasterRoomStatusEntity') { assert.deepEqual(options.where, { id: 2 }); return { id: 2, code: statusCode }; }
      throw new Error(entity.name);
    },
    count: async (entity, options) => { counted.push([entity.name, options.where]); return roomPhotos; },
    update: async (entity, where, values) => { updates.push([entity.name, where, values]); },
  };
  const service = new AgentRoomsService({}, { transaction: async (fn) => fn(manager) });
  return { service, updates, counted };
}
test('agent lists and unlists its own scout room; listing counts only room-category photos', async () => {
  const listed = visibilitySetup();
  assert.deepEqual(await listed.service.setVisibility({ id: 7 }, 9, 'published'), { id: 9, visibility: 'published' });
  assert.deepEqual(listed.counted, [['RoomMediaEntity', { rent_id: 9, category: 'room' }]]);
  assert.equal(listed.updates[0][2].visibility, 'published');
  const unlisted = visibilitySetup({ visibility: 'published', roomPhotos: 0 });
  assert.deepEqual(await unlisted.service.setVisibility({ id: 7 }, 9, 'private'), { id: 9, visibility: 'private' });
  assert.equal(unlisted.counted.length, 0, 'unlisting needs no photos');
  assert.equal(unlisted.updates[0][2].visibility, 'private');
});
test('agent listing refusals: too few photos, a rented room, a foreign room, an unknown value', async () => {
  const code = (error) => error.getResponse().code;
  const few = visibilitySetup({ roomPhotos: 4 });
  await assert.rejects(few.service.setVisibility({ id: 7 }, 9, 'published'), (error) => error.status === 400 && code(error) === 'PUBLISH_NEEDS_PHOTOS');
  assert.equal(few.updates.length, 0);
  const rented = visibilitySetup({ visibility: 'published', statusCode: 'rented' });
  await assert.rejects(rented.service.setVisibility({ id: 7 }, 9, 'private'), (error) => error.status === 409 && code(error) === 'ROOM_RENTED');
  assert.equal(rented.updates.length, 0);
  await assert.rejects(visibilitySetup({ found: false }).service.setVisibility({ id: 7 }, 9, 'published'), (error) => error.status === 404);
  await assert.rejects(visibilitySetup().service.setVisibility({ id: 7 }, 9, 'everyone'), (error) => error.status === 400);
});

// QA item 12 / addendum 3: an agent reads and reuses only its own scout rooms' buildings, never another account's
// (a self owner's address and coordinates).
test('agent property list: only buildings of its own scout rooms, never a fallback to every property', async () => {
  const queries = [];
  const repo = new Proxy({}, { get: () => { throw new Error('no fallback to the properties table'); } });
  const service = new AgentRoomsService({}, { query: async (sql, params) => { queries.push([sql, params]); return []; } }, repo);
  assert.deepEqual(await service.listProperties(7), []);
  assert.equal(queries.length, 1);
  assert.deepEqual(queries[0][1], [7]);
  assert.match(queries[0][0], /r\.is_scout_room = TRUE/);
  assert.match(queries[0][0], /r\.created_by_user_id = \$1/);
  assert.match(queries[0][0], /NOT EXISTS \(SELECT 1 FROM self_owner_rooms s WHERE s\.properties_id = p\.id\)/);
});

for (const [name, options] of [
  ['another account\'s building', { scoutProperties: [] }],
  ['a self owner\'s building, even if an own scout room points at it', { selfOwnerProperties: [5] }],
]) test(`propertyId of ${name} reads as not found and nothing is written`, async () => {
  const { service, saved, removed } = setup(true, options);
  await assert.rejects(service.createScoutRoom({ id: 7 }, { ...body, propertyId: 5 }, 'http://localhost:4000'), (error) => error.status === 404);
  assert.equal(saved.length, 0); assert.equal(removed.length, 0);
});

test('editing may keep the room\'s own building by id', async () => {
  const { service, saved } = setup(true, { scoutProperties: [] });
  const response = await service.createScoutRoom({ id: 7 }, { ...body, propertyId: 5 }, 'http://localhost:4000', 9);
  assert.equal(response.propertyId, 5);
  assert.ok(saved.some((row) => row.constructor.name === 'RentRoomEntity'));
});

test('a changed address removes the old building row unless another room still uses it', async () => {
  const moved = setup();
  await moved.service.createScoutRoom({ id: 7 }, { ...body, property: { ...body.property, address: 'B' } }, 'http://localhost:4000', 9);
  assert.equal(moved.saved.find((row) => row.constructor.name === 'RentRoomEntity').properties_id, 6);
  assert.deepEqual(moved.removed.filter(([entity]) => entity === 'PropertyEntity'), [['PropertyEntity', { id: 5 }]]);
  const shared = setup(true, { usedElsewhere: [5] });
  await shared.service.createScoutRoom({ id: 7 }, { ...body, property: { ...body.property, address: 'B' } }, 'http://localhost:4000', 9);
  assert.ok(!shared.removed.some(([entity]) => entity === 'PropertyEntity'));
  const same = setup();
  await same.service.createScoutRoom({ id: 7 }, body, 'http://localhost:4000', 9);
  assert.ok(!same.removed.some(([entity]) => entity === 'PropertyEntity'), 'unchanged address: nothing removed');
});
