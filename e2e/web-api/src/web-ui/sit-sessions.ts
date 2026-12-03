/// <reference lib="dom" />  // โค้ดใน addInitScript ทำงานในเบราว์เซอร์ (tsconfig ของชุดนี้ใช้ lib ES2022 อย่างเดียว)
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { BrowserContext, Page } from '@playwright/test';
import { deployed, isDev } from '../config/target';
import { ACTIVITY_KEY, AUTH_SESSION_KEY } from './support/idle';
import type { WebUiLogin } from './web-ui-env';

/**
 * session ของเว็บที่ใช้ซ้ำเมื่อ E2E_ENV=sit (เพิ่ม 2 ธ.ค. 2026 ขั้นที่ 152) หรือ dev (ขั้นที่ 167)
 *
 * ทำไมต้องมี
 *   Supabase Auth ของ SIT ให้ล็อกอินได้ 30 ครั้งต่อ 5 นาทีต่อ IP (Mos ตอบข้อ 6 ใน Teams NESTYK [DEV] 2 ธ.ค. 2026 10:40)
 *   ไฟล์ใน tests/web-ui มีบรรทัดที่เรียก loginAs( 63 บรรทัด (นับด้วย grep ที่ qa/e2e 9717975 บางบรรทัดอยู่ในลูปจึงเรียกจริงมากกว่านี้)
 *   จึงล็อกอินผ่านหน้าเว็บครั้งเดียวต่อบัญชี แล้วใส่ session ที่ได้ให้ข้ออื่น
 *   Mos แนะนำวิธีนี้ (storageState)
 *
 * เก็บอะไร: เฉพาะค่าใน localStorage ของ https://sit.nestyk.com ที่เป็น session
 *   - sb-<ref>-auth-token ของ supabase-js (apps/consumer-app/lib/auth/supabase.ts:34 เก็บผ่าน AsyncStorage ซึ่งบนเว็บคือ localStorage)
 *   - nestyk.auth.session.v1 ของแอป (lib/auth/cross-tab-rules.ts:10, session-storage.ts:32)
 *   ไม่เก็บภาษา ความยินยอมคุกกี้ หรือเวลาใช้งานล่าสุด (fixture ใส่ค่าเหล่านี้เองทุกข้อ)
 *   ค่าเหล่านี้มี access token และ refresh token: ไฟล์อยู่ใต้ .auth-sit/ หรือ .auth-dev/ ตามระบบ (git ไม่เก็บ .gitignore) สิทธิ์ 600
 *   global-setup ลบโฟลเดอร์ก่อนเริ่ม และ global-teardown ลบเมื่อจบ ห้ามพิมพ์เนื้อไฟล์
 *
 * อายุของ session ที่ใช้ซ้ำ: ไม่เกิน MAX_AGE_MS 40 นาทีนับจากล็อกอิน และ access token ต้องเหลือมากกว่า MIN_TOKEN_LEFT_MS 10 นาที
 *   (expires_at ในค่า sb-*-auth-token) ไม่ครบเงื่อนไขทั้ง 2 ข้อ ล็อกอินผ่านหน้าเว็บใหม่
 *   access token ของ Supabase อยู่ 1 ชั่วโมง (ค่าเริ่มต้นของ Supabase ยังไม่ได้ถาม Mos) supabase-js ต่อ token เองเมื่อใกล้หมด
 *   (ตัวต่ออายุทำงานเมื่อเหลือไม่ถึงราว 90 วินาที อ่านจาก auth-js ไม่ได้ลองกับ SIT) การต่อ token เปลี่ยน refresh token
 *   ถ้าข้ออื่นใช้ refresh token เก่าซ้ำหลังช่วงผ่อนผัน Supabase จะยกเลิก session ทั้งสาย จึงไม่ให้ใช้ซ้ำจนใกล้หมดอายุ
 *
 * เมื่อไหร่ที่ session ร่วมใช้ไม่ได้: มีคำขอ /auth/v1/logout จาก context ที่ใช้ session นั้น (Sign out ทั้งแบบเครื่องนี้และหมดเวลา)
 *   Sign out แบบ local (AuthContext.tsx:363) ส่ง /auth/v1/logout?scope=local ซึ่ง (อนุมานจากการทำงานของ Supabase Auth ยังไม่ได้ลองกับ SIT)
 *   ยกเลิก session นั้นที่ Supabase ด้วย จึงลบไฟล์ แล้ว loginAs ครั้งถัดไปล็อกอินใหม่
 *
 * งบการล็อกอินจริง: จดเวลาทุกครั้งที่ล็อกอินผ่านหน้าเว็บ (global-setup และ loginAs) ลง logins.json ในโฟลเดอร์เดียวกัน
 *   loginAs ไม่ล็อกอินจริงเมื่อ 5 นาทีล่าสุดมีครบ LOGIN_BUDGET 20 ครั้งแล้ว (เพดานของ SIT 30 ครั้ง เผื่อทีมที่ใช้ IP เดียวกัน)
 *   dev ใช้งบเดียวกัน แยกไฟล์นับ (.auth-dev/logins.json) เพดานของ dev ยังไม่รู้ (ถาม Mos แล้ว 3 ธ.ค. 2026)
 */

