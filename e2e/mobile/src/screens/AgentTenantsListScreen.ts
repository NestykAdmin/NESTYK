/**
 * หน้ารายการผู้เช่าของนายหน้า (Page Object): แถบมุมมอง 2 ปุ่ม มุมมองผู้เช่าทั้งหมด และมุมมองงานค้าง
 *
 * คลาสนี้ไม่ตรวจผล (ไม่มี expect) การตรวจอยู่ในไฟล์เทส คลาสนี้อ่านหน้าจอเป็นค่าที่ไม่มีข้อมูลส่วนบุคคล (จำนวน สถานะถูกเลือก ข้อความของแอป)
 * ป้ายของแถวกับหัวกลุ่มมีชื่อผู้เช่ากับชื่อโครงการ คลาสนี้จึงไม่คืนป้ายเหล่านั้น และไม่ใส่ในข้อความ error
 *
 * ที่มาของหน้าจอ (qa/e2e 4bb69d3)
 *   - แถบมุมมอง: apps/consumer-app/components/AgentTenantsScreen.tsx บรรทัด 808 ถึง 815 ป้าย = "<ชื่อ> <จำนวน>" (packages/ui/src/components/MobileSegmentedTabs.tsx บรรทัด 63)
 *     จำนวนเป็น "–" ระหว่างโหลด (AgentTenantsScreen.tsx บรรทัด 810 ถึง 811)
 *   - มุมมองทั้งหมด: components/TenantDirectoryBody.tsx ช่องค้นหา 108 ถึง 114 ชิป 115 ถึง 125 หัวกลุ่ม 129 ถึง 149 แถว 150 ถึง 190 ข้อความว่าง 199 ถึง 203 บรรทัดท้าย 204 ถึง 208
 *   - มุมมองงานค้าง: components/TenantWorkBody.tsx กระเบื้อง 127 ถึง 172 หัวข้อ 179 แถวงาน 210 ถึง 250 ข้อความว่าง 255
 *     เหนือกระเบื้องมีรายการเตือน (components/ContractReminderList.tsx) ซึ่งคลาสนี้ไม่อ่านและไม่แตะ (แตะแล้วเปิดหน้าสัญญาหรือหน้าการชำระ)
 * สิ่งที่เห็นบนเครื่องจริง (ขั้นที่ 57 รอบ 17 พ.ย. 2026 ภาษาไทย)
 *   - แถบมุมมองเป็นชนิด Other ปุ่มที่เลือกมี traits "Selected" ; ชิป หัวกลุ่ม แถว กระเบื้อง เป็นชนิด Button (ชิปที่เลือกมี traits "Selected, Button")
 *   - ช่องค้นหาเป็น TextField ที่ไม่มีป้าย (มีแต่ placeholder) และเป็น TextField ตัวเดียวของมุมมองทั้งหมด
 *   - แถวที่อยู่นอกจอยังอยู่ในโครงสร้างหน้าจอ (10 แถว มองเห็น 5) การนับแถวจึงนับจากทั้งโครงสร้าง ยังไม่รู้ว่าจริงกับรายการที่ยาวมากหรือไม่
 *   - ข้อความ (StaticText) ถูกรายงานซ้อน 2 ชิ้น คลาสนี้จึงถามว่า "มีหรือไม่" ไม่นับจำนวนข้อความ
 *   - แถวผู้เช่ากับแถวเตือนถูกรายงานเป็น Button ชิ้นเดียวต่อแถว (ปุ่มที่ซ้อนอยู่ในแถวงานยังไม่เคยเห็น เพราะบัญชีของรอบนั้นไม่มีแถวงาน)
 *   - ช่องค้นหา: attribute placeholderValue เป็นข้อความ list.searchAll ; มุมมองงานค้างก็มี TextField 1 ช่องของตัวเอง (คนละ placeholder)
 *   - หัวเรื่องอยู่แถวเดียวกับปุ่ม Menu (y=68 สูง 44) บรรทัดรองอยู่ใต้หัวเรื่อง และแท็บล่าง "ผู้เช่า" เป็นชนิด Other จึงไม่ปนกับหัวเรื่อง
 *
 * การหาชิ้นส่วน: ผ่าน nodesInSource ของ src/screens/locators.ts (testID ที่เสนอก่อน แล้วจึงข้อความ) ด้วยรูปแบบของป้ายทั้งก้อน
 *   เพราะป้ายมีจำนวนหรือชื่อที่เปลี่ยนตามข้อมูล testId ในไฟล์นี้คือชื่อที่ QA เสนอให้ทีมเพิ่ม ยังไม่มีในแอป
 * การแตะ: ผ่าน safeTap ของ src/support/safe-tap.ts (แตะด้วยพิกัดพร้อมกฎกันแตะผิดชิ้น เหตุผลอยู่ที่หัวไฟล์นั้น)
 *
 * สิ่งที่คลาสนี้ตั้งใจไม่มี: การแตะปุ่มสร้างผู้เช่า แถวเตือน กระเบื้อง แถวงาน (ทุกอย่างนี้เปิดฟอร์มหรือหน้าสัญญา)
 */
