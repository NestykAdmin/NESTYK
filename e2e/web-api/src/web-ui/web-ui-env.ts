/**
 * ค่าตั้งของเทส UI เว็บ consumer-app (tests/web-ui)
 *
 * เว็บของชุดนี้คือ apps/consumer-app ที่เปิดด้วย npm run web (Metro พอร์ต 8081)
 * ไม่ใช่ apps/web ที่พอร์ต 3000 (env.webBaseUrl ใน src/config/env.ts)
 *
 * ชุดนี้ล็อกอินผ่านหน้าเว็บด้วยรหัสผ่านจริงของบัญชี QA (เว็บล็อกอินผ่าน Supabase ไม่รับบัตรผ่านแบบนักพัฒนา)
 * รหัสผ่านอ่านจากตัวแปรแวดล้อมเท่านั้น ห้ามเขียนลงไฟล์ ให้ตั้งในหน้าต่าง Terminal ด้วย read -s (ดู README)
 * ชุดเทสไม่อ่านไฟล์ .env ใด ๆ
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { qaAccounts, qaSelfOwner, type QaRole } from '../config/qa-accounts';
import { deployed, isDeployed } from '../config/target';

function fromEnv(name: string, fallback: string): string {
  const value = process.env[name]?.trim();
  return value ? value : fallback;
}

function withoutTrailingSlash(url: string): string {
  return url.replace(/\/+$/, '');
}

/** บทบาทที่ชุดเทส UI ล็อกอินได้ (ต้องมีรหัสผ่านในตัวแปรแวดล้อม) */
export type WebUiRole = Extract<QaRole, 'tenant' | 'landlord' | 'agent' | 'admin'>;

export const PASSWORD_VARIABLES: Record<WebUiRole, string> = {
  tenant: 'E2E_QA_TENANT_PASSWORD',
  // qa-landlord ใช้กับหน้าผู้ให้เช่า (tests/web-ui/party-pages.spec.ts) เพิ่ม 6 พ.ย. 2026
  landlord: 'E2E_QA_LANDLORD_PASSWORD',
  agent: 'E2E_QA_AGENT_PASSWORD',
  admin: 'E2E_QA_ADMIN_PASSWORD',
};

/**
 * บัญชีที่ loginAs รับ: 4 บทบาทของ PASSWORD_VARIABLES และ qa-self-owner (เพิ่ม 1 ธ.ค. 2026 สำหรับ tests/web-ui/self-owner.spec.ts)
 *   self_owner แยกจาก PASSWORD_VARIABLES โดยตั้งใจ: global-setup ตรวจบัญชีใน PASSWORD_VARIABLES ด้วย checkQaAccount ซึ่งรู้จักแค่บทบาทเดิม
 *   loginAs ตรวจบัญชี qa-self-owner เองก่อนล็อกอิน (web-ui.fixture.ts) โหมดบนเครื่องยอมเฉพาะ API กับ Supabase ในเครื่อง
 *   E2E_ENV=sit (ขั้นที่ 162 C): global-setup ตรวจบัญชีและเก็บ session ให้เหมือนบัญชีอื่น (prepareSitSessions)
 */
export type WebUiLogin = WebUiRole | 'self_owner';
export const SELF_OWNER_PASSWORD_VARIABLE = 'E2E_QA_SELF_OWNER_PASSWORD';

/** ชื่อตัวแปรรหัสผ่านของบัญชี */
export function passwordVariableOf(login: WebUiLogin): string {
  return login === 'self_owner' ? SELF_OWNER_PASSWORD_VARIABLE : PASSWORD_VARIABLES[login];
}

/** รหัสผ่านของบัญชี (null = ไม่ได้ตั้ง เทสที่ต้องใช้บัญชีนั้นจะข้าม) ไม่ export ค่าออกไปพิมพ์ */
export function passwordOf(role: WebUiLogin): string | null {
  return process.env[passwordVariableOf(role)] || null;
}

/**
 * สวิตช์ให้เทส UI ใช้ API บนเครื่อง Aof แทน staging (เพิ่ม 9 พ.ย. 2026 หลังทีมแจ้งว่า Railway ใช้ไม่ได้)
 *   ตั้ง E2E_WEB_LOCAL_API=yes แล้ว API ต้องเป็น LOCAL_API_ORIGIN เท่านั้น (ค่าอื่นเช่น 127.0.0.1, IP ในวง LAN หรือพอร์ตอื่นหยุดทั้งชุด)
 *   ไม่ตั้ง หรือค่าอื่น = บังคับ staging เหมือนเดิม
 *   API บนเครื่องต่อฐานข้อมูลของทีม global-setup จึงตรวจก่อนเริ่มทั้งชุดว่า API นี้ปิดการขอบทบาทแบบนักพัฒนาแล้ว
 *   (assertLocalDevRoleGrantOff ใน web-ui-global-setup.ts) ถ้ายังเปิดอยู่ หยุดทั้งชุดก่อนเปิดเว็บ
 */
