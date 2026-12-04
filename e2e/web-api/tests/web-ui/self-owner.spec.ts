import type { Page } from '@playwright/test';
import { test, expect } from '../../src/web-ui/web-ui.fixture';
import { FLOW_EN, UI_LOCALE } from '../../src/web-ui/labels';
import { SO, SO_CONTRACT_FILTERS } from '../../src/web-ui/labels.self-owner';
import { apiPath, fulfillJson, SelfOwnerContracts, SelfOwnerRooms, type SoContractRow, type SoRoomRow } from '../../src/web-ui/pages/self-owner.page';
import { okJson, waitForApi } from '../../src/web-ui/support/api';
import { deployed, isDeployed, isSit } from '../../src/config/target';

/**
 * หน้าเว็บของเจ้าของที่ลงประกาศเอง (self-owner) แบบอ่านอย่างเดียว: เคส D1 ที่ Mos ฝาก QA 25 พ.ย. 2026 และหน้าสัญญา/รายรับ 27 พ.ย. 2026
 *   ตารางเคส: เอกสารโปรเจกต์ claude/nestyk-self-owner-cases-draft-2026-11-30.md (SOW-001, 002, 004, 005, 006, 009) แผนรอบ 1 Aof อนุมัติ 1 ธ.ค. 2026
 *   โค้ดที่อ้าง (pre/dev/review c90340b, path ใต้ apps/consumer-app/): ROOMS = components/self-owner/SelfOwnerRoomsPage.web.tsx,
 *   CONTRACTS = components/self-owner/SelfOwnerContractsPage.web.tsx, OVERVIEW = components/self-owner/SelfOwnerOverview.web.tsx,
 *   MENU = components/agent-web/role-web-menus.ts, STORE = lib/self-owner-contracts.ts
 *
 * ไม่เขียนข้อมูล: คำขอเขียนทุกตัวถูก guard ตัด ส่วนสถานะว่าง ผิดพลาด และ 25 ห้อง ใช้ page.route จำลองคำตอบของ GET (ไม่ถึง API)
 *   การเปิดไฟล์สัญญาและการเซ็นอยู่ใน tests/web-ui-write/self-owner-sign.write.spec.ts เพราะ POST .../document เขียนไฟล์ลง Storage
 *
 * สิ่งที่ต้องมีก่อนรัน (โหมดบนเครื่อง ; SIT ดูย่อหน้า E2E_ENV=sit ด้านล่าง): API และ Supabase ในเครื่อง (E2E_WEB_LOCAL_API=yes), E2E_QA_SELF_OWNER_UUID, E2E_QA_SELF_OWNER_PASSWORD
 *   ไม่ครบ = ข้อที่ล็อกอินเป็น qa-self-owner ข้าม (web-ui.fixture.ts assertSelfOwnerReady)
 *   หน้าสัญญาต้องมีสัญญาจากสคริปต์ db:self-owner-contracts (8 ฉบับบน 3 ห้อง) ถ้าไม่มี ข้อของหน้าสัญญาข้ามพร้อมเหตุผล
 *   ข้อความที่ตรวจเป็นภาษาอังกฤษ ชุด web-ui:th จึงข้ามทั้งไฟล์
 *
 * E2E_ENV=sit (ขั้นที่ 162 C, Aof อนุมัติ 3 ธ.ค. 2026): ล็อกอิน qa-self-owner ด้วย session ที่ global-setup เก็บ (ต้องตั้ง E2E_QA_SELF_OWNER_PASSWORD)
 *   ใช้ห้อง "DEMO ·" 32 ห้องที่ Mos สร้างให้ qa-self-owner (Teams 2 ธ.ค. 2026: ห้ามแตะ) แบบอ่านอย่างเดียว ไม่แก้และไม่เพิ่มห้อง
 *   ห้องเกิน 1 หน้า (24) ข้อ SOW-002 จึงเปิดทุกหน้าแล้วเทียบกับชุดที่คาด (expectRoomPages)
 *   บน SIT ยังไม่มีสัญญาของห้อง self-owner (สร้างผ่าน API ไม่ได้ที่ sit d00d0f1 ; Mos ตอบ 3 ธ.ค. 2026 09:40: สร้างผ่าน flow ดีลหลัง 2c1416e ขึ้น SIT)
 *     ข้อของหน้าสัญญาที่ต้องใช้สัญญาจริงจึงข้าม
 *   บน dev (ขั้นที่ 167): qa-self-owner มี 0 ห้องและไม่มีสัญญา ข้อที่ต้องมีห้องหรือสัญญาข้าม
 */

test.skip(UI_LOCALE !== 'en', 'ข้อความของหน้า self-owner ในชุดนี้มีเฉพาะภาษาอังกฤษ (labels.self-owner.ts)');
// หน้าเว็บ self-owner ต้องกว้างตั้งแต่ 768 px (app/index.tsx:226) ใช้ 1440 ตามแผน คอลัมน์ที่ซ่อนเมื่อแคบกว่า 1024 จึงแสดงครบ
test.use({ viewport: { width: 1440, height: 900 } });

const SEED = 'self-owner-contracts';
/** ขนาดหน้าของรายการห้องบนเว็บ (SELF_OWNER_ROOMS_WEB_PAGE_SIZE lib/self-owner-rooms.ts:44 ตรวจแล้วที่ sit d00d0f1) */
const ROOMS_PAGE_SIZE = 24;
/** ส่วนที่ตรวจงานแก้ของ Jom ที่ยังไม่ขึ้น SIT (sit d00d0f1 ; อยู่ใน feature/self-owner 2c1416e) เอาบรรทัดข้ามออกเมื่อ 2c1416e ขึ้น SIT แล้วรันยืนยัน */
const NOT_ON_SIT_YET = (commit: string, what: string) =>
  `บน SIT ยังไม่มีงานแก้ ${what} (${commit} อยู่ใน feature/self-owner ยังไม่ขึ้น sit d00d0f1: ผลรันขั้นที่ 152 วันที่ 3 ธ.ค. 2026) เอาบรรทัดข้ามนี้ออกเมื่อ 2c1416e ขึ้น SIT`;