import {
  around,
  TENANT_FILTERS,
  type TenantFilter,
  TENANT_VIEWS,
  type TenantView,
  tenantsInEveryLanguage,
  WORK_TILES,
  type WorkTile,
} from '../labels/tenants';
import { FIXED_LABELS } from '../labels/session';
import { isSelected } from '../support/page-source';
import { inRowOf, isTappable, readTapScreen, safeTap, type TapNode } from '../support/safe-tap';
import { type ElementSpec, nodesInSource } from './locators';

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const anyOf = (texts: readonly string[]): string => `(?:${texts.map(escapeRegExp).join('|')})`;

/** ป้ายแบบ "<ข้อความ> <จำนวน>" ของข้อความชุดหนึ่ง (ทุกภาษา) จับจำนวนไว้ในกลุ่มที่ 1 */
const countedLabel = (texts: readonly string[]): RegExp => new RegExp(`^${anyOf(texts)} ([0-9]+)$`);

const VIEW_TAB_PATTERN: Record<TenantView, RegExp> = Object.fromEntries(
  TENANT_VIEWS.map((view) => [view, countedLabel(tenantsInEveryLanguage((labels) => labels.viewTabs[view]))]),
) as Record<TenantView, RegExp>;
const FILTER_PATTERN: Record<TenantFilter, RegExp> = Object.fromEntries(
  TENANT_FILTERS.map((key) => [key, countedLabel(tenantsInEveryLanguage((labels) => labels.filters[key]))]),
) as Record<TenantFilter, RegExp>;
/** ป้ายของกระเบื้อง: "<ชื่อ> <จำนวน>, <คำอธิบาย>" (TenantWorkBody.tsx บรรทัด 140) */
const TILE_PATTERN: Record<WorkTile, RegExp> = Object.fromEntries(
  WORK_TILES.map((tile) => [tile, new RegExp(`^${anyOf(tenantsInEveryLanguage((labels) => labels.tiles[tile]))} ([0-9]+), `)]),
) as Record<WorkTile, RegExp>;

/** ส่วนหน้าของป้ายแถวผู้เช่าในทุกภาษา เช่น "ดูผู้เช่า " */
const ROW_PREFIXES = tenantsInEveryLanguage((labels) => around(labels.viewTenant, 'name').before);
/** ป้ายของหัวกลุ่มลงท้ายด้วย ", <จำนวน><ส่วนหลัง>" เช่น ", 1 คน" */
const GROUP_PATTERN = new RegExp(`, ([0-9]+)${anyOf(tenantsInEveryLanguage((labels) => around(labels.groupToggle, 'count').after))}$`);
/** บรรทัดท้ายรายการในทุกภาษา จับจำนวนที่แสดงกับจำนวนทั้งหมด */
const SHOWING_PATTERNS = tenantsInEveryLanguage((labels) => labels.showing).map(
  (template) => new RegExp(`^${escapeRegExp(template).replace('\\{shown\\}', '([0-9]+)').replace('\\{total\\}', '([0-9]+)')}$`),
);

const startsWithRowPrefix = (label: string): boolean => ROW_PREFIXES.some((prefix) => label.startsWith(prefix) && label.length > prefix.length);
/** แถวของมุมมองทั้งหมด: ป้ายมี ", <ป้ายสถานะ>" ต่อท้ายชื่อ (TenantDirectoryBody.tsx บรรทัด 161) แถวงานไม่มี (TenantWorkBody.tsx บรรทัด 217) */
const isDirectoryRow = (node: TapNode): boolean => startsWithRowPrefix(node.label) && node.label.includes(', ');
const isWorkRow = (node: TapNode): boolean => startsWithRowPrefix(node.label) && !node.label.includes(', ');

