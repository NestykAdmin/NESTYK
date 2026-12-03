import type { BrowserContext, Route } from '@playwright/test';
import { webUiEnv } from './web-ui-env';
import { deployed, isDeployed } from '../config/target';

/**
 * ตัวกันของเทส UI เว็บ: ตัดคำขอที่อันตรายตั้งแต่ในเบราว์เซอร์ คำขอที่ถูกตัดไปไม่ถึงเครื่องปลายทางเลย
 *
 * เหตุผล (บันทึก QA 4 พ.ย. 2026 และผลเทสเว็บข้อ 1):
 *   - แอปขอบทบาทให้ตัวเองผ่าน POST /auth/dev/roles 2 จุด
 *       apps/consumer-app/lib/agent-session.ts:72-76  ensureAgentSession ขอ agent เมื่อเปิดหน้านายหน้าด้วยบัญชีที่ยังไม่มีบทบาทนี้
 *       apps/consumer-app/lib/auth/AuthContext.tsx:81-91  ensureAdminRole ขอ admin ทุกครั้งที่ล็อกอิน
 *         (ที่ qa/e2e 648dd28 ทั้ง 2 จุดขอเฉพาะ dev build ที่ตั้ง EXPO_PUBLIC_ALLOW_DEV_ROLE_GRANT=true ผลรัน 6 พ.ย. 2026 ยังเห็นคำขอ)
 *   - API บนเครื่อง Aof ตั้ง ALLOW_DEV_ROLE_GRANT=true และต่อฐานข้อมูลของทีม ถ้าคำขอนี้ถึง API บนเครื่อง
 *     บทบาท agent หรือ admin จะถูกบันทึกถาวรให้บัญชี QA ในฐานข้อมูลของทีม
 *
 * ชั้นที่ 1: คำขอ /auth/dev/roles ถูกตัดทุกครั้ง ไม่ว่าจะไป API ตัวไหน (ทุก method) และคำขอ /auth/dev/ อื่น
 *   (เช่น /auth/dev/register ที่สร้างผู้ใช้: AuthContext.tsx:388 ที่ qa/e2e 648dd28) ถูกตัดและทำให้เทสไม่ผ่าน
 * ชั้นที่ 2: คำขอที่ path ขึ้นต้นด้วย /api/ แต่ไม่ได้ไปที่ webUiEnv.apiOrigin ถูกตัด และทำให้เทสข้อนั้นไม่ผ่าน
 *   ครอบถึง proxy ของ Metro: เมื่อ EXPO_PUBLIC_API_URL เป็นที่อยู่ในเครื่อง เว็บเรียก API ผ่าน /api/... บน localhost:8081
 *   (apps/consumer-app/lib/web-api-proxy.ts, lib/config.ts) ซึ่งส่งต่อไป API บนเครื่อง
 *   E2E_ENV=sit: เว็บ https://sit.nestyk.com ส่งต่อ /api/* ไป API เอง (เว็บ guest apps/web next.config.js:60-76 ที่ branch sit)
 *     คำขอ /api/ ไป origin นี้ปล่อยเฉพาะ GET, HEAD, OPTIONS คำขอเขียนตัดเป็น unexpected-write ทุกตัว รวม POST /auth/sync
 *     (global-setup ตรวจบัญชีก่อน sync เฉพาะ sync ที่ไป API ตรง) GET บิลและ GET /bills/received ผ่านทางนี้ยังถูกตัด
 *     global-setup ยืนยันว่าทางนี้ปฏิเสธบัตรผ่านแบบนักพัฒนาเหมือน API ของ SIT ก่อนเริ่ม (ขั้นที่ 152 รอบ 2)
 *   E2E_ENV=dev (ขั้นที่ 167): กติกาเดียวกับ sit โดยเว็บคือ https://dev.nestyk.com และ API ตรงคือ nestyk-dev.up.railway.app
 * ชั้นที่ 3: global-setup เปิดหน้าแรกก่อนเริ่มทั้งชุด ถ้าเห็นคำขอ /api/ ไปที่อื่น หยุดทั้งชุด (web-ui-global-setup.ts)
 *
 * ตัดเพิ่ม เผื่อเทสหรือหน้าเว็บผิดพลาด (ถ้าเกิด เทสไม่ผ่าน)
 *   - ออกจากทุกอุปกรณ์ (Supabase POST /auth/v1/logout ที่ไม่ใช่ scope=local): จะตัด session ของบัญชี QA ที่ทีมใช้ร่วมกัน
 *   - สมัครสมาชิก (Supabase POST /auth/v1/signup): ไม่ให้สร้างบัญชีจริงในระบบของทีม
 *   - ส่งอีเมลรีเซ็ตรหัส (Supabase POST /auth/v1/recover): ไม่ให้ส่งอีเมลจริงหรือใช้เพดานการส่งของทีม
 *
 *   - คำขอไป E2E_WEB_API_ORIGIN ที่ method ไม่ใช่ GET, HEAD หรือ OPTIONS และไม่อยู่ใน ALLOWED_WRITES (ตอนนี้มีแค่ POST /auth/sync ที่ทุกการล็อกอินเรียก)
 *     ชั้นนี้ไม่ครอบคำขอเขียนไป Supabase โดยตรง (เช่น PUT /auth/v1/user หรือ /rest/v1/)
 *     กันไว้ก่อน เผื่อหน้าใดส่งคำขอเขียนเองตอนเปิด (ข้อเสนอของ test-reviewer รอบ 2) ถ้าเกิด ให้ดูว่าเป็นคำขออะไรก่อนเพิ่มในรายการ
 *   - คำขอเขียนไป E2E_WEB_API_ORIGIN ที่ถือบัตรผ่านแบบนักพัฒนา (Authorization: Bearer dev|...) รวม POST /auth/sync ชนิด dev-token-write (19 พ.ย. 2026)
 *     เว็บที่เปิดโหมดนักพัฒนา (EXPO_PUBLIC_USE_DEV_AUTH=true หรือ EXPO_PUBLIC_APP_ENV=development: apps/consumer-app/lib/auth/dev-auth.ts:5-8) ถือบัตรผ่านแบบนี้ได้ 2 ทาง
 *       ทางที่ 1: ไม่มี session ทุกคำขอถือ dev|<uuid สุ่ม>|agent-xxxxxxxx@nestyk.local (lib/api.ts:78-80, lib/dev-identity.ts:28-51)
 *       ทางที่ 2: ล็อกอินด้วยบัญชีนักพัฒนาที่หน้า login เติมไว้ให้ (lib/auth/AuthContext.tsx:280-301) แล้วคำขอต่อไปถือบัตรผ่าน dev ของ session นั้น (lib/api.ts:75-76)
 *     ensureAgentSession ส่ง POST /auth/sync เมื่อไม่มีคำตอบล่าสุด (lib/agent-session.ts:44-58, :80-88) และถูกเรียกจากตัวเรียก API ฝั่งนายหน้า
 *     (เช่น lib/agent-leads-api.ts, agent-listings-api.ts, tenant-bills-api.ts, places-api.ts) API ที่ตั้ง ALLOW_DEV_AUTH=true รับบัตรผ่านนี้
 *     (apps/api/src/auth/guards/auth.guard.ts:67-79) แล้วสร้างผู้ใช้ใหม่กับบทบาท guest เมื่อไม่พบ uuid (auth.service.ts:145-186)
 *     ลองกับ API ที่ 4bb69d3 ในห้องทดลอง 19 พ.ย. 2026: POST /auth/sync ได้ 201 ตาราง users เพิ่ม 1 แถว user_roles เพิ่ม 1 แถว
 *     ส่วน GET /agent/leads ที่ถือบัตรผ่านแบบนี้ได้ 401 และไม่มีแถวเพิ่ม (GET เส้นทางอื่นยังไม่ได้ลอง) จึงไม่ตัด GET
 *     การล็อกอินจริงของบัญชี qa-* ถือบัตรผ่านของ Supabase ไม่ใช่แบบ dev จึงไม่ถูกตัด ตัวกันไม่จดค่าของบัตรผ่าน
 *
 * ตัดโดยไม่ทำให้เทสไม่ผ่าน (หน้าเว็บเรียกเองเป็นปกติ):
 *   - POST /bills/mine/refresh และ POST /bills/received/refresh (ตั้งแต่ d2d4554, billing/bill-refresh.controller.ts)
 *     ออกบิลที่ถึงกำหนดและเปลี่ยนการเข้าพักจาก prospect เป็น active ของผู้เรียก แอปเรียกก่อนอ่านบิลทุกครั้ง
 *     (apps/consumer-app/lib/tenant-bills-api.ts refreshOnce) และถ้าคำขอล้ม แอปอ่านบิลต่อโดยไม่แจ้ง error
 *     ตัดเป็นชนิด bill-write เสมอ (ไม่มีข้อไหนเปิดให้ผ่าน) ถ้าไม่ตัด จะตกเป็น unexpected-write และทำให้ทุกข้อที่เปิดหน้าบิลแดง
 *   - เส้นทางบิล GET: ตั้งแต่ d2d4554 อ่านอย่างเดียว แต่ API รุ่นก่อนหน้านั้นสร้างบิลก่อนตอบ จึงตัดไว้เป็นค่าเริ่มต้น
 *     และปล่อยผ่านเฉพาะเมื่อ global-setup ตรวจรุ่นแล้ว (ดูหัวข้อ "ระยะ 2" ด้านล่าง)
 *     GET /bills/mine, /bills/mine/next (ensureForUser ใน API รุ่นก่อน d2d4554) และ /bills/agent/tenants/:id (listForAgentTenant)
 *     หน้าแรกของ tenant เรียก /bills/mine/next ทันทีที่ล็อกอิน (TenantNextBillCard) ถ้าฐานข้อมูลของ staging เป็นของทีม จะสร้างบิลจริง
 *     และ GET /bills/received (listReceived เรียก ensureForOwner ใน API รุ่นก่อน d2d4554) ซึ่งตัดเป็นค่าเริ่มต้นด้วย
 *     เทสข้อความดิบ "Required role: landlord" ให้หน้าได้คำตอบ 403 ของเส้นทางนี้จริง จึงเปิดให้ผ่านเฉพาะข้อนั้นด้วย allowOwnerBills()
 *     หลังตรวจแล้วว่าบัญชีไม่มีบทบาท landlord และ self_owner (ตั้งแต่ feature/self-owner 614e7fa owner-bills.controller.ts:14 รับทั้ง 2 บทบาท) (RolesGuard ตอบ 403 ก่อนถึง ensureForOwner)
 *   - ระยะ 2 (6 พ.ย. 2026): global-setup ตรวจรุ่นของ API ก่อนเริ่มทั้งชุด (web-ui-global-setup.ts probeBillReads)
 *     ถ้า API มีเส้นทาง POST /bills/mine/refresh (ตอบ 401 เมื่อไม่ล็อกอิน) แปลว่าเป็นรุ่นตั้งแต่ d2d4554 ที่ GET บิลอ่านอย่างเดียว
 *     จึงตั้ง E2E_WEB_BILL_READS=allowed และตัวกันปล่อย GET 4 เส้นทางนี้ผ่าน (isBillRead) ส่วน POST refresh ยังถูกตัดทุกครั้ง
 *     ตรวจโค้ดที่ API a02e532 แล้ว: listMine, nextForUser, listReceived, listForAgentTenant ไม่มีคำสั่งเขียน
 *       (apps/api/src/billing/tenant-billing.service.ts:435-500, 598-640 เขียนเฉพาะ insertBills ที่ refresh และงาน 00:05 เรียก)
 *     ได้ค่าอื่น (404 = รุ่นเก่า, เครือข่ายล้ม, เลขอื่น) หรือ Aof ตั้ง E2E_WEB_BILL_READS=blocked เอง ตัดต่อเหมือนเดิม
 *
 * ทุกคำขอที่ถูกตัดถูกจดไว้ (เฉพาะ origin + path ไม่จด query เพราะอาจมี token) เทสใช้จำนวนที่จดเป็นหลักฐานได้
 */