/** เหตุผลที่ข้อของหน้าสัญญาข้ามบน SIT (สร้างสัญญาของห้อง self-owner ผ่าน API ไม่ได้ที่ d00d0f1) */
const NO_SIT_CONTRACTS = 'บน SIT ยังไม่มีสัญญาของห้อง self-owner (Mos 3 ธ.ค. 2026: สร้างผ่าน flow ดีลหลัง 2c1416e ขึ้น SIT)';
/** dev (ขั้นที่ 167): qa-self-owner บน dev มี 0 ห้องและไม่มีสัญญา (ขั้นที่ 166 รอบ 3) ช่วงแรกอ่านอย่างเดียว */
const NO_DEV_CONTRACTS = 'บน dev ยังไม่มีสัญญาของห้อง self-owner (qa-self-owner มีแค่ห้อง E2E-SO-DEV-1/2 ไม่มีสัญญา ; seed self-owner-contracts ใช้ได้เฉพาะฐานในเครื่อง)';
/** ชื่อเมนู Viewings ใน SO.nav.comingSoon (labels.self-owner.ts) ใช้แยก SIT กับ dev ใน SOW-006 */
const VIEWINGS = 'Viewings';
/** ปุ่มหน้าก่อน (agent.listings.web.prevPage packages/i18n/src/locales/en.ts:2358 ที่ d00d0f1 ; ปุ่ม SelfOwnerRoomsPage.web.tsx:443) */
const PREV_PAGE = 'Previous page';

/** ข้อความช่วงของตัวแบ่งหน้าแบบเต็ม (pageRange en.ts:2357 ที่ d00d0f1) ใช้กับ ui.pagerRange แบบตรงทั้งข้อความ ("of 32" ไม่ตรงกับ "of 320")
 *   ใช้ได้กับยอดไม่เกิน 999: แอปจัดตัวเลขด้วย toLocaleString ยอดตั้งแต่ 1000 จะมีตัวคั่นหลักพัน */
function pageRangeText(from: number, to: number, total: number): string {
  return FLOW_EN.pageRange.replace('{from}', String(from)).replace('{to}', String(to)).replace('{total}', String(total));
}

/**
 * ตรวจรายการห้องทุกหน้าเทียบกับชุดที่คาด (ขั้นที่ 162 C)
 *   ไม่เกิน 1 หน้า: ต้องเห็นครบทุกแถวของชุด (เหมือนเดิม)
 *   เกิน 1 หน้า: เปิดทีละหน้าด้วยปุ่ม Next page แต่ละหน้าต้องมีจำนวนแถวและช่วงในตัวแบ่งหน้าตรงตามยอดรวม
 *     ทุกแถวต้องอยู่ในชุด รวมทุกหน้าแล้วต้องได้ห้องครบชุดพอดีโดยไม่ซ้ำ แล้วกลับหน้าแรกด้วย Previous page
 *   ตรวจด้วย id ของแถว (testID) ไม่ตรวจข้อความในแถว เพราะยังไม่ได้ตรวจว่าหน้าเว็บย่อชื่อห้องยาวหรือไม่
 */
async function expectRoomPages(ui: SelfOwnerRooms, expected: SoRoomRow[], label: string): Promise<void> {
  if (expected.length <= ROOMS_PAGE_SIZE) {
    await expect(ui.rows, label).toHaveCount(expected.length);
    for (const room of expected) await expect(ui.row(room.id), `${label}: ${room.title}`).toBeVisible();
    return;
  }
  const total = expected.length;
  const pages = Math.ceil(total / ROOMS_PAGE_SIZE);
  const allowed = new Set(expected.map((room) => Number(room.id)));
  const seen: number[] = [];
  for (let page = 1; page <= pages; page += 1) {
    if (page > 1) await ui.pager.getByRole('button', { name: FLOW_EN.nextPage }).click();
    const from = (page - 1) * ROOMS_PAGE_SIZE + 1;
    const to = Math.min(page * ROOMS_PAGE_SIZE, total);
    await expect(ui.pagerRange, `${label}: หน้า ${page} ต้องแสดงช่วง ${from}–${to} of ${total}`).toHaveText(pageRangeText(from, to, total));
    await expect(ui.rows, `${label}: หน้า ${page}`).toHaveCount(to - from + 1);
    const ids = await ui.rowIds();
    for (const id of ids) expect(allowed.has(id), `${label}: หน้า ${page} แถว ${id} ต้องอยู่ในชุดที่คาด`).toBe(true);
    seen.push(...ids);
  }
  expect(new Set(seen).size, `${label}: ทุกหน้ารวมกันต้องไม่มีห้องซ้ำ`).toBe(seen.length);
  expect(seen.length, `${label}: ทุกหน้ารวมกันต้องได้ห้องครบ ${total} ห้อง`).toBe(total);
  // กลับหน้าแรกทีละหน้า รอช่วงของแต่ละหน้าก่อนกดครั้งถัดไป
  for (let page = pages - 1; page >= 1; page -= 1) {
    await ui.pager.getByRole('button', { name: PREV_PAGE }).click();
    const from = (page - 1) * ROOMS_PAGE_SIZE + 1;
    await expect(ui.pagerRange, `${label}: ถอยกลับหน้า ${page}`).toHaveText(pageRangeText(from, Math.min(page * ROOMS_PAGE_SIZE, total), total));
  }
}
// waitForApi ตั้งก่อน loginAs ซึ่งรวมการโหลดเว็บครั้งแรกและรอล็อกอินได้ถึง 45 วินาที (web-ui.fixture.ts LOGIN_WAIT_MS) ค่าตั้งต้น 30 วินาทีจึงสั้นไป
const AFTER_LOGIN = { timeout: 90_000 };

