/// <reference lib="dom" />  // โค้ดใน evaluate ทำงานในเบราว์เซอร์
import { expect, type Locator, type Page, type Route } from '@playwright/test';
import { webUiEnv } from '../web-ui-env';
import { FLOW_EN } from '../labels';
import { SO } from '../labels.self-owner';

/**
 * ตัวช่วยของหน้าเว็บ self-owner (pre/dev/review c90340b, path ใต้ apps/consumer-app/)
 *   หน้าเว็บกว้างตั้งแต่ 768 px เท่านั้น (app/index.tsx:226, 855) แคบกว่านั้นเป็นหน้าจอมือถือ
 *   ห้อง: components/self-owner/SelfOwnerRoomsPage.web.tsx ; สัญญา: SelfOwnerContractsPage.web.tsx, SelfOwnerContractSignFlow.web.tsx
 */

/** แถวที่ GET /self-owner/rooms คืน (apps/api/src/self-owner/rooms/self-owner-rooms.service.ts list) เทสใช้เฉพาะช่องเหล่านี้ */
export interface SoRoomRow {
  id: number;
  title: string;
  state: 'occupied' | 'listed' | 'unlisted';
  project?: string;
  [key: string]: unknown;
}

/** แถวที่ GET /contracts/mine คืน (agent-contracts.service.ts listForUser 3016-3041) */
export interface SoContractRow {
  id: number;
  formKind: 'lease' | 'renewal' | 'broker_appointment' | 'reservation';
  status: string;
  selfOwnerRoomId: number | null;
  ownerSignedAt: string | null;
  tenantSignedAt: string | null;
  myParties: string[];
  data: { seed?: string } | null;
}

/** ตัวเลือก URL ของ route: คำขอไป API ที่กำหนดด้วย path ต่อจาก /api/v1 ตรงทั้ง path (ไม่ชนเส้นทางย่อยเช่น /self-owner/rooms/options) */
export function apiPath(path: string | RegExp): (url: URL) => boolean {
  return (url) => {
    if (url.origin !== webUiEnv.apiOrigin) return false;
    const rest = url.pathname.replace(/^\/api\/v\d+/, '').replace(/\/+$/, '');
    return typeof path === 'string' ? rest === path : path.test(rest);
  };
}

/** คำตอบ JSON ของ route.fulfill */
export function fulfillJson(route: Route, status: number, body: unknown): Promise<void> {
  return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
}

export class SelfOwnerRooms {
  readonly root: Locator;
  readonly search: Locator;
  readonly status: Locator;
  readonly table: Locator;
  readonly rows: Locator;
  readonly pager: Locator;
  readonly pagerRange: Locator;

  constructor(readonly page: Page) {
    this.root = page.getByTestId('self-owner-rooms-page');
    this.search = page.getByTestId('sor-search');
    // select สถานะไม่มี testID: aria-label "Status" (SelfOwnerRoomsPage.web.tsx:325)
    this.status = this.root.getByRole('combobox', { name: SO.filterLabel, exact: true });
    this.table = page.getByTestId('self-owner-rooms-table');
    // แถวของ WebTable มี testID <testID>.row.<id> (agent-web/ui/WebTable.tsx:169)
    this.rows = page.locator('[data-testid^="self-owner-rooms-table.row."]');
    // ตัวแบ่งหน้าของหน้าห้อง (ROOMS:437-468) ใช้ข้อความ agent.listings.web ชุดเดียวกับหน้าของนายหน้า (en.ts:2348-2351 ; ที่ sit d00d0f1 อยู่ packages/i18n/src/locales/en.ts:2357-2359)
    this.pager = this.root.getByRole('navigation', { name: FLOW_EN.pagerNav });
    // ข้อความช่วงของหน้าอยู่ใน span แยกจากปุ่มเลขหน้า (SelfOwnerRoomsPage.web.tsx:438-440 ที่ sit d00d0f1) ไม่มี testID จึงใช้ class
    //   ข้อความของทั้งแถบรวมปุ่มเลขหน้าต่อท้าย เช่น "1–24 of 3212" (ผลรันขั้นที่ 152 รอบ 3 ธ.ค. 2026)
    this.pagerRange = this.pager.locator('.awr-pager-range');
  }

  row(id: number): Locator {
    return this.page.getByTestId(`self-owner-rooms-table.row.${id}`);
  }

