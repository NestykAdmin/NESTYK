/**
 * การแตะด้วยพิกัดแบบมีกฎกันแตะผิดชิ้น สำหรับหน้าที่มีปุ่มซึ่งแตะครั้งเดียวก็เขียนข้อมูล
 *
 * ทำไมหน้าผู้เช่าของนายหน้าไม่ใช้ tap() ของ src/screens/locators.ts
 *   - หน้ารวมของผู้เช่ามีปุ่มที่แตะครั้งเดียวก็เขียนฐานข้อมูล เช่น ปุ่มบันทึกไม่ต่อสัญญา
 *     (apps/consumer-app/components/TenantDetailHub.tsx บรรทัด 260 ถึง 266 -> AgentTenantsScreen.tsx บรรทัด 565 ถึง 570 ที่ qa/e2e 4bb69d3)
 *     และ API ที่ใช้เทสต่อฐานข้อมูลที่ทีมใช้ร่วมกัน การแตะผิดชิ้น 1 ครั้งจึงเขียนข้อมูลจริง
 *   - ป้ายของแถวมีชื่อผู้เช่า (เช่น "ดูผู้เช่า <ชื่อ>, <สถานะ>") tap() หาด้วยข้อความกำกับแบบตรงตัว จึงใช้กับป้ายที่เปลี่ยนตามข้อมูลไม่ได้
 *     และข้อความ error ของตัวขับเมื่อชิ้นส่วนหายระหว่างแตะอาจมีป้ายนั้น (ข้อมูลส่วนบุคคล)
 *   วิธีของไฟล์นี้: ผู้เรียกเลือกชิ้นส่วนจากโครงสร้างหน้าจอที่อ่านมา แล้วไฟล์นี้แตะที่จุดกลางของชิ้นส่วนด้วยพิกัด (mobile: tap)
 *
 * แตะเมื่อครบทุกข้อ
 *   1) ชิ้นส่วนมองเห็น และจุดกลางอยู่ในจอ ห่างขอบบนกับขอบล่างตาม TAP_TOP_MARGIN กับ TAP_BOTTOM_MARGIN
 *   2) ไม่มีชิ้นส่วนที่กดได้ตัวอื่นทับจุดกลาง และไม่มีปุ่มอื่นอยู่ในระยะ BUTTON_CLEARANCE (กฎเต็มอยู่ที่ tapPoint)
 *   3) ไม่มีวงหมุนโหลด (ชนิด ActivityIndicator) บนจอ
 *   4) ทั้งหน้าจอ (ชนิด ป้าย traits ตำแหน่งของชิ้นส่วนที่มองเห็นทุกตัว) เหมือนเดิมติดต่อกันอย่างน้อย STABLE_MS
 * ข้อจำกัดที่เหลือ
 *   - ตั้งแต่ตัวขับอ่านหน้าจอครั้งสุดท้ายจนการแตะเสร็จ หน้าจออาจเปลี่ยนได้ กฎข้อ 3 กับ 4 ทำให้โอกาสนี้เล็กลง ไม่ได้ทำให้เป็นศูนย์
 *   - กฎข้อ 3 ยังไม่เคยเห็นทำงานบนเครื่องจริง: รอบ 17 พ.ย. 2026 ไม่มีการอ่านครั้งไหนที่เห็น ActivityIndicator (คำขอของหน้ารวมจบเร็วกว่าการอ่าน)
 *   - หน้าต่างถามของ iOS ไม่อยู่ในโครงสร้างหน้าจอของแอป กฎนี้จึงกันไม่ได้
 *   เทสที่ใช้ไฟล์นี้จึงยังต้องเลือกแตะเฉพาะชิ้นส่วนที่อยู่ห่างจากปุ่มที่เขียนข้อมูล (ดูหัวไฟล์ของ tests-tenants/agent-tenants.spec.ts)
 *
 * สิ่งที่เห็นบนเครื่องจริง (ขั้นที่ 57 รอบ 17 พ.ย. 2026 iPhone 18 Pro จำลอง iOS 27.0)
 *   - mobile: tap ด้วยพิกัดใช้ได้ และพิกัดในโครงสร้างหน้าจอเป็นหน่วยเดียวกับที่คำสั่งนี้ใช้
 *   - ชิ้นส่วนที่กดได้ของหน้าผู้เช่า (แถว แถบมุมมอง ชิป แท็บล่าง) ถูกรายงานว่าเป็น Button หรือ accessible ทุกตัว
 *   - แถบเลื่อนสีเหลืองของ MobileSegmentedTabs (packages/ui/src/components/MobileSegmentedTabs.tsx บรรทัด 53) ถูกรายงานเป็น Other ที่ไม่ accessible วางซ้อนปุ่มที่ถูกเลือก
 *     กฎข้อ 2 จึงนับเฉพาะชิ้นส่วนที่กดได้ ไม่นับชิ้นตกแต่ง
 *
 * ข้อความ error ของไฟล์นี้มีแค่คำเรียกชิ้นส่วนที่ผู้เรียกส่งมา เหตุ และชนิดของชิ้นส่วนที่ทับ ไม่มีป้ายหรือค่าของชิ้นส่วน
 * ค่า value ของชิ้นส่วนไม่ถูกเก็บ (เหตุผลเดียวกับ src/support/page-source.ts)
 */
