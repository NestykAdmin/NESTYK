/// <reference lib="dom" />  // โค้ดใน addInitScript ทำงานในเบราว์เซอร์ (tsconfig ของชุดนี้ใช้ lib ES2022 อย่างเดียว)
import { test as base, expect, type Page } from '@playwright/test';
import { NEVER_ALLOWED, RequestGuard, type BlockedRequest } from './guard';
import { UI_LOCALE } from './labels';
import { COOKIE_CONSENT_KEY, COOKIE_CONSENT_VERSION } from './pages/cookie-notice.page';
import { LoginPage } from './pages/login.page';
import { malformedSelfOwnerUuidVariables, qaDevToken, qaSelfOwner } from '../config/qa-accounts';
import { emailOf, localApiMode, passwordOf, passwordVariableOf, webSupabaseIsLocal, webUiEnv, type WebUiLogin } from './web-ui-env';
import { deployed, isDeployed } from '../config/target';
import { forgetSitSession, LOGIN_BUDGET, LOGIN_WINDOW_MS, loadSitSession, recentSitLogins, recordSitLogin, saveSitSession, seedSitSession, sitLinked, storedEmail, watchSitSignOut } from './sit-sessions';

/** คีย์ภาษาที่แอปจำไว้ (apps/consumer-app/lib/locale-storage.ts:4) */
export const LOCALE_KEY = '@nestyk/preferred_locale';

/**
 * เวลาที่ตัวช่วยล็อกอินรอให้เว็บพาออกจากหน้า login
 *   45 วินาที (เดิม 30) เผื่อ build ที่ตั้ง EXPO_PUBLIC_TURNSTILE_SITE_KEY: กดก่อนได้ token แอปรอเองได้ถึง CAPTCHA_WAIT_MS 20 วินาที
 *   (lib/auth/auth-layout-rules.ts:40 ที่ c90340b) แล้วจึงล็อกอินต่อเอง (login.tsx:154-157) ตัวช่วยจึงต้องรอนานกว่านั้นบวกเวลาล็อกอินปกติ
 */
const LOGIN_WAIT_MS = 45_000;

interface WebUiFixtures {
  /**
   * ความยินยอมคุกกี้ที่ใส่ใน localStorage ก่อนเปิดหน้า (PDPA: pre/dev/review cba5045) ค่าเริ่มต้น preferences เปิด, maps ปิด
   * เหตุผล:
   *   - ถ้ายังไม่มีค่านี้ แถบคุกกี้ขึ้นทุกหน้า (CookieNotice.web.tsx:47) และวางทับมุมซ้ายล่าง (cookie-notice.css:2-23) อาจบังสิ่งที่เทสกด
   *   - preferences เปิด: เทสเดิมตรวจค่าที่แอปจำไว้ (มุมมองห้อง agent-rooms.spec.ts:142, ภาษา, ธีม) แอปจำค่าเหล่านี้เฉพาะเมื่อหมวดนี้เปิด
   *     (เห็นในโค้ด: locale-storage.ts:19-20, AgentWorkspace.web.tsx chooseTheme, AgentRoomsPage.web.tsx, web-routes.web.ts ที่ cba5045)
   *   - maps ปิด: ไม่ให้เทสโหลดสคริปต์ Google Maps โดยไม่ตั้งใจ (MapConsentGate.tsx แสดงกล่อง "แสดงแผนที่" แทน)
   * null = ไม่ใส่ ใช้กับเทสแถบคุกกี้ตอนเข้าเว็บครั้งแรก: test.use({ cookieConsent: null })
   * ใส่เฉพาะเมื่อยังไม่มีค่า ถ้าเทสเลือกเองในแถบ การโหลดหน้าใหม่ไม่ทับค่าที่เลือก (แบบเดียวกับภาษา)
   */
  cookieConsent: { preferences: boolean; maps: boolean } | null;
  /**
   * ตัวกันคำขอ (src/web-ui/guard.ts) ติดตั้งกับ context ของทุกเทสโดยอัตโนมัติ ก่อนเปิดหน้าใด ๆ
   * หลังเทสจบ ถ้ามีคำขอที่ห้ามเกิดเลย (ดู NEVER_ALLOWED) เทสข้อนั้นไม่ผ่าน และถูกตรวจซ้ำตอนปิด worker
   * เทสขอใช้ guard ได้เพื่ออ่านจำนวนคำขอที่ถูกตัด เช่น guard.roleGrants('agent')
   */
  guard: RequestGuard;
  /**
   * ล็อกอินผ่านหน้า /login ด้วยบัญชี QA ของบทบาทที่ระบุ แล้วรอจนเว็บพาออกจากหน้า login
   * ถ้าไม่ได้ตั้งรหัสผ่านของบัญชีนั้น เทสข้อนั้นข้ามพร้อมเหตุผล
   * next: ค่า next ของหน้า login (ไม่ต้อง encode เอง)  page: แท็บที่จะล็อกอิน (ค่าเริ่มต้นคือ page ของเทส)
   * E2E_ENV=sit: ใช้ session ที่ล็อกอินไว้แล้วของบัญชีนั้นก่อน (src/web-ui/sit-sessions.ts) แล้วเปิดหน้า login ให้เว็บพาออกเอง
   *   (login.tsx:102-108 พาผู้ที่มี session ไปตาม next) ถ้าไม่มี session ที่ใช้ได้ หรือเว็บไม่พาออกภายใน 30 วินาที ล็อกอินผ่านหน้าเว็บตามเดิม
   *   แล้วเก็บ session ใหม่ไว้ให้ข้อถัดไป
   *   fresh: true = ล็อกอินผ่านหน้าเว็บจริงเสมอ สำหรับข้อที่ตรวจผลของการล็อกอินเอง (คำขอตอนล็อกอิน การส่ง session ข้ามแท็บ)
   *   ข้ามข้อเมื่อบัญชีไม่ผ่านการตรวจของ global-setup หรือเมื่อ 5 นาทีล่าสุดล็อกอินจริงครบงบแล้ว (sit-sessions.ts)
   */
  loginAs: (role: WebUiLogin, options?: { next?: string; page?: Page; fresh?: boolean }) => Promise<void>;
}

