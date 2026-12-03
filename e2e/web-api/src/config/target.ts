/**
 * ระบบที่ชุดเทสยิง (E2E_ENV) เพิ่ม 2 ธ.ค. 2026 สำหรับย้ายไปเทสบน SIT (แผน claude/nestyk-sit-move-plan-phase1-2026-12-02.md)
 *   ไม่ตั้ง = แบบเดิม: ที่อยู่มาจาก E2E_API_BASE_URL / E2E_CONSUMER_WEB_URL / E2E_WEB_API_ORIGIN หรือค่าเริ่มต้นของเครื่องนี้
 *   sit     = SIT ของทีม: ที่อยู่ทุกตัวตายตัวตามข้อมูลของ Mos (Teams 1 ธ.ค. 2026 16:55 และ 17:31) และล็อกอินด้วยรหัสผ่าน
 *             แทนบัตรผ่านนักพัฒนา (src/support/sit-auth.ts) ช่วงที่ 1 อ่านอย่างเดียว ชุดเขียนข้อมูลทุกชุดหยุดทันที
 *             ยกเว้นรอบลงข้อมูลตั้งต้นครั้งเดียวของขั้นที่ 154 (SIT_FIXTURE_VARIABLES ด้านล่าง)
 *   dev     = dev ของทีม (เพิ่ม 3 ธ.ค. 2026 ขั้นที่ 167 หลัง Aof เปลี่ยนเป็นเทสบนเว็บที่ deploy แล้ว dev / SIT / prod)
 *             ทำงานแบบเดียวกับ sit ทุกอย่าง (ที่อยู่ตายตัว ล็อกอินด้วยรหัสผ่าน อ่านอย่างเดียว) ต่างกันที่ที่อยู่ Supabase
 *             และการล็อกอินต้องส่ง captcha token ทดสอบ ช่วงแรกบน dev ไม่มีข้อยกเว้นให้เขียน
 * ชื่อ E2E_ENV ตั้งใจไม่ใช้ E2E_TARGET เพื่อไม่ให้สับสนกับ E2E_WRITE_TARGET ของตัวกันการเขียน (src/write/write-guard.ts:46)
 * Mos ห้ามรัน API บนเครื่องต่อฐาน SIT (งานตั้งเวลา 00:05 / 00:10 / 08:00 จะซ้ำกับ server) ชุดเทสจึงยิง API ของ SIT ตรงเท่านั้น
 *
 * ชื่อที่ขึ้นต้นด้วย sit / SIT ในชุดเทส (sitSignIn, sit-sessions.ts, sitConflicts ฯลฯ) เขียนไว้ตอนมีแค่ SIT
 *   ตั้งแต่ขั้นที่ 167 ใช้กับทุกระบบที่ deploy (isDeployed) ไม่ได้เปลี่ยนชื่อเพื่อให้ส่วนต่างเล็ก ที่อยู่จริงอ่านจาก deployed()
 */
export const ENV_VARIABLE = 'E2E_ENV';

export type E2eEnv = 'default' | 'sit' | 'dev';

/** ค่าตายตัวของระบบที่ทีม deploy แล้ว */
export interface DeployedTarget {
  readonly env: 'sit' | 'dev';
  /** ชื่อที่พิมพ์ในข้อความ */
  readonly label: 'SIT' | 'dev';
  /** API ตรง (ที่เว็บ consumer-app เรียก) รวม prefix /api/v1 */
  readonly apiBaseUrl: string;
  readonly apiOrigin: string;
  /** เว็บ (apps/web Next.js ส่งหน้าบัญชีต่อให้ consumer-app และส่งต่อ /api/* ไป API) */
  readonly webUrl: string;
  readonly supabaseUrl: string;
  /** captcha token ที่ส่งตอนล็อกอินด้วยรหัสผ่าน (null = ระบบนี้ไม่เปิด captcha ของ Supabase) */
  readonly captchaToken: string | null;
  /** ชื่อตัวแปรรหัสผ่านของบัญชี QA (ชุด API) และ anon key ที่สคริปต์ขั้นงานตั้งให้ */
  readonly passwordVariable: string;
  readonly anonKeyVariable: string;
  /** สคริปต์ขั้นงานที่รันชุดอ่านอย่างเดียวของระบบนี้ (ใช้ในข้อความบอกวิธีแก้ ต่อท้ายคำว่า "สคริปต์") */
  readonly runScript: string;
}

/** ที่อยู่ของ SIT (โค้ด branch sit = develop) */
export const SIT: DeployedTarget = {
  env: 'sit',
  label: 'SIT',
  apiBaseUrl: 'https://api.sit.nestyk.com/api/v1',
  apiOrigin: 'https://api.sit.nestyk.com',
  webUrl: 'https://sit.nestyk.com',
  /** Supabase SIT: project "NESTYK - SIT" ref yjzqlqvpbdzopzcvntkv */
  supabaseUrl: 'https://yjzqlqvpbdzopzcvntkv.supabase.co',
  captchaToken: null,
  passwordVariable: 'E2E_SIT_PASSWORD',
  anonKeyVariable: 'E2E_SIT_SUPABASE_ANON_KEY',
  runScript: 'ขั้นงานของ SIT (ชุด API: ขั้นที่ 145 ; ชุดเว็บ: ขั้นที่ 152)',
};