const BUTTON = ['XCUIElementTypeButton'] as const;
const TEXT = ['XCUIElementTypeStaticText'] as const;

function viewTabSpec(view: TenantView): ElementSpec {
  const labels = tenantsInEveryLanguage((all) => all.viewTabs[view]);
  return { description: `แถบมุมมอง "${labels[0]}"`, testId: `tenants.viewTab.${view}`, labels, types: ['XCUIElementTypeOther'] };
}
function filterSpec(key: TenantFilter): ElementSpec {
  const labels = tenantsInEveryLanguage((all) => all.filters[key]);
  return { description: `ชิปตัวกรอง "${labels[0]}"`, testId: `tenants.filter.${key}`, labels, types: BUTTON };
}
function tileSpec(tile: WorkTile): ElementSpec {
  const labels = tenantsInEveryLanguage((all) => all.tiles[tile]);
  return { description: `กระเบื้อง "${labels[0]}"`, testId: `tenants.tile.${tile}`, labels, types: BUTTON };
}
const ROW: ElementSpec = { description: 'แถวผู้เช่า', testId: 'tenants.row', labels: ROW_PREFIXES, types: BUTTON };
const GROUP: ElementSpec = { description: 'หัวกลุ่มของรายการผู้เช่า', testId: 'tenants.group', labels: tenantsInEveryLanguage((all) => all.groupToggle), types: BUTTON };
const SHOWING: ElementSpec = { description: 'บรรทัดท้ายรายการ', testId: 'tenants.showing', labels: tenantsInEveryLanguage((all) => all.showing), types: TEXT };
const NO_DATA: ElementSpec = { description: 'ข้อความเมื่อไม่มีแถวที่แสดง', testId: 'tenants.empty', labels: tenantsInEveryLanguage((all) => all.noData), types: TEXT };
const CLEAR_SEARCH: ElementSpec = { description: 'ปุ่มล้างคำค้น', testId: 'tenants.search.clear', labels: tenantsInEveryLanguage((all) => all.clearSearch), types: BUTTON };
/** ปุ่ม Menu บนหัวหน้าจอรายการ (spec เดียวกับ MENU_BUTTON ของ AgentHomeScreen.ts) ใช้เป็นตัวอ้างอิงแถวของหัวเรื่อง ไฟล์นี้ไม่แตะปุ่มนี้ */
const HEADER_MENU: ElementSpec = { description: 'ปุ่ม Menu บนหัวหน้าจอรายการผู้เช่า', testId: 'header.menu', labels: [FIXED_LABELS.menu], types: BUTTON };
/** ช่องค้นหาของมุมมองทั้งหมด: ไม่มีป้าย หาด้วย placeholder (list.searchAll) */
const SEARCH: ElementSpec = {
  description: 'ช่องค้นหาของมุมมองผู้เช่าทั้งหมด',
  testId: 'tenants.search',
  labels: tenantsInEveryLanguage((all) => all.searchPlaceholder),
  types: ['XCUIElementTypeTextField'],
};
const TITLE: ElementSpec = { description: 'หัวเรื่องของหัวหน้าจอรายการผู้เช่า', testId: 'tenants.title', labels: tenantsInEveryLanguage((all) => all.listTitle), types: TEXT };
const SUBTITLE: ElementSpec = {
  description: 'บรรทัดรองของหัวหน้าจอรายการผู้เช่า',
  testId: 'tenants.subtitle',
  labels: [...new Set(TENANT_VIEWS.flatMap((view) => tenantsInEveryLanguage((all) => all.subtitles[view])))],
  types: TEXT,
};
const WORK_TITLE: ElementSpec = { description: 'หัวข้อของรายการงาน', testId: 'tenants.work.title', labels: tenantsInEveryLanguage((all) => all.workTitle), types: TEXT };
const WORK_EMPTY: ElementSpec = { description: 'ข้อความเมื่อไม่มีแถวงาน', testId: 'tenants.work.empty', labels: tenantsInEveryLanguage((all) => all.workEmpty), types: TEXT };