export type BlockedKind =
  | 'dev-role-grant'
  | 'dev-endpoint'
  | 'foreign-api'
  | 'global-sign-out'
  | 'sign-up'
  | 'password-recovery'
  | 'unexpected-write'
  | 'dev-token-write'
  | 'bill-write'
  | 'owner-bills';

export interface BlockedRequest {
  kind: BlockedKind;
  method: string;
  /** origin + path เท่านั้น */
  target: string;
  /** ค่า role ในเนื้อคำขอของ /auth/dev/roles (agent หรือ admin) ชนิดอื่นเป็น null */
  role: string | null;
}

/** คำขอเขียนไป API ที่ยอมให้ผ่าน: METHOD + path ต่อจาก /api/v1 (การล็อกอินทุกครั้ง: AuthContext.tsx:74-78 และ lib/agent-session.ts:44-51 ที่ 648dd28) */
const ALLOWED_WRITES: readonly string[] = ['POST /auth/sync'];

/** path ตัวพิมพ์เล็ก รวม / ที่ซ้อนกัน */
function normalizedPath(url: URL): string {
  return url.pathname.toLowerCase().replace(/\/{2,}/g, '/');
}

/**
 * คำขอไปทางส่งต่อ /api/* ของเว็บที่ deploy (E2E_ENV=sit หรือ dev เท่านั้น)
 *   พบในขั้นที่ 152 รอบ 1: หน้าแรก guest หลังล็อกอิน qa-admin เรียก GET https://sit.nestyk.com/api/me/saved-rooms/ids (apps/web/lib/guest-saved.ts:8-9)
 *   ปลายทางคือ API_URL บน Vercel ที่ชุดเทสอ่านไม่ได้ global-setup ตรวจว่าทางนี้ปฏิเสธบัตรผ่าน dev แบบเดียวกับ API ของ SIT
 */