/** ล็อกอินเป็น qa-self-owner แล้วเปิด path พร้อมเก็บคำตอบของ GET /self-owner/rooms ที่หน้าโหลด (store เชื่อม API ทุกหน้า: app/index.tsx:1168-1175 ที่ 614e7fa) */
async function openAsOwner(page: Page, loginAs: (role: 'self_owner', options?: { next?: string }) => Promise<void>, next: string) {
  const rooms = waitForApi(page, 'GET', '/self-owner/rooms', AFTER_LOGIN);
  const contracts = waitForApi(page, 'GET', '/contracts/mine', AFTER_LOGIN);
  await loginAs('self_owner', { next });
  return { rooms, contracts };
}

/** ห้องจริงของ qa-self-owner เป็นแม่แบบของห้องจำลอง (ช่องครบตามที่ API คืน) เปลี่ยนเฉพาะ id กับชื่อ */
function mockRooms(template: SoRoomRow, count: number): SoRoomRow[] {
  return Array.from({ length: count }, (_, index) => ({
    ...template,
    id: 900_001 + index,
    title: `E2E-SO-MOCK-${String(index + 1).padStart(2, '0')}`,
  }));
}

/** งวด (YYYY-MM) ของเดือนนี้กับเดือนก่อน และวันสุดท้ายของเดือนนี้ ตามเวลากรุงเทพ (แอปใช้ bangkokToday ; lib/self-owner-contracts.ts) */
function bangkokPeriods(): {
  thisPeriod: string;
  prevPeriod: string;
  prevPrevPeriod: string;
  lastDay: string;
  thisMonthName: string;
  prevMonthName: string;
} {
  const [year, month] = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit' }).format(new Date()).split('-').map(Number);
  const pad = (n: number) => String(n).padStart(2, '0');
  const back = (k: number) => {
    const index = year * 12 + (month - 1) - k;
    return `${Math.floor(index / 12)}-${pad((index % 12) + 1)}`;
  };
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  // ชื่อเดือนแบบเดียวกับ nameOf ของหน้า (SelfOwnerIncomePage.web.tsx:79-80 ที่ 5dfe967 ; en-GB จาก SELF_OWNER_LOCALE_TAG lib/self-owner-dashboard.ts:37)
  const nameOf = (k: number) => {
    const index = year * 12 + (month - 1) - k;
    return new Date(Date.UTC(Math.floor(index / 12), index % 12, 15)).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'Asia/Bangkok' });
  };
  return { thisPeriod: back(0), prevPeriod: back(1), prevPrevPeriod: back(2), lastDay: `${year}-${pad(month)}-${pad(days)}`, thisMonthName: nameOf(0), prevMonthName: nameOf(1) };
}

/** บิลจำลองของ GET /bills/received (ชนิด TenantBill: packages/types/src/contracts.ts:44-82) ห้อง self-owner ตั้งต้น id 1 */
function mockBill(id: number, period: string, over: Record<string, unknown>): Record<string, unknown> {
  return {
    id,
    leaseContractId: 1,
    contractNo: null,
    tenantName: `E2E-SO-TENANT-${id}`,
    property: 'E2E-SO-PROJECT',
    room: `E2E-SO-ROOM-${id}`,
    period,
    documentNo: `E2E-${id}`,
    issueDate: `${period}-01`,
    dueDate: `${period}-01`,
    graceUntil: `${period}-01`,
    amount: 10000,
    reservationCredit: null,
    lateDays: 0,
    lateFeePerDay: null,
    lateFee: null,
    status: 'pending',
    leaseActive: true,
    paidAt: null,
    hasPaymentSlip: false,
    slipSubmitted: false,
    slipReturnReason: null,
    slipSubmittedAt: null,
    awaitingReview: false,
    selfOwnerRoomId: 1,
    payTo: null,
    ...over,
  };
}