/**
 * บรรทัดรองของหัวหน้าจอถูกแสดงเป็นตัวพิมพ์ใหญ่ด้วย style textTransform: 'uppercase' (packages/ui/src/components/MobileSectionHeader.tsx บรรทัด 243)
 * iOS จึงรายงานข้อความอังกฤษเป็นตัวพิมพ์ใหญ่ (เห็นกับป้ายพื้นที่ทำงานในขั้นที่ 35 รอบภาษาอังกฤษ: ดู isWorkspaceLabel ใน AgentHomeScreen.ts)
 * จึงเทียบโดยไม่สนตัวพิมพ์ อักษรไทยไม่มีตัวพิมพ์ใหญ่ ผลของภาษาไทยจึงเหมือนเทียบตรงตัว
 */
const SUBTITLE_TEXTS = SUBTITLE.labels.map((text) => text.toLowerCase());
const isSubtitle = (node: TapNode): boolean => SUBTITLE_TEXTS.includes(node.label.toLowerCase());

/** ปุ่ม Menu ที่มองเห็นบนหัวหน้าจอ */
const shownMenus = (nodes: readonly TapNode[]): TapNode[] => find(nodes, HEADER_MENU, (node) => HEADER_MENU.labels.includes(node.label)).filter((node) => node.visible);

/** หัวเรื่องบนหัวหน้าจอ: ข้อความที่ตรง และอยู่แถวเดียวกับปุ่ม Menu ที่มองเห็น (ถ้าไม่พบปุ่ม Menu ได้รายการว่าง) */
function headerTitles(nodes: readonly TapNode[]): string[] {
  const menus = shownMenus(nodes);
  const titles = find(nodes, TITLE, (node) => TITLE.labels.includes(node.label)).filter((node) => node.visible && menus.some((menu) => inRowOf(menu, node)));
  return [...new Set(titles.map((node) => node.label))];
}

/** ปุ่มกดได้หรือไม่: ดูทั้ง attribute enabled และ traits (ขั้นที่ 57 รอบ 17 พ.ย. 2026: กระเบื้องที่กดไม่ได้มี traits "NotEnabled, Button") */
const isEnabled = (node: TapNode): boolean => node.enabled && !/\bNotEnabled\b/.test(node.traits);

/** ชิ้นส่วนของ spec ที่ป้ายตรงรูปแบบ (nodesInSource คืนชิ้นเดียวกับที่ส่งเข้าไป จึงยังเป็น TapNode) */
const find = (nodes: readonly TapNode[], spec: ElementSpec, matches: (node: TapNode) => boolean): TapNode[] =>
  nodesInSource(nodes, spec, (node) => matches(node as TapNode)) as TapNode[];
/** ตัวแรกที่มองเห็น ถ้าไม่มีตัวที่มองเห็น ใช้ตัวแรก (ให้ safeTap บอกเหตุว่าแตะไม่ได้เพราะอะไร) */
const firstShown = (found: readonly TapNode[]): TapNode | undefined => found.find((node) => node.visible) ?? found[0];

/** จำนวนกับสถานะถูกเลือกของแถบหรือชิป 1 ตัว */
export interface CountedControl {
  count: number;
  selected: boolean;
}