function isSitWebProxy(url: URL): boolean {
  return isDeployed() && url.origin === deployed().webUrl;
}

/** คำขอไป Supabase ของระบบที่ deploy (คำขอเขียนตรงไปที่นี่ถูกตัดเมื่อ E2E_ENV=sit หรือ dev) ไม่ตั้ง E2E_ENV = false เสมอ */
function isDeployedSupabase(url: URL): boolean {
  return isDeployed() && url.origin === new URL(deployed().supabaseUrl).origin;
}

/** method ที่ไม่เขียนข้อมูล (OPTIONS คือคำขอตรวจ CORS ที่เบราว์เซอร์ส่งเอง) */
const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * ค่า Authorization เป็นบัตรผ่านแบบนักพัฒนา (Bearer dev|...) หรือไม่
 * API ตัดคำว่า "Bearer " แล้วตัดช่องว่างหัวท้ายก่อนดูว่าขึ้นต้นด้วย dev| (auth.guard.ts:40-44, :67) จึงยอมช่องว่างหลายตัว
 * และไม่สนตัวพิมพ์ของคำว่า Bearer (กว้างกว่า API ไว้ก่อน)
 */
export function isDevBearer(authorization: string | null | undefined): boolean {
  return /^\s*bearer\s+dev\|/i.test(authorization ?? '');
}