import type { ScreenNode } from './page-source';

/**
 * ที่มาของตัวเลขในไฟล์นี้: เป็นค่าที่ QA เลือกตอนทำเครื่องมือสำรวจของขั้นที่ 57 (17 พ.ย. 2026) แล้วรันกับหน้าจอจริง 3 รอบ ไม่ใช่ค่าจากโค้ดของแอป
 *   ถ้าเทสแตะไม่ได้เพราะกฎเข้มเกิน ให้ดูเหตุในข้อความ error ก่อนแก้ตัวเลข การลดตัวเลขทำให้กฎหลวมลง ต้องผ่านการตรวจทาน
 */

/**
 * เวลารอสูงสุดให้ชิ้นส่วนพร้อมแตะ (รวมเวลารอวงหมุนหายและรอหน้าจอนิ่ง)
 * ที่มา: ต้องยาวกว่า STABLE_MS บวกเวลาโหลดของหน้ารวม (รอบ 17 พ.ย. 2026 คำขอของการ์ดในหน้ารวมจบใน 0.25 ถึง 0.5 วินาที) ค่านี้เผื่อ API ที่ช้า
 */
export const TAP_WAIT_MS = 25_000;
/**
 * ก่อนแตะ ทั้งหน้าจอต้องเหมือนเดิมติดต่อกันอย่างน้อยเท่านี้ (อ่านอย่างน้อย 2 ครั้ง)
 * ที่มา: ยาวกว่าภาพเคลื่อนไหวของแอปที่รู้ (หน้ารวมค่อย ๆ ปรากฏ 150 มิลลิวินาที: AgentTenantsScreen.tsx บรรทัด 548) หลายเท่า
 *   และยาวพอให้การ์ดของหน้ารวมที่โหลดทีหลังดันแถวลงก่อนแตะ (เหตุที่ต้องมีกฎนี้: ผลตรวจทานรอบที่ 2 ของเครื่องมือสำรวจ)
 */
const STABLE_MS = 1_500;
/** ช่วงเวลาระหว่างการอ่านโครงสร้างหน้าจอซ้ำ (ค่าเดียวกับ src/screens/locators.ts) */
const POLL_INTERVAL_MS = 250;
/** จุดที่แตะต้องห่างขอบบนของจออย่างน้อยเท่านี้ (แถบสถานะของเครื่อง) และห่างขอบล่างอย่างน้อยเท่านี้ (ขีดกลับหน้าหลักของ iOS) หน่วยเป็นจุดของจอ */
const TAP_TOP_MARGIN = 50;
const TAP_BOTTOM_MARGIN = 34;
/**
 * ที่มาของขอบ 2 ค่าข้างบน: ขอบบน 50 = ใต้แถบสถานะของ iPhone 18 Pro จำลอง (ชิ้นส่วนบนสุดที่เทสแตะคือปุ่มบนหัวหน้าจอ y=68 สูง 44 จุดกลางอยู่ที่ 90)
 *   ขอบล่าง 34 = ความสูงของแถบ Home ของ iPhone ที่ไม่มีปุ่ม Home (แท็บล่างของแอปเริ่มที่ y=781 สูง 53 ของจอสูง 874 จุดกลาง 807 จึงยังแตะได้)
 *   ค่าเหล่านี้วัดกับจอ 402x874 จุดของรุ่นนี้เท่านั้น
 */

/**
 * ปุ่มอื่นต้องอยู่ห่างจุดที่แตะอย่างน้อยเท่านี้ (จุดของจอ)
 * ที่มา: มากกว่าระยะรับแตะรอบปุ่มที่แอปตั้งไว้มากที่สุดเท่าที่พบในหน้าเหล่านี้ คือ hitSlop 8
 *   (packages/ui/src/components/MobileListSearchRow.tsx บรรทัด 71 ; หัวกลุ่มใช้ 4: TenantDirectoryBody.tsx บรรทัด 139)
 */
