import { qaSelfOwner, qaSelfOwner2 } from '../../src/config/qa-accounts';
import type { SelfOwnerRoomsApi } from '../../src/api/self-owner-rooms.api';
import { expectCodedError, expectError, expectJson } from '../../src/support/http';
import { PNG_BLUE, PNG_ORANGE } from '../../src/support/test-images';
import { TEAM_DB_VARIABLE } from '../../src/write/write-guard';
import { expect, test } from '../../src/write/write.fixture';
import type { APIResponse } from '@playwright/test';

/**
 * ห้องที่เจ้าของลงประกาศเอง (self-owner) ผ่าน API: เคส D2 ที่ Mos ฝาก QA 25 พ.ย. 2026 (ส่ง QA: merge a0e9009)
 *   ตารางเคส: เอกสารโปรเจกต์ claude/nestyk-self-owner-cases-draft-2026-11-30.md (Aof อนุมัติ 30 พ.ย. 2026) เคส SOR-001 ถึง SOR-021
 *   ไม่อยู่ในไฟล์นี้: SOR-018 (ห้องที่เช่าแล้ว 409 ROOM_RENTED: API ของ self-owner ไม่มีทางเปลี่ยนสถานะห้อง ต้องแก้ฐานตรง ทำด้วยมือ)
 *     และ SOR-022 (ลบบัญชีแล้วห้องหาย: ต้องลบบัญชีทดสอบทิ้ง ทำเป็นขั้นแยก) Aof ตัดสิน 30 พ.ย. 2026
 *
 * ที่มา (pre/dev/review c90340b, เลขบรรทัดของไฟล์ใน apps/api/src/):
 *   C = self-owner/rooms/self-owner-rooms.controller.ts ; S = self-owner/rooms/self-owner-rooms.service.ts
 *   V = self-owner/rooms/self-owner-room-input.ts ; R = agent/rooms/room-input.ts ; G = auth/guards/roles.guard.ts
 *
 * สิ่งที่ต้องมีก่อนรัน: E2E_ALLOW_WRITES=yes E2E_WRITE_DB=local npm run test:write -- self-owner-rooms
 *   และตั้ง E2E_QA_SELF_OWNER_UUID กับ E2E_QA_SELF_OWNER2_UUID (Claude outputs/local-qa-uuids.env) ไม่ตั้ง = ทั้งไฟล์ข้าม
 *   ตาราง self_owner_* มีเฉพาะฐานในเครื่อง ไฟล์จึงข้ามเมื่อ E2E_WRITE_DB ไม่ใช่ local และ fixture selfOwners หยุดซ้ำอีกชั้น
 *
 * ข้อมูลที่สร้าง: ห้อง E2E-SO-<รหัสรอบ>-* ของ qa-self-owner 2 ถึง 5 ห้อง (A กับ C แน่นอน บวก MAXPRICE ถ้าราคา 9999999999.99 ผ่าน
 *   บวก L1 ได้สูงสุด 2 ห้องถ้าระบบรับราคา 3 ตำแหน่ง) และของ qa-self-owner2 1 ห้อง รวมรอบละ 3 ถึง 6 ห้อง
 *   รูปที่อัปโหลดจริงรอบละ 8 รูป API ไม่มีเส้นทางลบห้อง ห้องจึงค้างในฐานในเครื่อง ห้องที่เปิดประกาศถูกปิดกลับเป็น private ตอนจบ
 * คำขอที่ระบบต้องปฏิเสธทุกข้อเป็นคำขอที่ตัวตรวจปฏิเสธก่อนเปิดทรานแซกชัน (V ทั้งไฟล์ถูกเรียกที่ S:196) หรือในทรานแซกชันก่อนคำสั่งเขียนแรก (S:199-205)
 */

test.skip(process.env[TEAM_DB_VARIABLE] !== 'local', `ตาราง self_owner_* มีเฉพาะฐานในเครื่อง ต้องตั้ง ${TEAM_DB_VARIABLE}=local`);
test.skip(qaSelfOwner.uuid === null || qaSelfOwner2.uuid === null, `ยังไม่ได้ตั้ง ${qaSelfOwner.uuidVariable} หรือ ${qaSelfOwner2.uuidVariable}`);