test.describe('overview and menu', () => {
  test('SOW-001 the overview shows the real rooms', async ({ page, loginAs }) => {
    const { rooms: roomsResponse } = await openAsOwner(page, loginAs, '/self-owner');
    const rooms = await okJson<SoRoomRow[]>(await roomsResponse);
    // ระบบที่ deploy (SIT, dev) ที่ไม่มีห้อง: ข้อนี้จะตรวจได้แค่ว่าไม่มีการ์ด จึงข้ามแทน (test-reviewer ขั้นที่ 167 ข้อ 3)
    //   ไม่ข้ามในโหมดเครื่อง เพื่อให้ผลของโหมดเดิมไม่เปลี่ยน
    test.skip(isDeployed() && rooms.length === 0, `qa-self-owner บน ${isDeployed() ? deployed().label : ''} ไม่มีห้อง ข้อนี้ต้องมีอย่างน้อย 1 ห้องจึงตรวจการ์ดห้องจริงได้`);
    const overview = page.getByTestId('self-owner-desktop-overview');
    await expect(overview).toBeVisible();
    // การ์ดห้องแสดงสูงสุด 5 ห้อง (lib/self-owner-dashboard.ts:33) จากรายการจริงใน store
    await expect(overview.locator('li.sov-room')).toHaveCount(Math.min(5, rooms.length));
    const titles = await overview.locator('h3.sov-room-title').allInnerTexts();
    for (const title of titles) expect(rooms.map((room) => room.title), `การ์ด "${title}" ต้องเป็นห้องจริงของ qa-self-owner`).toContain(title.trim());
    // ป้ายข้อมูลตัวอย่าง: isDemoPreview: true ตายตัว (lib/self-owner-dashboard.ts:84) ทีมรู้แล้ว (Mos 25 พ.ย. 2026 ข้อ F1)
    //   บันทึกสิ่งที่เห็นเป็น annotation ไม่ตรวจ เพราะเมื่อทีมแก้ F1 ป้ายนี้ต้องหายไป
    const note = await overview.getByRole('note').allInnerTexts();
    test.info().annotations.push({ type: 'ทีมรู้แล้ว F1: ป้ายข้อมูลตัวอย่าง', description: note.length ? note.join(' | ') : '(ไม่มีป้าย)' });
  });

  test('SOW-006 the side menu greys out the coming-soon items and opens the rooms group', async ({ page, loginAs }) => {
    await openAsOwner(page, loginAs, '/self-owner');
    await expect(page.getByTestId('self-owner-desktop-overview')).toBeVisible();
    // เมนูที่ยังไม่เปิด: disabled และ title "<ชื่อ> · Coming soon" (MENU:32-33, 105-106, 113, 117)
    //   Viewings ของ self-owner (self-owner/viewings) ยังไม่ขึ้น SIT (Mos 3 ธ.ค. 2026) บน SIT จึงยังเป็น Coming soon
    //   ที่อื่นเปิดใช้แล้ว: dev d254d2f แสดงปุ่ม "Viewings" ที่กดได้ (ขั้นที่ 168) ; โหมดเครื่อง (2c1416e) ยังไม่ได้ลองหลังแก้ข้อนี้
    const comingSoon = isSit() ? SO.nav.comingSoon : SO.nav.comingSoon.filter((name) => name !== VIEWINGS);
    for (const name of comingSoon) {
      await expect(page.locator(`button.aw-nav-item[title^="${name} ·"]`), name).toBeDisabled();
    }
    if (!isSit()) {
      const viewings = page.getByRole('navigation', { name: SO.nav.myRooms, exact: true }).getByRole('button', { name: VIEWINGS, exact: true });
      await expect(viewings, 'นอก SIT เมนู Viewings ต้องกดได้ (ไม่ใช่ Coming soon)').toBeEnabled();
    }
    // กลุ่ม "ห้องและประกาศ" มีเมนูย่อย 2 รายการ (MENU:94-104)
    const group = page.locator('button.aw-nav-item', { hasText: SO.nav.listings });
    if ((await group.getAttribute('aria-expanded')) !== 'true') await group.click();
    await expect(group).toHaveAttribute('aria-expanded', 'true');
    const subs = page.locator('button.aw-nav-subitem');
    await expect(subs.filter({ hasText: SO.nav.myRooms })).toBeVisible();
    await subs.filter({ hasText: SO.nav.addRoom }).click();
    await expect(page).toHaveURL(/\/self-owner\/rooms\/new$/);
    // ฟอร์มเพิ่มห้อง: ออกจากหน้าโดยไม่บันทึก ไม่มีคำขอเขียน (guard ตัดและทำให้ข้อนี้ไม่ผ่านถ้ามี)
  });

  test('SOW-009 direct links open the page, a wrong sub-path goes to the overview, and refresh keeps the page', async ({ page, loginAs }) => {
    await openAsOwner(page, loginAs, '/self-owner/contracts');
    await expect(page.getByTestId('self-owner-contracts-page')).toBeVisible();
    await page.reload();
    await expect(page.getByTestId('self-owner-contracts-page')).toBeVisible();
    await expect(page).toHaveURL(/\/self-owner\/contracts$/);
    // path ย่อยที่ไม่รู้จักตกไปหน้าแรกของบทบาทและแทน URL (lib/app-routes.ts:456-474)
    await page.goto('/self-owner/not-a-page');
    await expect(page.getByTestId('self-owner-desktop-overview')).toBeVisible();
    await expect(page).toHaveURL(/\/self-owner\/?$/);
  });

  test('SOW-009 a visitor who is not signed in is sent to the login page', async ({ page }) => {
    await page.goto('/self-owner/rooms');
    // ยังไม่ล็อกอิน: /login?next=<path> (app/index.tsx:728-731)
    await expect(page).toHaveURL((url) => url.pathname === '/login' && url.searchParams.get('next') === '/self-owner/rooms');
  });

  test('SOW-009 an agent who opens a self-owner link is sent to the agent pages', async ({ page, loginAs }) => {
    await loginAs('agent', { next: '/self-owner/rooms' });
    // ไม่มีบทบาท self_owner: ไปหน้าแรกของบทบาทที่มี (lib/route-access.ts:139-148)
    await expect(page).toHaveURL((url) => url.pathname.startsWith('/agent'));
    await expect(page.getByTestId('self-owner-rooms-page')).toHaveCount(0);
  });
});

