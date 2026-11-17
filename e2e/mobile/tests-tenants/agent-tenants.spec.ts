/**
 * เทสหน้ารายการผู้เช่า หน้ารวมของผู้เช่า และมุมมองงานค้าง ของนายหน้า ด้วยบัญชีที่มีผู้เช่าอยู่จริง (เคส MTEN-001 ถึง MTEN-010)
 *
 * ตารางเคสกับกฎของระบบ: เอกสารโปรเจกต์ claude/nestyk-topic-mobile-agent-tenants.md (กฎ MT1 ถึง MT24)
 *   และ claude/nestyk-topic-mobile-agent-tenants-part2.md (กฎ MT25 ถึง MT38 ข้อเท็จจริงจากหน้าจอจริง S1 ถึง S14 และตารางเคส)
 *   Aof อนุมัติเคสเมื่อ 17 พ.ย. 2026 โค้ดที่อ้างคือ qa/e2e 4bb69d3 (ไฟล์ใต้ apps/consumer-app/ ถ้าไม่ได้เขียน path เต็ม)
 *
 * ทำไมเป็นชุดแยก (tests-tenants กับ wdio.tenants.conf.ts) ไม่อยู่ในชุด session
 *   ชุดนี้ต้องใช้แอปที่ล็อกอินด้วยบัญชีที่มีผู้เช่าอย่างน้อย 1 ราย ส่วนชุด session ต้องผ่านได้กับบัญชีตัวอย่างที่ไม่มีผู้เช่าด้วย
 *
 * สิ่งที่ต้องมีก่อนรัน
 *   - เหมือนชุด session: iPhone จำลองเปิดอยู่ มีแอป NESTYK โหมดนักพัฒนา และ API เปิดอยู่ที่ E2E_API_URL (ไฟล์นี้ตรวจ GET /health ก่อนเริ่ม)
 *   - แอปเติมบัญชีที่มีบทบาท agent และมีผู้เช่าอย่างน้อย 1 ราย (วิธี build แอปด้วยบัญชี QA อยู่ใน README หัวข้อการรันด้วยบัญชี QA)
 *     เคสที่ต้องมีข้อมูลเฉพาะ (เช่น ชิป "ผู้เช่าแล้ว" ต้องมีอย่างน้อย 1 ราย) ไม่ผ่านพร้อมบอกเหตุเมื่อบัญชีไม่มีข้อมูลนั้น ไม่ข้าม
 *
 * ค่าที่คาดของไฟล์นี้คือความสัมพันธ์ระหว่างสิ่งที่อยู่บนจอตามกฎในโค้ด (เช่น จำนวนบนชิป = จำนวนแถวหลังกรอง) ไม่ใช่ค่าตายตัวของบัญชี
 *   ไฟล์นี้จึงไม่ได้ยืนยันว่าตัวเลขบนจอตรงกับฐานข้อมูล (ชุดเทสมือถือไม่เรียก API เพื่อเทียบ)
 *
 * ข้อมูลในระบบ: ไฟล์นี้ไม่ตั้งใจสร้างหรือแก้ข้อมูล
 *   - การแตะทั้งหมด: ปุ่มเข้าสู่ระบบ แท็บล่าง "ผู้เช่า" กับ "ลีด" แถบมุมมอง 2 ปุ่ม ชิปตัวกรอง หัวกลุ่ม แถวผู้เช่าของมุมมองทั้งหมด ปุ่มล้างคำค้น และปุ่ม Back
 *     และพิมพ์คำ 1 คำในช่องค้นหา (กรองฝั่งแอป ไม่ส่งคำขอ: components/TenantDirectoryBody.tsx บรรทัด 59 ถึง 66)
 *   - ไฟล์นี้ไม่แตะ: ปุ่มสร้างผู้เช่า ปุ่มแก้ไข ปุ่มโทร แถวเมนูกับทุกปุ่มในหน้ารวมของผู้เช่า กระเบื้อง แถวงาน และแถวเตือนของมุมมองงานค้าง
 *     หน้ารวมมีปุ่มที่แตะครั้งเดียวก็เขียนข้อมูล (components/TenantDetailHub.tsx บรรทัด 260 ถึง 266) ไฟล์นี้เข้าหน้ารวมในข้อ MTEN-007 กับ MTEN-008
 *     และแตะที่นั่นแค่ปุ่ม Back ผ่านกฎกันแตะผิดชิ้นของ src/support/safe-tap.ts
 *   - คำขอที่วัดแล้วด้วยไฟล์จดคำขอของ API (ขั้นที่ 57 รอบ 17 พ.ย. 2026: ล็อกอิน เปิดแท็บผู้เช่า เปิดผู้เช่า 1 ราย กลับ ดูมุมมองงานค้าง):
 *     POST /auth/sync 1 ครั้งตอนล็อกอิน ที่เหลือเป็น GET ทั้งหมด การแตะชิป หัวกลุ่ม ปุ่มล้างคำค้น และแท็บ "ลีด" ยังไม่เคยวัด
 *     (จากการอ่านโค้ดของแอป 3 อย่างแรกไม่ส่งคำขอ และแท็บลีดส่งแค่ GET แบบเดียวกับชุด session) สคริปต์ขั้นที่ 58 วัดซ้ำทุกรอบที่รันชุดนี้
 *   - ทำไมถือว่า GET เหล่านั้นไม่เขียนฐานข้อมูล (อ่านโค้ดของ API ที่ qa/e2e 4bb69d3 ; ไฟล์จดคำขอบอกได้แค่วิธีของคำขอ)
 *     GET /bills/agent/tenants/:id ตอนเปิดหน้ารวม: apps/api/src/billing/agent-bills.controller.ts บรรทัด 20 ถึง 22 เรียก listForAgentTenant
 *       (billing/tenant-billing.service.ts บรรทัด 598 ถึง 644) ซึ่งอ่านอย่างเดียว (คอมเมนต์บรรทัด 603) ช่วงบรรทัดนี้กับฟังก์ชันที่มันเรียกต่อ 1 ชั้น
 *       (activeLeases 235 ถึง 244, agentBills 573 ถึง 579, billsQuery 365 ถึง 373, serialize 397 ถึง 433, reservationCredits 177 ถึง 194, currentRentContracts 75 ถึง 82,
 *       upcomingRentPeriod 120 ถึง 126, scheduleInput 103 ถึง 114 และฟังก์ชันคำนวณวันที่ของ billing/rent-schedule.ts) ไม่มีคำสั่งเขียน
 *       (ค้นคำ save insert update delete upsert remove softDelete restore increment decrement execute query transaction) ตัวสร้างบิล insertBills (บรรทัด 246)
 *       ถูกเรียกจาก 3 ที่เท่านั้น: บรรทัด 296 (งานตั้งเวลา), 339 กับ 349 (POST /bills/mine/refresh กับ /bills/received/refresh: bill-refresh.controller.ts บรรทัด 23 กับ 30)
 *       กฎกลางข้อ ง.14 ที่ว่าเส้นทางนี้สร้างบิล เขียนจากโค้ดรุ่นก่อน (develop 84087e2) ไม่ตรงกับ 4bb69d3 แล้ว
 *     GET อื่นของหน้ารวม (agent/tenants/:id, agent/contracts/:id/handover/move-out, .../deposit-settlement) กับ GET /agent/reminders, /agent/tenants, /bills/agent:
 *       ไล่จากตัวรับคำขอลงไป 2 ชั้นแล้วไม่พบคำสั่งเขียน (เช่น handover.service.ts บรรทัด 169 ถึง 223 กับ 306 ถึง 308 ; deposit-settlement.ts บรรทัด 126 ถึง 128 กับ 326 ถึง 358)
 *       ยังไม่ได้ไล่ลึกกว่านั้น ถ้าโค้ดของ API เปลี่ยนจาก 4bb69d3 ต้องตรวจส่วนนี้ใหม่ก่อนรัน (สคริปต์ขั้นที่ 58 หยุดเองถ้าไฟล์ใต้ apps/api ต่างจาก commit นี้
 *       แต่การรันด้วย npm run test:tenants ตรง ๆ ไม่มีข้อตรวจนี้)
 *
 * ข้อมูลส่วนบุคคล: หน้าเหล่านี้แสดงชื่อ เบอร์โทร และข้อมูลการเงินของคนจริง
 *   - ไฟล์หน้าจอคืนแค่จำนวน สถานะ และข้อความของแอป ค่าที่ expect เทียบจึงไม่มีชื่อหรือป้ายของแถว ข้อความ error ของไฟล์นี้กับไฟล์หน้าจอก็เช่นกัน
 *   - เมื่อข้อไหนไม่ผ่าน ชุดเทสเก็บภาพหน้าจอกับโครงสร้างหน้าจอไว้ที่ test-results ซึ่งมีข้อมูลจริง ห้ามส่งออกนอกทีม (ดู README)
 *
 * อาการที่รู้แล้ว (ยังไม่รู้สาเหตุ ยังไม่ได้ลงทะเบียนเป็นบั๊ก): GET /agent/tenants ของแอปไม่จบ 1 ใน 3 รอบของ 17 พ.ย. 2026 หน้ารายการจึงค้างที่ตัวโหลด
 *   ถ้าเกิดอีก ข้อนั้นไม่ผ่านด้วยข้อความ "รายการผู้เช่าโหลดไม่เสร็จภายใน ... วินาที" จาก AgentTenantsListScreen.waitUntilLoaded
 */
