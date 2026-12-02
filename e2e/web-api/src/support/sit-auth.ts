import { SIT } from '../config/target';

/**
 * ล็อกอินบน SIT ด้วยรหัสผ่าน แทนบัตรผ่านนักพัฒนา (dev|uuid|email) ซึ่ง API ของ SIT ไม่ควรรับ (เพิ่ม 2 ธ.ค. 2026)
 *   global-setup เรียก sitSignIn ครั้งเดียวต่อบัญชีตอนเริ่มรัน แล้วเก็บ token ไว้ใน process.env ให้ worker อ่านด้วย sitAuthorization
 *   (Playwright ส่งตัวแปรที่ global-setup ตั้งต่อให้ worker เหมือน E2E_WRITE_RUN_ID ใน src/write/write-global-setup.ts)
 *   ล็อกอินครั้งเดียวต่อบัญชีเพื่อไม่ให้ชนเพดานการล็อกอินของ Supabase
 * ค่าลับ: รหัสผ่าน (E2E_SIT_PASSWORD) กับ anon key (E2E_SIT_SUPABASE_ANON_KEY) มาจากสคริปต์ขั้นงานเท่านั้น
 *   ไม่พิมพ์ token รหัสผ่าน หรือ key ออกมาในข้อความใดเลย ข้อความผิดพลาดพิมพ์แค่รหัสตอบกลับกับข้อความของ Supabase
 * การล็อกอินแต่ละครั้งสร้าง session (และ refresh token) ใน Supabase Auth ของ SIT บัญชีละ 1 ชุดต่อรอบ และ Supabase บันทึกเวลาเข้าระบบล่าสุด
 *   (อนุมานจากการทำงานของ Supabase Auth เหมือนคนล็อกอินบนเว็บ) ตารางข้อมูลของแอป (schema public) ไม่ถูกเขียนจากการล็อกอิน
 */
export const SIT_PASSWORD_VARIABLE = 'E2E_SIT_PASSWORD';
export const SIT_ANON_KEY_VARIABLE = 'E2E_SIT_SUPABASE_ANON_KEY';
const SESSIONS_VARIABLE = 'E2E_SIT_SESSIONS';
/** token ต้องเหลืออายุอย่างน้อยเท่านี้ตอนใช้ ไม่อย่างนั้นหยุดพร้อมบอกให้รันใหม่ (อายุตั้งต้นของ Supabase 1 ชั่วโมง) */
const MIN_REMAINING_MS = 60_000;

interface SitSession {
  token: string;
  /** เวลาหมดอายุ (ms) */
  expiresAt: number;
}

function readSessions(): Record<string, SitSession> {
  try {
    const parsed = JSON.parse(process.env[SESSIONS_VARIABLE] ?? '{}') as Record<string, SitSession>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

/** เริ่มรอบใหม่จาก session ว่าง (ไม่ใช้ค่าที่อาจค้างอยู่ใน Terminal) */
export function resetSitSessions(): void {
  process.env[SESSIONS_VARIABLE] = '{}';
}

/** ลบรหัสผ่านและ anon key ออกจาก process.env หลังล็อกอินครบ worker ได้แค่ token (ไม่ได้รหัสผ่าน) */
export function forgetSitSecrets(): void {
  delete process.env[SIT_PASSWORD_VARIABLE];
  delete process.env[SIT_ANON_KEY_VARIABLE];
}

/** ผลการล็อกอิน: สำเร็จได้ uuid ของบัญชี (ไม่ใช่ค่าลับ) ไม่สำเร็จได้เหตุผลสั้น ๆ */
export type SitSignInResult = { ok: true; userId: string } | { ok: false; reason: string };

export async function sitSignIn(email: string): Promise<SitSignInResult> {
  const password = process.env[SIT_PASSWORD_VARIABLE];
  const anonKey = process.env[SIT_ANON_KEY_VARIABLE]?.trim();
  if (!password) throw new Error(`ยังไม่ได้ตั้ง ${SIT_PASSWORD_VARIABLE} (รหัสผ่านบัญชี QA บน SIT) ให้รันผ่านสคริปต์ขั้นงานของ SIT`);
  if (!anonKey) throw new Error(`ยังไม่ได้ตั้ง ${SIT_ANON_KEY_VARIABLE} (anon key ของ Supabase SIT) ให้รันผ่านสคริปต์ขั้นงานของ SIT`);
  let status = 0;
  let body: Record<string, unknown> | null = null;
  try {
    const response = await fetch(`${SIT.supabaseUrl}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { apikey: anonKey, 'content-type': 'application/json' },
      body: JSON.stringify({ email, password }),
      redirect: 'manual',
      signal: AbortSignal.timeout(20_000),
    });
    status = response.status;
    body = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  } catch (error) {
    return { ok: false, reason: `เรียก Supabase SIT ไม่ได้ (${(error as Error).name})` };
  }
  const token = body?.access_token;
  const user = body?.user as { id?: unknown } | undefined;
  if (status !== 200 || typeof token !== 'string' || typeof user?.id !== 'string') {
    const detail = typeof body?.error_description === 'string' ? body.error_description : typeof body?.msg === 'string' ? body.msg : '';
    return { ok: false, reason: `Supabase ตอบ ${status}${detail ? ` "${detail.slice(0, 120)}"` : ''}` };
  }
  const expiresAt =
    typeof body?.expires_at === 'number' ? body.expires_at * 1000 : Date.now() + (typeof body?.expires_in === 'number' ? body.expires_in : 3600) * 1000;
  const sessions = readSessions();
  sessions[email.toLowerCase()] = { token, expiresAt };
  process.env[SESSIONS_VARIABLE] = JSON.stringify(sessions);
  return { ok: true, userId: user.id };
}

/** หัวคำขอ Authorization ของบัญชีบน SIT (ใช้ token จาก sitSignIn) */
export function sitAuthorization(email: string): string {
  const session = readSessions()[email.toLowerCase()];
  if (!session) {
    throw new Error(`ยังไม่ได้ล็อกอิน ${email} บน SIT (global-setup ล็อกอินบัญชีนี้ไม่ผ่าน หรือไม่ได้รัน global-setup)`);
  }
  if (session.expiresAt - Date.now() < MIN_REMAINING_MS) {
    throw new Error(`token ของ ${email} บน SIT หมดอายุแล้ว (อายุราว 1 ชั่วโมงนับจากเริ่มรัน) ให้รันชุดเทสใหม่`);
  }
  return `Bearer ${session.token}`;
}
