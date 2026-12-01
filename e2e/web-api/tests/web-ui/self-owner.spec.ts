import type { Page } from '@playwright/test';
import { test, expect } from '../../src/web-ui/web-ui.fixture';
import { FLOW_EN, UI_LOCALE } from '../../src/web-ui/labels';
import { SO, SO_CONTRACT_FILTERS } from '../../src/web-ui/labels.self-owner';
import { apiPath, fulfillJson, SelfOwnerContracts, SelfOwnerRooms, type SoContractRow, type SoRoomRow } from '../../src/web-ui/pages/self-owner.page';
import { ApiLog, okJson, waitForApi } from '../../src/web-ui/support/api';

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
 * สิ่งที่ต้องมีก่อนรัน: API และ Supabase ในเครื่อง (E2E_WEB_LOCAL_API=yes), E2E_QA_SELF_OWNER_UUID, E2E_QA_SELF_OWNER_PASSWORD
 *   ไม่ครบ = ข้อที่ล็อกอินเป็น qa-self-owner ข้าม (web-ui.fixture.ts assertSelfOwnerReady)
 *   หน้าสัญญาต้องมีสัญญาจากสคริปต์ db:self-owner-contracts (8 ฉบับบน 3 ห้อง) ถ้าไม่มี ข้อของหน้าสัญญาข้ามพร้อมเหตุผล
 *   ข้อความที่ตรวจเป็นภาษาอังกฤษ ชุด web-ui:th จึงข้ามทั้งไฟล์
 */

test.skip(UI_LOCALE !== 'en', 'ข้อความของหน้า self-owner ในชุดนี้มีเฉพาะภาษาอังกฤษ (labels.self-owner.ts)');
// หน้าเว็บ self-owner ต้องกว้างตั้งแต่ 768 px (app/index.tsx:226) ใช้ 1440 ตามแผน คอลัมน์ที่ซ่อนเมื่อแคบกว่า 1024 จึงแสดงครบ
test.use({ viewport: { width: 1440, height: 900 } });

const SEED = 'self-owner-contracts';
// waitForApi ตั้งก่อน loginAs ซึ่งรวมการโหลดเว็บครั้งแรกและรอล็อกอินได้ถึง 45 วินาที (web-ui.fixture.ts LOGIN_WAIT_MS) ค่าตั้งต้น 30 วินาทีจึงสั้นไป
const AFTER_LOGIN = { timeout: 90_000 };

/** ล็อกอินเป็น qa-self-owner แล้วเปิด path พร้อมเก็บคำตอบของ GET /self-owner/rooms ที่หน้าโหลด (store เชื่อม API ทุกหน้า: app/index.tsx:1136-1141) */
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