import { env } from '../src/config/env';
import { loginAsDevAgent } from '../src/flows/login-as-dev-agent';
import { AGENT_TABS } from '../src/labels/session';
import { HUB_SECTIONS, TENANT_FILTERS, type TenantFilter, TENANT_VIEWS, type TenantView, tenantsLabelsFor, WORK_TILES } from '../src/labels/tenants';
import { AgentHomeScreen } from '../src/screens/AgentHomeScreen';
import { AgentTenantsListScreen, type TenantsListState } from '../src/screens/AgentTenantsListScreen';
import { TenantHubScreen } from '../src/screens/TenantHubScreen';
import { requireApi } from '../src/support/api-health';
import { waitUntilSettled } from '../src/support/safe-tap';
import { readUntil } from '../src/support/wait';

/** เวลารอให้หน้าภาพรวมนิ่งหลังล็อกอิน ก่อนแตะแท็บผู้เช่า (ยังไม่เคยวัดบนเครื่องจริง ถ้าไม่นิ่งทันเวลา เทสไปต่อ) */
const HOME_SETTLE_WAIT_MS = 8_000;
/**
 * เวลารอให้รายการผู้เช่าโหลดเสร็จ รอบ 17 พ.ย. 2026 ที่โหลดได้ใช้ไม่ถึง 1 วินาทีหลังคำขอของหน้าภาพรวม
 * ค่านี้ยาวกว่าของชุด session (20 วินาที) เพราะคำขอนี้ดึงสัญญาของนายหน้าและขอลิงก์ชั่วคราวของไฟล์ด้วย
 */