  /** id ของห้องทุกแถวที่แสดงอยู่ในหน้านี้ ตามลำดับบนจอ (จาก testID <testID>.row.<id>) ใช้หลังรอจำนวนแถวนิ่งแล้ว */
  async rowIds(): Promise<number[]> {
    const ids = await this.rows.evaluateAll((rows) => rows.map((row) => row.getAttribute('data-testid') ?? ''));
    return ids.map((id) => Number(id.slice('self-owner-rooms-table.row.'.length)));
  }
}

export class SelfOwnerContracts {
  readonly root: Locator;
  readonly search: Locator;
  readonly status: Locator;
  readonly rows: Locator;
  readonly dialogRoom: Locator;
  readonly dialogDetail: Locator;
  readonly signFlow: Locator;

  constructor(readonly page: Page) {
    this.root = page.getByTestId('self-owner-contracts-page');
    this.search = page.getByTestId('soc-search');
    this.status = this.root.getByRole('combobox', { name: SO.filterLabel, exact: true });
    this.rows = page.locator('[data-testid^="self-owner-contracts-table.row."]');
    this.dialogRoom = page.getByTestId('self-owner-room-contracts');
    this.dialogDetail = page.getByTestId('self-owner-contract-detail');
    this.signFlow = page.getByTestId('soc-sign-flow');
  }

  /** เปิดรายละเอียดสัญญา: แถวของห้อง (testID ตาม selfOwnerRoomId) แล้วปุ่มของสัญญา (soc-contract-<id>: SelfOwnerContractsPage.web.tsx:280) */
  async openContract(contract: Pick<SoContractRow, 'id' | 'selfOwnerRoomId'>): Promise<void> {
    await this.page.getByTestId(`self-owner-contracts-table.row.${contract.selfOwnerRoomId}`).click();
    await expect(this.dialogRoom).toBeVisible();
    await this.page.getByTestId(`soc-contract-${contract.id}`).click();
    await expect(this.dialogDetail).toBeVisible();
  }

  /**
   * เลื่อน PDF ในตัวดูจนสุด แล้วรอให้หน้าขึ้น "You have read to the end."
   *   ตัวดูอยู่ใน iframe srcDoc (SelfOwnerContractDocument.web.tsx:53-62) ส่ง "pdf-end" เมื่อ scrollTop + clientHeight >= scrollHeight - 4
   *   ของ main#pages (lib/pdf-viewer/continuous.js:97-100) หน้าของ PDF วาดทีละหน้า scrollHeight จึงอาจเพิ่มหลังเลื่อน ต้องเลื่อนซ้ำจนได้
   */
  async readToEnd(): Promise<void> {
    const iframe = this.signFlow.locator('iframe');
    // ก่อนพร้อม iframe มี opacity 0 (self-owner-rooms.css:233-234) toBeVisible จึงใช้ไม่ได้ รอ class is-ready แทน (Document.web.tsx:57)
    await expect(iframe).toHaveClass(/is-ready/, { timeout: 30_000 });
    const frame = await (await iframe.elementHandle())?.contentFrame();
    if (!frame) throw new Error('เปิดเฟรมของตัวดู PDF ไม่ได้');
    // ไม่ใช้ exact: ข้อความอยู่ใน p เดียวกับไอคอน (FLOW:117-118)
    const done = this.signFlow.getByText(SO.contracts.readDone);
    await expect
      .poll(
        async () => {
          await frame.locator('#pages').evaluate((element) => element.scrollTo(0, element.scrollHeight));
          return done.isVisible();
        },
        { timeout: 20_000, message: 'เลื่อน PDF จนสุดแล้วหน้ายังไม่ขึ้น "You have read to the end."' },
      )
      .toBe(true);
  }

  /** วาดลายเซ็น: กด ลาก แล้วปล่อยในกรอบ canvas (ContractSignaturePad.web.tsx:70-93 นับว่ามีลายเซ็นเมื่อมี pointermove ระหว่างกด) */
  async drawSignature(): Promise<void> {
    const canvas = this.signFlow.locator('canvas');
    await expect(canvas).toBeVisible();
    // ขั้นอ่านมีตัวดู PDF สูง (self-owner-rooms.css:232) กล่องอาจค้างที่ตำแหน่งเลื่อนเดิม ถ้า canvas อยู่นอกจอ mouse.move จะไม่วาด
    await canvas.scrollIntoViewIfNeeded();
    const box = await canvas.boundingBox();
    if (!box) throw new Error('หา canvas ของลายเซ็นไม่ได้');
    const mouse = this.page.mouse;
    await mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.5);
    await mouse.down();
    await mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.3, { steps: 5 });
    await mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.7, { steps: 5 });
    await mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.4, { steps: 5 });
    await mouse.up();
  }
}