/**
 * แยกชนิดของคำขอที่ต้องตัด (null = ปล่อยผ่าน) export ไว้ให้ global-setup ใช้กติกาเดียวกัน
 * method: ถ้าไม่ระบุ (ตัวเลือก URL ของ route ไม่รู้ method) จะไม่ตรวจชนิด unexpected-write
 * เทียบ path แบบตัวพิมพ์เล็ก เผื่อ API รับ path แบบไม่สนตัวพิมพ์ (ข้อเสนอของ test-reviewer รอบ 2)
 * authorization: ค่า header Authorization ของคำขอ ถ้าไม่ระบุ จะไม่ตรวจชนิด dev-token-write
 *   ชนิด dev-token-write ตรวจหลังชนิดที่ถูกตัดอยู่แล้ว (dev-role-grant, bill-write ฯลฯ) ชนิดเดิมของคำขอพวกนั้นจึงไม่เปลี่ยน
 *   และตรวจก่อน unexpected-write: คำขอเขียนที่ถือบัตรผ่านแบบ dev จึงไม่ผ่านแม้ตรงกฎของ allowWrites
 */
export function classifyRequest(
  url: URL,
  apiOrigin: string = webUiEnv.apiOrigin,
  method?: string,
  authorization?: string | null,
): BlockedKind | null {
  // รวม / ที่ซ้อนกัน (//api/...) ก่อนตรวจ ไม่อย่างนั้น path แบบนี้หลุดจากทุกกฎที่ดู /api/ (test-reviewer ขั้นที่ 152 รอบ 4 ข้อ 5)
  const path = normalizedPath(url);
  if (path.includes('/auth/dev/roles')) return 'dev-role-grant';
  if (path.includes('/auth/dev/')) return 'dev-endpoint';
  if (path.startsWith('/api/') && url.origin !== apiOrigin && !isSitWebProxy(url)) return 'foreign-api';
  if (path.endsWith('/auth/v1/logout') && url.searchParams.get('scope') !== 'local') return 'global-sign-out';
  if (path.endsWith('/auth/v1/signup')) return 'sign-up';
  if (path.endsWith('/auth/v1/recover')) return 'password-recovery';
  // E2E_ENV=sit หรือ dev: คำขอเขียนที่ส่งตรงไป Supabase ของระบบนั้นตัดทั้งหมด ยกเว้นล็อกอิน (/auth/v1/token) กับออกจากระบบแบบ local (ขั้นที่ 152 test-reviewer ข้อ 7)
  //   ครอบ PUT /auth/v1/user, /auth/v1/verify, /rest/v1/, /storage/v1/ ที่ตัวกันเดิมไม่ครอบ (หัวไฟล์นี้)
  if (method && !READ_METHODS.has(method.toUpperCase()) && isDeployedSupabase(url)) {
    if (!path.endsWith('/auth/v1/token') && !path.endsWith('/auth/v1/logout')) return 'unexpected-write';
  }
  // ถ้าเปลี่ยนชนิดของ 2 เส้นทางนี้ ให้แก้ตัวกรอง '/bills/received' ใน tests/web-ui/safety-roles.spec.ts (ข้อ landlord income) ด้วย
  if (/\/bills\/(mine|received)\/refresh\/?$/.test(path)) return 'bill-write';
  if (/\/bills\/mine(\/next)?\/?$/.test(path) || path.includes('/bills/agent/tenants/')) return 'bill-write';
  if (/\/bills\/received\/?$/.test(path)) return 'owner-bills';
  // ทางส่งต่อของเว็บที่ deploy (SIT, dev): อ่านได้ เขียนไม่ได้ (หัวไฟล์ชั้นที่ 2) ตรวจหลังกฎบิล ให้ refresh บิลยังเป็น bill-write ที่ตัดเงียบ (test-reviewer รอบ 5 ข้อ B)
  if (path.startsWith('/api/') && isSitWebProxy(url) && method && !READ_METHODS.has(method.toUpperCase())) return 'unexpected-write';
  if (method && !READ_METHODS.has(method.toUpperCase()) && path.startsWith('/api/') && url.origin === apiOrigin) {
    if (isDevBearer(authorization)) return 'dev-token-write';
    // เทียบรายการที่ยอมด้วย path ดิบ (ไม่รวม //) เช่น /api/v1//auth/sync ต้องไม่ตรง /auth/sync (test-reviewer รอบ 5 ข้อ A)
    const apiPath = url.pathname.toLowerCase().replace(/^\/api\/v\d+/, '');
    if (!ALLOWED_WRITES.includes(`${method.toUpperCase()} ${apiPath}`)) return 'unexpected-write';
  }
  return null;
}