const LIST_LOAD_WAIT_MS = 30_000;
/** เวลารอให้หน้ารวมของผู้เช่าขึ้นหลังแตะแถว (GET ของผู้เช่ากับบิล รอบ 17 พ.ย. 2026 ใช้ราว 0.5 วินาที) */
const HUB_WAIT_MS = 25_000;
/** เวลารอให้รายการลีดโหลดเสร็จ (ค่าเดียวกับ LOAD_WAIT_MS ของ tests-session/agent-session.spec.ts) */
const LEADS_LOAD_WAIT_MS = 20_000;
/** คำค้นที่ไม่ตรงกับผู้เช่ารายใด: ตัวอักษรอังกฤษล้วน ไม่ใช่ข้อมูลจริง (เคส MTEN-005) */
const NO_MATCH_QUERY = 'zzqa-no-such-tenant';
/**
 * เวลาสูงสุดต่อ 1 เทส (แทน 120 วินาทีของ wdio.conf.ts) ค่าเดียวกับชุด session และเหตุผลเดียวกัน: ทุกข้อเปิดแอปใหม่แล้วล็อกอินจริง
 * ค่านี้มีไว้ให้การรอแต่ละจุดหมดเวลาเองพร้อมข้อความบอกสาเหตุ ก่อนที่ Mocha จะตัดทั้งข้อ
 *   (ถ้า Mocha ตัดก่อน การรอที่ค้างอยู่ยังทำงานต่อจนถึงเพดานของการรอจุดนั้น ซึ่งยาวที่สุดคือรอแอปเปิด 40 วินาที: src/config/env.ts appReadyWaitMs
 *   ส่วนการรอของ safeTap ไม่เกิน 25 วินาที และอาจแตะบนหน้าจอของข้อถัดไป)
 */
const TENANTS_TEST_TIMEOUT_MS = 240_000;
/**
 * บรรทัดที่ขั้นจบพิมพ์เมื่อปิดแอปและล้างข้อมูลของแอปสำเร็จ
 * สคริปต์ขั้นงานที่รันชุดนี้ (Claude outputs/step58_agent_tenants_suite.sh) หาบรรทัดนี้ในผลของ WebdriverIO ถ้าแก้ข้อความ ต้องแก้ทั้ง 2 ที่
 */
const APP_CLEANED_LINE = '[tenants] ปิดแอปและล้างข้อมูลที่แอปเก็บในเครื่องจำลองแล้ว';