const BUTTON_CLEARANCE = 12;

/** ชิ้นส่วนในโครงสร้างหน้าจอ พร้อมข้อมูลที่กฎกันแตะผิดชิ้นใช้ */
export interface TapNode extends ScreenNode {
  /** iOS รายงานว่าชิ้นส่วนนี้เป็นชิ้นที่กดหรืออ่านได้ (attribute accessible) */
  accessible: boolean;
  /** ชิ้นส่วนเปิดใช้งานอยู่ (attribute enabled) ปุ่มที่กดไม่ได้เป็น false */
  enabled: boolean;
  /** placeholder ของช่องกรอก (ข้อความของแอป ไม่ใช่สิ่งที่ผู้ใช้พิมพ์) */
  placeholder: string;
  /** ลำดับของชิ้นส่วนในโครงสร้างหน้าจอ (เริ่มที่ 0) และลำดับของชิ้นส่วนที่ครอบมันอยู่ (-1 = ไม่มี) */
  index: number;
  parent: number;
}

const numberOrNaN = (value: string | undefined): number => (value === undefined || value.trim() === '' ? NaN : Number(value));
const XML_ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'" };
const decodeXml = (text: string): string => text.replace(/&(?:amp|lt|gt|quot|apos);/g, (entity) => XML_ENTITIES[entity] ?? entity);

/**
 * แยกชิ้นส่วนทุกตัวจากโครงสร้างหน้าจอ ตามลำดับในไฟล์ (ตัวแรกคือตัวแอป ซึ่งกว้างและสูงเท่าจอ)
 * จำไว้ด้วยว่าชิ้นส่วนไหนครอบชิ้นส่วนไหน จากแท็กเปิด แท็กปิด และแท็กที่ปิดในตัว เพื่อแยก "ชิ้นส่วนในแถว" ออกจาก "ชิ้นส่วนที่ลอยทับแถว"
 */
export function parseTapNodes(source: string): TapNode[] {
  const nodes: TapNode[] = [];
  const open: number[] = [];
  for (const tag of source.matchAll(/<(\/?)XCUIElementType(\w+)\b([^>]*?)(\/?)>/g)) {
    if (tag[1] === '/') {
      open.pop();
      continue;
    }
    const attrs: Record<string, string> = {};
    for (const attr of tag[3].matchAll(/\s([A-Za-z]+)="([^"]*)"/g)) attrs[attr[1]] = decodeXml(attr[2]);
    const index = nodes.length;
    nodes.push({
      index,
      parent: open.length > 0 ? open[open.length - 1] : -1,
      type: tag[2],
      name: attrs.name ?? '',
      label: attrs.label ?? '',
      placeholder: attrs.placeholderValue ?? '',
      visible: attrs.visible === 'true',
      enabled: attrs.enabled === 'true',
      accessible: attrs.accessible === 'true',
      traits: attrs.traits ?? '',
      y: numberOrNaN(attrs.y),
      x: numberOrNaN(attrs.x),
      width: numberOrNaN(attrs.width),
      height: numberOrNaN(attrs.height),
    });
    if (tag[4] !== '/') open.push(index);
  }
  return nodes;
}

/** อ่านโครงสร้างหน้าจอตอนนี้ แล้วแยกเป็นรายการชิ้นส่วนแบบ TapNode */
export async function readTapScreen(): Promise<TapNode[]> {
  return parseTapNodes(await browser.getPageSource());
}

/** วงหมุนโหลดของระบบที่มองเห็น */
const isSpinner = (node: TapNode): boolean => node.visible && node.type === 'ActivityIndicator';

/** ลายเซ็นของหน้าจอ: ชนิด ป้าย traits และตำแหน่งของชิ้นส่วนที่มองเห็นทุกตัว ใช้เทียบว่าหน้าจอเปลี่ยนไหม (ไม่ถูกพิมพ์หรือเก็บ) */
const screenSignature = (nodes: readonly TapNode[]): string =>
  nodes.filter((node) => node.visible).map((node) => `${node.type}|${node.label}|${node.traits}|${node.x},${node.y},${node.width},${node.height}`).join('\n');

const inside = (node: TapNode, x: number, y: number, margin: number = 0): boolean =>
  x >= node.x - margin && x <= node.x + node.width + margin && y >= node.y - margin && y <= node.y + node.height + margin;

/** outer ครอบ inner อยู่ในโครงสร้างหน้าจอ (inner อยู่ข้างใน outer กี่ชั้นก็ได้) */
const wraps = (nodes: readonly TapNode[], outer: TapNode, inner: TapNode): boolean => {
  for (let parent = inner.parent; parent >= 0; parent = nodes[parent].parent) if (parent === outer.index) return true;
  return false;
};