test.describe('rooms page', () => {
  test('SOW-002 the list matches the API, search narrows it and the status filter keeps only that state', async ({ page, loginAs }) => {
    const { rooms: roomsResponse } = await openAsOwner(page, loginAs, '/self-owner/rooms');
    const rooms = await okJson<SoRoomRow[]>(await roomsResponse);
    test.skip(
      rooms.length === 0,
      isSit()
        ? 'qa-self-owner บน SIT ไม่มีห้อง (ห้อง DEMO ของ Mos หายไป ถาม Mos)'
        : isDeployed()
          ? `qa-self-owner บน ${deployed().label} ยังไม่มีห้อง (ขั้นที่ 166: 0 ห้อง สร้างห้อง E2E- เป็นขั้นแยก)`
          : 'qa-self-owner ยังไม่มีห้อง (รันชุด write self-owner-rooms ก่อน)',
    );
    const ui = new SelfOwnerRooms(page);
    await expect(ui.root).toBeVisible();
    await expectRoomPages(ui, rooms, 'ทั้งหมด');

    // ค้นหา: ช่องค้น ROOMS:314-321 หน่วง 250 ms (ROOMS:109-116) ค้นชื่อห้อง โครงการ และผู้เช่า ไม่สนตัวพิมพ์ (lib/self-owner-rooms.ts:111-115)
    //   ห้องจาก API ไม่มีชื่อผู้เช่า (roomFromSummary lib/self-owner-rooms-api.ts:23-35) ผลที่คาดจึงคิดจากชื่อห้องกับโครงการ
    const target = rooms[0];
    const needle = target.title.trim().toLowerCase();
    const expectedHits = rooms.filter((room) => [room.title, room.project ?? ''].some((text) => text.toLowerCase().includes(needle)));
    await ui.search.fill(needle);
    await expectRoomPages(ui, expectedHits, `ค้น "${needle}"`);
    await ui.search.fill('E2E-NO-SUCH-ROOM-XYZ');
    await expect(page.getByTestId('state.filtered')).toBeVisible();
    await expect(ui.rows).toHaveCount(0);
    await ui.search.fill('');

    await expectRoomPages(ui, rooms, 'ล้างคำค้น');
    // ตัวกรองสถานะ: ค่า occupied / listed / unlisted (lib/self-owner-rooms.ts:16 ; ROOMS:332-337)
    for (const state of ['unlisted', 'listed', 'occupied'] as const) {
      await ui.status.selectOption(state);
      const expected = rooms.filter((room) => room.state === state);
      if (expected.length === 0) {
        await expect(page.getByTestId('state.filtered'), state).toBeVisible();
      } else {
        await expectRoomPages(ui, expected, `สถานะ ${state}`);
      }
    }
  });

  test('SOW-002 the filter dialog refuses a price range where the minimum is above the maximum', async ({ page, loginAs }) => {
    await openAsOwner(page, loginAs, '/self-owner/rooms');
    await expect(page.getByTestId('self-owner-rooms-page')).toBeVisible();
    await page.getByTestId('sor-filters').click();
    const dialog = page.getByTestId('sor-filter-dialog');
    await expect(dialog).toBeVisible();
    await page.getByTestId('sor-filter-min').fill('20000');
    await page.getByTestId('sor-filter-max').fill('10000');
    // ช่วงราคาผิด: ข้อความ role=alert และปุ่มแสดงผลกดไม่ได้ (alert ROOMS:532-536, ปุ่ม disabled ROOMS:486)
    await expect(dialog.getByRole('alert')).toBeVisible();
    await expect(page.getByTestId('sor-filter-apply')).toBeDisabled();
  });

  test('SOW-002 with 25 rooms the list splits into pages of 24', async ({ page, loginAs }) => {
    // จำลองคำตอบของ GET /self-owner/rooms (ไม่ถึง API) ด้วยห้องจริงห้องแรกเป็นแม่แบบ ขนาดหน้า 24 (lib/self-owner-rooms.ts:44)
    let realCount: number | null = null;
    await page.route(apiPath('/self-owner/rooms'), async (route) => {
      if (route.request().method() !== 'GET') return route.fallback();
      const real = (await (await route.fetch()).json()) as SoRoomRow[];
      realCount = real.length;
      if (real.length === 0) return fulfillJson(route, 200, real);
      return fulfillJson(route, 200, mockRooms(real[0], 25));
    });
    const { rooms } = await openAsOwner(page, loginAs, '/self-owner/rooms');
    await rooms;
    test.skip(realCount === 0, 'qa-self-owner ยังไม่มีห้องให้ใช้เป็นแม่แบบ');
    const ui = new SelfOwnerRooms(page);
    const range = (from: number, to: number) => FLOW_EN.pageRange.replace('{from}', String(from)).replace('{to}', String(to)).replace('{total}', '25');
    await expect(ui.rows).toHaveCount(24);
    await expect(ui.pagerRange).toHaveText(range(1, 24));
    await ui.pager.getByRole('button', { name: FLOW_EN.nextPage }).click();
    await expect(ui.rows).toHaveCount(1);
    await expect(ui.pagerRange).toHaveText(range(25, 25));
  });

  test('SOW-002 an empty list and a list that fails to load show their states, and Try again loads the list', async ({ page, loginAs }) => {
    let mode: 'empty' | 'error' | 'real' = 'empty';
    await page.route(apiPath('/self-owner/rooms'), (route) => {
      if (route.request().method() !== 'GET' || mode === 'real') return route.fallback();
      return mode === 'empty' ? fulfillJson(route, 200, []) : fulfillJson(route, 500, { statusCode: 500, message: 'Internal server error' });
    });
    await openAsOwner(page, loginAs, '/self-owner/rooms');
    const ui = new SelfOwnerRooms(page);
    await expect(ui.root).toBeVisible();
    await expect(ui.root.getByText(SO.noRooms)).toBeVisible();

    mode = 'error';
    await page.reload();
    const error = ui.root.getByTestId('state.error');
    await expect(error).toBeVisible();
    await expect(error).toContainText(SO.states.errorTitle);
    // ปุ่ม "Try again" ของตารางห้อง: QA แจ้ง 1 ธ.ค. 2026 ทีมแก้ใน 614e7fa (ส่ง onRetry = selfOwnerRoomStore.refresh() ; SelfOwnerRoomsPage.web.tsx:428)
    //   ให้ API จริงตอบแล้วกด ต้องโหลดใหม่และสถานะผิดพลาดหายไป
    //   บน SIT ข้ามตั้งแต่ตรงนี้: ที่ sit d00d0f1 ไม่มี onRetry ในไฟล์หน้าห้อง (สถานะว่างและสถานะผิดพลาดด้านบนยังตรวจ)
    test.skip(isSit(), NOT_ON_SIT_YET('614e7fa', 'ปุ่ม Try again ของหน้าห้อง'));
    mode = 'real';
    const reload = waitForApi(page, 'GET', '/self-owner/rooms');
    await error.getByRole('button', { name: SO.states.retry }).click();
    await okJson(await reload);
    await expect(error).toBeHidden();
    await expect(ui.rows.first().or(ui.root.getByText(SO.noRooms))).toBeVisible();
  });
});