/** สิ่งที่อ่านได้จากหน้ารายการ ณ การอ่าน 1 ครั้ง (ไม่มีชื่อ เบอร์ หรือป้ายของแถว) */
export interface TenantsListState {
  /** แถบมุมมองแต่ละปุ่ม undefined = ไม่พบ พบมากกว่า 1 ชิ้น หรือจำนวนยังไม่เป็นตัวเลข (กำลังโหลด) */
  viewTabs: Record<TenantView, CountedControl | undefined>;
  /** ชิปตัวกรองแต่ละตัว undefined = ไม่พบหรือพบมากกว่า 1 ชิ้น (มุมมองงานค้างไม่มีชิปชุดนี้) */
  filters: Record<TenantFilter, CountedControl | undefined>;
  /** พบปุ่ม Menu ที่มองเห็นบนหัวหน้าจอ (ตัวอ้างอิงแถวของหัวเรื่อง ถ้าไม่พบ titles จะว่าง) */
  menuShown: boolean;
  /**
   * หัวเรื่องของหัวหน้าจอที่มองเห็น (ข้อความของแอป ที่อยู่แถวเดียวกับปุ่ม Menu) ปกติมี 1 ค่า
   * ภาษาไทย: ข้อความนี้ ("ผู้เช่า") ซ้ำกับหัวเรื่องของหน้ารวมของผู้เช่า แต่หน้ารวมไม่มีปุ่ม Menu (มีปุ่ม Back แทน) ค่านี้จึงว่างเมื่ออยู่ในหน้ารวม
   */
  titles: string[];
  /** บรรทัดรองของหัวหน้าจอที่มองเห็น ตามที่ iOS รายงาน (ภาษาอังกฤษเป็นตัวพิมพ์ใหญ่: ดู isSubtitle) ปกติมี 1 ค่า ไฟล์เทสเทียบโดยไม่สนตัวพิมพ์ */
  subtitles: string[];
  /** จำนวนแถวของมุมมองทั้งหมด (ป้ายมีสถานะต่อท้าย) ในโครงสร้างหน้าจอ รวมแถวที่อยู่นอกจอ */
  rowCount: number;
  /** จำนวนแถวงาน (ป้ายไม่มีสถานะต่อท้าย) ในโครงสร้างหน้าจอ */
  workRowCount: number;
  /** จำนวนในป้ายของหัวกลุ่มแต่ละกลุ่ม ตามลำดับในโครงสร้างหน้าจอ */
  groupCounts: number[];
  /** จำนวนในบรรทัดท้ายรายการ undefined = ไม่มีบรรทัดนี้ */
  showing: { shown: number; total: number } | undefined;
  /** มีข้อความ "ไม่มีข้อมูล" ในโครงสร้างหน้าจอ */
  noDataShown: boolean;
  /** มีปุ่มล้างคำค้น (แสดงเมื่อช่องค้นหามีข้อความ: MobileListSearchRow.tsx บรรทัด 68) */
  clearSearchShown: boolean;
  /** กระเบื้องแต่ละชนิดที่พบในโครงสร้างหน้าจอ (ปกติชนิดละ 1 ใบ) พร้อมจำนวนบนกระเบื้องและสถานะกดได้ */
  tiles: Record<WorkTile, { count: number; enabled: boolean }[]>;
  /** มีหัวข้อของรายการงาน / ข้อความเมื่อไม่มีแถวงาน ในโครงสร้างหน้าจอ */
  workTitleShown: boolean;
  workEmptyShown: boolean;
}

function counted(found: readonly TapNode[], pattern: RegExp): CountedControl | undefined {
  if (found.length !== 1) return undefined;
  const match = pattern.exec(found[0].label);
  return match === null ? undefined : { count: Number(match[1]), selected: isSelected(found[0]) };
}

function stateOf(nodes: readonly TapNode[]): TenantsListState {
  const rows = find(nodes, ROW, (node) => startsWithRowPrefix(node.label));
  const showingLabels = find(nodes, SHOWING, (node) => SHOWING_PATTERNS.some((pattern) => pattern.test(node.label))).map((node) => node.label);
  const showingMatch = showingLabels.length === 0 ? null : (SHOWING_PATTERNS.map((pattern) => pattern.exec(showingLabels[0])).find((match) => match !== null) ?? null);
  return {
    viewTabs: Object.fromEntries(
      TENANT_VIEWS.map((view) => [view, counted(find(nodes, viewTabSpec(view), (node) => VIEW_TAB_PATTERN[view].test(node.label)), VIEW_TAB_PATTERN[view])]),
    ) as TenantsListState['viewTabs'],
    filters: Object.fromEntries(
      TENANT_FILTERS.map((key) => [key, counted(find(nodes, filterSpec(key), (node) => FILTER_PATTERN[key].test(node.label)), FILTER_PATTERN[key])]),
    ) as TenantsListState['filters'],
    menuShown: shownMenus(nodes).length > 0,
    titles: headerTitles(nodes),
    subtitles: [...new Set(find(nodes, SUBTITLE, isSubtitle).filter((node) => node.visible).map((node) => node.label))],
    rowCount: rows.filter(isDirectoryRow).length,
    workRowCount: rows.filter(isWorkRow).length,
    groupCounts: find(nodes, GROUP, (node) => GROUP_PATTERN.test(node.label) && !startsWithRowPrefix(node.label)).map((node) => Number(GROUP_PATTERN.exec(node.label)?.[1])),
    showing: showingMatch === null ? undefined : { shown: Number(showingMatch[1]), total: Number(showingMatch[2]) },
    noDataShown: find(nodes, NO_DATA, (node) => NO_DATA.labels.includes(node.label)).length > 0,
    clearSearchShown: find(nodes, CLEAR_SEARCH, (node) => CLEAR_SEARCH.labels.includes(node.label)).length > 0,
    tiles: Object.fromEntries(
      WORK_TILES.map((tile) => [
        tile,
        find(nodes, tileSpec(tile), (node) => TILE_PATTERN[tile].test(node.label)).map((node) => ({ count: Number(TILE_PATTERN[tile].exec(node.label)?.[1]), enabled: isEnabled(node) })),
      ]),
    ) as TenantsListState['tiles'],
    workTitleShown: find(nodes, WORK_TITLE, (node) => WORK_TITLE.labels.includes(node.label)).length > 0,
    workEmptyShown: find(nodes, WORK_EMPTY, (node) => WORK_EMPTY.labels.includes(node.label)).length > 0,
  };
}