/** ขนาดจอ จากชิ้นส่วนตัวแรกของโครงสร้างหน้าจอ (ตัวแอป) */
const screenOf = (nodes: readonly TapNode[]): { width: number; height: number } | undefined => {
  const app = nodes.find((node) => node.type === 'Application');
  return app !== undefined && app.width > 0 && app.height > 0 ? { width: app.width, height: app.height } : undefined;
};

/**
 * จุดที่จะแตะชิ้นส่วนนี้ (จุดกลาง) หรือเหตุที่แตะไม่ได้ (กฎข้อ 1 กับ 2 ของหัวไฟล์)
 * ชิ้นส่วนที่ถือว่าทับ = ชิ้นส่วนที่มองเห็นตัวอื่น ซึ่งเป็นอย่างใดอย่างหนึ่ง
 *   - ปุ่มที่อยู่ในเป้าหมายและป้ายไม่เหมือนเป้าหมาย ที่จุดกลางอยู่ในกรอบของมันหรือห่างไม่ถึง BUTTON_CLEARANCE
 *     (ชิ้นส่วนอื่นในเป้าหมาย เช่น ข้อความ รูป ไม่ถือว่าทับ ; ชิ้นที่ป้ายเหมือนเป้าหมายคือชิ้นเดียวกันที่ iOS รายงานซ้อน 2 ชั้น)
 *   - ปุ่มนอกเป้าหมายที่จุดกลางอยู่ในกรอบของมันหรือห่างไม่ถึง BUTTON_CLEARANCE
 *   - ชิ้นส่วนนอกเป้าหมายที่กดได้ (accessible) ซึ่งจุดกลางอยู่ในกรอบของมัน เช่น ปุ่มของแถบแท็บล่างที่ลอยทับรายการ
 * ไม่ถือว่าทับ: ชิ้นส่วนที่ครอบเป้าหมายอยู่ (รายการ หน้าจอ) และชิ้นส่วนนอกเป้าหมายที่กดไม่ได้ (ชิ้นตกแต่ง)
 */
export function tapPoint(nodes: readonly TapNode[], target: TapNode): { x: number; y: number } | string {
  if (!target.visible) return 'ไม่ได้มองเห็น';
  const screen = screenOf(nodes);
  if (screen === undefined) return 'อ่านขนาดจอไม่ได้';
  const x = target.x + target.width / 2;
  const y = target.y + target.height / 2;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return 'ไม่มีตำแหน่ง';
  if (x < 0 || x > screen.width || y < TAP_TOP_MARGIN || y > screen.height - TAP_BOTTOM_MARGIN) return 'จุดกลางอยู่นอกจอหรือชิดขอบ';
  const blockers = nodes.filter((node) => {
    if (node === target || !node.visible) return false;
    if (wraps(nodes, node, target)) return false;
    const near = node.type === 'Button' && inside(node, x, y, BUTTON_CLEARANCE);
    if (wraps(nodes, target, node)) return near && node.label !== target.label;
    if (near) return true;
    return node.accessible && inside(node, x, y);
  });
  if (blockers.length > 0) return `มีชิ้นส่วนอื่นทับหรืออยู่ชิดจุดกลาง ${blockers.length} ชิ้น (${[...new Set(blockers.map((node) => node.type))].join(', ')})`;
  return { x: Math.round(x), y: Math.round(y) };
}

/**
 * node อยู่ในแถวเดียวกับ anchor หรือไม่: จุดกลางแนวตั้งของ node อยู่ในช่วงความสูงของ anchor
 * ใช้แยกหัวเรื่องบนหัวหน้าจอ (อยู่แถวเดียวกับปุ่ม Menu หรือ Back) ออกจากข้อความเดียวกันที่อยู่ส่วนอื่นของหน้า
 * (ขั้นที่ 57 รอบ 17 พ.ย. 2026: ปุ่มบนหัวหน้าจอ y=68 สูง 44 ; หัวเรื่องของรายการ y=64 สูง 30 ; หัวเรื่องของหน้ารวม y=75 สูง 30)
 */
export const inRowOf = (anchor: ScreenNode, node: ScreenNode): boolean => {
  const middle = node.y + node.height / 2;
  return middle >= anchor.y && middle <= anchor.y + anchor.height;
};

/** ชิ้นส่วนนี้แตะได้ตามกฎข้อ 1 กับ 2 ณ โครงสร้างหน้าจอนี้หรือไม่ (ใช้เลือกแถวที่จะเปิด) */
export const isTappable = (nodes: readonly TapNode[], target: TapNode): boolean => typeof tapPoint(nodes, target) !== 'string';