/** โฟลเดอร์ของระบบที่ตั้งไว้ (ไม่ตั้ง E2E_ENV ใช้ .auth-sit เหมือนเดิม: global-teardown เรียก clearSitSessions ทุกโหมด) */
function sessionDir(): string {
  return resolve(__dirname, isDev() ? '../../.auth-dev' : '../../.auth-sit');
}
export const MAX_AGE_MS = 40 * 60 * 1000;
export const MIN_TOKEN_LEFT_MS = 10 * 60 * 1000;
export const LOGIN_BUDGET = 20;
export const LOGIN_WINDOW_MS = 5 * 60 * 1000;
const LOGINS_FILE = 'logins.json';
const SUPABASE_KEY = /^sb-.*-auth-token$/;
/**
 * ตัวบอกใน sessionStorage ว่าแท็บนี้ใส่ session ถึงลำดับที่เท่าไรแล้ว
 *   แต่ละครั้งที่เรียก seedSitSession ได้เลขลำดับใหม่ script ใส่ค่าเฉพาะเมื่อเลขที่เก็บไว้น้อยกว่าเลขของตัวเอง
 *   การโหลดหน้าใหม่จึงไม่ใส่ทับค่าที่เว็บเปลี่ยนเอง แม้แท็บนั้นจะเคยใส่ session หลายบัญชี (test-reviewer รอบ 2 ข้อ C)
 */
const SEEDED_FLAG = 'e2e.sitSessionSeq';
let seedSeq = 0;

interface StoredSession {
  savedAt: number;
  items: Array<{ name: string; value: string }>;
}

function fileOf(role: WebUiLogin): string {
  return resolve(sessionDir(), `${role}.json`);
}

/**
 * ลบ session ที่เก็บไว้ทุกบัญชี (global-setup ก่อนเริ่ม และ global-teardown)
 *   เก็บ logins.json ไว้ (มีแค่เวลา ไม่มี token) เพื่อให้งบการล็อกอินนับข้ามรอบ: รันซ้ำภายใน 5 นาทีหลังรอบก่อนก็ยังนับรวม
 *   (test-reviewer ขั้นที่ 152 รอบ 2 ข้อ B) งบนี้ไม่นับการล็อกอินของชุด API (src/support/sit-auth.ts)
 */
export function clearSitSessions(): void {
  const dir = sessionDir();
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    if (name !== LOGINS_FILE) rmSync(resolve(dir, name), { recursive: true, force: true });
  }
}

/** session ที่ยังใช้ซ้ำได้ของบัญชีนี้ (null = ไม่มี หรือเก่าเกิน MAX_AGE_MS) */
export function loadSitSession(role: WebUiLogin): StoredSession | null {
  const file = fileOf(role);
  if (!existsSync(file)) return null;
  try {
    const stored = JSON.parse(readFileSync(file, 'utf8')) as StoredSession;
    if (!Array.isArray(stored.items) || typeof stored.savedAt !== 'number') return null;
    if (Date.now() - stored.savedAt > MAX_AGE_MS) return null;
    // อายุของ access token ที่เหลือ (expires_at เป็นวินาที) อ่านไม่ได้ = ไม่ใช้ซ้ำ
    const token = stored.items.find((item) => SUPABASE_KEY.test(item.name));
    const expiresAt = Number((JSON.parse(token?.value ?? 'null') as { expires_at?: unknown } | null)?.expires_at);
    if (!Number.isFinite(expiresAt) || expiresAt * 1000 - Date.now() < MIN_TOKEN_LEFT_MS) return null;
    return stored;
  } catch {
    return null;
  }
}