test.describe('contracts and income pages', () => {
  test('SOW-004 the contracts table has one row per room and every room sits under exactly one status', async ({ page, loginAs }) => {
    const { contracts: response } = await openAsOwner(page, loginAs, '/self-owner/contracts');
    const contracts = await okJson<SoContractRow[]>(await response);
    // หน้าแสดงเฉพาะสัญญาที่ผู้เรียกเป็น owner และผูกห้อง self-owner (STORE:369) แถวละ 1 ห้อง (STORE:267-286)
    const owned = contracts.filter((row) => row.myParties.includes('owner') && row.selfOwnerRoomId != null && row.status !== 'cancelled');
    const roomIds = [...new Set(owned.map((row) => row.selfOwnerRoomId))];
    test.skip(!contracts.some((row) => row.data?.seed === SEED), isSit() ? NO_SIT_CONTRACTS : isDeployed() ? NO_DEV_CONTRACTS : 'ยังไม่มีสัญญาจากสคริปต์ db:self-owner-contracts');
    const ui = new SelfOwnerContracts(page);
    await expect(ui.root).toBeVisible();
    await expect(ui.rows).toHaveCount(roomIds.length);
    for (const id of roomIds) await expect(page.getByTestId(`self-owner-contracts-table.row.${id}`)).toBeVisible();

    // ตัวกรองสถานะ: แต่ละห้องมีสถานะเดียว (สถานะของสัญญาปัจจุบัน STORE:284) ผลรวมของทุกตัวเลือกจึงต้องเท่าจำนวนห้อง
    let total = 0;
    for (const value of SO_CONTRACT_FILTERS) {
      await ui.status.selectOption(value);
      const filtered = page.getByTestId('state.filtered');
      await expect(ui.rows.first().or(filtered)).toBeVisible();
      const count = await ui.rows.count();
      for (let index = 0; index < count; index += 1) await expect(ui.rows.nth(index), value).toContainText(SO.contracts.status[value]);
      total += count;
    }
    expect(total, 'ผลรวมของแถวทุกสถานะต้องเท่าจำนวนห้อง').toBe(roomIds.length);
    await ui.status.selectOption('all');

    // ค้นหาด้วยคำที่ไม่มี: สถานะไม่พบตามตัวกรอง (filtered CONTRACTS:340, 431-432)
    await ui.search.fill('E2E-NO-SUCH-ROOM-XYZ');
    await expect(page.getByTestId('state.filtered')).toBeVisible();
  });

  test('SOW-004 the renewal detail lists its signers and has no advance rent', async ({ page, loginAs }) => {
    const { contracts: response } = await openAsOwner(page, loginAs, '/self-owner/contracts');
    const contracts = await okJson<SoContractRow[]>(await response);
    const renewal = contracts.find((row) => row.data?.seed === SEED && row.formKind === 'renewal');
    test.skip(!renewal, isSit() ? NO_SIT_CONTRACTS : isDeployed() ? NO_DEV_CONTRACTS : 'ยังไม่มีสัญญาต่ออายุจากสคริปต์ db:self-owner-contracts');
    const ui = new SelfOwnerContracts(page);
    await ui.openContract(renewal!);
    // ผู้ลงนามของต่อสัญญา = owner + tenant (STORE:243-245) testID soc-signer-<ฝ่าย> (SelfOwnerContractSigning.web.tsx:12)
    await expect(page.getByTestId('soc-signer-owner')).toBeVisible();
    await expect(page.getByTestId('soc-signer-tenant')).toBeVisible();
    await expect(page.getByTestId('soc-signer-broker')).toHaveCount(0);
    // ฟอร์มต่อสัญญาไม่มีค่าเช่าล่วงหน้า: QA แจ้ง 1 ธ.ค. 2026 (เดิมแสดง ฿0 · 0 months) ทีมซ่อนช่องนี้ใน 614e7fa (contract-detail-rows.ts:101)
    //   ตัวคุม: ช่อง Deposit อยู่ในรายการเดียวกัน (:102) ต้องแสดง ถ้าป้ายเปลี่ยนชื่อจนหาไม่เจอทั้งคู่ ข้อนี้จะแดงที่ Deposit ไม่ผ่านผิด
    await expect(ui.dialogDetail.getByText(SO.contracts.deposit, { exact: true })).toBeVisible();
    await expect(ui.dialogDetail.getByText(SO.contracts.advanceRent, { exact: true })).toHaveCount(0);
    // ปิดด้วย Esc ไม่มีคำขอเขียน (การเปิดรายละเอียดไม่เรียก POST .../document)
    await page.keyboard.press('Escape');
    await expect(ui.dialogDetail).toBeHidden();
  });

  test('SOW-004 an empty contract list and a failed load show their states, and Try again loads the list', async ({ page, loginAs }) => {
    let mode: 'empty' | 'error' | 'real' = 'empty';
    await page.route(apiPath('/contracts/mine'), (route) => {
      if (route.request().method() !== 'GET' || mode === 'real') return route.fallback();
      return mode === 'empty' ? fulfillJson(route, 200, []) : fulfillJson(route, 500, { statusCode: 500, message: 'Internal server error' });
    });
    await openAsOwner(page, loginAs, '/self-owner/contracts');
    const ui = new SelfOwnerContracts(page);
    await expect(ui.root.getByTestId('state.empty')).toContainText(SO.contracts.empty);

    mode = 'error';
    await page.reload();
    const error = ui.root.getByTestId('state.error');
    await expect(error).toContainText(SO.states.errorTitle);
    // ปุ่ม "Try again" เรียก selfOwnerContractStore.refresh() (app/index.tsx:1342) ให้ API จริงตอบแล้วตารางต้องกลับมา
    mode = 'real';
    const reload = waitForApi(page, 'GET', '/contracts/mine');
    await error.getByRole('button', { name: SO.states.retry }).click();
    await okJson(await reload);
    await expect(error).toBeHidden();
    await expect(ui.rows.first().or(ui.root.getByTestId('state.empty'))).toBeVisible();
  });

  test('SOW-005 the income page shows the owner bills from the API, by month and status', async ({ page, loginAs, guard }) => {
    // ตั้งแต่ feature/self-owner 614e7fa หน้ารายรับใช้บิลจริง (lib/self-owner-income-api.ts, lib/self-owner-contracts.ts:575-705)
    //   แอปเรียก POST /bills/received/refresh (ออกบิลที่ถึงกำหนด) แล้วตามด้วย GET /bills/received
    //   POST ถูกตัวกันตัดเป็นชนิด bill-write เสมอ (guard.ts:121) แอปข้ามความล้มเหลวนั้น (STORE:633 ที่ 614e7fa) จึงไม่มีการเขียนฐาน
    //   GET จำลองคำตอบด้วย page.route (ไม่ถึง API) เพื่อคุมสถานะของแต่ละแถวได้ ; ข้อความของสถานะ en.ts:766-770
    const { thisPeriod, prevPeriod, prevPrevPeriod, lastDay, thisMonthName, prevMonthName } = bangkokPeriods();
    const nowIso = new Date().toISOString();
    const bills = [
      mockBill(910001, thisPeriod, { status: 'paid', paidAt: nowIso, slipSubmittedAt: nowIso }),
      // สลิปส่งแล้วรอยืนยัน (API ตั้ง awaitingReview เมื่อมีสลิป: tenant-billing.service.ts:468-472 ที่ 614e7fa)
      mockBill(910002, thisPeriod, { status: 'pending', awaitingReview: true, hasPaymentSlip: true, slipSubmitted: true, slipSubmittedAt: nowIso }),
      // ครบกำหนดวันสุดท้ายของเดือน: ไม่เคยเลยกำหนดในเดือนนี้ จึงเป็น "Not due yet" (rentRowsFromBills: dueDate < today = overdue)
      mockBill(910003, thisPeriod, { status: 'pending', dueDate: lastDay, graceUntil: lastDay }),
      mockBill(910004, thisPeriod, { status: 'overdue' }),
      // บิลของห้องนายหน้า (selfOwnerRoomId null) ต้องไม่ขึ้นในหน้ารายรับของ self-owner (isSelfOwnerBill STORE:577 ที่ 614e7fa)
      mockBill(910005, thisPeriod, { status: 'paid', selfOwnerRoomId: null }),
      mockBill(910006, prevPeriod, { status: 'paid', paidAt: nowIso }),
      // บิลห้องนายหน้าของ 2 เดือนก่อน ต้องไม่ทำให้มีเดือนนั้นในตัวเลือก (incomeMonthsFromBills กรองด้วย isSelfOwnerBill STORE:602 ที่ 614e7fa)
      mockBill(910007, prevPrevPeriod, { status: 'paid', paidAt: nowIso, selfOwnerRoomId: null }),
    ];
    let listed = 0;
    await page.route(apiPath('/bills/received'), (route) => {
      if (route.request().method() !== 'GET') return route.fallback();
      listed += 1;
      return fulfillJson(route, 200, bills);
    });
    const { rooms, contracts } = await openAsOwner(page, loginAs, '/self-owner/income');
    await Promise.all([rooms, contracts]);
    const root = page.getByTestId('self-owner-income-page');
    await expect(root).toBeVisible();
    const row = (id: number) => page.getByTestId(`self-owner-income-table.row.b-${id}`);
    const rows = page.locator('[data-testid^="self-owner-income-table.row."]');
    const prev = root.getByRole('button', { name: SO.income.prevMonth });
    const monthOfTable = page.getByTestId('self-owner-income-table').locator('table');
    // ช่องเลือกเดือน: option ทุกตัวใช้ชื่อเดือนแบบเดียวกับป้ายตาราง (nameOf SelfOwnerIncomePage.web.tsx:79-80 ที่ 5dfe967) ค่าคือเลขลำดับ (:142-144)
    const monthSelect = root.getByRole('combobox', { name: SO.income.month, exact: true });
    const pickedMonth = monthSelect.locator('option:checked');

    // เดือนที่แสดง ลูกศร และช่องเลือกเดือน หลังรายการเดือนเปลี่ยน (ข้อมูลตัวอย่าง → กำลังโหลด → บิลจริง)
    //   614e7fa: เลขลำดับคิดครั้งเดียวตอนเปิดหน้า ลูกศรเดือนก่อนค้าง (QA แจ้ง 1 ธ.ค. 2026 ขั้นที่ 136, 140)
    //   5dfe967: เก็บเดือนที่เลือกเป็นปี/เดือน แล้วคิดเลขลำดับใหม่ทุกครั้งที่รายการเปลี่ยน (shownMonthIndex lib/self-owner-month-pick.ts ; หน้า :48)
    //   Jom ขอให้ตรวจว่าช่องเลือกเดือนตรงกับเดือนที่แสดงด้วย (Teams NESTYK [DEV] 1 ธ.ค. 2026)
    //   รอให้หน้าพร้อมก่อน (ตัวกรองปิดเมื่อยังโหลด :152) ไม่อย่างนั้นป้ายเดือนระหว่างโหลดเป็นเดือนนี้เสมอ
    await expect(root.getByRole('combobox', { name: SO.filterLabel, exact: true }), 'หน้ารายรับต้องโหลดบิลเสร็จ').toBeEnabled();
    // ป้ายข้อมูลตัวอย่างหาย + ตัวกรองเปิดได้ = บิลจริงมาแล้ว (isDemoPreview เป็นเท็จเมื่อ source = api: STORE:690)
    await expect(root.getByRole('note'), 'หน้าต้องเปลี่ยนจากข้อมูลตัวอย่างเป็นบิลจริง').toHaveCount(0);
    // ถ้ารันคร่อมการขึ้นเดือนใหม่ตามเวลากรุงเทพ แอปจะคิดเดือนต่างจากเทส (ไม่ใช่บั๊ก) จึงข้ามแทนการแดง
    test.skip(bangkokPeriods().thisPeriod !== thisPeriod, 'รันคร่อมการขึ้นเดือนใหม่ตามเวลากรุงเทพ ให้รันใหม่');
    // ตัวเลือกมีแค่เดือนนี้กับเดือนก่อน (บิลห้องนายหน้า 2 เดือนก่อนไม่นับ) เรียงจากใหม่ไปเก่า
    //   (Jom 24 พ.ย. 2026: "newest first" :138 ; option สร้างจาก months ที่เรียงเก่าไปใหม่แล้ว reverse :143)
    //   ตรวจข้อนี้ก่อน เพราะยืนยันว่ารายการเดือนมาจากบิลจริงแล้ว ไม่ใช่ข้อมูลตัวอย่างหรือระหว่างโหลด
    await expect(monthSelect.locator('option'), 'ตัวเลือกเดือนต้องมาจากบิลของห้อง self-owner เท่านั้น').toHaveText([thisMonthName, prevMonthName]);
    await expect(monthOfTable, 'หลังโหลดบิลต้องแสดงเดือนนี้').toHaveAttribute('aria-label', thisMonthName);
    await expect(pickedMonth, 'ช่องเลือกเดือนต้องตรงกับเดือนที่แสดง').toHaveText(thisMonthName);

    // เดือนนี้: 4 แถวของห้อง self-owner พร้อมสถานะถูกต้อง ไม่มีบิลห้องนายหน้า และไม่มีป้ายข้อมูลตัวอย่างแล้ว
    await expect(row(910001)).toContainText(SO.income.paid);
    await expect(row(910002)).toContainText(SO.income.awaitingReview);
    await expect(row(910003)).toContainText(SO.income.due);
    await expect(row(910004)).toContainText(SO.income.overdue);
    await expect(row(910005)).toHaveCount(0);
    await expect(rows).toHaveCount(4);
    await expect(root.getByRole('note')).toHaveCount(0);
    expect(listed, 'GET /bills/received ต้องถูกเรียก').toBeGreaterThan(0);
    const refreshes = guard.of('bill-write').filter((entry) => entry.method === 'POST' && entry.target.endsWith('/bills/received/refresh'));
    test.info().annotations.push({ type: 'POST /bills/received/refresh ที่ถูกตัด', description: String(refreshes.length) });
    expect(refreshes.length, 'แอปเรียก refresh ก่อนอ่านบิล และตัวกันต้องตัดไว้').toBeGreaterThan(0);

    // ตัวกรองสถานะ: ค่า awaiting_review เหลือแถวเดียว (SELF_OWNER_RENT_FILTERS STORE:93 ที่ 614e7fa)
    const status = root.getByRole('combobox', { name: SO.filterLabel, exact: true });
    await status.selectOption('awaiting_review');
    await expect(rows).toHaveCount(1);
    await expect(row(910002)).toBeVisible();
    await status.selectOption('all');
    await expect(rows).toHaveCount(4);

    // ลูกศรเดือนก่อน: Jom แก้ใน 5dfe967 (git log d00d0f1..2c1416e ของ SelfOwnerIncomePage) ยังไม่ขึ้น SIT
    //   บน SIT ข้ามตั้งแต่ตรงนี้ (เดือนนี้ แถว สถานะ ตัวกรอง และการตัด refresh ด้านบนยังตรวจ)
    test.skip(isSit(), NOT_ON_SIT_YET('5dfe967', 'ลูกศรเดือนก่อนของหน้ารายรับ'));
    await expect(prev, 'มีบิลเดือนก่อน ลูกศรเดือนก่อนต้องกดได้').toBeEnabled();
    // เดือนก่อน: มีแต่บิลของเดือนนั้น (incomeMonthsFromBills เริ่มจากเดือนเก่าสุดที่มีบิล STORE:599-607 ที่ 614e7fa)
    await prev.click();
    await expect(rows).toHaveCount(1);
    await expect(row(910006)).toContainText(SO.income.paid);
    await expect(monthOfTable).toHaveAttribute('aria-label', prevMonthName);
    await expect(pickedMonth, 'กดลูกศรแล้วช่องเลือกเดือนต้องเปลี่ยนตาม').toHaveText(prevMonthName);
    await expect(prev, 'ไม่มีเดือนที่เก่ากว่านี้ (บิลห้องนายหน้าไม่นับ)').toBeDisabled();
    await root.getByRole('button', { name: SO.income.nextMonth }).click();
    await expect(rows).toHaveCount(4);
    await expect(pickedMonth).toHaveText(thisMonthName);

    // เลือกจากช่องเลือกเดือนแทนลูกศร: ตาราง ป้าย และลูกศรต้องตามกัน (setIndex :142)
    await monthSelect.selectOption({ label: prevMonthName });
    await expect(rows).toHaveCount(1);
    await expect(monthOfTable).toHaveAttribute('aria-label', prevMonthName);
    await expect(prev).toBeDisabled();
  });
});