/**
 * แตะชิ้นส่วนที่ pick เลือกจากโครงสร้างหน้าจอล่าสุด ด้วยพิกัดของจุดกลาง เมื่อครบกฎ 4 ข้อของหัวไฟล์
 * @param description คำเรียกชิ้นส่วน ใช้ในข้อความ error (ต้องไม่มีป้ายหรือค่าของชิ้นส่วน)
 * @param pick เลือกชิ้นส่วนจากโครงสร้างหน้าจอ คืน undefined ถ้ายังไม่มี (ถูกเรียกซ้ำทุกครั้งที่อ่านหน้าจอ)
 */
export async function safeTap(
  description: string,
  pick: (nodes: readonly TapNode[]) => TapNode | undefined,
  timeoutMs: number = TAP_WAIT_MS,
): Promise<void> {
  const started = Date.now();
  let state = 'ไม่พบในโครงสร้างหน้าจอ';
  /** ลายเซ็นของทั้งหน้าจอกับจุดที่จะแตะ และเวลาที่เห็นลายเซ็นนี้ครั้งแรก */
  let stable: { signature: string; since: number } | undefined;
  while (Date.now() - started < timeoutMs) {
    const nodes = await readTapScreen();
    const target = pick(nodes);
    if (target === undefined) {
      state = 'ไม่พบในโครงสร้างหน้าจอ';
      stable = undefined;
    } else if (nodes.some(isSpinner)) {
      state = 'พบแล้ว แต่ยังมีวงหมุนโหลดบนจอ';
      stable = undefined;
    } else {
      const point = tapPoint(nodes, target);
      if (typeof point === 'string') {
        state = `พบแต่แตะไม่ได้: ${point}`;
        stable = undefined;
      } else {
        const signature = `${point.x},${point.y}\n${screenSignature(nodes)}`;
        if (stable === undefined || stable.signature !== signature) {
          state = 'พบแล้ว แต่หน้าจอยังเปลี่ยนอยู่';
          stable = { signature, since: Date.now() };
        } else if (Date.now() - stable.since >= STABLE_MS) {
          // mobile: tap = แตะ 1 ครั้งที่พิกัดของจอ (จุดกลางของชิ้นส่วนที่เพิ่งตรวจ)
          await browser.execute('mobile: tap', { x: point.x, y: point.y });
          return;
        } else {
          state = 'พบแล้ว กำลังรอให้หน้าจอนิ่งครบเวลา';
        }
      }
    }
    // ช่วงห่างระหว่างการอ่านซ้ำ (ไม่ใช่การรอแบบตายตัว: ลูปนี้จบเมื่อเงื่อนไขครบหรือหมดเวลา)
    await browser.pause(POLL_INTERVAL_MS);
  }
  throw new Error(`แตะ${description}ไม่ได้ภายใน ${timeoutMs / 1000} วินาที (${state})`);
}

/**
 * รอจนหน้าจอเหมือนเดิมติดต่อกันอย่างน้อย STABLE_MS และไม่มีวงหมุนโหลด (ภาพเคลื่อนไหวจบ เนื้อหาที่โหลดตามมาแสดงแล้ว)
 * ใช้ก่อนแตะแท็บล่างหลังล็อกอิน เพื่อให้คำขอของหน้าภาพรวมมีเวลาจบก่อนเปิดหน้าถัดไป
 * คืน true ถ้านิ่งทันเวลา false ถ้าหมดเวลา ไม่โยน error เพราะเป็นแค่การจัดจังหวะ ไม่ใช่เงื่อนไขของเทส
 * (ยังไม่เคยวัดบนเครื่องจริงว่าหน้าภาพรวมนิ่งภายในกี่วินาที และยังไม่รู้ว่าการรอนี้ลดอาการรายการผู้เช่าโหลดไม่จบได้หรือไม่)
 */
export async function waitUntilSettled(timeoutMs: number): Promise<boolean> {
  const started = Date.now();
  let stable: { signature: string; since: number } | undefined;
  while (Date.now() - started < timeoutMs) {
    const nodes = await readTapScreen();
    const signature = nodes.some(isSpinner) ? undefined : screenSignature(nodes);
    if (signature === undefined || stable === undefined || stable.signature !== signature) {
      stable = signature === undefined ? undefined : { signature, since: Date.now() };
    } else if (Date.now() - stable.since >= STABLE_MS) {
      return true;
    }
    await browser.pause(POLL_INTERVAL_MS);
  }
  return false;
}