describe('Agent tenants list, tenant hub and work view (account with tenants)', function () {
  this.timeout(TENANTS_TEST_TIMEOUT_MS);

  /** ข้อความที่คาด ในภาษาที่ชุดเทสสั่งให้แอปใช้ (E2E_APP_LANGUAGE) */
  const labels = tenantsLabelsFor(env.appLanguage);
  const home = new AgentHomeScreen();
  const list = new AgentTenantsListScreen();
  const hub = new TenantHubScreen();

  before(async () => {
    if (!env.expectDevAuth) {
      throw new Error('ชุด tenants ล็อกอินด้วยบัญชีนักพัฒนาที่แอปเติมไว้ จึงใช้ได้กับ build โหมดนักพัฒนาเท่านั้น (E2E_EXPECT_DEV_AUTH=true)');
    }
    await requireApi();
  });

  /**
   * ขั้นจบของทั้งไฟล์: ปิดแอป แล้วลบข้อมูลที่แอปเก็บในเครื่องจำลอง
   * ทุกข้อของไฟล์นี้จบโดยแอปยังล็อกอินอยู่ (ต่างจากชุด session ที่ข้อสุดท้ายออกจากระบบเอง) ถ้าไม่ล้าง การล็อกอินจะค้างในแอป
   *   (แอปเก็บการล็อกอินไว้ในเครื่อง: หัวไฟล์ src/support/app.ts) แล้วใครเปิดแอปในเครื่องจำลองก็เข้าบัญชีนี้ได้ทันที
   * ขั้นนี้ทำงานแม้มีข้อไม่ผ่าน (after ของ Mocha) ถ้าปิดหรือล้างไม่สำเร็จ ตัวขับแจ้งเป็นข้อผิดพลาด และบรรทัดข้างล่างไม่ถูกพิมพ์
   *   mobile: terminateApp กับ mobile: clearApp เป็นคำสั่งเดียวกับที่ src/support/app.ts ใช้ก่อนเปิดแอป (clearApp ใช้ได้เฉพาะเครื่องจำลอง)
   */
  after(async () => {
    await browser.execute('mobile: terminateApp', { bundleId: env.bundleId });
    await browser.execute('mobile: clearApp', { bundleId: env.bundleId });
    console.log(APP_CLEANED_LINE);
  });

  /** แถบมุมมองที่ถูกเลือก เรียงตาม TENANT_VIEWS (ปกติมี 1 ปุ่ม) */
  const selectedViews = (state: TenantsListState): TenantView[] => TENANT_VIEWS.filter((view) => state.viewTabs[view]?.selected === true);
  /** ชิปตัวกรองที่ถูกเลือก เรียงตาม TENANT_FILTERS (มุมมองงานค้างไม่มีชิปชุดนี้ จึงได้รายการว่าง) */
  const selectedFilters = (state: TenantsListState): TenantFilter[] => TENANT_FILTERS.filter((key) => state.filters[key]?.selected === true);
  /** จำนวนบนชิปแต่ละตัว (undefined = ไม่พบชิป) */
  const filterCounts = (state: TenantsListState): Record<TenantFilter, number | undefined> =>
    Object.fromEntries(TENANT_FILTERS.map((key) => [key, state.filters[key]?.count])) as Record<TenantFilter, number | undefined>;

  /**
   * บรรทัดรองของหัวหน้าจอ แปลงเป็นตัวพิมพ์เล็กก่อนเทียบ: แอปแสดงบรรทัดนี้เป็นตัวพิมพ์ใหญ่ด้วย style (MobileSectionHeader.tsx บรรทัด 243)
   * iOS จึงรายงานข้อความอังกฤษเป็นตัวพิมพ์ใหญ่ทั้งที่ en.ts เขียนตัวเล็ก อักษรไทยไม่มีตัวพิมพ์ใหญ่ จึงไม่เปลี่ยน
   */
  const subtitlesOf = (state: TenantsListState): string[] => state.subtitles.map((text) => text.toLowerCase());
  const subtitleFor = (view: TenantView): string => labels.subtitles[view].toLowerCase();

  /** จำนวนบนแถบมุมมองทั้ง 2 ปุ่ม โยน error ถ้าอ่านไม่ได้ (ไม่ควรเกิดหลัง waitUntilLoaded) */
  function tabCounts(state: TenantsListState): Record<TenantView, number> {
    const { work, all } = state.viewTabs;
    if (work === undefined || all === undefined) throw new Error('อ่านจำนวนบนแถบมุมมองไม่ได้ ทั้งที่รายการโหลดเสร็จแล้ว');
    return { work: work.count, all: all.count };
  }

  /** มุมมองตั้งต้นตามกฎ MT31: "งานค้าง" เมื่อมีแถวงานอย่างน้อย 1 แถว ไม่อย่างนั้น "ผู้เช่าทั้งหมด" (AgentTenantsScreen.tsx บรรทัด 219) */
  const defaultView = (state: TenantsListState): TenantView => (tabCounts(state).work > 0 ? 'work' : 'all');

  /**
   * ขั้นเตรียม: ล็อกอิน แล้วเปิดแท็บผู้เช่า และรอจนรายการโหลดเสร็จ
   * รอให้หน้าภาพรวมนิ่งก่อนแตะแท็บ เพื่อไม่ให้คำขอของแท็บผู้เช่าซ้อนกับคำขอของหน้าภาพรวม
   * (รอบที่ GET /agent/tenants ไม่จบเมื่อ 17 พ.ย. 2026 คำขอ 4 ตัวไปถึง API พร้อมกัน ยังไม่รู้ว่าเกี่ยวกันหรือไม่)
   */
  async function openTenants(): Promise<TenantsListState> {
    await loginAsDevAgent();
    await waitUntilSettled(HOME_SETTLE_WAIT_MS);
    await home.tapTab('clients');
    await list.waitUntilLoaded(LIST_LOAD_WAIT_MS);
    return list.state();
  }

  /**
   * ขั้นเตรียม: เปิดแท็บผู้เช่า แล้วอยู่ที่มุมมองทั้งหมด (ถ้าแอปเปิดมาเป็นมุมมองงานค้าง แตะแถบ "ผู้เช่าทั้งหมด")
   * บัญชีต้องมีผู้เช่าอย่างน้อย 1 ราย คืนสถานะของรายการกับจำนวนผู้เช่าทั้งหมดบนแถบ
   */
  async function openAllView(): Promise<{ state: TenantsListState; total: number }> {
    const opened = await openTenants();
    const total = tabCounts(opened).all;
    if (total === 0) throw new Error('บัญชีที่แอปล็อกอินไม่มีผู้เช่า ชุดนี้ต้องใช้บัญชีที่มีผู้เช่าอย่างน้อย 1 ราย');
    // ดูจากแถบที่ถูกเลือกจริง ไม่ใช่จากกฎ MT31 เพื่อให้เคสอื่นยังรันได้เมื่อมุมมองตั้งต้นผิดกฎ (เรื่องนั้นเป็นของ MTEN-001 ข้อเดียว)
    if (!selectedViews(opened).includes('all')) await list.tapViewTab('all');
    // แถบถูกรายงานว่าถูกเลือกหลังแตะครู่หนึ่ง (ชุด session เห็น 0.5 ถึง 1.0 วินาทีกับแท็บล่าง) และแถวต้องขึ้นครบก่อนเริ่มขั้นของเคส
    const ready = await readUntil(async () => {
      const state = await list.state();
      return { views: selectedViews(state), rows: state.rowCount };
    }, { views: ['all' as TenantView], rows: total });
    if (ready.views.join() !== 'all' || ready.rows !== total) {
      throw new Error(`มุมมองผู้เช่าทั้งหมดยังไม่พร้อม (แถบที่ถูกเลือก ${ready.views.length} ปุ่ม จำนวนแถว ${ready.rows} จาก ${total})`);
    }
    return { state: await list.state(), total };
  }

  it('opens on the view that matches the work count @MTEN-001', async () => {
    // ขั้นที่ 1 กับ 2: ล็อกอิน แตะแท็บล่าง "ผู้เช่า" แล้วรอจนแถบมุมมองทั้ง 2 ปุ่มมีจำนวนเป็นตัวเลข (ขั้นเตรียม openTenants)
    const opened = await openTenants();

    // ค่าที่คาด (MT31 กับ MT34): ถ้าแถบ "งานค้าง" ขึ้น 0 แถบ "ผู้เช่าทั้งหมด" ถูกเลือก ถ้ามากกว่า 0 แถบ "งานค้าง" ถูกเลือก
    //   (AgentTenantsScreen.tsx บรรทัด 219 และ 810) และบรรทัดรองของหัวหน้าจอตรงกับมุมมองนั้น (app/index.tsx บรรทัด 867 ถึง 868 ; ข้อความ th.ts/en.ts บรรทัด 799 ถึง 800)
    //   หัวเรื่องเป็น mobile.screens.clients (app/index.tsx บรรทัด 858 กับ 159 ถึง 160 ; th.ts/en.ts บรรทัด 87)
    //   บรรทัดรองเปลี่ยนตามหลังแถบ 1 จังหวะ (หน้าผู้เช่าแจ้งมุมมองให้หน้าแม่ผ่าน effect: AgentTenantsScreen.tsx บรรทัด 220 ถึง 222) จึงรอทั้ง 3 ค่าพร้อมกัน
    const view = defaultView(opened);
    //   menu = พบปุ่ม Menu บนหัวหน้าจอ ซึ่งไฟล์หน้าจอใช้เป็นตัวอ้างอิงแถวของหัวเรื่อง (ถ้าไม่พบ หัวเรื่องจะว่าง ค่านี้บอกสาเหตุ)
    const expected = { views: [view], menu: true, titles: [labels.listTitle], subtitles: [subtitleFor(view)] };
    expect(
      await readUntil(async () => {
        const state = await list.state();
        return { views: selectedViews(state), menu: state.menuShown, titles: state.titles, subtitles: subtitlesOf(state) };
      }, expected),
    ).toEqual(expected);
  });

  it('shows the same total on the tab, the All chip, the rows and the footer @MTEN-002', async () => {
    // เงื่อนไขตั้งต้น: มุมมองทั้งหมด ช่องค้นหาว่าง ทุกกลุ่มกาง (ค่าตั้งต้นหลังเปิดแท็บ: AgentTenantsScreen.tsx บรรทัด 187 ถึง 188 และ TenantDirectoryBody.tsx บรรทัด 57)
    // ขั้นที่ 1 ถึง 4: อ่านจำนวนบนแถบ จำนวนบนชิป "ทั้งหมด" จำนวนแถวในโครงสร้างหน้าจอ และบรรทัดท้ายรายการ (อ่านครั้งเดียว)
    const { state, total } = await openAllView();

    // ค่าที่คาด (MT25, MT26, MT29): ทุกค่าเท่ากับจำนวนบนแถบ "ผู้เช่าทั้งหมด"
    //   แถบ = จำนวนผู้เช่าที่โหลดได้ (AgentTenantsScreen.tsx บรรทัด 811) ชิป "ทั้งหมด" นับผู้เช่าทุกราย (TenantDirectoryBody.tsx บรรทัด 120 และ lib/tenant-work.ts บรรทัด 93 ถึง 95)
    //   บรรทัดท้าย = จำนวนที่แสดง กับจำนวนทั้งหมด (TenantDirectoryBody.tsx บรรทัด 206) และผลรวมของจำนวนในป้ายหัวกลุ่ม = จำนวนผู้เช่าที่แสดง (บรรทัด 136 ถึง 138)
    expect(selectedFilters(state)).toEqual(['all']);
    expect({
      chipAll: state.filters.all?.count,
      rows: state.rowCount,
      showing: state.showing,
      groupSum: state.groupCounts.reduce((sum, count) => sum + count, 0),
    }).toEqual({ chipAll: total, rows: total, showing: { shown: total, total }, groupSum: total });
  });

  // MTEN-003 กับ MTEN-004 ต่างกันที่ชิปที่แตะ จึงใช้ขั้นเดียวกัน (เลขเคสอยู่ในแต่ละแถว และอยู่ในชื่อเทสของแถวนั้น)
  const FILTER_CASES = [
    { id: 'MTEN-003', filter: 'signing' },
    { id: 'MTEN-004', filter: 'active' },
  ] as const;
  for (const { id, filter } of FILTER_CASES) {
    it(`filters the list with the ${filter} chip @${id}`, async () => {
      // เงื่อนไขตั้งต้น: มุมมองทั้งหมด และชิปนี้มีจำนวนอย่างน้อย 1
      const { state: before, total } = await openAllView();
      // ขั้นที่ 1: จดจำนวนบนชิปทั้ง 3 ตัว
      const counts = filterCounts(before);
      const wanted = counts[filter];
      if (wanted === undefined || wanted === 0) {
        throw new Error(`เคส ${id} ต้องใช้บัญชีที่ชิป "${labels.filters[filter]}" มีจำนวนอย่างน้อย 1 (รอบนี้อ่านได้ ${wanted ?? 'ไม่พบชิป'})`);
      }
      // ถ้าจำนวนบนชิปเท่ากับจำนวนทั้งหมด ชิปที่ไม่กรองอะไรเลยก็ได้จำนวนแถวตามที่คาด เคสนี้จึงพิสูจน์การกรองไม่ได้ (เงื่อนไขนี้ QA เพิ่มจากตารางเคส)
      if (wanted >= total) {
        throw new Error(`เคส ${id} ต้องใช้บัญชีที่ชิป "${labels.filters[filter]}" มีจำนวนน้อยกว่าจำนวนผู้เช่าทั้งหมด จึงจะเห็นว่ารายการถูกกรอง (รอบนี้ ${wanted} จาก ${total})`);
      }

      // ขั้นที่ 2: แตะชิป (กรองฝั่งแอป ไม่ส่งคำขอ)
      await list.tapFilter(filter);

      // ค่าที่คาด (MT26 ถึง MT29): ชิปนี้ถูกเลือกแทนชิป "ทั้งหมด" ; จำนวนแถว = จำนวนบนชิปนี้ (TenantDirectoryBody.tsx บรรทัด 60 ถึง 66 กรองด้วยกฎเดียวกับที่ใช้นับบนชิป บรรทัด 120)
      expect(await readUntil(async () => selectedFilters(await list.state()), [filter])).toEqual([filter]);
      expect(await readUntil(async () => (await list.state()).rowCount, wanted)).toBe(wanted);
      // บรรทัดท้ายเป็นจำนวนที่แสดงจากจำนวนทั้งหมด (บรรทัด 206) ; จำนวนบนชิปทั้ง 3 ตัวและบนแถบทั้ง 2 ปุ่มไม่ขึ้นกับชิปที่เลือก (บรรทัด 120 และ AgentTenantsScreen.tsx บรรทัด 810 ถึง 811)
      const after = await list.state();
      expect({ showing: after.showing, chips: filterCounts(after), tabs: tabCounts(after) }).toEqual({
        showing: { shown: wanted, total },
        chips: counts,
        tabs: tabCounts(before),
      });
    });
  }

  it('shows the empty text for a search with no match and restores the rows after clearing @MTEN-005', async () => {
    // เงื่อนไขตั้งต้น: มุมมองทั้งหมด ช่องค้นหาว่าง
    const { state: before, total } = await openAllView();

    // ขั้นที่ 1: พิมพ์คำที่ไม่ตรงกับผู้เช่ารายใดในช่องค้นหา (กรองฝั่งแอป: TenantDirectoryBody.tsx บรรทัด 59 ถึง 66)
    await list.typeSearch(NO_MATCH_QUERY);

    // ขั้นที่ 2 ค่าที่คาด (MT28, MT29): ไม่มีแถวผู้เช่า มีข้อความ common.noData (บรรทัด 199 ถึง 203) บรรทัดท้ายเป็น 0 จากจำนวนทั้งหมด (บรรทัด 206)
    //   ปุ่มล้างคำค้นแสดงเมื่อช่องมีข้อความ (packages/ui/src/components/MobileListSearchRow.tsx บรรทัด 68) จำนวนบนชิปกับบนแถบไม่ขึ้นกับคำค้น (บรรทัด 120)
    expect(await readUntil(async () => (await list.state()).rowCount, 0)).toBe(0);
    const filtered = await list.state();
    expect({
      noData: filtered.noDataShown,
      showing: filtered.showing,
      clearButton: filtered.clearSearchShown,
      chips: filterCounts(filtered),
      tabs: tabCounts(filtered),
    }).toEqual({ noData: true, showing: { shown: 0, total }, clearButton: true, chips: filterCounts(before), tabs: tabCounts(before) });

    // ขั้นที่ 3: แตะปุ่มล้างคำค้น (TenantDirectoryBody.tsx บรรทัด 112: ตั้งคำค้นเป็นค่าว่าง)
    await list.tapClearSearch();

    // ค่าที่คาด: แถวกลับมาครบ บรรทัดท้ายเป็นจำนวนทั้งหมดจากจำนวนทั้งหมด ไม่มีข้อความว่าง และปุ่มล้างหายไป
    expect(await readUntil(async () => (await list.state()).rowCount, total)).toBe(total);
    const cleared = await list.state();
    expect({ noData: cleared.noDataShown, showing: cleared.showing, clearButton: cleared.clearSearchShown }).toEqual({
      noData: false,
      showing: { shown: total, total },
      clearButton: false,
    });
  });

  it('collapses and expands the first group @MTEN-006', async () => {
    // เงื่อนไขตั้งต้น: มุมมองทั้งหมด ทุกกลุ่มกาง
    const { state: before, total } = await openAllView();
    // ขั้นที่ 1: อ่านจำนวนในป้ายของหัวกลุ่มแรก
    const firstGroup = before.groupCounts[0];
    if (firstGroup === undefined) throw new Error('ไม่พบหัวกลุ่มในมุมมองผู้เช่าทั้งหมด ทั้งที่มีแถวผู้เช่า');

    // ขั้นที่ 2: แตะหัวกลุ่มแรก (พับกลุ่ม ไม่ส่งคำขอ: TenantDirectoryBody.tsx บรรทัด 97 ถึง 104)
    await list.tapFirstGroup();

    // ค่าที่คาด (MT30): แถวของกลุ่มนั้นไม่ถูกสร้าง (บรรทัด 150) จำนวนแถวจึงลดลงเท่าจำนวนของกลุ่ม หัวกลุ่มทุกกลุ่มยังอยู่
    //   และบรรทัดท้ายไม่เปลี่ยน เพราะนับจากผู้เช่าที่ตรงตัวกรอง ไม่ใช่จากแถวที่กางอยู่ (บรรทัด 206)
    expect(await readUntil(async () => (await list.state()).rowCount, total - firstGroup)).toBe(total - firstGroup);
    const collapsed = await list.state();
    expect({ groups: collapsed.groupCounts, showing: collapsed.showing }).toEqual({ groups: before.groupCounts, showing: { shown: total, total } });

    // ขั้นที่ 3: แตะหัวกลุ่มเดิมอีกครั้ง (กางกลุ่ม) ค่าที่คาด: จำนวนแถวกลับเป็นจำนวนทั้งหมด
    await list.tapFirstGroup();
    expect(await readUntil(async () => (await list.state()).rowCount, total)).toBe(total);
  });

  it('opens a tenant hub with the six menu rows and no bottom tabs @MTEN-007', async () => {
    // เงื่อนไขตั้งต้น: มุมมองทั้งหมด
    await openAllView();

    // ขั้นที่ 1: แตะแถวผู้เช่าแถวแรกที่แตะได้ (แอปส่ง GET /agent/tenants/:id กับ GET /bills/agent/tenants/:id: MT4)
    await list.tapFirstRow();
    // ขั้นที่ 2: รอจนเห็นแถวเมนูของหน้ารวม
    await hub.waitUntilShown(HUB_WAIT_MS);

    // ค่าที่คาด (MT16, MT17, S10, S11): แถวเมนู 6 แถว อย่างละ 1 แถว เรียงจากบนลงล่างตามลำดับในโค้ด (components/TenantDetailHub.tsx บรรทัด 217 ถึง 382)
    const state = await hub.state();
    expect(state.menuOrder).toEqual([...HUB_SECTIONS]);
    // หัวเรื่องเป็น agent.tenants.detail.title (AgentTenantsScreen.tsx บรรทัด 346 ; th.ts/en.ts บรรทัด 624) มีปุ่ม Back (MobileSectionHeader.tsx บรรทัด 90) กับปุ่มแก้ไข (บรรทัด 563)
    expect({ back: state.backShown, edit: state.editShown, titles: state.titles }).toEqual({ back: true, edit: true, titles: [labels.hubTitle] });
    // แถบแท็บล่างไม่แสดงระหว่างอยู่ในรายละเอียด (app/index.tsx บรรทัด 1963 ถึง 1966)
    expect(await home.visibleTabs()).toEqual([]);
  });

  it('keeps the selected chip and rows after going back from a tenant hub @MTEN-008', async () => {
    // เงื่อนไขตั้งต้น: มุมมองทั้งหมด และชิป "ผู้เช่าแล้ว" มีจำนวนอย่างน้อย 1
    const { state: before } = await openAllView();
    const wanted = filterCounts(before).active;
    if (wanted === undefined || wanted === 0) {
      throw new Error(`เคส MTEN-008 ต้องใช้บัญชีที่ชิป "${labels.filters.active}" มีจำนวนอย่างน้อย 1 (รอบนี้อ่านได้ ${wanted ?? 'ไม่พบชิป'})`);
    }

    // ขั้นที่ 1 กับ 2: แตะชิป "ผู้เช่าแล้ว" แล้วรอจนจำนวนแถวเท่ากับจำนวนบนชิป (ค่านี้คือจำนวนแถวที่จดไว้เทียบหลังกลับ)
    //   การรอนี้เข้มกว่าตารางเคสที่ให้แค่ "จดจำนวนแถว": ถ้าชิปกรองผิด ข้อนี้ไม่ผ่านตรงนี้ด้วย (ซ้ำกับ MTEN-004) แต่ต้องรอ เพราะต้องจดหลังรายการกรองเสร็จ
    await list.tapFilter('active');
    expect(await readUntil(async () => (await list.state()).rowCount, wanted)).toBe(wanted);

    // ขั้นที่ 3: แตะแถวแรกที่แตะได้ แล้วรอหน้ารวม
    await list.tapFirstRow();
    await hub.waitUntilShown(HUB_WAIT_MS);
    // ขั้นที่ 4: แตะปุ่ม Back (ปิดรายละเอียดกลับไปรายการ: AgentTenantsScreen.tsx บรรทัด 376 ถึง 395)
    await hub.tapBack();

    // ค่าที่คาด (MT32): มุมมอง ชิป และรายการเป็นค่าของหน้าเดียวกัน (AgentTenantsScreen.tsx บรรทัด 184 ถึง 188) จึงคงเดิมหลังกลับ
    const expected = { views: ['all' as TenantView], filters: ['active' as TenantFilter], rows: wanted };
    expect(
      await readUntil(async () => {
        const state = await list.state();
        return { views: selectedViews(state), filters: selectedFilters(state), rows: state.rowCount };
      }, expected),
    ).toEqual(expected);
    // แถบแท็บล่างกลับมาแสดงครบ (MT17: app/index.tsx บรรทัด 1963 ถึง 1966)
    expect(await readUntil(() => home.visibleTabs(), [...AGENT_TABS])).toEqual([...AGENT_TABS]);
  });

  it('shows the four tiles and as many work rows as the tab count in the work view @MTEN-009', async () => {
    // เงื่อนไขตั้งต้น: เปิดแท็บผู้เช่าแล้ว
    const opened = await openTenants();
    const workCount = tabCounts(opened).work;

    // ขั้นที่ 1: ถ้าแถบ "งานค้าง" ยังไม่ถูกเลือก แตะแถบนี้ (แอปส่ง GET /agent/reminders: MT2) ดูจากแถบที่ถูกเลือกจริง เหตุผลเดียวกับ openAllView
    if (!selectedViews(opened).includes('work')) await list.tapViewTab('work');

    // ขั้นที่ 2 ค่าที่คาด: แถบ "งานค้าง" ถูกเลือก และแถวของมุมมองทั้งหมดหายไป (มุมมองงานค้างไม่แสดงรายการนั้น: AgentTenantsScreen.tsx บรรทัด 822 ถึง 860)
    //   กระเบื้อง 4 ชนิด อย่างละ 1 ใบ (MT35: components/TenantWorkBody.tsx บรรทัด 61 ถึง 64 และ 127 ถึง 172) มีหัวข้อของรายการงาน (บรรทัด 179)
    //   จำนวนแถวงาน = จำนวนบนแถบ (MT25: AgentTenantsScreen.tsx บรรทัด 810 ; ป้ายแถวงาน TenantWorkBody.tsx บรรทัด 217)
    //   ข้อความ "ไม่มีงานค้าง" แสดงเมื่อไม่มีแถวงานเท่านั้น (MT36: บรรทัด 255)
    const expected = {
      views: ['work' as TenantView],
      // บรรทัดรองของหัวหน้าจอเป็นของมุมมองงานค้าง (MT34: app/index.tsx บรรทัด 867 ; th.ts/en.ts บรรทัด 799) รอพร้อมค่าอื่น เพราะเปลี่ยนตามหลังแถบ 1 จังหวะ
      subtitles: [subtitleFor('work')],
      directoryRows: 0,
      tiles: Object.fromEntries(WORK_TILES.map((tile) => [tile, 1])),
      workTitle: true,
      workRows: workCount,
      workEmpty: workCount === 0,
    };
    expect(
      await readUntil(async () => {
        const state = await list.state();
        return {
          views: selectedViews(state),
          subtitles: subtitlesOf(state),
          directoryRows: state.rowCount,
          tiles: Object.fromEntries(WORK_TILES.map((tile) => [tile, state.tiles[tile].length])),
          workTitle: state.workTitleShown,
          workRows: state.workRowCount,
          workEmpty: state.workEmptyShown,
        };
      }, expected),
    ).toEqual(expected);

    const state = await list.state();
    // กระเบื้อง "ค้างชำระ" กดไม่ได้เสมอ (MT35: TenantWorkBody.tsx บรรทัด 132 ถึง 139) กระเบื้องอื่นกดได้
    expect(Object.fromEntries(WORK_TILES.map((tile) => [tile, state.tiles[tile].map((found) => found.enabled)]))).toEqual({
      slip: [true],
      overdue: [false],
      signing: [true],
      renewal: [true],
    });
  });

  it('resets the view and the chip after visiting another bottom tab @MTEN-010', async () => {
    // เงื่อนไขตั้งต้น: มุมมองทั้งหมด และชิป "ผู้เช่าแล้ว" มีจำนวนอย่างน้อย 1
    const { state: before } = await openAllView();
    const wanted = filterCounts(before).active;
    if (wanted === undefined || wanted === 0) {
      throw new Error(`เคส MTEN-010 ต้องใช้บัญชีที่ชิป "${labels.filters.active}" มีจำนวนอย่างน้อย 1 (รอบนี้อ่านได้ ${wanted ?? 'ไม่พบชิป'})`);
    }

    // ขั้นที่ 1: แตะชิป "ผู้เช่าแล้ว" แล้วรอจนชิปนี้ถูกเลือก (ให้มีค่าที่ต่างจากค่าตั้งต้นก่อนออกจากแท็บ)
    await list.tapFilter('active');
    expect(await readUntil(async () => selectedFilters(await list.state()), ['active'])).toEqual(['active']);

    // ขั้นที่ 2: แตะแท็บล่าง "ลีด" แล้วรอจนแท็บนั้นถูกเลือกและรายการลีดโหลดเสร็จ (แท็บลีดส่งแค่ GET: ขั้นเดียวกับข้อโหลดรายการ 3 แท็บของชุด session)
    await home.tapTab('listingLead');
    expect(await readUntil(() => home.selectedTabs(), ['listingLead'])).toEqual(['listingLead']);
    await home.waitUntilLoaded(LEADS_LOAD_WAIT_MS);

    // ขั้นที่ 3: แตะแท็บล่าง "ผู้เช่า" แล้วรอจนแถบมุมมองมีจำนวนเป็นตัวเลข
    await home.tapTab('clients');
    await list.waitUntilLoaded(LIST_LOAD_WAIT_MS);

    // ค่าที่คาด (MT33): หน้าผู้เช่าถูกสร้างใหม่เมื่อเปลี่ยนแท็บล่าง (app/index.tsx บรรทัด 1982) มุมมอง ชิป และคำค้นจึงกลับเป็นค่าตั้งต้น
    //   มุมมองตั้งต้นตามกฎ MT31 ; ถ้าเป็นมุมมองทั้งหมด: ชิป "ทั้งหมด" ถูกเลือก ไม่มีปุ่มล้างคำค้น (ช่องค้นหาว่าง) และจำนวนแถว = จำนวนบนแถบ
    //   ถ้าเป็นมุมมองงานค้าง: ไม่มีชิปชุดนี้และไม่มีแถวของมุมมองทั้งหมด
    //   จำนวนแถวเทียบกับจำนวนบนแถบที่อ่านหลังกลับมา ไม่ใช่ค่าก่อนออกจากแท็บ (รายการถูกโหลดใหม่ ข้อมูลของบัญชีอาจเปลี่ยนระหว่างนั้น)
    //   ข้อนี้ไม่ได้พิมพ์คำค้นก่อนออกจากแท็บ "ไม่มีปุ่มล้างคำค้น" จึงยืนยันแค่ว่าช่องค้นหาว่างหลังกลับ ไม่ได้พิสูจน์ว่าคำค้นถูกล้าง
    //   (คำค้นกับชิปเป็นค่าของหน้าเดียวกันและถูกสร้างใหม่พร้อมกัน: AgentTenantsScreen.tsx บรรทัด 187 ถึง 188)
    const reopened = await list.state();
    const view = defaultView(reopened);
    const expected =
      view === 'all'
        ? { views: [view], filters: ['all' as TenantFilter], clearButton: false, rows: tabCounts(reopened).all }
        : { views: [view], filters: [] as TenantFilter[], clearButton: false, rows: 0 };
    expect(
      await readUntil(async () => {
        const state = await list.state();
        return { views: selectedViews(state), filters: selectedFilters(state), clearButton: state.clearSearchShown, rows: state.rowCount };
      }, expected),
    ).toEqual(expected);
  });
});
