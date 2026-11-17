/**
 * ข้อความของหน้าผู้เช่าของนายหน้า (รายการ หน้ารวมของผู้เช่า มุมมองงานค้าง) ที่ชุด tests-tenants ใช้
 *
 * ที่มา: packages/i18n/src/locales/th.ts กับ en.ts ที่ qa/e2e 4bb69d3 (เลขบรรทัดเดียวกันทั้ง 2 ไฟล์ เขียนไว้ท้ายแต่ละค่า)
 * หน้าจอจริงที่เห็นแล้วมีแต่ภาษาไทย (ขั้นที่ 57 รอบ 17 พ.ย. 2026) ค่าภาษาอังกฤษมาจากไฟล์คำแปลอย่างเดียว ยังไม่เคยรันกับแอปภาษาอังกฤษ
 *
 * ข้อความที่มีช่องเติมค่า (เช่น "ดูผู้เช่า {name}") เก็บเป็นข้อความเต็มตามไฟล์คำแปล แล้วแยกส่วนหน้ากับส่วนหลังของช่องด้วย around()
 * เพื่อให้เห็นว่าค่ามาจากคีย์ไหนโดยไม่ต้องเทียบทีละตัวอักษร
 *
 * คำซ้ำที่ต้องระวัง
 *   - ไทย: "ผู้เช่าแล้ว" เป็นทั้งชิปตัวกรองและป้ายสถานะท้ายแถว ; "กำลังทำสัญญา" เช่นกัน
 *   - อังกฤษ: "All tenants" เป็นทั้งแถบมุมมอง (ตามด้วยจำนวน) และบรรทัดรองของหัวหน้าจอ ; "Tenant" เป็นทั้งชิป ป้ายสถานะ และหัวเรื่องของหน้ารวม
 *   ไฟล์หน้าจอจึงแยกด้วยรูปแบบของป้ายทั้งก้อน (มีจำนวนต่อท้ายหรือไม่) กับชนิดของชิ้นส่วน ไม่ใช่ด้วยคำอย่างเดียว
 */
import type { AppLanguage } from '../config/env';

/** มุมมองของรายการ */
export const TENANT_VIEWS = ['work', 'all'] as const;
export type TenantView = (typeof TENANT_VIEWS)[number];

/** ชิปตัวกรองของมุมมองทั้งหมด เรียงตามที่แสดง (TenantDirectoryBody.tsx บรรทัด 68 ถึง 72) */
export const TENANT_FILTERS = ['all', 'signing', 'active'] as const;
export type TenantFilter = (typeof TENANT_FILTERS)[number];

/** กระเบื้องของมุมมองงานค้าง เรียงตามที่แสดง (TenantWorkBody.tsx บรรทัด 60 ถึง 65) */
export const WORK_TILES = ['slip', 'overdue', 'signing', 'renewal'] as const;
export type WorkTile = (typeof WORK_TILES)[number];

/** แถวเมนูของหน้ารวมของผู้เช่า เรียงจากบนลงล่าง (TenantDetailHub.tsx บรรทัด 217 ถึง 382) */
export const HUB_SECTIONS = ['profile', 'room', 'contracts', 'bills', 'payments', 'attachments'] as const;
export type HubSection = (typeof HUB_SECTIONS)[number];

/**
 * ป้ายของปุ่มกลับบนหัวหน้าจอ เขียนตายตัวในโค้ดของแอป เหมือนกันทุกภาษา
 * (packages/ui/src/components/MobileSectionHeader.tsx บรรทัด 90 ที่ qa/e2e 4bb69d3 ; เห็นบนเครื่องจริงในขั้นที่ 57 รอบ 17 พ.ย. 2026)
 * ป้ายของปุ่ม Menu บนหัวหน้าจอรายการอยู่ที่ FIXED_LABELS.menu ของ src/labels/session.ts
 */
export const HEADER_BACK_LABEL = 'Back';

