/**
 * หน้ารวมของผู้เช่า 1 ราย ของนายหน้า (Page Object): หัวหน้าจอ และแถวเมนู 6 แถว
 *
 * คลาสนี้ไม่ตรวจผล (ไม่มี expect) และไม่คืนข้อมูลส่วนบุคคล: หน้านี้แสดงชื่อ เบอร์โทร และข้อมูลการเงินของคนจริง
 * คลาสนี้จึงคืนแค่ "มีหรือไม่" ลำดับของแถวเมนู และข้อความของแอป ส่วนสรุปในป้ายของแถวเมนู (จำนวนเงิน วันที่ ห้อง) ไม่ถูกคืนหรือใส่ในข้อความ error
 *
 * ที่มาของหน้าจอ (qa/e2e 4bb69d3)
 *   - หัวหน้าจอ: apps/consumer-app/app/index.tsx บรรทัด 851 (หัวเรื่อง = agent.tenants.detail.title เมื่อไม่ได้อยู่ในหน้าย่อย: components/AgentTenantsScreen.tsx บรรทัด 346)
 *     ปุ่มกลับเขียนชื่อเป็นภาษาอังกฤษตายตัวว่า "Back" (packages/ui/src/components/MobileSectionHeader.tsx บรรทัด 90) ปุ่มขวา = agent.tenants.edit
 *   - แถวเมนู: components/TenantDetailHub.tsx บรรทัด 217 ถึง 382 ป้าย = "<ชื่อหน้า>, <สรุป>[, <ป้ายสถานะ>]" (components/TenantDetailParts.tsx บรรทัด 69)
 *   - ระหว่างอยู่ในหน้านี้ แถบแท็บล่างไม่แสดง (app/index.tsx บรรทัด 1963 ถึง 1966) ไฟล์เทสตรวจด้วย AgentHomeScreen.visibleTabs()
 *   - ปุ่มกลับจากหน้านี้ปิดรายละเอียดกลับไปรายการ (AgentTenantsScreen.tsx บรรทัด 376 ถึง 395)
 * สิ่งที่เห็นบนเครื่องจริง (ขั้นที่ 57 รอบ 17 พ.ย. 2026 ภาษาไทย ผู้เช่าที่มีสัญญาเช่าที่มีผล)
 *   - ปุ่ม Back กับปุ่มแก้ไขเป็นชนิด Button ที่ y=68 แถวเมนูทั้ง 6 เป็นชนิด Button เรียงจากบนลงล่างตามลำดับของ HUB_SECTIONS
 *   - ระหว่างแถว "สัญญา" กับ "บิล" มีปุ่ม "บันทึกไม่ต่อสัญญา" (แตะครั้งเดียวก็เขียนข้อมูล: TenantDetailHub.tsx บรรทัด 260 ถึง 266) กับ "เลิกสัญญาก่อนครบกำหนด"
 *
 * การแตะ: คลาสนี้มีแค่ปุ่ม Back ซึ่งอยู่บนหัวหน้าจอ ห่างจากปุ่มที่เขียนข้อมูล และแตะผ่าน safeTap (src/support/safe-tap.ts)
 * สิ่งที่คลาสนี้ตั้งใจไม่มี: การแตะแถวเมนู ปุ่มแก้ไข ปุ่มโทร และทุกปุ่มในเนื้อหน้า
 *   (แถวเมนู "บิล" อยู่ติดใต้ปุ่มที่เขียนข้อมูล และหน้าย่อยยังไม่ได้สำรวจบนเครื่องจริง ต้องตัดสินวิธีกันแตะผิดชิ้นเพิ่มก่อน)
 */
import { HEADER_BACK_LABEL, HUB_SECTIONS, type HubSection, tenantsInEveryLanguage } from '../labels/tenants';
import { inRowOf, readTapScreen, safeTap, type TapNode } from '../support/safe-tap';
import { type ElementSpec, nodesInSource } from './locators';

const BUTTON = ['XCUIElementTypeButton'] as const;

/** ปุ่มกลับบนหัวหน้าจอ ชื่อเดียวกันทุกภาษา (MobileSectionHeader.tsx บรรทัด 90) */
const BACK: ElementSpec = { description: 'ปุ่ม Back บนหัวหน้าจอของหน้ารวมของผู้เช่า', testId: 'header.back', labels: [HEADER_BACK_LABEL], types: BUTTON };
const EDIT: ElementSpec = { description: 'ปุ่มแก้ไขข้อมูลผู้เช่าบนหัวหน้าจอ', testId: 'tenantHub.edit', labels: tenantsInEveryLanguage((all) => all.editTenant), types: BUTTON };
const TITLE: ElementSpec = {
  description: 'หัวเรื่องของหน้ารวมของผู้เช่า',
  testId: 'tenantHub.title',
  labels: tenantsInEveryLanguage((all) => all.hubTitle),
  types: ['XCUIElementTypeStaticText'],
};