interface Options {
  propertyTypes: { id: number; code: string }[];
  contractTypes: { id: number; code: string; termMonths: number }[];
  roomTypes: { id: number; code: string }[];
  facilities: { code: string; groupCode: string }[];
}
interface RoomDetail {
  id: number;
  state: string;
  visibility: string;
  listingTitle: string;
  promoTitle?: string;
  prices: { contractTypeId: number; price: number }[];
  facilities: { code: string; groupCode?: string }[];
  medias: { mediaUrl: string }[];
  updatedAt: string;
}
interface RoomListRow {
  id: number;
  title: string;
  state: string;
  visibility: string;
}
type Saved = { id: number; visibility: string; state: string };

const NONEXISTENT_ID = 2147483647; // id ใหญ่สุดที่ DatabaseIdPipe รับ (common/database-id.pipe.ts:4) จึงถึง service แล้วได้ 404 ไม่ใช่ 400
const NOT_FOUND = 'Room not found'; // S:321
const FORBIDDEN = 'Required role: self_owner'; // G:34 กับ C:18

let options: Options;
let yearly: number; // ชนิดสัญญา 12 เดือน
let half: number; // ชนิดสัญญา 6 เดือน
let condo: number;

/** เนื้อคำขอที่ถูกต้องครบ (ช่องบังคับตาม V:49-89) เทสแต่ละข้อแก้เฉพาะช่องที่ตรวจ */
function roomBody(title: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    listingTitle: title,
    property: { address: `${title} address`, district: 'Watthana', province: 'Bangkok', propertyTypeId: condo },
    layout: [
      { code: 'bedroom', value: '1' },
      { code: 'bathroom', value: '1' },
      { code: 'room_size', value: '30.5' },
    ],
    prices: [{ contractTypeId: yearly, price: 15000 }],
    contact: { name: 'E2E-SO-CONTACT', phone: '0000000008' },
    ...extra,
  };
}

/** อัปโหลดรูป n รูป คืน mediaUrl (C:37-42 ตอบ 200 ; ชื่อไฟล์ในที่เก็บเป็น uuid ใหม่ทุกครั้ง room-photo-storage.service.ts:65-72) */
async function upload(api: SelfOwnerRoomsApi, n: number): Promise<string[]> {
  const urls: string[] = [];
  for (let i = 0; i < n; i++) {
    const body = await expectJson<{ mediaUrl: string }>(await api.upload(i % 2 ? PNG_ORANGE() : PNG_BLUE()), 200);
    urls.push(body.mediaUrl);
  }
  return urls;
}

const medias = (urls: string[]) => urls.map((mediaUrl, index) => ({ mediaUrl, isCover: index === 0, sortOrder: index }));

async function detail(api: SelfOwnerRoomsApi, id: number): Promise<RoomDetail> {
  return expectJson<RoomDetail>(await api.detail(id), 200);
}

test.beforeAll(async ({ selfOwners }) => {
  options = await expectJson<Options>(await selfOwners.ownerA.options(), 200);
  // รหัสมาจาก supabase/seed/masters.sql (monthly_12, monthly_6 :124-127 ; condo :266-269) ไม่พบ = หยุด ไม่หยิบแถวอื่นมาแทน
  //   เพราะถ้า yearly กับ half เป็นแถวเดียวกัน SOR-020 จะไม่ได้เทสการเปลี่ยนชนิดสัญญา
  const id = (rows: { id: number; code: string }[], code: string): number => {
    const found = rows.find((row) => row.code === code)?.id;
    expect(found, `ต้องมี ${code} จาก db:seed masters`).toBeDefined();
    return found as number;
  };
  yearly = id(options.contractTypes, 'monthly_12');
  half = id(options.contractTypes, 'monthly_6');
  condo = id(options.propertyTypes, 'condo');
  expect(options.facilities.length, 'ต้องมีสิ่งอำนวยความสะดวกอย่างน้อย 2 รายการ (db:seed masters)').toBeGreaterThanOrEqual(2);
});