export interface TenantsLabels {
  /**
   * หัวเรื่องของหัวหน้าจอรายการ: mobile.screens.clients บรรทัด 87
   * (app/index.tsx บรรทัด 858 เรียก getScreenTitle ซึ่งคืนค่านี้เมื่อแท็บเป็น clients บรรทัด 159 ถึง 160)
   */
  listTitle: string;
  /** แถบมุมมอง 2 ปุ่ม: agent.tenants.list.tabWork / tabAll ป้ายบนจอ = "<ข้อความ> <จำนวน>" (MobileSegmentedTabs.tsx บรรทัด 63) */
  viewTabs: Record<TenantView, string>;
  /** บรรทัดรองของหัวหน้าจอรายการ: list.subtitleWork / subtitleAll (app/index.tsx บรรทัด 867 ถึง 868) */
  subtitles: Record<TenantView, string>;
  /** ชิปตัวกรอง: list.filterAll / filterSigning / filterActive ป้ายบนจอ = "<ข้อความ> <จำนวน>" (MobileFilterChip.tsx บรรทัด 59) */
  filters: Record<TenantFilter, string>;
  /** placeholder ของช่องค้นหาของมุมมองทั้งหมด: list.searchAll (TenantDirectoryBody.tsx บรรทัด 111) */
  searchPlaceholder: string;
  /** ป้ายของแถวผู้เช่า: list.viewTenant ตามด้วย ", <ป้ายสถานะ>" ในมุมมองทั้งหมด (TenantDirectoryBody.tsx บรรทัด 161) */
  viewTenant: string;
  /** ป้ายของหัวกลุ่ม: list.groupToggle (TenantDirectoryBody.tsx บรรทัด 136 ถึง 138) */
  groupToggle: string;
  /** บรรทัดท้ายรายการ: list.showing (TenantDirectoryBody.tsx บรรทัด 206) */
  showing: string;
  /** ข้อความเมื่อไม่มีแถวที่แสดง: common.noData (TenantDirectoryBody.tsx บรรทัด 201) */
  noData: string;
  /** ปุ่มล้างคำค้น: agent.tenants.clearSearch (TenantDirectoryBody.tsx บรรทัด 113) */
  clearSearch: string;
  /** ชื่อกระเบื้องของมุมมองงานค้าง: list.tileSlip / tileOverdue / tileSigning / tileRenewal ป้ายบนจอ = "<ชื่อ> <จำนวน>, <คำอธิบาย>" (TenantWorkBody.tsx บรรทัด 140) */
  tiles: Record<WorkTile, string>;
  /** หัวข้อของรายการงาน: list.workTitle (TenantWorkBody.tsx บรรทัด 179) */
  workTitle: string;
  /** ข้อความเมื่อไม่มีแถวงานและไม่ได้กรอง: list.workEmpty (TenantWorkBody.tsx บรรทัด 255) */
  workEmpty: string;
  /** หัวเรื่องของหน้ารวมของผู้เช่า: agent.tenants.detail.title (AgentTenantsScreen.tsx บรรทัด 346) */
  hubTitle: string;
  /** ปุ่มแก้ไขบนหัวหน้าจอของหน้ารวม: agent.tenants.edit */
  editTenant: string;
  /** ชื่อแถวเมนูของหน้ารวม: detail.sectionProfile ถึง sectionAttachments ป้ายบนจอ = "<ชื่อ>, <สรุป>[, <ป้ายสถานะ>]" (TenantDetailParts.tsx บรรทัด 69) */
  hubSections: Record<HubSection, string>;
}