/**
 * session ที่เก็บไว้เป็นของ Supabase project ของระบบที่ตั้งไว้ (คีย์ sb-<ref>-auth-token ตรงกับ deployed().supabaseUrl)
 *   ตัวกัน (guard.ts) ตัดคำขอเขียนไป Supabase เฉพาะ origin ของ deployed().supabaseUrl ถ้าเว็บใช้ project อื่น คำขอเขียนไป project นั้นจะไม่ถูกตัด
 *   global-setup จึงหยุดถ้าไม่ตรง (test-reviewer ขั้นที่ 167 ข้อ 6)
 *   ชื่อคีย์ตรงกับที่เว็บใช้: supabase-js ตั้ง `sb-${hostname.split(".")[0]}-auth-token` (บิวตี้อ่านจาก JS ของ sit.nestyk.com/login 3 ธ.ค. 2026
 *   เว็บ SIT ใช้ yjzqlqvpbdzopzcvntkv.supabase.co และเว็บ dev ใช้ smlklxkvkfxkkldlqubm.supabase.co)
 */
export function sitSessionRefMatches(role: WebUiLogin): boolean {
  const stored = loadSitSession(role);
  const ref = new URL(deployed().supabaseUrl).hostname.split('.')[0].toLowerCase();
  return stored !== null && stored.items.some((item) => item.name.toLowerCase() === `sb-${ref}-auth-token`);
}

/** ชื่อคีย์ session ของ supabase-js ที่เก็บไว้ (มีแค่ ref ของ project ซึ่งอยู่ใน JS สาธารณะของเว็บ ไม่ใช่ค่าลับ ไม่คืนค่าของคีย์) */
export function sitSessionKeyNames(role: WebUiLogin): string[] {
  return (loadSitSession(role)?.items ?? []).filter((item) => SUPABASE_KEY.test(item.name)).map((item) => item.name);
}

export function forgetSitSession(role: WebUiLogin): void {
  rmSync(fileOf(role), { force: true });
}

/** จดเวลาของการล็อกอินผ่านหน้าเว็บ 1 ครั้ง (ไม่เก็บอย่างอื่น) */
export function recordSitLogin(): void {
  mkdirSync(sessionDir(), { recursive: true, mode: 0o700 });
  const times = [...readLogins(), Date.now()].filter((at) => Date.now() - at < LOGIN_WINDOW_MS);
  writeFileSync(resolve(sessionDir(), LOGINS_FILE), JSON.stringify(times), { mode: 0o600 });
}

/** จำนวนการล็อกอินผ่านหน้าเว็บใน LOGIN_WINDOW_MS ล่าสุด */
export function recentSitLogins(): number {
  return readLogins().filter((at) => Date.now() - at < LOGIN_WINDOW_MS).length;
}

function readLogins(): number[] {
  try {
    const parsed: unknown = JSON.parse(readFileSync(resolve(sessionDir(), LOGINS_FILE), 'utf8'));
    return Array.isArray(parsed) ? parsed.filter((at): at is number => typeof at === 'number') : [];
  } catch {
    return [];
  }
}

/**
 * เก็บ session ของ context หลังล็อกอินผ่านหน้าเว็บสำเร็จ
 *   คืน false ถ้าไม่พบค่า session ครบทั้ง 2 แบบ (ไม่เก็บ ข้อถัดไปจะล็อกอินผ่านหน้าเว็บเอง)
 */