test.describe('who can call self-owner rooms', () => {
  test('SOR-001 other roles get 403 on every route before anything is saved', async ({ selfOwners, runId }) => {
    // ทั้ง controller ใช้ @Roles('self_owner') (C:16-18) RolesGuard ตอบ 403 ก่อน handler และก่อนตัวรับไฟล์ (guard ทำงานก่อน interceptor)
    expect(selfOwners.others.length, 'ต้องมีบัญชีบทบาทอื่นอย่างน้อย qa-agent').toBeGreaterThan(0);
    // ส่งทีละคำขอ ถ้าตัวกันบทบาทพัง เทสหยุดที่คำขอแรกที่ได้คำตอบผิด ไม่บันทึกห้องหรือรูปให้บัญชีอื่นครบทุกเส้นทางก่อน
    for (const { who, rooms } of selfOwners.others) {
      const title = `E2E-SO-${runId}-FORBIDDEN-${who}`;
      const calls: Array<[string, () => Promise<APIResponse>]> = [
        ['GET options', () => rooms.options()],
        ['GET /', () => rooms.list()],
        ['GET :id', () => rooms.detail(NONEXISTENT_ID)],
        ['POST media/upload', () => rooms.upload(PNG_BLUE())],
        ['POST /', () => rooms.create(roomBody(title))],
        ['PATCH :id/visibility', () => rooms.setVisibility(NONEXISTENT_ID, 'published')],
        ['PATCH :id', () => rooms.update(NONEXISTENT_ID, roomBody(title))],
      ];
      for (const [route, call] of calls) {
        await test.step(`${who} ${route}`, async () => {
          expect(await expectError(await call(), 403), `${who} ${route}`).toBe(FORBIDDEN);
        });
      }
    }
  });

  test('SOR-002 a request without a token gets 401', async ({ selfOwners }) => {
    // ข้อความนี้มาจาก AuthGuard (auth.guard.ts:40-41) ยืนยันว่าถูกปฏิเสธก่อนถึง RolesGuard
    expect(await expectError(await selfOwners.anonymous.list(), 401)).toBe('Missing Bearer token');
  });
});

test.describe('input checks refuse before anything is saved', () => {
  // ทุกข้อส่ง POST / ของ qa-self-owner ตัวตรวจ V ทำงานที่ S:196 ก่อนเปิดทรานแซกชัน ข้อท้ายกลุ่มนี้ตรวจว่าห้องของรอบนี้ไม่เพิ่มจากข้อเหล่านี้
  const cases: Array<[string, string, (title: string) => Record<string, unknown>, string]> = [
    ['SOR-007', 'no price', (t) => roomBody(t, { prices: [] }), 'At least one price is required'], // V:78
    ['SOR-008', 'two prices for the same lease length', (t) => roomBody(t, { prices: [{ contractTypeId: yearly, price: 15000 }, { contractTypeId: yearly, price: 16000 }] }), 'One price per lease length'], // V:79
    ['SOR-009', 'price 0', (t) => roomBody(t, { prices: [{ contractTypeId: yearly, price: 0 }] }), 'price must be a positive amount below 10000000000'], // R:49-50
    ['SOR-009', 'price -1', (t) => roomBody(t, { prices: [{ contractTypeId: yearly, price: -1 }] }), 'price must be a positive amount below 10000000000'],
    ['SOR-010', 'price 10000000000', (t) => roomBody(t, { prices: [{ contractTypeId: yearly, price: 1e10 }] }), 'price must be a positive amount below 10000000000'],
    ['SOR-012', 'advanceRentMonths 13', (t) => roomBody(t, { advanceRentMonths: 13 }), 'advanceRentMonths and depositMonths must be whole months from 0 to 12'], // V:80-82
    ['SOR-012', 'depositMonths -1', (t) => roomBody(t, { depositMonths: -1 }), 'advanceRentMonths and depositMonths must be whole months from 0 to 12'],
    ['SOR-012', 'advanceRentMonths 1.5 on a price row', (t) => roomBody(t, { prices: [{ contractTypeId: yearly, price: 15000, advanceRentMonths: 1.5 }] }), 'advanceRentMonths and depositMonths must be whole months from 0 to 12'],
    // 13 รูปถูกปฏิเสธที่ V:98 ก่อนตรวจว่ารูปมีจริง (S:202) จึงใช้ URL สมมุติได้
    ['SOR-013', '13 photos', (t) => roomBody(t, { medias: Array.from({ length: 13 }, (_, i) => ({ mediaUrl: `http://127.0.0.1/e2e-so-${i}.jpg` })) }), 'At most 12 room photos allowed'],
    ['SOR-014', 'the same photo twice', (t) => roomBody(t, { medias: [{ mediaUrl: 'http://127.0.0.1/e2e-so-same.jpg' }, { mediaUrl: 'http://127.0.0.1/e2e-so-same.jpg' }] }), 'Room photos must be different files'], // V:100
  ];
  for (const [id, what, body, message] of cases) {
    test(`${id} ${what} is refused with 400`, async ({ selfOwners, runId }) => {
      expect(await expectError(await selfOwners.ownerA.create(body(`E2E-SO-${runId}-REFUSED`)), 400)).toBe(message);
    });
  }

  test('the refused requests above created no room', async ({ selfOwners, runId }) => {
    const rows = await expectJson<RoomListRow[]>(await selfOwners.ownerA.list(), 200);
    expect(rows.filter((row) => row.title === `E2E-SO-${runId}-REFUSED`)).toEqual([]);
  });
});