const TH: TenantsLabels = {
  listTitle: 'ผู้เช่า', // mobile.screens.clients บรรทัด 87
  viewTabs: { work: 'งานค้าง', all: 'ผู้เช่าทั้งหมด' }, // บรรทัด 801, 802
  subtitles: { work: 'จัดการผู้เช่าและงานที่ต้องติดตาม', all: 'รายชื่อผู้เช่าทั้งหมด' }, // 799, 800
  filters: { all: 'ทั้งหมด', signing: 'กำลังทำสัญญา', active: 'ผู้เช่าแล้ว' }, // 850, 851, 852
  searchPlaceholder: 'ชื่อ เบอร์ โครงการ ห้อง เลขสัญญา', // 829
  viewTenant: 'ดูผู้เช่า {name}', // 854
  groupToggle: '{property}, {count} คน', // 848
  showing: 'แสดง {shown} จาก {total} คน', // 853
  noData: 'ไม่มีข้อมูล', // 16
  clearSearch: 'ล้างคำค้นหา', // 568
  tiles: { slip: 'รอตรวจสลิป', overdue: 'ค้างชำระ', signing: 'รอลงนาม', renewal: 'ใกล้ครบสัญญา' }, // 815, 817, 819, 821
  workTitle: 'งานที่ต้องจัดการ', // 824
  workEmpty: 'ไม่มีงานค้างตอนนี้', // 845
  hubTitle: 'ผู้เช่า', // 624
  editTenant: 'แก้ไขข้อมูลผู้เช่า', // 563
  hubSections: {
    profile: 'ข้อมูลผู้เช่า', // 656
    room: 'ข้อมูลห้อง', // 657
    contracts: 'สัญญา', // 658
    bills: 'บิล', // 659
    payments: 'ข้อมูลชำระเงิน', // 660
    attachments: 'เอกสารแนบ', // 664
  },
};

const EN: TenantsLabels = {
  listTitle: 'Tenants', // mobile.screens.clients บรรทัด 87
  viewTabs: { work: 'To do', all: 'All tenants' }, // บรรทัด 801, 802
  subtitles: { work: 'Manage tenants and follow-ups', all: 'All tenants' }, // 799, 800
  filters: { all: 'All', signing: 'Signing contract', active: 'Tenant' }, // 850, 851, 852
  searchPlaceholder: 'Name, phone, project, room, contract no.', // 829
  viewTenant: 'View tenant {name}', // 854
  groupToggle: '{property}, {count} people', // 848
  showing: 'Showing {shown} of {total}', // 853
  noData: 'No data', // 16
  clearSearch: 'Clear search', // 568
  tiles: { slip: 'Slips to review', overdue: 'Overdue', signing: 'Awaiting signatures', renewal: 'Lease ending' }, // 815, 817, 819, 821
  workTitle: 'Work to handle', // 824
  workEmpty: 'Nothing to do right now', // 845
  hubTitle: 'Tenant', // 624
  editTenant: 'Edit tenant', // 563
  hubSections: {
    profile: 'Tenant details', // 656
    room: 'Room details', // 657
    contracts: 'Contracts', // 658
    bills: 'Bills', // 659
    payments: 'Payments', // 660
    attachments: 'Attachments', // 664
  },
};

const ALL: Record<AppLanguage, TenantsLabels> = { th: TH, en: EN };

/** ข้อความในภาษาที่ระบุ ใช้เป็นค่าที่คาดในเทส */
export function tenantsLabelsFor(language: AppLanguage): TenantsLabels {
  return ALL[language];
}

/** ข้อความเดียวกันในทุกภาษาที่ชุดเทสรู้จัก ใช้หาชิ้นส่วน (เหตุผลเดียวกับ sessionInEveryLanguage) */
export function tenantsInEveryLanguage(pick: (labels: TenantsLabels) => string): string[] {
  return [...new Set(Object.values(ALL).map(pick))];
}

/**
 * ส่วนหน้ากับส่วนหลังของช่องเติมค่าในข้อความ เช่น around('ดูผู้เช่า {name}', 'name') ได้ { before: 'ดูผู้เช่า ', after: '' }
 * โยน error ถ้าข้อความไม่มีช่องนั้น (ไฟล์คำแปลเปลี่ยนรูปแบบ)
 */
export function around(template: string, slot: string): { before: string; after: string } {
  const mark = `{${slot}}`;
  const at = template.indexOf(mark);
  if (at < 0) throw new Error(`ข้อความ "${template}" ไม่มีช่อง ${mark}`);
  return { before: template.slice(0, at), after: template.slice(at + mark.length) };
}