/** ข้อความภายในที่ใช้แยก "หมดเวลา" ออกจากข้อผิดพลาดอื่นของ browser.waitUntil (วิธีเดียวกับ AgentHomeScreen) */
const WAIT_TIMED_OUT = 'AgentTenantsListScreen.waitUntilLoaded: timed out';

export class AgentTenantsListScreen {
  // ---------- สถานะของหน้า (อ่านจากโครงสร้างหน้าจอ) ----------

  /** อ่านหน้ารายการ 1 ครั้ง */
  async state(): Promise<TenantsListState> {
    return stateOf(await readTapScreen());
  }

  /**
   * รอจนรายการโหลดเสร็จ: แถบมุมมองทั้ง 2 ปุ่มมีจำนวนเป็นตัวเลข (ระหว่างโหลดเป็น "–" และหน้าแสดงตัวโหลดแทนรายการ)
   * แอปไม่มีเวลาตัดของคำขอ ถ้า GET /agent/tenants ไม่จบ ตัวโหลดจะแสดงไม่มีกำหนด (รอบ 17 พ.ย. 2026 เกิด 1 ใน 3 รอบ) ข้อความ error จึงบอกเรื่องนี้ตรง ๆ
   */
  async waitUntilLoaded(timeoutMs: number): Promise<void> {
    try {
      await browser.waitUntil(
        async () => {
          const { viewTabs } = await this.state();
          return viewTabs.work !== undefined && viewTabs.all !== undefined;
        },
        { timeout: timeoutMs, interval: 250, timeoutMsg: WAIT_TIMED_OUT },
      );
    } catch (error) {
      if (error instanceof Error && error.message === WAIT_TIMED_OUT) {
        throw new Error(`รายการผู้เช่าโหลดไม่เสร็จภายใน ${timeoutMs / 1000} วินาที (แถบมุมมองทั้ง 2 ปุ่มยังไม่มีจำนวนเป็นตัวเลข)`);
      }
      throw error;
    }
  }

  // ---------- การสั่งงาน ----------

  /** แตะแถบมุมมอง (กรองฝั่งแอป มุมมองงานค้างส่ง GET /agent/reminders เพิ่ม) */
  async tapViewTab(view: TenantView): Promise<void> {
    const spec = viewTabSpec(view);
    await safeTap(spec.description, (nodes) => firstShown(find(nodes, spec, (node) => VIEW_TAB_PATTERN[view].test(node.label))));
  }

  /** แตะชิปตัวกรองของมุมมองทั้งหมด (กรองฝั่งแอป ไม่ส่งคำขอ) */
  async tapFilter(key: TenantFilter): Promise<void> {
    const spec = filterSpec(key);
    await safeTap(spec.description, (nodes) => firstShown(find(nodes, spec, (node) => FILTER_PATTERN[key].test(node.label))));
  }