test.describe.serial('rooms of two owners and listing a room', () => {
  let roomA: number; // ห้องของ qa-self-owner ใช้กับเคสเปิดประกาศ
  let roomB: number; // ห้องของ qa-self-owner2
  let photosA: string[];

  test('SOR-006 a new room is private, not rented and only in its owner list', async ({ selfOwners, runId }) => {
    photosA = await upload(selfOwners.ownerA, 4);
    const createdA = await expectJson<Saved>(
      await selfOwners.ownerA.create(roomBody(`E2E-SO-${runId}-A`, { promoTitle: `E2E-SO-${runId}-PROMO`, medias: medias(photosA) })),
      201,
    );
    // ห้องใหม่เป็น private และว่างเสมอ (S:163-165 ; สถานะ available กับ visibility private S:207, S:240-241 ; roomState S:330-333)
    //   API ไม่ส่งสถานะห้องออกมา state 'unlisted' ยืนยันได้แค่ว่าไม่ใช่ rented (ถ้าระบบบันทึกเป็น needs_edit ข้อนี้ยังผ่าน)
    expect(createdA).toMatchObject({ visibility: 'private', state: 'unlisted' });
    roomA = createdA.id;
    const createdB = await expectJson<Saved>(await selfOwners.ownerB.create(roomBody(`E2E-SO-${runId}-B`)), 201);
    roomB = createdB.id;

    const listA = await expectJson<RoomListRow[]>(await selfOwners.ownerA.list(), 200);
    const listB = await expectJson<RoomListRow[]>(await selfOwners.ownerB.list(), 200);
    // รายการกรองด้วย owner_user_id (S:71)
    expect(listA.find((row) => row.id === roomA)).toMatchObject({ title: `E2E-SO-${runId}-A`, visibility: 'private', state: 'unlisted' });
    expect(listA.some((row) => row.id === roomB), 'ห้องของ qa-self-owner2 ต้องไม่อยู่ในรายการของ qa-self-owner').toBe(false);
    expect(listB.some((row) => row.id === roomA), 'ห้องของ qa-self-owner ต้องไม่อยู่ในรายการของ qa-self-owner2').toBe(false);
    expect((await detail(selfOwners.ownerA, roomA)).medias.map((m) => m.mediaUrl)).toEqual(photosA);
  });

  test('SOR-003 SOR-004 SOR-005 an owner cannot open or change the room of another owner', async ({ selfOwners, runId }) => {
    const before = await detail(selfOwners.ownerB, roomB);
    // ห้องของคนอื่นกับห้องที่ไม่มีจริงตอบเหมือนกัน: 404 "Room not found" (ownRoom S:316-323 ; update ล็อกแถวก่อนเขียน S:199)
    for (const id of [roomB, NONEXISTENT_ID]) {
      expect(await expectError(await selfOwners.ownerA.detail(id), 404)).toBe(NOT_FOUND);
      expect(await expectError(await selfOwners.ownerA.update(id, roomBody(`E2E-SO-${runId}-INTRUDER`)), 404)).toBe(NOT_FOUND);
      expect(await expectError(await selfOwners.ownerA.setVisibility(id, 'private'), 404)).toBe(NOT_FOUND);
    }
    // เทียบทั้งก้อนเพื่อจับการแก้ผ่าน update (ชื่อ ราคา รูป) ส่วน setVisibility ส่งค่าเดิม 'private' จึงจับด้วย 404 ด้านบนเท่านั้น
    expect(await detail(selfOwners.ownerB, roomB), 'ห้องของ qa-self-owner2 ต้องไม่ถูกแก้').toEqual(before);
  });

  test('SOR-019 a visibility that is not private or published is refused', async ({ selfOwners }) => {
    // S:173 ตรวจก่อนเปิดทรานแซกชัน
    expect(await expectError(await selfOwners.ownerA.setVisibility(roomA, 'x'), 400)).toBe('visibility must be private or published');
  });

  test('SOR-015 listing a room with 4 photos is refused with PUBLISH_NEEDS_PHOTOS and it stays private', async ({ selfOwners }) => {
    // MIN_PUBLISHED_PHOTOS = 5 (V:42) ตรวจในทรานแซกชันก่อนบันทึก (S:180-185)
    await expectCodedError(await selfOwners.ownerA.setVisibility(roomA, 'published'), 400, 'PUBLISH_NEEDS_PHOTOS');
    expect((await detail(selfOwners.ownerA, roomA)).visibility).toBe('private');
  });

  test('SOR-016 with 5 photos the room can be listed', async ({ selfOwners, runId }) => {
    photosA = [...photosA, ...(await upload(selfOwners.ownerA, 1))];
    await expectJson<Saved>(await selfOwners.ownerA.update(roomA, roomBody(`E2E-SO-${runId}-A`, { promoTitle: `E2E-SO-${runId}-PROMO`, medias: medias(photosA) })), 200);
    expect(await expectJson<Saved>(await selfOwners.ownerA.setVisibility(roomA, 'published'), 200)).toMatchObject({ visibility: 'published', state: 'listed' });
  });

  test('SOR-017 a listed room cannot drop below 5 photos and keeps its photos', async ({ selfOwners, runId }) => {
    // S:203-205 ตรวจหลังตรวจรูปใหม่และก่อนคำสั่งเขียนแรก
    await expectCodedError(
      await selfOwners.ownerA.update(roomA, roomBody(`E2E-SO-${runId}-A`, { medias: medias(photosA.slice(0, 4)) })),
      400,
      'LISTED_ROOM_NEEDS_PHOTOS',
    );
    const after = await detail(selfOwners.ownerA, roomA);
    expect(after.medias.map((m) => m.mediaUrl), 'รูปของห้องต้องยังครบ 5 รูป').toEqual(photosA);
    expect(after.visibility).toBe('published');
  });

  test('SOR-021 a listed self-owner room is not in the public search yet', async ({ selfOwners, runId }) => {
    // ตอนนี้หน้าค้นหาอ่านเฉพาะห้องของนายหน้า (Mos 25 พ.ย. 2026 หัวข้อ F ข้อ 1 ; แถวสรุปมาจาก rent_rooms: public-rooms.service.ts:109-117)
    //   keyword ค้น project_name, district, subdistrict, promo_title (public-search.ts:215) คำ E2E-SO-<รหัสรอบ> ตรงทั้ง promoTitle
    //   และชื่อ property ที่ระบบตั้งจาก address (S:296) จึงยังพบได้ถ้าทีมเอาห้อง self-owner เข้าแถวสรุปแต่ไม่เอา promo_title
    // ข้อจำกัด: แถวสรุปถูกเก็บใช้ซ้ำ 30 วินาที (SEARCH_CACHE_MS public-search.ts:33 ; public-rooms.service.ts:225-227)
    //   ตอนนี้ไม่มีผลเพราะห้อง self-owner ไม่อยู่ในแถวสรุปเลย เมื่อทีมเปลี่ยนให้ห้องขึ้นหน้าค้นหา ข้อนี้ต้องแก้เป็น "ต้องพบห้อง"
    //   และรอด้วย expect.poll นานกว่า 30 วินาที ไม่อย่างนั้นอาจได้แถวสรุปเก่าก่อนเปิดประกาศ
    const result = await expectJson<{ total: number }>(await selfOwners.publicSearch(`E2E-SO-${runId}`), 200);
    expect(result.total).toBe(0);
  });

  test.afterAll(async ({ selfOwners }) => {
    // ปิดประกาศกลับเป็น private เพื่อไม่ให้ห้องของเทสค้างเป็นห้องที่ประกาศอยู่ (ห้องลบไม่ได้)
    if (roomA !== undefined) {
      expect(await expectJson<Saved>(await selfOwners.ownerA.setVisibility(roomA, 'private'), 200), `ปิดประกาศห้อง ${roomA} ไม่สำเร็จ`).toMatchObject({ visibility: 'private' });
    }
  });
});