interface WebUiWorkerFixtures {
  /**
   * คำขอต้องห้ามของทุกเทสใน worker นี้ ตรวจตอนปิด worker
   * เหตุผล: ข้อ known-bug ใช้ test.fail ซึ่งกลับผลของความล้มทุกแบบที่เกิดหลังบรรทัดนั้น รวมถึงการตรวจหลังจบเทสใน fixture guard
   * ถ้ามีคำขอต้องห้ามในข้อ known-bug ข้อนั้นจะยังเขียว การตรวจตอนปิด worker ไม่ถูกกลับผล จึงยังแดงให้เห็น
   */
  forbiddenLog: { title: string; blocked: BlockedRequest[] }[];
}

export const test = base.extend<WebUiFixtures, WebUiWorkerFixtures>({
  cookieConsent: [{ preferences: true, maps: false }, { option: true }],

  forbiddenLog: [
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      const log: { title: string; blocked: BlockedRequest[] }[] = [];
      await use(log);
      expect(log, 'มีคำขอต้องห้ามในเทส UI (ถูกตัดก่อนออกจากเบราว์เซอร์แล้ว) ดูชื่อเทสและปลายทางในรายการนี้').toEqual([]);
    },
    { scope: 'worker' },
  ],

  guard: [
    async ({ context, forbiddenLog, cookieConsent }, use, testInfo) => {
      const guard = new RequestGuard();
      await guard.install(context);
      // เปิดเว็บเป็นภาษาของ UI_LOCALE (labels.ts ค่าเริ่มต้น en) ถ้ายังไม่ได้เลือกภาษาในแท็บนี้ (ถ้าเทสเลือกภาษาเอง การโหลดหน้าใหม่ไม่ทับค่าที่เลือก)
      await context.addInitScript(({ key, locale }) => {
        try {
          if (!window.localStorage.getItem(key)) window.localStorage.setItem(key, locale);
        } catch {
          // storage ถูกปิด: แอปใช้ภาษาของเบราว์เซอร์ (ค่าตั้ง locale en-US ใน playwright.web-ui.config.ts)
        }
      }, { key: LOCALE_KEY, locale: UI_LOCALE });
      // ความยินยอมคุกกี้ ดูเหตุผลที่ cookieConsent ด้านบน
      if (cookieConsent) {
        const record = JSON.stringify({ version: COOKIE_CONSENT_VERSION, at: new Date().toISOString(), ...cookieConsent });
        await context.addInitScript(({ key, value }) => {
          try {
            if (!window.localStorage.getItem(key)) window.localStorage.setItem(key, value);
          } catch {
            // storage ถูกปิด: แถบคุกกี้จะขึ้น (แอปจำค่าที่เลือกได้แค่ในหน้านั้น cookieConsent.ts:86-87)
          }
        }, { key: COOKIE_CONSENT_KEY, value: record });
      }
      await use(guard);
      const forbidden = guard.blocked.filter((entry) => NEVER_ALLOWED.includes(entry.kind));
      if (forbidden.length > 0) forbiddenLog.push({ title: testInfo.titlePath.join(' › '), blocked: forbidden });
      expect(
        forbidden,
        'มีคำขอที่ห้ามเกิดในเทส UI (ถูกตัดก่อนออกจากเบราว์เซอร์แล้ว) ถ้าเป็น foreign-api แปลว่าเว็บชี้ไป API อื่นที่ไม่ใช่ E2E_WEB_API_ORIGIN ให้หยุดรันและตรวจ EXPO_PUBLIC_API_URL',
      ).toEqual([]);
    },
    { auto: true },
  ],

  loginAs: async ({ page: defaultPage, guard }, use) => {
    void guard; // ให้ตัวกันติดตั้งก่อนล็อกอินเสมอ
    await use(async (role, options = {}) => {
      const password = passwordOf(role);
      test.skip(password === null, `ไม่ได้ตั้ง ${passwordVariableOf(role)} จึงล็อกอินเป็น qa-${role.replace('_', '-')} ไม่ได้`);
      const page = options.page ?? defaultPage;
      if (role === 'self_owner') await assertSelfOwnerReady(page);
      const login = new LoginPage(page);

      // E2E_ENV=sit หรือ dev: ใช้ session ที่เก็บไว้ (ดูหัวของ sit-sessions.ts) ไม่ส่งคำขอล็อกอินไป Supabase ของระบบนั้น
      if (isDeployed()) {
        // บัญชีที่ global-setup ไม่ได้ยืนยันว่ามีในตาราง users ของระบบนั้น: ไม่ล็อกอิน เพราะ POST /auth/sync จะสร้างผู้ใช้ใหม่ (test-reviewer ข้อ 2)
        test.skip(!sitLinked(role), `global-setup ไม่ได้ยืนยันว่า qa-${role} มีในตาราง users ของ ${deployed().label} จึงไม่ล็อกอิน`);
        const stored = options.fresh ? null : loadSitSession(role);
        if (stored) {
          await seedSitSession(page, stored, role);
          watchSitSignOut(page.context(), role);
          await login.goto(options.next);
          const left = await page
            .waitForURL((url) => url.pathname !== '/login', { timeout: 30_000 })
            .then(() => true)
            .catch(() => false);
          if (left) {
            // ยืนยันว่าเว็บล็อกอินเป็นบัญชีที่ขอ (แท็บที่เคยมี session ของบัญชีอื่น: test-reviewer ข้อ 6)
            // รอให้แอปเขียน session จนอ่านอีเมลได้ ไม่เกิน 10 วินาที (test-reviewer รอบ 2 ข้อ F)
            let email: string | null = null;
            for (let tries = 0; tries < 20 && email === null; tries += 1) {
              email = await storedEmail(page).catch(() => null);
              if (email === null) await page.waitForTimeout(500);
            }
            if (email?.toLowerCase() === emailOf(role).toLowerCase()) return;
            throw new Error(`ใส่ session ของ qa-${role} แล้ว แต่เว็บเก็บ session ของ ${email ?? 'บัญชีที่อ่านไม่ได้'} ไว้ ให้เทสออกจากระบบก่อนล็อกอินบัญชีอื่น หรือใช้แท็บใหม่`);
          }
          // เว็บไม่รับ session นี้ (เช่น ถูกยกเลิกที่ Supabase) ล็อกอินผ่านหน้าเว็บแทน
          forgetSitSession(role);
          test.info().annotations.push({ type: `${deployed().label} session`, description: `session ที่เก็บไว้ของ qa-${role} ใช้ไม่ได้ ล็อกอินผ่านหน้าเว็บใหม่` });
        }
        const label = deployed().label;
        if (recentSitLogins() >= LOGIN_BUDGET) console.log(`[${label}] ล็อกอินจริงกับ ${label} ครบงบแล้ว ข้ามข้อ: ${test.info().title}`);
        test.skip(
          recentSitLogins() >= LOGIN_BUDGET,
          `ล็อกอินจริงกับ ${label} ครบ ${LOGIN_BUDGET} ครั้งใน ${LOGIN_WINDOW_MS / 60_000} นาทีล่าสุดแล้ว ข้ามเพื่อไม่ให้ชนเพดานของ Supabase ${label}`,
        );
        recordSitLogin();
      }
      const loggedInAt = Date.now();

      // ขั้นที่ 1: เปิดหน้า login แล้วใส่อีเมล
      // โหมดนักพัฒนาเติมบัญชีนักพัฒนาไว้ในช่องให้เอง (apps/consumer-app/app/login.tsx:78-83) จึงล้างก่อนพิมพ์
      await login.goto(options.next);
      await login.email.fill('');
      await login.email.fill(emailOf(role));

      // ขั้นที่ 2: ใส่รหัสผ่านโดยไม่ให้ค่าอยู่ในรายงาน (support/inputs.ts)
      // ต่อเวลาของข้อนี้ก่อน ให้การรอในขั้นที่ 3 หมดเวลาก่อนเวลาของทั้งข้อเสมอ เพื่อให้ catch ได้ล้างช่องรหัสผ่าน
      // ถ้าเวลาของทั้งข้อหมดก่อน Playwright จะเก็บ error-context.md ขณะช่องยังมีรหัสผ่าน
      // timeout 0 (เช่น --debug หรือ --timeout=0) คือไม่จำกัดเวลา ไม่ต้องต่อ (ถ้าต่อจะกลายเป็นจำกัดเวลา: ข้อสังเกตของ test-reviewer รอบ 2)
      if (test.info().timeout > 0) test.setTimeout(test.info().timeout + LOGIN_WAIT_MS + 30_000);
      await login.setPasswordHidden(password as string);

      // ขั้นที่ 3: กดเข้าสู่ระบบ แล้วรอให้เว็บพาออกจาก /login (login.tsx:99-104)
      // ใช้ waitForURL ไม่ใช้ expect: ถ้า expect ไม่ผ่าน Playwright เก็บภาพโครงหน้าจอ (error-context.md) ทันที ซึ่งมีค่าในช่องรหัสผ่าน
      // ส่วนความผิดพลาดแบบอื่นเก็บตอนจบเทส หลังบรรทัดล้างช่องด้านล่าง (ลองในห้องทดลอง 4 พ.ย. 2026)
      try {
        await login.submit.click({ timeout: 10_000 });
        await page.waitForURL((url) => url.pathname !== '/login', { timeout: LOGIN_WAIT_MS });
      } catch (error) {
        await login.setPasswordHidden('').catch(() => undefined);
        const alert = await login.alert.allInnerTexts().catch(() => []);
        throw new Error(
          `ล็อกอินเป็น qa-${role === 'self_owner' ? 'self-owner' : role} ไม่สำเร็จภายใน ${LOGIN_WAIT_MS / 1000} วินาที ข้อความบนหน้า: ${JSON.stringify(alert)}\n` +
            'ถ้าเว็บ build ตั้ง EXPO_PUBLIC_TURNSTILE_SITE_KEY ไว้ (ตั้งแต่ c90340b แทน EXPO_PUBLIC_HCAPTCHA_SITE_KEY) ปุ่มจะขึ้น "Checking…" แล้วรอ token ของ Cloudflare\n' +
            '  ไม่เกิน 20 วินาที (CAPTCHA_WAIT_MS lib/auth/auth-layout-rules.ts:40) ได้ token แล้วล็อกอินเอง (login.tsx:88, :154-157) ถ้าขึ้น "Couldn\'t check that you\'re not a bot" แปลว่าตรวจไม่ผ่าน\n' +
            '  ให้รันกับ build ที่ไม่ตั้ง key นี้ หรือใช้ key ทดสอบของ Cloudflare (.env.example ที่รากของ repo บรรทัด 67)',
          { cause: error },
        );
      }
      if (isDeployed()) {
        // รอให้เว็บเขียน session ลง localStorage ก่อนเก็บ (เขียนหลัง POST /auth/sync: AuthContext.tsx) ไม่นิ่งใน 15 วินาทีให้เก็บเท่าที่มี
        await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => undefined);
        watchSitSignOut(page.context(), role);
        const saved = await saveSitSession(page.context(), role, loggedInAt);
        if (!saved) test.info().annotations.push({ type: `${deployed().label} session`, description: `ไม่พบ session ของ qa-${role} ใน localStorage หลังล็อกอิน ข้อถัดไปจะล็อกอินผ่านหน้าเว็บอีก` });
      }
    });
  },
});