  /** แตะหัวกลุ่มแรกของมุมมองทั้งหมด เพื่อพับหรือกางกลุ่มนั้น (ไม่ส่งคำขอ) */
  async tapFirstGroup(): Promise<void> {
    await safeTap(`${GROUP.description}กลุ่มแรก`, (nodes) => firstShown(find(nodes, GROUP, (node) => GROUP_PATTERN.test(node.label) && !startsWithRowPrefix(node.label))));
  }

  /**
   * แตะแถวผู้เช่าแถวแรกของมุมมองทั้งหมดที่แตะได้ตามกฎของ safe-tap (เปิดหน้ารวมของผู้เช่า: ส่ง GET เท่านั้น)
   * เลือกเฉพาะแถวที่ป้ายมีสถานะต่อท้าย แถวงานกับแถวเตือนของมุมมองงานค้างจึงไม่ถูกเลือก
   */
  async tapFirstRow(): Promise<void> {
    await safeTap(`${ROW.description}แถวแรกของมุมมองทั้งหมด`, (nodes) => {
      const rows = find(nodes, ROW, (node) => startsWithRowPrefix(node.label)).filter(isDirectoryRow);
      return rows.find((row) => isTappable(nodes, row)) ?? rows[0];
    });
  }

  /**
   * พิมพ์ข้อความในช่องค้นหาของมุมมองทั้งหมด (กรองฝั่งแอป ไม่ส่งคำขอ: TenantDirectoryBody.tsx บรรทัด 59 ถึง 66)
   * ช่องค้นหาไม่มีป้าย จึงยืนยันจากโครงสร้างหน้าจอก่อนว่าหน้านี้มีช่องกรอก (TextField) ช่องเดียว มองเห็นอยู่
   *   และเป็นช่องค้นหา (testID ที่เสนอ หรือ placeholder ตรงกับ list.searchAll) แล้วจึงสั่งพิมพ์ ถ้าไม่ตรง หยุดโดยไม่พิมพ์ (กันการพิมพ์ลงช่องของหน้าอื่น)
   * ข้อควรรู้ของเครื่องจำลอง (หัวไฟล์ src/support/keyboard.ts ขั้นที่ 29 กับ 30): ช่องที่ซ่อนตัวอักษรรับตัวอักษรอังกฤษไม่ครบเมื่อแป้นพิมพ์เป็นภาษาไทย
   *   ส่วนช่องที่แสดงตัวอักษรรับครบ ช่องค้นหานี้เป็นช่องที่แสดงตัวอักษร จึงคาดว่ารับครบ แต่ยังไม่เคยลองกับช่องนี้บนเครื่องจริง
   */
  async typeSearch(text: string): Promise<void> {
    const nodes = await readTapScreen();
    const fields = nodes.filter((node) => node.type === 'TextField');
    const search = find(nodes, SEARCH, (node) => SEARCH.labels.includes(node.placeholder)).filter((node) => node.visible);
    if (fields.length !== 1 || search.length !== 1) {
      throw new Error(`คาดว่าหน้านี้มีช่องกรอก 1 ช่องและเป็นช่องค้นหาของมุมมองผู้เช่าทั้งหมด แต่พบช่องกรอก ${fields.length} ช่อง ที่เป็นช่องค้นหา ${search.length} ช่อง จึงไม่พิมพ์คำค้น`);
    }
    // $$('XCUIElementTypeTextField') = หาทุกชิ้นส่วนชนิดช่องกรอก (หาด้วยชื่อชนิดของ iOS เพราะช่องนี้ไม่มี accessibility id ให้หาด้วย ~ค่า)
    const elements = await $$('XCUIElementTypeTextField').getElements();
    if (elements.length !== 1) throw new Error(`ตัวขับพบช่องกรอก ${elements.length} ช่อง ไม่ตรงกับโครงสร้างหน้าจอที่เพิ่งอ่าน (1 ช่อง) จึงไม่พิมพ์คำค้น`);
    await elements[0].setValue(text);
  }

  /** แตะปุ่มล้างคำค้น (ล้างข้อความในช่องค้นหา ไม่ส่งคำขอ) */
  async tapClearSearch(): Promise<void> {
    await safeTap(CLEAR_SEARCH.description, (nodes) => firstShown(find(nodes, CLEAR_SEARCH, (node) => CLEAR_SEARCH.labels.includes(node.label))));
  }
}