/** ชนิดที่ต้องไม่เกิดเลยในเทสใด ๆ (fixture ตรวจหลังจบทุกข้อ และตรวจซ้ำตอนปิด worker) */
export const NEVER_ALLOWED: readonly BlockedKind[] = [
  'dev-endpoint',
  'foreign-api',
  'global-sign-out',
  'sign-up',
  'password-recovery',
  'unexpected-write',
  'dev-token-write',
];

/** ตัวแปรแวดล้อมที่ global-setup ตั้งหลังตรวจรุ่นของ API ('allowed' = ปล่อย GET บิลผ่าน ค่าอื่น = ตัด) */
export const BILL_READS_VARIABLE = 'E2E_WEB_BILL_READS';

/** global-setup ตรวจแล้วว่า GET บิลของ API นี้อ่านอย่างเดียว (อ่านค่าตอนเรียก เพราะ global-setup ตั้งค่าหลังโหลดไฟล์นี้) */
export function billReadsAllowed(): boolean {
  return process.env[BILL_READS_VARIABLE] === 'allowed';
}

/**
 * GET บิลที่ปล่อยผ่านได้เมื่อ billReadsAllowed(): /bills/mine, /bills/mine/next, /bills/received, /bills/agent/tenants/<เลข>
 * ต้องไปที่ E2E_WEB_API_ORIGIN เท่านั้น (ข้อเสนอของ test-reviewer: path /bills/... ที่ไปเครื่องอื่นโดยไม่มี /api/ ไม่ตกเป็น foreign-api)
 * path ย่อยอื่นใต้ /bills/agent/tenants/ ยังถูกตัดเป็น bill-write (ไม่ได้ตรวจโค้ดของเส้นทางเหล่านั้น)
 */