export const LOCAL_API_SWITCH = 'E2E_WEB_LOCAL_API';
export const LOCAL_API_ORIGIN = 'http://localhost:4000';

/**
 * true = เว็บใช้ Supabase ในเครื่อง: EXPO_PUBLIC_SUPABASE_URL ใน .env ที่รากของ repo ชี้ localhost หรือ 127.0.0.1
 *   (เว็บ consumer-app อ่าน .env นี้ตอน build: app.config.js ; ตั้งแบบนี้ตั้งแต่ 30 พ.ย. 2026 handoff ขั้น 84)
 *   อ่านเฉพาะชื่อเครื่องของ URL ไม่อ่านค่าอื่นในไฟล์ ไฟล์ไม่มีหรืออ่านไม่ได้ = false
 *   ใช้แยกบั๊กที่เกิดเฉพาะกับ Supabase ของทีม เช่น WEB-003 (KNOWN-BUGS.md)
 *   ข้อจำกัด: บอกค่าใน .env ตอนรันเทส ถ้าเปลี่ยน .env หลังเปิดเว็บโดยไม่เปิดใหม่ ค่าที่เว็บใช้จริงอาจต่างไป
 */
export function webSupabaseIsLocal(): boolean {
  // E2E_ENV=sit หรือ dev: เว็บของระบบนั้นใช้ Supabase ของระบบนั้นเสมอ ไม่เกี่ยวกับ .env บนเครื่อง (test-reviewer ขั้นที่ 152 ข้อ 1: WEB-003 ใน session-idle.spec.ts)
  if (isDeployed()) return false;
  const file = resolve(__dirname, '../../../../.env');
  if (!existsSync(file)) return false;
  try {
    const line = readFileSync(file, 'utf8').split(/\r?\n/).find((row) => row.startsWith('EXPO_PUBLIC_SUPABASE_URL='));
    if (!line) return false;
    const host = new URL(line.slice('EXPO_PUBLIC_SUPABASE_URL='.length).trim().replace(/^["']|["']$/g, '')).hostname;
    return host === 'localhost' || host === '127.0.0.1';
  } catch {
    return false;
  }
}

/** true = Aof ตั้ง E2E_WEB_LOCAL_API=yes */
export function localApiMode(): boolean {
  // E2E_ENV=sit หรือ dev ไม่ใช้ API บนเครื่องเด็ดขาด (Mos ห้ามรัน API บนเครื่องต่อฐาน SIT) ถ้าตั้งสวิตช์นี้ค้าง global-setup หยุด
  if (isDeployed()) return false;
  return process.env[LOCAL_API_SWITCH]?.trim() === 'yes';
}

/**
 * E2E_ENV=sit (เพิ่ม 2 ธ.ค. 2026 ขั้นที่ 152) หรือ dev (ขั้นที่ 167): ทุกค่าด้านล่างตายตัวตามระบบนั้น ไม่อ่านตัวแปรของเครื่องนี้
 *   SIT: เว็บ https://sit.nestyk.com, API https://api.sit.nestyk.com ; dev: เว็บ https://dev.nestyk.com, API https://nestyk-dev.up.railway.app
 *   (src/config/target.ts SIT, DEV) dev ยังไม่ได้ถาม Mos เรื่องปลายทางหลัง Sign out และ portal ใช้ค่าเดียวกับ SIT ไปก่อน ถ้าไม่ตรง ข้อนั้นจะแดง
 *   portal all และ Sign out ไปหน้า "/" (Mos ตอบข้อ 2 ใน Teams NESTYK [DEV] 2 ธ.ค. 2026 10:40: ไม่ได้ตั้ง EXPO_PUBLIC_WEB_SIGN_OUT_TO)
 *   ตัวแปรของเครื่องที่ค้างอยู่ทำให้ global-setup หยุด (WEB_SIT_FORBIDDEN_VARIABLES ใน web-ui-global-setup.ts) ไม่ใช่ถูกเงียบ ๆ ทับ
 */
export const webUiEnv = {
  /** ที่อยู่ของเว็บ consumer-app ที่เปิดด้วย npm run web */
  webUrl: isDeployed() ? deployed().webUrl : withoutTrailingSlash(fromEnv('E2E_CONSUMER_WEB_URL', 'http://localhost:8081')),

  /**
   * origin ของ API ที่เว็บต้องเรียก (ค่า EXPO_PUBLIC_API_URL ใน .env ของ Aof ชี้ staging ตามบันทึก 4 พ.ย. 2026)
   * staging ปิด ALLOW_DEV_ROLE_GRANT ไว้ (ตอบ 403 "Dev role grant is disabled" เมื่อเทสด้วยมือ 4 พ.ย. 2026)
   * คำขอ /api/... ที่ไปที่อื่นจะถูกตัด (ตัวกันชั้นที่ 2 ใน guard.ts)
   * ห้ามตั้งค่านี้เป็น API บนเครื่อง (localhost:4000 หรือ localhost:8081) เพราะ API บนเครื่องของ Aof
   * ตั้ง ALLOW_DEV_ROLE_GRANT=true และต่อฐานข้อมูลของทีม global-setup ตรวจด้วย unsafeApiOriginReason ก่อนเริ่มทั้งชุด
   * ยกเว้นเมื่อตั้ง E2E_WEB_LOCAL_API=yes: ค่าเริ่มต้นเป็น LOCAL_API_ORIGIN และต้องเป็นค่านั้นเท่านั้น
   */
  apiOrigin: isDeployed() ? deployed().apiOrigin : new URL(fromEnv('E2E_WEB_API_ORIGIN', localApiMode() ? LOCAL_API_ORIGIN : 'https://nestyk-dev.up.railway.app')).origin,

  /**
   * ปลายทางหลังกด Sign Out ที่เว็บถูก build มา (ต้องตั้งให้ตรงกับ EXPO_PUBLIC_WEB_SIGN_OUT_TO ใน .env ของเว็บ ชุดเทสไม่อ่าน .env)
   *   'login' = Aof ตั้ง E2E_WEB_SIGN_OUT_TO=login: แท็บที่กด Sign Out ต้องไป /login (lib/route-access.ts afterSignOutHref,
   *             app/index.tsx holdGuestHomeForSignOut ที่ pre/dev/review 7a9bf48)
   *   'default' = ไม่ตั้ง หรือค่าอื่น: เว็บใช้ค่าเริ่มต้น (portal all ไป "/") ซึ่งเป็นปลายทางที่ถูกตามคำตอบของ Mos (2 ธ.ค. 2026, WEB-002 ไม่ใช่บั๊ก)
   */
  signOutTo: (!isDeployed() && process.env.E2E_WEB_SIGN_OUT_TO?.trim().toLowerCase() === 'login' ? 'login' : 'default') as 'login' | 'default',

  /**
   * portal ที่เว็บถูก build มา (ต้องตรงกับ EXPO_PUBLIC_WEB_PORTAL ของเว็บ ชุดเทสไม่อ่าน .env)
   *   'agent' = Aof ตั้ง E2E_WEB_PORTAL=agent: ใช้กับชุด tests/web-ui-portal-agent เท่านั้น (build ด้วย npm run build:web)
   *   'all' = ไม่ตั้ง หรือค่าอื่น: ชุด web-ui อื่นทั้งหมดคาดเว็บ portal all (dev build ที่ไม่ตั้ง EXPO_PUBLIC_WEB_PORTAL)
   *   ที่มา: portalFrom ใน apps/consumer-app/lib/route-access.ts (ค่าที่ไม่รู้จักเป็น all) ที่ pre/dev/review 163e354
   */
  portal: (!isDeployed() && process.env.E2E_WEB_PORTAL?.trim().toLowerCase() === 'agent' ? 'agent' : 'all') as 'agent' | 'all',
} as const;

/**
 * เหตุผลที่ข้ามบน SIT และ dev (E2E_ENV=sit หรือ dev) ข้อที่เปิด path ของเว็บผู้เยี่ยมชม: sit.nestyk.com และ dev.nestyk.com เป็นเว็บ apps/web (Next.js)
 *   ที่ส่งต่อให้ consumer-app เฉพาะ /login /register /reset-password /no-access /privacy /terms และหน้าของบทบาท
 *   (apps/web/middleware.ts:11, apps/web/lib/account-routes.js:10-13 ที่ branch sit d00d0f1) ส่วน /, /search และ path ที่ไม่รู้จักเป็นของ Next
 *   ชุดนี้เขียนกับ consumer-app ที่รับทุก path ผลรันขั้นที่ 152 รอบ 2: 5 ข้อแดงเพราะเรื่องนี้ (ขั้นที่ 153)
 */
export const SIT_GUEST_WEB_REASON =
  'บน SIT และ dev path นี้เป็นของเว็บผู้เยี่ยมชม (apps/web Next.js) ไม่ใช่ consumer-app ที่ข้อนี้ตรวจ เทสเว็บผู้เยี่ยมชมเป็นชุดแยก (SIT_GUEST_WEB_REASON ใน web-ui-env.ts)';

/** อีเมลของบัญชี QA ตามบทบาท (ใช้ค่าเดียวกับชุด API ใน qa-accounts.ts) */
export function emailOf(role: WebUiLogin): string {
  return role === 'self_owner' ? qaSelfOwner.email : qaAccounts[role].email;
}

/** ชื่อเครื่องที่ชี้มาที่เครื่องนี้หรือวง LAN (รวม IP ของ Mac ในวง LAN ซึ่ง API บนเครื่องรับได้) */
const LOCAL_HOST_PATTERNS: readonly RegExp[] = [
  /^localhost$/i,
  /\.localhost$/i,
  /\.local$/i,
  /^127\./,
  /^0\.0\.0\.0$/,
  /^\[?::1?\]?$/,
  /^10\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^169\.254\./,
];

/**
 * ชื่อเครื่องของ API ที่ยอมให้เทส UI ใช้ (staging ที่ปิด ALLOW_DEV_ROLE_GRANT: ตอบ 403 "Dev role grant is disabled" เมื่อเทสด้วยมือ 4 พ.ย. 2026)
 * รายการห้ามด้านบนจับ tunnel ที่ชี้กลับมาเครื่องนี้ไม่ได้ (เช่น ngrok, cloudflared, *.nip.io) จึงต้องอยู่ในรายการนี้ด้วย
 * ถ้าทีมย้าย staging ให้เพิ่มชื่อใหม่ที่นี่ หลังยืนยันกับทีมว่า API นั้นไม่ได้ตั้ง ALLOW_DEV_ROLE_GRANT=true
 */
const ALLOWED_API_HOSTS: readonly string[] = ['nestyk-dev.up.railway.app'];

/**
 * E2E_ENV=sit หรือ dev: ยอมเฉพาะ API ของระบบนั้น (Mos ตอบข้อ 1 ว่า API ของ SIT ปิด ALLOW_DEV_AUTH และ ALLOW_DEV_ROLE_GRANT ;
 *   dev ไม่รับบัตรผ่านนักพัฒนาตามขั้นที่ 166 ; global-setup ตรวจซ้ำทุกรอบ) อ่านตอนเรียก เพราะ E2E_ENV อ่านได้ทุกเมื่อ
 */
function deployedApiHosts(): readonly string[] {
  return [new URL(deployed().apiOrigin).hostname];
}

/**
 * เหตุผลที่ห้ามใช้ origin นี้เป็น API ของเทส UI (null = ใช้ได้)
 * ต้องเป็น https ชื่อเครื่องต้องไม่ใช่เครื่องนี้หรือเครื่องในวง LAN และต้องอยู่ใน ALLOWED_API_HOSTS
 * เมื่อ local = true (E2E_WEB_LOCAL_API=yes) ต้องเป็น LOCAL_API_ORIGIN ตรงตัวเท่านั้น
 */
export function unsafeApiOriginReason(origin: string, local: boolean = localApiMode()): string | null {
  const url = new URL(origin);
  if (local) {
    return url.origin === LOCAL_API_ORIGIN ? null : `ตั้ง ${LOCAL_API_SWITCH}=yes แล้ว API ต้องเป็น ${LOCAL_API_ORIGIN} เท่านั้น (ได้ ${url.origin})`;
  }
  if (url.protocol !== 'https:') return `ต้องเป็น https (ได้ ${url.protocol})`;
  if (LOCAL_HOST_PATTERNS.some((pattern) => pattern.test(url.hostname))) return `${url.hostname} เป็นเครื่องนี้หรือเครื่องในวง LAN`;
  const allowed = isDeployed() ? deployedApiHosts() : ALLOWED_API_HOSTS;
  if (!allowed.includes(url.hostname.toLowerCase())) return `${url.hostname} ไม่อยู่ใน ${isDeployed() ? `API ของ ${deployed().label}` : 'ALLOWED_API_HOSTS'} (web-ui-env.ts)`;
  return null;
}