test.describe('editing replaces the whole form data', () => {
  test('SOR-020 a new price, facilities and photos replace the old ones', async ({ selfOwners, runId }) => {
    const [f1, f2] = options.facilities;
    const first = await upload(selfOwners.ownerA, 2);
    const created = await expectJson<Saved>(
      await selfOwners.ownerA.create(roomBody(`E2E-SO-${runId}-C`, { facilities: [{ code: f1.code, groupCode: f1.groupCode }], medias: medias(first) })),
      201,
    );
    const roomC = created.id;
    const second = await upload(selfOwners.ownerA, 1);
    await expectJson<Saved>(
      await selfOwners.ownerA.update(roomC, roomBody(`E2E-SO-${runId}-C`, {
        prices: [{ contractTypeId: half, price: 17000 }],
        facilities: [{ code: f2.code, groupCode: f2.groupCode }],
        medias: medias(second),
      })),
      200,
    );
    // แก้ห้องลบราคา รูป และสิ่งอำนวยความสะดวกเดิมก่อนใส่ชุดใหม่ (S:270-273)
    const after = await detail(selfOwners.ownerA, roomC);
    expect(after.prices.map(({ contractTypeId, price }) => ({ contractTypeId, price }))).toEqual([{ contractTypeId: half, price: 17000 }]);
    expect(after.facilities.map(({ code, groupCode }) => ({ code, groupCode }))).toEqual([{ code: f2.code, groupCode: f2.groupCode }]);
    expect(after.medias.map((m) => m.mediaUrl)).toEqual(second);
  });
});

