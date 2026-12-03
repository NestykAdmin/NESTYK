import { deployed, DEV, SIT } from '../config/target';

/**
 * ล็อกอินบน SIT หรือ dev (ขั้นที่ 167) ด้วยรหัสผ่าน แทนบัตรผ่านนักพัฒนา (dev|uuid|email) ซึ่ง API ของทั้ง 2 ระบบไม่รับ (เพิ่ม 2 ธ.ค. 2026)
 *   ที่อยู่ Supabase ชื่อตัวแปรรหัสผ่าน anon key และ captcha token มาจาก deployed() (src/config/target.ts)
 *   global-setup เรียก sitSignIn ครั้งเดียวต่อบัญชีตอนเริ่มรัน แล้วเก็บ token ไว้ใน process.env ให้ worker อ่านด้วย sitAuthorization
 *   (Playwright ส่งตัวแปรที่ global-setup ตั้งต่อให้ worker เหมือน E2E_WRITE_RUN_ID ใน src/write/write-global-setup.ts)
 *   ล็อกอินครั้งเดียวต่อบัญชีเพื่อไม่ให้ชนเพดานการล็อกอินของ Supabase
 * ค่าลับ: รหัสผ่าน (SIT: E2E_SIT_PASSWORD, dev: E2E_DEV_PASSWORD) กับ anon key (E2E_SIT_SUPABASE_ANON_KEY / E2E_DEV_SUPABASE_ANON_KEY)
 *   มาจากสคริปต์ขั้นงานเท่านั้น captcha token ของ dev เป็นค่าทดสอบสาธารณะของ Cloudflare ไม่ใช่ค่าลับ
 *   ไม่พิมพ์ token รหัสผ่าน หรือ key ออกมาในข้อความใดเลย ข้อความผิดพลาดพิมพ์แค่รหัสตอบกลับกับข้อความของ Supabase
 * การล็อกอินแต่ละครั้งสร้าง session (และ refresh token) ใน Supabase Auth ของระบบนั้น บัญชีละ 1 ชุดต่อรอบ และ Supabase บันทึกเวลาเข้าระบบล่าสุด
 *   (อนุมานจากการทำงานของ Supabase Auth เหมือนคนล็อกอินบนเว็บ) ตารางข้อมูลของแอป (schema public) ไม่ถูกเขียนจากการล็อกอิน
 */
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

/** ลบรหัสผ่านและ anon key ของทุกระบบออกจาก process.env หลังล็อกอินครบ worker ได้แค่ token (ไม่ได้รหัสผ่าน) */
export function forgetSitSecrets(): void {
  for (const target of [SIT, DEV]) {
    delete process.env[target.passwordVariable];
    delete process.env[target.anonKeyVariable];
  }
}

/** ผลการล็อกอิน: สำเร็จได้ uuid ของบัญชี (ไม่ใช่ค่าลับ) ไม่สำเร็จได้เหตุผลสั้น ๆ */
export type SitSignInResult = { ok: true; userId: string } | { ok: false; reason: string };

export async function sitSignIn(email: string): Promise<SitSignInResult> {
  const target = deployed();
  const password = process.env[target.passwordVariable];
  const anonKey = process.env[target.anonKeyVariable]?.trim();
  if (!password) throw new Error(`ยังไม่ได้ตั้ง ${target.passwordVariable} (รหัสผ่านบัญชี QA บน ${target.label}) ให้รันผ่านสคริปต์${target.runScript}`);
  if (!anonKey) throw new Error(`ยังไม่ได้ตั้ง ${target.anonKeyVariable} (anon key ของ Supabase ${target.label}) ให้รันผ่านสคริปต์${target.runScript}`);
  // dev เปิด captcha ของ Supabase (Turnstile key ทดสอบ) ต้องส่ง token ทดสอบใน gotrue_meta_security ไม่อย่างนั้นได้ 400 "no captcha_token found" (ขั้นที่ 166)
  const payload = target.captchaToken === null ? { email, password } : { email, password, gotrue_meta_security: { captcha_token: target.captchaToken } };
  let status = 0;
  let body: Record<string, unknown> | null = null;
  try {
    const response = await fetch(`${target.supabaseUrl}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { apikey: anonKey, 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      redirect: 'manual',
      signal: AbortSignal.timeout(20_000),
    });
    status = response.status;
    body = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  } catch (error) {
    return { ok: false, reason: `เรียก Supabase ${target.label} ไม่ได้ (${(error as Error).name})` };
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

/** หัวคำขอ Authorization ของบัญชีบน SIT หรือ dev (ใช้ token จาก sitSignIn) */
export function sitAuthorization(email: string): string {
  const session = readSessions()[email.toLowerCase()];
  if (!session) {
    throw new Error(`ยังไม่ได้ล็อกอิน ${email} บน ${deployed().label} (global-setup ล็อกอินบัญชีนี้ไม่ผ่าน หรือไม่ได้รัน global-setup)`);
  }
  if (session.expiresAt - Date.now() < MIN_REMAINING_MS) {
    throw new Error(`token ของ ${email} บน ${deployed().label} หมดอายุแล้ว (อายุราว 1 ชั่วโมงนับจากเริ่มรัน) ให้รันชุดเทสใหม่`);
  }
  return `Bearer ${session.token}`;
}