export function isBillRead(url: URL, method: string): boolean {
  if (method.toUpperCase() !== 'GET' || url.origin !== webUiEnv.apiOrigin) return false;
  const path = url.pathname.toLowerCase().replace(/^\/api\/v\d+/, '').replace(/\/+$/, '');
  return /^\/bills\/(mine|mine\/next|received|agent\/tenants\/\d+)$/.test(path);
}

/** อ่าน role จากเนื้อคำขอขอบทบาท เช่น {"role":"agent"} (ไม่เก็บเนื้อคำขอชนิดอื่น เพราะอาจมีข้อมูลส่วนตัว) */
function roleOf(kind: BlockedKind, body: string | null): string | null {
  if (kind !== 'dev-role-grant' || !body) return null;
  try {
    const parsed: unknown = JSON.parse(body);
    const role = (parsed as { role?: unknown } | null)?.role;
    return typeof role === 'string' ? role : null;
  } catch {
    return null;
  }
}

/**
 * คำขอเขียนที่เทสเขียนข้อมูลบนเว็บ (tests/web-ui-write) ยอมให้ผ่านเฉพาะข้อนั้น: METHOD + path ต่อจาก /api/v1 ที่ตรง RegExp ทั้ง path
 * ชุดอ่านอย่างเดียว (tests/web-ui) ไม่เรียก allowWrites จึงยังตัดคำขอเขียนทุกตัวเหมือนเดิม
 */
export interface WriteRule {
  method: 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  path: RegExp;
}