export async function saveSitSession(context: BrowserContext, role: WebUiLogin, loggedInAt: number): Promise<boolean> {
  const state = await context.storageState();
  const origin = state.origins.find((entry) => entry.origin === deployed().webUrl);
  const items = (origin?.localStorage ?? []).filter((item) => item.name === AUTH_SESSION_KEY || SUPABASE_KEY.test(item.name));
  if (!items.some((item) => item.name === AUTH_SESSION_KEY) || !items.some((item) => SUPABASE_KEY.test(item.name))) return false;
  mkdirSync(sessionDir(), { recursive: true, mode: 0o700 });
  const file = fileOf(role);
  const stored: StoredSession = { savedAt: loggedInAt, items };
  writeFileSync(file, JSON.stringify(stored), { mode: 0o600 });
  chmodSync(file, 0o600);
  return true;
}

/**
 * ใส่ session ที่เก็บไว้ลงแท็บนี้ก่อนเว็บเริ่มทำงาน (ทำครั้งเดียวต่อแท็บ) และตั้งเวลาใช้งานล่าสุดเป็นตอนนี้
 *   เวลาใช้งานล่าสุด: ไม่ตั้ง = ตัวตรวจหมดเวลาของเว็บนับเหมือนไม่มีการใช้งาน (idle-rules.ts:34 ใช้ IDLE_WARN_MS เมื่อไม่มีค่า)
 *   ค่าใน localStorage ใช้ร่วมกันทุกแท็บของ context เดียวกัน แท็บอื่นที่เปิดทีหลังจึงเห็น session ด้วย
 */
export async function seedSitSession(page: Page, stored: StoredSession, role: WebUiLogin): Promise<void> {
  void role; // ใช้ยืนยันบัญชีหลังเว็บพาออกจาก /login ที่ loginAs (storedEmail) ไม่ได้ใช้ใน script
  await page.addInitScript(
    ({ origin, items, flag, activityKey, seq }) => {
      try {
        if (window.location.origin !== origin || Number(window.sessionStorage.getItem(flag) ?? 0) >= seq) return;
        for (const item of items) window.localStorage.setItem(item.name, item.value);
        window.localStorage.setItem(activityKey, String(Date.now()));
        window.sessionStorage.setItem(flag, String(seq));
      } catch {
        // storage ถูกปิด: เว็บจะไม่เห็น session และ loginAs จะล็อกอินผ่านหน้าเว็บแทน
      }
    },
    { origin: deployed().webUrl, items: stored.items, flag: SEEDED_FLAG, activityKey: ACTIVITY_KEY, seq: ++seedSeq },
  );
}

/** อีเมลของบัญชีที่เว็บเก็บไว้ใน nestyk.auth.session.v1 (ไม่อ่าน token) null = ไม่มีหรืออ่านไม่ได้ */
export async function storedEmail(page: Page): Promise<string | null> {
  return page.evaluate((key) => {
    try {
      const parsed = JSON.parse(window.localStorage.getItem(key) ?? 'null') as { email?: unknown } | null;
      return typeof parsed?.email === 'string' ? parsed.email : null;
    } catch {
      return null;
    }
  }, AUTH_SESSION_KEY);
}

/** บัญชีที่ global-setup ตรวจแล้วว่ามีในตาราง users ของ SIT หรือ dev (ตั้งใน process.env ส่งต่อถึง worker) */
export const SIT_LINKED_VARIABLE = 'E2E_WEB_SIT_LINKED';

export function sitLinked(role: WebUiLogin): boolean {
  return (process.env[SIT_LINKED_VARIABLE] ?? '').split(',').includes(role);
}

/**
 * จดว่า context นี้ใช้ session ของบัญชีนี้ ถ้ามีคำขอ /auth/v1/logout ระหว่างเทส ลบไฟล์ของบัญชีนั้น
 *   คำขอที่ตัวกันตัด (global-sign-out) ก็ลบด้วย เพราะไม่รู้ว่าเว็บล้าง session ฝั่งตัวเองไปแล้วแค่ไหน
 */
export function watchSitSignOut(context: BrowserContext, role: WebUiLogin): void {
  context.on('request', (request) => {
    if (request.method() === 'POST' && new URL(request.url()).pathname.endsWith('/auth/v1/logout')) forgetSitSession(role);
  });
}
