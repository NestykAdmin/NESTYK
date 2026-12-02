/**
 * ระบบที่ชุดเทสยิง (E2E_ENV) เพิ่ม 2 ธ.ค. 2026 สำหรับย้ายไปเทสบน SIT (แผน claude/nestyk-sit-move-plan-phase1-2026-12-02.md)
 *   ไม่ตั้ง = แบบเดิม: ที่อยู่มาจาก E2E_API_BASE_URL / E2E_CONSUMER_WEB_URL / E2E_WEB_API_ORIGIN หรือค่าเริ่มต้นของเครื่องนี้
 *   sit     = SIT ของทีม: ที่อยู่ทุกตัวตายตัวตามข้อมูลของ Mos (Teams 1 ธ.ค. 2026 16:55 และ 17:31) และล็อกอินด้วยรหัสผ่าน
 *             แทนบัตรผ่านนักพัฒนา (src/support/sit-auth.ts) ช่วงที่ 1 อ่านอย่างเดียว ชุดเขียนข้อมูลทุกชุดหยุดทันที
 * ชื่อ E2E_ENV ตั้งใจไม่ใช้ E2E_TARGET เพื่อไม่ให้สับสนกับ E2E_WRITE_TARGET ของตัวกันการเขียน (src/write/write-guard.ts:46)
 * Mos ห้ามรัน API บนเครื่องต่อฐาน SIT (งานตั้งเวลา 00:05 / 00:10 / 08:00 จะซ้ำกับ server) ชุดเทสจึงยิง API ของ SIT ตรงเท่านั้น
 */
export const ENV_VARIABLE = 'E2E_ENV';

export type E2eEnv = 'default' | 'sit';

/** ที่อยู่ของ SIT (โค้ด branch sit = develop) */
export const SIT = {
  apiBaseUrl: 'https://api.sit.nestyk.com/api/v1',
  apiOrigin: 'https://api.sit.nestyk.com',
  webUrl: 'https://sit.nestyk.com',
  /** Supabase SIT: project "NESTYK - SIT" ref yjzqlqvpbdzopzcvntkv */
  supabaseUrl: 'https://yjzqlqvpbdzopzcvntkv.supabase.co',
} as const;

/** ระบบที่ตั้งไว้ ค่าที่ไม่รู้จักหยุดทันที (ดีกว่าเผลอยิงระบบอื่น) */
export function e2eEnv(): E2eEnv {
  const raw = process.env[ENV_VARIABLE]?.trim().toLowerCase();
  if (!raw) return 'default';
  if (raw === 'sit') return 'sit';
  throw new Error(`${ENV_VARIABLE}=${raw} ไม่รู้จัก ใช้ได้แค่ sit หรือไม่ตั้ง`);
}

export function isSit(): boolean {
  return e2eEnv() === 'sit';
}

/**
 * ตัวแปรที่ต้องไม่ตั้งเมื่อ E2E_ENV=sit (ตรวจใน global-setup ก่อนส่งคำขอใด ๆ)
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
  // โดเมนอีเมลของบัญชี QA: บัญชีบน SIT เป็น @nestyk.test (Mos 1 ธ.ค. 2026) ถ้าค้างค่าอื่น การล็อกอินทุกบัญชีจะล้ม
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
];

/** ชื่อตัวแปรต้องห้ามที่ตั้งค้างอยู่ (ไม่คืนค่า) */
export function sitConflicts(): string[] {
  return SIT_FORBIDDEN_VARIABLES.filter((name) => process.env[name]?.trim());
}

/** หยุดชุดเขียนข้อมูลเมื่อ E2E_ENV=sit (ช่วงที่ 1 ของแผน SIT) */
export function assertNotSitForWrites(suite: string): void {
  if (isSit()) {
    throw new Error(`หยุดก่อนเรียก API: ${suite} เขียนข้อมูล แต่ตั้ง ${ENV_VARIABLE}=sit ไว้ ช่วงที่ 1 ของแผน SIT รันได้เฉพาะชุดอ่านอย่างเดียว`);
  }
}