/** คำขอเขียนที่ห้ามผ่านแม้อยู่ใน allowWrites (อัปโหลดรูป AI ปรับรูป AI เขียนโปรโมต: ค้างใน Storage หรือมีค่าใช้จ่าย) */
const NEVER_WRITABLE: readonly RegExp[] = [/^\/agent\/rooms\/media\//, /^\/agent\/rooms\/generate-listing-promo$/];

export class RequestGuard {
  readonly blocked: BlockedRequest[] = [];
  /** คำขอเขียนที่ปล่อยผ่านตาม allowWrites (METHOD + path) เทสใช้ตรวจว่าเขียนเฉพาะที่ตั้งใจ */
  readonly allowedWrites: string[] = [];
  private ownerBillsAllowed = false;
  private writeRules: WriteRule[] = [];

  /** ให้คำขอเขียนที่ตรงกฎผ่านไปถึง API (ใช้ได้เฉพาะเทสเขียนข้อมูล: tests/web-ui-write) เรียกซ้ำได้ กฎสะสม */
  allowWrites(...rules: WriteRule[]): void {
    this.writeRules.push(...rules);
  }

  /** คำขอเขียนนี้ตรงกฎของ allowWrites และไม่อยู่ในรายการห้ามเสมอ (ไป API ตรงเท่านั้น คำขอเขียนผ่านทางส่งต่อของเว็บ SIT ไม่มีวันผ่าน โดยตั้งใจ) */
  private writeAllowed(url: URL, method: string): boolean {
    if (url.origin !== webUiEnv.apiOrigin) return false;
    const apiPath = url.pathname.replace(/^\/api\/v\d+/, '').replace(/\/+$/, '');
    if (NEVER_WRITABLE.some((pattern) => pattern.test(apiPath))) return false;
    return this.writeRules.some((rule) => rule.method === method.toUpperCase() && rule.path.test(apiPath));
  }

  /**
   * ให้ GET /bills/received ผ่าน (เฉพาะ GET method อื่นยังถูกตัดเป็น owner-bills) ใช้ได้เฉพาะเมื่อตรวจแล้วว่าบัญชีที่ล็อกอินไม่มีบทบาท landlord และ self_owner (614e7fa)
   * (RolesGuard ตอบ 403 ก่อนถึง ensureForOwner ที่สร้างบิล) เรียกได้จากเทสเท่านั้น
   */
  allowOwnerBills(): void {
    this.ownerBillsAllowed = true;
  }

  /** ติดตั้งกับ context ก่อนเปิดหน้าใด ๆ ใน context นั้น (มีผลกับทุกแท็บของ context) */
  async install(context: BrowserContext): Promise<void> {
    await context.route(
      // ส่งทุกคำขอ /api/ เข้าตัวจัดการ เพราะต้องรู้ method ก่อนตัดสินชนิด unexpected-write
      (url) =>
        normalizedPath(url).startsWith('/api/') ||
        classifyRequest(url) !== null ||
        // E2E_ENV=sit หรือ dev: ส่งคำขอไป Supabase ของระบบนั้นเข้าตัวจัดการด้วย เพื่อดู method (ตัดคำขอเขียน: classifyRequest)
        isDeployedSupabase(url),
      async (route: Route) => {
        const request = route.request();
        const url = new URL(request.url());
        // headerValue อ่าน header ครบทุกตัวของคำขอ (headers() ไม่รวมบางตัวที่เบราว์เซอร์เติมเอง) ถ้าอ่านไม่ได้ ใช้ headers() แทน
        const authorization = await request.headerValue('authorization').catch(() => request.headers()['authorization'] ?? null);
        const kind = classifyRequest(url, webUiEnv.apiOrigin, request.method(), authorization);
        const billRead = (kind === 'bill-write' || kind === 'owner-bills') && billReadsAllowed() && isBillRead(url, request.method());
        // owner-bills ปล่อยเฉพาะ GET ที่ไป API ตรง (ไม่ปล่อยผ่านทางส่งต่อของเว็บ SIT: ตรวจรุ่นของ API ด้วย probeBillReads ที่ API ตรงเท่านั้น)
        const ownerBillsRead = kind === 'owner-bills' && this.ownerBillsAllowed && request.method() === 'GET' && url.origin === webUiEnv.apiOrigin;
        if (kind === null || billRead || ownerBillsRead) {
          await route.continue();
          return;
        }
        if (kind === 'unexpected-write' && this.writeAllowed(url, request.method())) {
          this.allowedWrites.push(`${request.method()} ${url.pathname.replace(/^\/api\/v\d+/, '')}`);
          await route.continue();
          return;
        }
        this.blocked.push({ kind, method: request.method(), target: `${url.origin}${url.pathname}`, role: roleOf(kind, request.postData()) });
        await route.abort('blockedbyclient');
      },
    );
  }

  /** คำขอที่ถูกตัดของชนิดที่ระบุ */
  of(kind: BlockedKind): BlockedRequest[] {
    return this.blocked.filter((entry) => entry.kind === kind);
  }

  /** คำขอขอบทบาทที่ถูกตัด เฉพาะบทบาทที่ระบุ */
  roleGrants(role: 'agent' | 'admin'): BlockedRequest[] {
    return this.of('dev-role-grant').filter((entry) => entry.role === role);
  }
}