/** ส่วนหน้าของป้ายแถวเมนูแต่ละแถวในทุกภาษา เช่น "บิล, " */
const MENU_PREFIXES: Record<HubSection, string[]> = Object.fromEntries(
  HUB_SECTIONS.map((section) => [section, tenantsInEveryLanguage((all) => all.hubSections[section]).map((name) => `${name}, `)]),
) as Record<HubSection, string[]>;

function menuSpec(section: HubSection): ElementSpec {
  return { description: `แถวเมนู "${MENU_PREFIXES[section][0].slice(0, -2)}" ของหน้ารวมของผู้เช่า`, testId: `tenantHub.menu.${section}`, labels: MENU_PREFIXES[section], types: BUTTON };
}

const exact = (spec: ElementSpec) => (node: TapNode): boolean => spec.labels.includes(node.label);
const find = (nodes: readonly TapNode[], spec: ElementSpec, matches: (node: TapNode) => boolean): TapNode[] =>
  nodesInSource(nodes, spec, (node) => matches(node as TapNode)) as TapNode[];
const menuRows = (nodes: readonly TapNode[], section: HubSection): TapNode[] =>
  find(nodes, menuSpec(section), (node) => MENU_PREFIXES[section].some((prefix) => node.label.startsWith(prefix)));

/** สิ่งที่อ่านได้จากหน้ารวม ณ การอ่าน 1 ครั้ง (ไม่มีชื่อ เบอร์ หรือข้อความสรุปของแถวเมนู) */
export interface TenantHubState {
  /** ปุ่ม Back / ปุ่มแก้ไข มองเห็นอยู่ */
  backShown: boolean;
  editShown: boolean;
  /**
   * หัวเรื่องบนหัวหน้าจอที่มองเห็น (ข้อความของแอป ที่อยู่แถวเดียวกับปุ่ม Back) ปกติมี 1 ค่า
   * จำกัดแถวเพราะข้อความเดียวกันมีที่อื่นในหน้า: ภาษาอังกฤษ ป้ายสถานะ "Tenant" ใต้ชื่อผู้เช่า (components/TenantDetailHub.tsx บรรทัด 168 ถึง 169 ; en.ts บรรทัด 628)
   */
  titles: string[];
  /** แถวเมนูทุกแถวที่พบในโครงสร้างหน้าจอ เรียงจากบนลงล่างตามตำแหน่งบนจอ (แถวที่พบซ้ำจะมีชื่อซ้ำในรายการ) */
  menuOrder: HubSection[];
}

/** ข้อความภายในที่ใช้แยก "หมดเวลา" ออกจากข้อผิดพลาดอื่นของ browser.waitUntil */
const WAIT_TIMED_OUT = 'TenantHubScreen.waitUntilShown: timed out';

export class TenantHubScreen {
  // ---------- สถานะของหน้า (อ่านจากโครงสร้างหน้าจอ) ----------

  /** อ่านหน้ารวม 1 ครั้ง */
  async state(): Promise<TenantHubState> {
    const nodes = await readTapScreen();
    const rows = HUB_SECTIONS.flatMap((section) => menuRows(nodes, section).map((node) => ({ section, y: node.y })));
    const backs = find(nodes, BACK, exact(BACK)).filter((node) => node.visible);
    return {
      backShown: backs.length > 0,
      editShown: find(nodes, EDIT, exact(EDIT)).some((node) => node.visible),
      titles: [...new Set(find(nodes, TITLE, exact(TITLE)).filter((node) => node.visible && backs.some((back) => inRowOf(back, node))).map((node) => node.label))],
      menuOrder: rows.sort((a, b) => a.y - b.y).map((row) => row.section),
    };
  }

  /**
   * รอจนหน้ารวมขึ้น: มีแถวเมนูแถวแรก (ข้อมูลผู้เช่า) กับแถวที่ 2 (ข้อมูลห้อง) ในโครงสร้างหน้าจอ
   * ระหว่างที่แอปโหลดผู้เช่ากับบิล (GET /agent/tenants/:id กับ GET /bills/agent/tenants/:id) หน้านี้ยังไม่มีแถวเมนู
   */
  async waitUntilShown(timeoutMs: number): Promise<void> {
    try {
      await browser.waitUntil(
        async () => {
          const nodes = await readTapScreen();
          return menuRows(nodes, 'profile').length > 0 && menuRows(nodes, 'room').length > 0;
        },
        { timeout: timeoutMs, interval: 250, timeoutMsg: WAIT_TIMED_OUT },
      );
    } catch (error) {
      if (error instanceof Error && error.message === WAIT_TIMED_OUT) {
        throw new Error(`ไม่เห็นแถวเมนูของหน้ารวมของผู้เช่า ภายใน ${timeoutMs / 1000} วินาที`);
      }
      throw error;
    }
  }

  // ---------- การสั่งงาน ----------

  /** แตะปุ่ม Back บนหัวหน้าจอ เพื่อกลับไปรายการ (ไม่ส่งคำขอเขียน) */
  async tapBack(): Promise<void> {
    await safeTap(BACK.description, (nodes) => find(nodes, BACK, exact(BACK)).find((node) => node.visible));
  }
}