test.describe('overview and menu', () => {
  test('SOW-001 the overview shows the real rooms', async ({ page, loginAs }) => {
    const { rooms: roomsResponse } = await openAsOwner(page, loginAs, '/self-owner');
    const rooms = await okJson<SoRoomRow[]>(await roomsResponse);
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
    for (const name of SO.nav.comingSoon) {
      await expect(page.locator(`button.aw-nav-item[title^="${name} ·"]`), name).toBeDisabled();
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
    test.skip(rooms.length === 0, 'qa-self-owner ยังไม่มีห้อง (รันชุด write self-owner-rooms ก่อน)');
    test.skip(rooms.length > 24, 'ห้องของ qa-self-owner เกิน 1 หน้า (24) ข้อนี้นับแถวทั้งหมดในหน้าเดียว');
    const ui = new SelfOwnerRooms(page);
    await expect(ui.root).toBeVisible();
    await expect(ui.rows).toHaveCount(rooms.length);
    for (const room of rooms) await expect(ui.row(room.id), room.title).toBeVisible();

    // ค้นหา: ช่องค้น ROOMS:314-321 หน่วง 250 ms (ROOMS:109-116) ค้นชื่อห้อง โครงการ และผู้เช่า ไม่สนตัวพิมพ์ (lib/self-owner-rooms.ts:111-115)
    //   ห้องจาก API ไม่มีชื่อผู้เช่า (roomFromSummary lib/self-owner-rooms-api.ts:23-35) ผลที่คาดจึงคิดจากชื่อห้องกับโครงการ
    const target = rooms[0];
    const needle = target.title.trim().toLowerCase();
    const expectedHits = rooms.filter((room) => [room.title, room.project ?? ''].some((text) => text.toLowerCase().includes(needle)));
    await ui.search.fill(needle);
    await expect(ui.rows).toHaveCount(expectedHits.length);
    for (const room of expectedHits) await expect(ui.row(room.id), `ค้น "${needle}" ต้องเห็น ${room.title}`).toBeVisible();
    await ui.search.fill('E2E-NO-SUCH-ROOM-XYZ');
    await expect(page.getByTestId('state.filtered')).toBeVisible();
    await expect(ui.rows).toHaveCount(0);
    await ui.search.fill('');

    await expect(ui.rows).toHaveCount(rooms.length);
    // ตัวกรองสถานะ: ค่า occupied / listed / unlisted (lib/self-owner-rooms.ts:16 ; ROOMS:332-337)
    for (const state of ['unlisted', 'listed', 'occupied'] as const) {
      await ui.status.selectOption(state);
      const expected = rooms.filter((room) => room.state === state);
      if (expected.length === 0) {
        await expect(page.getByTestId('state.filtered'), state).toBeVisible();
      } else {
        await expect(ui.rows, state).toHaveCount(expected.length);
        for (const room of expected) await expect(ui.row(room.id), `${state} ${room.title}`).toBeVisible();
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
    await expect(ui.pager).toContainText(range(1, 24));
    await ui.pager.getByRole('button', { name: FLOW_EN.nextPage }).click();
    await expect(ui.rows).toHaveCount(1);
    await expect(ui.pager).toContainText(range(25, 25));
  });

  test('SOW-002 an empty list and a list that fails to load show their states', async ({ page, loginAs }) => {
    let mode: 'empty' | 'error' = 'empty';
    await page.route(apiPath('/self-owner/rooms'), (route) => {
      if (route.request().method() !== 'GET') return route.fallback();
      return mode === 'empty' ? fulfillJson(route, 200, []) : fulfillJson(route, 500, { statusCode: 500, message: 'Internal server error' });
    });
    await openAsOwner(page, loginAs, '/self-owner/rooms');
    const ui = new SelfOwnerRooms(page);
    await expect(ui.root).toBeVisible();
    await expect(ui.root.getByText(SO.noRooms)).toBeVisible();

    mode = 'error';
    await page.reload();
    await expect(ui.root.getByTestId('state.error')).toBeVisible();
    await expect(ui.root.getByTestId('state.error')).toContainText(SO.states.errorTitle);
    // ข้อพบรอบ 1 ข้อ 1: ตารางห้องไม่ส่ง onRetry ให้ WebTable (ROOMS:411-429) จึงไม่มีปุ่ม "Try again" ต่างจากหน้าสัญญา
    //   บันทึกจำนวนที่เห็นไว้ ไม่ตัดสิน รอ Aof ตัดสินว่าจะแจ้งทีมหรือไม่
    const retry = await ui.root.getByRole('button', { name: SO.states.retry }).count();
    test.info().annotations.push({ type: 'ข้อพบ: ไม่มีปุ่มลองใหม่', description: `ปุ่ม "${SO.states.retry}" ในหน้าห้องตอนโหลดไม่สำเร็จ: ${retry} ปุ่ม` });
  });
});

test.describe('contracts and income pages', () => {
  test('SOW-004 the contracts table has one row per room and every room sits under exactly one status', async ({ page, loginAs }) => {
    const { contracts: response } = await openAsOwner(page, loginAs, '/self-owner/contracts');
    const contracts = await okJson<SoContractRow[]>(await response);
    // หน้าแสดงเฉพาะสัญญาที่ผู้เรียกเป็น owner และผูกห้อง self-owner (STORE:369) แถวละ 1 ห้อง (STORE:267-286)
    const owned = contracts.filter((row) => row.myParties.includes('owner') && row.selfOwnerRoomId != null && row.status !== 'cancelled');
    const roomIds = [...new Set(owned.map((row) => row.selfOwnerRoomId))];
    test.skip(!contracts.some((row) => row.data?.seed === SEED), 'ยังไม่มีสัญญาจากสคริปต์ db:self-owner-contracts');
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

  test('SOW-004 the renewal detail lists its signers and its advance rent', async ({ page, loginAs }) => {
    const { contracts: response } = await openAsOwner(page, loginAs, '/self-owner/contracts');
    const contracts = await okJson<SoContractRow[]>(await response);
    const renewal = contracts.find((row) => row.data?.seed === SEED && row.formKind === 'renewal');
    test.skip(!renewal, 'ยังไม่มีสัญญาต่ออายุจากสคริปต์ db:self-owner-contracts');
    const ui = new SelfOwnerContracts(page);
    await ui.openContract(renewal!);
    // ผู้ลงนามของต่อสัญญา = owner + tenant (STORE:243-245) testID soc-signer-<ฝ่าย> (SelfOwnerContractSigning.web.tsx:12)
    await expect(page.getByTestId('soc-signer-owner')).toBeVisible();
    await expect(page.getByTestId('soc-signer-tenant')).toBeVisible();
    await expect(page.getByTestId('soc-signer-broker')).toHaveCount(0);
    // ข้อพบรอบ 1 ข้อ 5: API ไม่เก็บค่าเช่าล่วงหน้าของ renewal หน้าจึงน่าจะแสดง 0 (STORE:362-364, 424) บันทึกข้อความที่เห็น ไม่ตัดสิน
    //   ช่องนี้ต้องมี (contract-detail-rows.ts:100) ค่าที่แสดงบันทึกเป็น annotation
    const advanceLabel = ui.dialogDetail.getByText(SO.contracts.advanceRent, { exact: true });
    await expect(advanceLabel).toBeVisible();
    const advance = await advanceLabel.locator('..').innerText({ timeout: 5_000 });
    test.info().annotations.push({ type: 'ข้อพบ: ค่าเช่าล่วงหน้าของ renewal', description: advance.replace(/\s+/g, ' ').trim() });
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

  test('SOW-005 the income page is sample data and its month and status controls work without calling the API', async ({ page, loginAs }) => {
    const log = new ApiLog(page);
    const { rooms, contracts } = await openAsOwner(page, loginAs, '/self-owner/income');
    // รอคำขอที่ store ยิงหลังล็อกอินจบก่อน แล้วจึงเริ่มนับคำขอที่เกิดจากการเปลี่ยนเดือนและตัวกรอง
    await Promise.all([rooms, contracts]);
    const root = page.getByTestId('self-owner-income-page');
    await expect(root).toBeVisible();
    // ข้อมูลตัวอย่างเสมอ (STORE:574-580) ทีมบอกแล้ว (Mos 25 พ.ย. 2026 D1)
    await expect(root.getByRole('note')).toContainText(SO.demoNote);
    const table = page.getByTestId('self-owner-income-table');
    const before = log.calls.length;
    const firstMonth = await table.locator('table').getAttribute('aria-label');
    await root.getByRole('button', { name: SO.income.prevMonth }).click();
    await expect(table.locator('table')).not.toHaveAttribute('aria-label', firstMonth ?? '');
    await root.getByRole('button', { name: SO.income.nextMonth }).click();
    await expect(table.locator('table')).toHaveAttribute('aria-label', firstMonth ?? '');
    // ตัวกรองสถานะ (SelfOwnerIncomePage.web.tsx:148) ค่า paid: ทุกแถวที่เหลือต้องเป็นสถานะ Paid (stateText :78)
    await root.getByRole('combobox', { name: SO.filterLabel, exact: true }).selectOption('paid');
    const rows = page.locator('[data-testid^="self-owner-income-table.row."]');
    await expect(rows.first().or(page.getByTestId('state.filtered'))).toBeVisible();
    const shown = await rows.count();
    for (let index = 0; index < shown; index += 1) await expect(rows.nth(index)).toContainText(SO.income.paid);
    test.info().annotations.push({ type: 'แถวสถานะ Paid ของเดือนล่าสุด', description: String(shown) });
    // หน้ารายรับไม่มีเส้นทาง API (ข้อมูลตัวอย่างใน store) ทั้งตอนเปิดหน้าและตอนเปลี่ยนเดือนหรือตัวกรอง
    //   นับเฉพาะเส้นทางของ self-owner และสัญญา ไม่นับคำขออื่นของโครงหน้า
    const related = (call: { path: string }) => call.path.startsWith('/self-owner') || call.path.startsWith('/contracts');
    expect(log.calls.filter((call) => /income/i.test(call.path)).map((call) => `${call.method} ${call.path}`), 'ไม่ควรมีคำขอรายรับไป API').toEqual([]);
    expect(log.calls.slice(before).filter(related).map((call) => `${call.method} ${call.path}`), 'เปลี่ยนเดือนและตัวกรองต้องไม่เรียก API').toEqual([]);
  });
});