/**
 * ที่อยู่ของ dev (ขั้นที่ 167, ข้อมูล 3 ธ.ค. 2026)
 *   apiOrigin = nestyk-dev.up.railway.app: เว็บ consumer-app ของ dev.nestyk.com เรียก API ที่นี่ตรง
 *     (บิวตี้อ่านจาก JS ของ https://dev.nestyk.com/login 3 ธ.ค. 2026 ; GET /api/v1/health ตอบ 200 "NESTYK Unified Backend API")
 *     ส่วน https://dev.nestyk.com/api/v1 (ที่ Mos ยืนยัน) เป็นทางส่งต่อของเว็บไป API แบบเดียวกับ sit.nestyk.com
 *   Supabase Dev ref smlklxkvkfxkkldlqubm (อยู่ใน JS ของเว็บ dev ; ขั้นที่ 166 ล็อกอินผ่าน)
 *   captcha: Supabase Dev เปิด Turnstile และตั้ง secret ทดสอบของ Cloudflare ไว้ (ข้อตกลง D3) ให้ส่ง token ทดสอบนี้ (Mos 3 ธ.ค. 2026 ;
 *     ขั้นที่ 166 รอบ 2-3 ส่งแล้วผ่าน) เว็บ dev ใช้ site key ทดสอบ 1x00000000000000000000AA ซึ่งผ่านเองในเบราว์เซอร์
 */
export const DEV: DeployedTarget = {
  env: 'dev',
  label: 'dev',
  apiBaseUrl: 'https://nestyk-dev.up.railway.app/api/v1',
  apiOrigin: 'https://nestyk-dev.up.railway.app',
  webUrl: 'https://dev.nestyk.com',
  supabaseUrl: 'https://smlklxkvkfxkkldlqubm.supabase.co',
  captchaToken: 'XXXX.DUMMY.TOKEN.XXXX',
  passwordVariable: 'E2E_DEV_PASSWORD',
  anonKeyVariable: 'E2E_DEV_SUPABASE_ANON_KEY',
  runScript: 'ขั้นงานของ dev (ชุดเว็บ: ขั้นที่ 168 ; ชุด API ยังไม่มีสคริปต์ ต้องตรวจคำขอเขียนใน tests/api กับโค้ดของ dev ก่อน)',
};

/** ระบบที่ตั้งไว้ ค่าที่ไม่รู้จักหยุดทันที (ดีกว่าเผลอยิงระบบอื่น) */
export function e2eEnv(): E2eEnv {
  const raw = process.env[ENV_VARIABLE]?.trim().toLowerCase();
  if (!raw) return 'default';
  if (raw === 'sit') return 'sit';
  if (raw === 'dev') return 'dev';
  throw new Error(`${ENV_VARIABLE}=${raw} ไม่รู้จัก ใช้ได้แค่ sit, dev หรือไม่ตั้ง`);
}

/** E2E_ENV=sit เท่านั้น ใช้กับเรื่องที่เป็นของ SIT จริง (เช่น รอบลงข้อมูลตั้งต้นขั้นที่ 154 และงานที่ยังไม่ขึ้น SIT) */
export function isSit(): boolean {
  return e2eEnv() === 'sit';
}

export function isDev(): boolean {
  return e2eEnv() === 'dev';
}

/** ยิงระบบที่ทีม deploy แล้ว (sit หรือ dev): ที่อยู่ตายตัว ล็อกอินด้วยรหัสผ่าน อ่านอย่างเดียว */
export function isDeployed(): boolean {
  return e2eEnv() !== 'default';
}

/** ค่าตายตัวของระบบที่ตั้งไว้ เรียกได้เฉพาะเมื่อ isDeployed() */
export function deployed(): DeployedTarget {
  const current = e2eEnv();
  if (current === 'sit') return SIT;
  if (current === 'dev') return DEV;
  throw new Error(`deployed() ใช้ได้เฉพาะเมื่อตั้ง ${ENV_VARIABLE}=sit หรือ dev`);
}

/**
 * ตัวแปรที่ต้องไม่ตั้งเมื่อ E2E_ENV=sit หรือ dev (ตรวจใน global-setup ก่อนส่งคำขอใด ๆ)
 *   - ที่อยู่ของระบบอื่น: ถ้าค้างอยู่ใน Terminal จะไม่รู้ว่ารอบนั้นยิงที่ไหน
 *   - uuid ของบัญชี: ค่าใน Claude outputs/local-qa-uuids.env เป็นของ Supabase ในเครื่อง บน SIT ชุดเทสอ่าน uuid จากการล็อกอินเอง
 *   - สวิตช์การเขียน: ช่วงที่ 1 ไม่เขียนข้อมูลบน SIT
 *   - โดเมนอีเมลของบัญชี QA
 */