/**
 * ตรวจก่อนล็อกอินเป็น qa-self-owner (บัญชีนี้ไม่อยู่ใน PASSWORD_VARIABLES จึงไม่ผ่าน checkQaAccount ของ global-setup)
 *   - E2E_ENV=sit: ไม่ตรวจที่นี่ (ดูบรรทัดแรกของฟังก์ชัน) ใช้ห้อง DEMO ของ qa-self-owner บน SIT แบบอ่านอย่างเดียว
 *   - โหมดบนเครื่อง: ห้อง self-owner มีเฉพาะฐานในเครื่อง ข้ามถ้าไม่ได้ตั้ง E2E_WEB_LOCAL_API=yes หรือ .env ของเว็บไม่ชี้ Supabase ในเครื่อง
 *   - การล็อกอินเรียก POST /auth/sync ถ้าบัญชีไม่มีในตาราง users จะสร้างผู้ใช้ใหม่ จึงถามก่อนด้วยคำขออ่านอย่างเดียว
 *     GET /self-owner/rooms ด้วยบัตรผ่านแบบนักพัฒนา ต้องได้ 200 (มีบัญชีและบทบาท self_owner: self-owner-rooms.controller.ts:16-18)
 *     401 "Call POST /auth/sync first" = ยังไม่มีแถว users (roles.guard.ts:28-29) หยุดก่อนล็อกอิน
 */