test.describe('price at the top of the range', () => {
  test('SOR-010 price 9999999999.99 is kept as sent', async ({ selfOwners, runId }) => {
    // ต่ำกว่า 1e10 จึงผ่าน R:50 ; คอลัมน์ numeric(12,2) เก็บได้พอดี (migration 20261120081500 บรรทัด 59)
    const saved = await expectJson<Saved>(await selfOwners.ownerA.create(roomBody(`E2E-SO-${runId}-MAXPRICE`, { prices: [{ contractTypeId: yearly, price: 9999999999.99 }] })), 201);
    expect((await detail(selfOwners.ownerA, saved.id)).prices[0].price).toBe(9999999999.99);
  });

  test('SOR-011 L1 prices with 3 decimals: the answer is recorded, not judged', async ({ selfOwners, runId }) => {
    // L1 ทีมรู้แล้ว (Mos 25 พ.ย. 2026 "ลอง L1") ตัวตรวจไม่ดูทศนิยม (R:50) ข้อนี้บันทึกว่าระบบตอบอะไร ไม่ตัดสินผ่านหรือไม่ผ่าน
    //   ถ้าสร้างห้องสำเร็จ ห้องจะค้างในฐานในเครื่องเหมือนห้องอื่นของไฟล์นี้
    for (const price of [15000.129, 9999999999.999]) {
      const response = await selfOwners.ownerA.create(roomBody(`E2E-SO-${runId}-L1`, { prices: [{ contractTypeId: yearly, price }] }));
      const body = (await response.json().catch(() => null)) as { id?: number; message?: unknown } | null;
      let stored = '';
      if (response.status() === 201 && body?.id) stored = ` เก็บเป็น ${(await detail(selfOwners.ownerA, body.id)).prices[0]?.price}`;
      test.info().annotations.push({ type: 'L1', description: `ราคา ${price}: ตอบ ${response.status()}${stored}${response.status() >= 400 ? ` ${JSON.stringify(body?.message)}` : ''}` });
    }
  });
});