export const SIT_FORBIDDEN_VARIABLES: readonly string[] = [
  'E2E_API_BASE_URL',
  'E2E_WEB_BASE_URL',
  'E2E_CONSUMER_WEB_URL',
  'E2E_WEB_API_ORIGIN',
  'E2E_WEB_LOCAL_API',
  'E2E_ALLOW_WRITES',
  'E2E_WRITE_DB',
  'E2E_WRITE_TARGET',
  // โดเมนอีเมลของบัญชี QA: บัญชีบน SIT เป็น @nestyk.test (Mos 1 ธ.ค. 2026) บน dev ก็เป็น @nestyk.test (ขั้นที่ 166) ถ้าค้างค่าอื่น การล็อกอินทุกบัญชีจะล้ม
  'E2E_QA_EMAIL_DOMAIN',
  'E2E_QA_GUEST_UUID',
  'E2E_QA_TENANT_UUID',
  'E2E_QA_LANDLORD_UUID',
  'E2E_QA_AGENT_UUID',
  'E2E_QA_ADMIN_UUID',
  'E2E_QA_AGENT2_UUID',
  'E2E_QA_E2E_TENANT_UUID',
  'E2E_QA_E2E_LANDLORD_UUID',
  'E2E_QA_SELF_OWNER_UUID',
  'E2E_QA_SELF_OWNER2_UUID',
  // สวิตช์ของรอบลงข้อมูลตั้งต้นบน SIT (ขั้นที่ 154) ตั้งได้เฉพาะรอบ npm run test:write (SIT_FIXTURE_VARIABLES)
  'E2E_SIT_FIXTURES',
  'E2E_ALLOW_FIXTURE_WRITES',
];

/**
 * ข้อยกเว้นเดียวของการเขียนบน SIT (ขั้นที่ 154): ลงข้อมูลตั้งต้น FX-001 ถึง FX-003 ครั้งเดียว
 *   Mos อนุญาตใน Teams 2 ธ.ค. 2026: qa-e2e-tenant, qa-tenant, qa-landlord ลงนามเอกสาร และ qa-tenant สั่งออกบิลของสัญญา E2E- ได้,
 *   API เติมเลขบัตรทดสอบกับสัญชาติลงโปรไฟล์ qa-tenant ได้, บิล FX-003 ค้างไม่ชำระได้ ; รันครั้งเดียว
 *   Mos ยืนยันเพิ่ม (Teams 2 ธ.ค. 2026): API เติมช่องที่ว่างในโปรไฟล์ qa-tenant และ qa-landlord ได้ทั้ง 5 ช่อง และอัปโหลดไฟล์ทดสอบ
 *   ภาพลายเซ็น และ PDF ที่ระบบสร้าง ขึ้น Storage ของ SIT ได้
 *   ข้อตกลงเดิมของ Mos (1 ธ.ค. 2026): qa-agent สร้างห้อง ลีด สัญญาที่ชื่อขึ้นต้น E2E- ได้
 *   ตัวแปรชุดนี้ต้องตั้งครบ (src/write/write-guard.ts assertSitFixtureEnvironment) และยกเว้นจากรายการต้องห้ามเฉพาะใน process
 *   ที่ global-setup ของชุดเขียนข้อมูลตรวจผ่านแล้ว (allowSitFixtureVariables) ชุดอื่นทุกชุดยังหยุดเมื่อเห็นตัวแปรเหล่านี้
 */
export const SIT_FIXTURES_VARIABLE = 'E2E_SIT_FIXTURES';
export const SIT_FIXTURE_VARIABLES: readonly string[] = ['E2E_ALLOW_WRITES', 'E2E_WRITE_DB', SIT_FIXTURES_VARIABLE, 'E2E_ALLOW_FIXTURE_WRITES'];

let sitFixtureRun = false;

/** เรียกจาก src/write/write-global-setup.ts หลังตัวกันของรอบลงข้อมูลตั้งต้นผ่านแล้วเท่านั้น */
export function allowSitFixtureVariables(): void {
  sitFixtureRun = true;
}

/** ชื่อตัวแปรต้องห้ามที่ตั้งค้างอยู่ (ไม่คืนค่า) ข้อยกเว้นของรอบลงข้อมูลตั้งต้นใช้ได้เฉพาะ E2E_ENV=sit */
export function sitConflicts(): string[] {
  return SIT_FORBIDDEN_VARIABLES.filter((name) => process.env[name]?.trim() && !(sitFixtureRun && isSit() && SIT_FIXTURE_VARIABLES.includes(name)));
}

/** หยุดชุดเขียนข้อมูลเมื่อยิงระบบที่ deploy (ช่วงที่ 1 ของแผน SIT และช่วงแรกบน dev) ชุด npm run test:write บน SIT ใช้ตัวกันของรอบลงข้อมูลตั้งต้นแทน (ขั้นที่ 154) */
export function assertNotSitForWrites(suite: string): void {
  if (isDeployed()) {
    throw new Error(`หยุดก่อนเรียก API: ${suite} เขียนข้อมูล แต่ตั้ง ${ENV_VARIABLE}=${e2eEnv()} ไว้ ช่วงนี้บน ${deployed().label} รันได้เฉพาะชุดอ่านอย่างเดียว`);
  }
}