async function assertSelfOwnerReady(page: Page): Promise<void> {
  // E2E_ENV=sit (ขั้นที่ 162 C) หรือ dev (ขั้นที่ 167): ทั้ง 2 ระบบไม่รับบัตรผ่านนักพัฒนา จึงไม่ตรวจด้วย GET ข้างล่าง
  //   global-setup ตรวจแล้วว่า qa-self-owner มีในตาราง users ของ SIT ก่อนปล่อย sync (prepareSitSessions, existenceProbe 403)
  //   ถ้าไม่ผ่าน บัญชีไม่อยู่ใน E2E_WEB_SIT_LINKED แล้ว loginAs ข้ามที่ sitLinked ก่อนล็อกอินเสมอ
  if (isDeployed()) return;
  test.skip(!localApiMode() || !webSupabaseIsLocal(), 'เทสของ qa-self-owner ใช้ได้เฉพาะ API และ Supabase ในเครื่อง (E2E_WEB_LOCAL_API=yes และ .env ชี้ Supabase ในเครื่อง)');
  test.skip(qaSelfOwner.uuid === null, `ไม่ได้ตั้ง ${qaSelfOwner.uuidVariable} จึงตรวจบัญชี qa-self-owner ก่อนล็อกอินไม่ได้`);
  const malformed = malformedSelfOwnerUuidVariables();
  if (malformed.length > 0) throw new Error(`หยุดก่อนล็อกอิน: ${malformed.join(', ')} ไม่ใช่รูปแบบ uuid`);
  const response = await page.request.get(`${webUiEnv.apiOrigin}/api/v1/self-owner/rooms`, {
    headers: { Authorization: `Bearer ${qaDevToken(qaSelfOwner)}` },
  });
  if (response.status() !== 200) {
    throw new Error(
      `หยุดก่อนล็อกอิน: GET /self-owner/rooms ของ qa-self-owner ได้ ${response.status()} (ต้องได้ 200) ` +
        '401: API ต้องตั้ง ALLOW_DEV_AUTH=true หรือบัญชียังไม่มีในตาราง users (ถ้าล็อกอินต่อ POST /auth/sync อาจสร้างผู้ใช้ใหม่) ; ' +
        '403: บัญชีไม่มีบทบาท self_owner ; 5xx หรือเครือข่ายล้ม: ดูว่า API และ Supabase ในเครื่องเปิดอยู่',
    );
  }
}

export { expect };
