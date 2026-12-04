import { chromium, request, type Browser } from '@playwright/test';
import { checkQaAccount, existenceProbe } from '../global-setup';
import { deployed, e2eEnv, ENV_VARIABLE, isDeployed, sitConflicts } from '../config/target';
import { BILL_READS_VARIABLE, classifyRequest, NEVER_ALLOWED, RequestGuard } from './guard';
import { LoginPage } from './pages/login.page';
import { clearSitSessions, forgetSitSession, loadSitSession, recordSitLogin, saveSitSession, SIT_LINKED_VARIABLE, sitSessionKeyNames, sitSessionRefMatches } from './sit-sessions';
import { malformedQaUuidVariables, qaAccounts, qaDevToken, qaSelfOwner } from '../config/qa-accounts';
import { emailOf, LOCAL_API_SWITCH, localApiMode, PASSWORD_VARIABLES, passwordOf, unsafeApiOriginReason, webUiEnv, type WebUiLogin, type WebUiRole } from './web-ui-env';

/**
 * global-setup ของเทส UI เว็บ (playwright.web-ui.config.ts) ทำก่อนเริ่มทั้งชุด ถ้าไม่ผ่าน หยุดทั้งชุดและบอกสาเหตุ
 *   1. E2E_WEB_API_ORIGIN ต้องเป็น https ไม่ใช่เครื่องนี้หรือเครื่องในวง LAN และชื่อเครื่องอยู่ใน ALLOWED_API_HOSTS (web-ui-env.ts)
 *      (ตัวกันชั้นที่ 2 ใช้ค่านี้ตัดสินว่า API ไหนเรียกได้)
 *      ถ้าตั้ง E2E_WEB_LOCAL_API=yes: API ต้องเป็น http://localhost:4000 และต้องผ่าน assertLocalDevRoleGrantOff
 *      กับ assertLocalQaAccountsLinked (บัญชีที่ตั้งรหัสผ่านมีในฐานข้อมูลแล้ว) ก่อนเปิดเว็บ
 *   2. เปิดหน้าแรกของเว็บได้ (npm run web เปิดอยู่)
 *   3. ระหว่างโหลดหน้าแรกแบบไม่ล็อกอิน ถ้าเห็นคำขอ /api/ ไปที่อื่นที่ไม่ใช่ E2E_WEB_API_ORIGIN หยุดทั้งชุดก่อนล็อกอิน (ตัวกันชั้นที่ 3)
 *      คำขอที่เห็นถูกตัดทั้งหมด ไม่ถึงปลายทาง หน้าแรกของผู้เยี่ยมชมน่าจะไม่เรียก API (index.tsx ใช้ MOCK_LISTINGS: test-reviewer อนุมาน)
 *      ถ้าไม่เห็นคำขอเลย ชั้นนี้ตรวจอะไรไม่ได้ จะพิมพ์บอกไว้ ตัวกันชั้นที่ 1-2 ยังทำงานในทุกข้อ
 *   4. พิมพ์บรรทัดสรุปว่าบัญชีไหนตั้งรหัสผ่านแล้ว (ไม่พิมพ์รหัส)
 *   5. ตรวจรุ่นของ API ว่า GET บิลอ่านอย่างเดียวหรือไม่ (probeBillReads) แล้วตั้ง E2E_WEB_BILL_READS ให้ตัวกันใน guard.ts
 *      ค่าใน process.env ที่ตั้งใน global-setup ส่งต่อถึง worker ของ Playwright
 *   E2E_ENV=sit (ขั้นที่ 152) หรือ dev (ขั้นที่ 167): ก่อนข้อ 1 ลบ session เก่า ตรวจตัวแปรค้าง (assertNoWebSitConflicts) และตรวจว่า SIT ปฏิเสธบัตรผ่านแบบนักพัฒนา
 *      ข้ามการตรวจของ API บนเครื่อง และหลังข้อ 5 ล็อกอินผ่านหน้าเว็บบัญชีละครั้งเพื่อเก็บ session (prepareSitSessions)
 */
export default async function webUiGlobalSetup(): Promise<void> {
  // E2E_ENV=sit หรือ dev: ตรวจก่อนส่งคำขอใด ๆ ว่าไม่มีตัวแปรของเครื่องนี้ค้าง และระบบนั้นไม่รับบัตรผ่านแบบนักพัฒนา
  if (isDeployed()) {
    clearSitSessions();
    assertNoWebSitConflicts();
    await assertSitRejectsDevToken();
  }
  const unsafe = unsafeApiOriginReason(webUiEnv.apiOrigin);
  if (unsafe) {
    throw new Error(
      `หยุดก่อนเปิดเว็บ: E2E_WEB_API_ORIGIN=${webUiEnv.apiOrigin} ใช้ไม่ได้ (${unsafe})\n` +
        (localApiMode()
          ? `ตั้ง ${LOCAL_API_SWITCH}=yes ไว้ ให้เว็บและเทสใช้ API บนเครื่องที่ http://localhost:4000 เท่านั้น (README หัวข้อ "ใช้ API บนเครื่อง")`
          : 'API บนเครื่องตั้ง ALLOW_DEV_ROLE_GRANT=true และต่อฐานข้อมูลของทีม เทส UI ต้องรันกับเว็บที่เรียก staging เว้นแต่ตั้ง E2E_WEB_LOCAL_API=yes (บันทึก QA 4 พ.ย. 2026)'),
    );
  }
  if (localApiMode()) {
    await assertLocalDevRoleGrantOff();
    await assertLocalQaAccountsLinked();
  }

  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    const seen: string[] = [];
    let foreign = 0;
    // ตัดทุกคำขอ /api/ ระหว่างตรวจ (ไม่ส่งอะไรไป API เลยในขั้นนี้) แล้วจดว่าไปที่ไหน
    await context.route(
      (url) => url.pathname.toLowerCase().startsWith('/api/') || classifyRequest(url) !== null,
      async (route) => {
        const url = new URL(route.request().url());
        seen.push(url.origin);
        if (classifyRequest(url) === 'foreign-api') foreign += 1;
        await route.abort('blockedbyclient');
      },
    );
    const page = await context.newPage();
    try {
      await page.goto(`${webUiEnv.webUrl}/`, { timeout: 120_000 });
    } catch (error) {
      throw new Error(
        isDeployed()
          ? `หยุดก่อนเริ่มเทส: เปิดเว็บ ${deployed().label} ${webUiEnv.webUrl}/ ไม่ได้ (อาจกำลัง deploy 2-3 นาที) รอสักครู่แล้วรันใหม่`
          : `หยุดก่อนเริ่มเทส: เปิด ${webUiEnv.webUrl}/ ไม่ได้ ให้เปิดเว็บก่อนด้วย  cd apps/consumer-app && npm run web`,
        { cause: error },
      );
    }
    // หน้าแรกของผู้เยี่ยมชมแสดง footer ของหน้าผู้เยี่ยมชม (GuestPublicFooter.web.tsx:15) รอให้แอปโหลดเสร็จก่อนสรุป
    await page.getByTestId('guest.footer').waitFor({ timeout: 120_000 });
    // รอจนไม่มีคำขอค้างอย่างน้อย 0.5 วินาที (networkidle) ให้คำขอที่หน้าเรียกตอนเปิดออกครบ ถ้าไม่นิ่งใน 15 วินาทีให้สรุปจากที่เห็น
    await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => undefined);

    if (foreign > 0) {
      throw new Error(
        `หยุดก่อนล็อกอิน: หน้าแรกของเว็บเรียก API ที่ ${[...new Set(seen)].join(', ')} ไม่ใช่ ${webUiEnv.apiOrigin}\n` +
          (localApiMode()
            ? `ตั้ง ${LOCAL_API_SWITCH}=yes ไว้ แต่เว็บไม่ได้เรียก ${webUiEnv.apiOrigin} ตรง ๆ ให้ตั้ง EXPO_PUBLIC_API_URL เป็น ${webUiEnv.apiOrigin}/api/v1 และ EXPO_PUBLIC_WEB_API_PROXY=false ใน .env แล้วเปิดเว็บใหม่\n`
            : 'เว็บน่าจะชี้ไป API บนเครื่อง (EXPO_PUBLIC_API_URL ใน .env) ห้ามรันเทส UI แบบนี้ เพราะเว็บจะขอบทบาทให้บัญชี QA ในฐานข้อมูลของทีม\n') +
          'คำขอที่เห็นถูกตัดไว้แล้ว ไม่ถึง API',
      );
    }
    console.log(
      seen.length > 0
        ? `[เทส UI เว็บ] เว็บ ${webUiEnv.webUrl} เรียก API ที่ ${webUiEnv.apiOrigin} ตามที่กำหนด`
        : `[เทส UI เว็บ] หน้าแรกไม่เรียก API จึงยืนยันปลายทางจากหน้าแรกไม่ได้ ตัวกันใน guard.ts ยังตัดคำขอที่ไม่ได้ไป ${webUiEnv.apiOrigin} ในทุกข้อ`,
    );
    await assertWebPortal(page);
    if (foreign > 0) {
      throw new Error(`หยุดก่อนล็อกอิน: ระหว่างตรวจ portal เว็บเรียก API ที่ ${[...new Set(seen)].join(', ')} ไม่ใช่ ${webUiEnv.apiOrigin} (คำขอถูกตัดไว้แล้ว)`);
    }
  } finally {
    await browser.close();
  }

  const billReads = await probeBillReads();
  process.env[BILL_READS_VARIABLE] = billReads.result;
  console.log(`[เทส UI เว็บ] API: ${webUiEnv.apiOrigin}${localApiMode() ? ' (API บนเครื่อง ต่อฐานข้อมูลของทีม ตรวจแล้วว่าปิดการขอบทบาท)' : ''}`);
  console.log(
    isDeployed()
      ? `[เทส UI เว็บ] ปลายทางหลัง Sign Out ที่คาด: ${webUiEnv.signOutTo} (เว็บ SIT ไม่ได้ตั้ง EXPO_PUBLIC_WEB_SIGN_OUT_TO: Mos ตอบข้อ 2 ; dev ใช้ค่าเดียวกันไปก่อน)`
      : `[เทส UI เว็บ] ปลายทางหลัง Sign Out ที่คาด: ${webUiEnv.signOutTo} (ต้องตรงกับ EXPO_PUBLIC_WEB_SIGN_OUT_TO ของเว็บ ตั้ง E2E_WEB_SIGN_OUT_TO=login ถ้าเว็บตั้ง login)`,
  );
  console.log(`[เทส UI เว็บ] ภาษาของเว็บ: ${process.env.E2E_WEB_LOCALE === 'th' ? 'ไทย (th)' : 'อังกฤษ (en)'}`);
  console.log(`[เทส UI เว็บ] GET บิล: ${billReads.result === 'allowed' ? 'ปล่อยผ่าน' : 'ตัด'} (${billReads.reason})`);

  const roles = Object.keys(PASSWORD_VARIABLES) as WebUiRole[];
  const missing = roles.filter((role) => passwordOf(role) === null).map((role) => PASSWORD_VARIABLES[role]);
  console.log(
    `[เทส UI เว็บ] ตั้งรหัสผ่านแล้ว ${roles.length - missing.length} จาก ${roles.length} บัญชี` +
      (missing.length ? ` (ไม่ได้ตั้ง ${missing.join(', ')}: เทสที่ใช้บัญชีนั้นจะข้าม)` : '') +
      ` ; qa-self-owner นับแยก: ${passwordOf('self_owner') !== null ? 'ตั้งแล้ว' : 'ไม่ได้ตั้ง (ข้อของ self-owner จะข้าม)'}`,
  );
  if (isDeployed()) {
    try {
      // qa-self-owner (ขั้นที่ 162 C, Aof อนุมัติ 3 ธ.ค. 2026): ล็อกอินเป็นบัญชีที่ 5 เมื่อตั้ง E2E_QA_SELF_OWNER_PASSWORD
      //   ใช้ห้อง DEMO 32 ห้องของบัญชีนี้แบบอ่านอย่างเดียว (Mos 2 ธ.ค. 2026: ห้ามแตะห้อง "DEMO ·") ไม่ตั้ง = ข้อของ self-owner ข้ามเหมือนเดิม
      const logins: WebUiLogin[] = roles.filter((role) => passwordOf(role) !== null);
      if (passwordOf('self_owner') !== null) logins.push('self_owner');
      await prepareSitSessions(logins);
    } catch (error) {
      // ไม่แน่ใจว่า Playwright เรียก globalTeardown เมื่อ globalSetup ล้ม จึงลบ session ที่เก็บไปแล้วเองก่อนหยุด (test-reviewer ข้อ 9)
      clearSitSessions();
      throw error;
    }
  }
}

/**
 * ตัวแปรที่ต้องไม่ตั้งเมื่อรันชุดเว็บกับ SIT หรือ dev: รายการของชุด API (sitConflicts) บวกค่าตั้งของเว็บที่ SIT กำหนดตายตัว
 *   E2E_WEB_PORTAL, E2E_WEB_SIGN_OUT_TO: เว็บ SIT เป็น portal all และ Sign out ไป "/" (Mos ตอบข้อ 2) ถ้าค้างค่าอื่นแปลว่าตั้งใจรันกับเว็บอื่น
 *   ไม่เพิ่มในรายการกลาง (target.ts) เพราะชุด API ไม่ใช้ 2 ตัวนี้ และสคริปต์ขั้นที่ 145 ไม่ได้ล้าง
 */
const WEB_SIT_FORBIDDEN_VARIABLES: readonly string[] = ['E2E_WEB_PORTAL', 'E2E_WEB_SIGN_OUT_TO'];

function assertNoWebSitConflicts(): void {
  const conflicts = [...sitConflicts(), ...WEB_SIT_FORBIDDEN_VARIABLES.filter((name) => process.env[name]?.trim())];
  if (conflicts.length > 0) {
    throw new Error(
      `หยุดก่อนเรียก ${deployed().label}: ตั้ง ${ENV_VARIABLE}=${e2eEnv()} แต่ยังมีตัวแปรของระบบอื่นค้างอยู่: ${conflicts.join(', ')}\n` +
        `เปิดหน้าต่าง Terminal ใหม่ หรือรันผ่านสคริปต์${deployed().runScript} ซึ่งล้างตัวแปรเหล่านี้ให้`,
    );
  }
}

/**
 * ยืนยันว่า API ของ SIT ไม่รับบัตรผ่านแบบนักพัฒนา ก่อนเปิดเว็บ (Mos ตอบข้อ 1: ALLOW_DEV_AUTH=false)
 *   ส่ง GET /contracts/mine ด้วยบัตรผ่าน dev ของ uuid สมมติ (ไม่ใช่ของบัญชีใด) ทั้ง API ตรงและทางส่งต่อของเว็บ ต้องได้ 401 "Invalid or expired token"
 *   แบบเดียวกับ assertSitRejectsDevToken ของชุด API (src/global-setup.ts) GET อ่านอย่างเดียว
 */
const SIT_DEV_PROBE_TOKEN = 'dev|00000000-0000-4000-8000-0000000e2e00|qa-agent@nestyk.test|QA|Probe';

async function assertSitRejectsDevToken(): Promise<void> {
  // ยิง 2 ทาง: API ของระบบนั้นตรง และทางส่งต่อ /api/* ของเว็บระบบนั้น (SIT หรือ dev) (ปลายทางตั้งที่ Vercel ชุดเทสอ่านไม่ได้: guard.ts isSitWebProxy)
  //   ทางส่งต่อต้องปฏิเสธแบบเดียวกัน จึงพอเชื่อได้ว่าไปถึง API ที่ปิดบัตรผ่านนักพัฒนา (test-reviewer ขั้นที่ 152 รอบ 4 ข้อ 4)
  const targets = [
    { label: `API ของ ${deployed().label}`, url: `${webUiEnv.apiOrigin}/api/v1/contracts/mine` },
    { label: `ทางส่งต่อ /api ของเว็บ ${deployed().label}`, url: `${deployed().webUrl}/api/v1/contracts/mine` },
  ];
  for (const target of targets) {
    let status: number;
    let text = '';
    try {
      const response = await fetch(target.url, {
        headers: { authorization: `Bearer ${SIT_DEV_PROBE_TOKEN}` },
        redirect: 'manual',
        signal: AbortSignal.timeout(15_000),
      });
      status = response.status;
      text = await response.text().catch(() => '');
    } catch (error) {
      throw new Error(`หยุดก่อนเปิดเว็บ: เรียก${target.label} (${target.url}) ไม่ได้ (${(error as Error).name}) อาจกำลัง deploy 2-3 นาที`, { cause: error });
    }
    if (status !== 401 || !text.includes('Invalid or expired token')) {
      throw new Error(`หยุดก่อนเปิดเว็บ: ${target.label} ตอบบัตรผ่านแบบนักพัฒนาด้วย ${status} (ต้องได้ 401 "Invalid or expired token") แจ้ง Mos ก่อนรันต่อ`);
    }
  }
  console.log(`[เทส UI เว็บ] ${deployed().label} ไม่รับบัตรผ่านแบบนักพัฒนา ทั้ง API ตรงและทางส่งต่อ /api ของเว็บ (GET /contracts/mine ได้ 401 "Invalid or expired token")`);
}

/**
 * ล็อกอินผ่านหน้าเว็บ SIT บัญชีละครั้ง แล้วเก็บ session ให้ loginAs ใช้ซ้ำ (src/web-ui/sit-sessions.ts)
 *   ติดตั้งตัวกันชุดเดียวกับเทส (guard.ts) ก่อนเปิดหน้า: คำขอเขียนอื่นนอกจาก POST /auth/sync ถูกตัด
 *   ก่อนปล่อย POST /auth/sync ครั้งแรกของแต่ละบัญชี ใช้ token ของคำขอนั้นเรียก GET อ่านอย่างเดียว 1 ครั้ง ด้วยเส้นทางที่บัญชีไม่มีบทบาท
 *   (existenceProbe ใน src/global-setup.ts ตัวเดียวกับชุด API) ปล่อย sync เฉพาะเมื่อได้ 403 พร้อมข้อความตรงตัว ซึ่ง RolesGuard ตอบได้
 *   หลังเจอผู้ใช้ในตาราง users แล้วเท่านั้น ผลอื่นทุกแบบ (401 "Call POST /auth/sync first", 200, 404, 5xx, เครือข่ายล้ม)
 *   ตัดคำขอ sync ทิ้ง (ไม่ให้สร้างผู้ใช้ใหม่) แล้วหยุดทั้งชุด (test-reviewer ขั้นที่ 152 รอบ 1 ข้อ 2 และรอบ 2 ข้อ A: กฎ ง.9 และ ง.14)
 *   ใส่รหัสผ่านแบบเดียวกับ loginAs (LoginPage.setPasswordHidden) ไม่พิมพ์รหัสผ่านหรือ token
 *   บัญชีใดล็อกอินหรือเก็บ session ไม่สำเร็จ หยุดทั้งชุด เพราะถ้ารันต่อ ทุกข้อของบัญชีนั้นจะล็อกอินจริงเอง (test-reviewer ข้อ 3)
 *   บัญชีที่ผ่านถูกจดใน E2E_WEB_SIT_LINKED ให้ loginAs ใช้ (บัญชีที่ไม่อยู่ในรายการ loginAs ไม่ล็อกอิน)
 */
const NOT_LINKED_MESSAGE = 'Call POST /auth/sync first';

async function prepareSitSessions(roles: WebUiLogin[]): Promise<void> {
  process.env[SIT_LINKED_VARIABLE] = '';
  if (roles.length === 0) return;
  const browser: Browser = await chromium.launch();
  const done: WebUiLogin[] = [];
  try {
    for (const role of roles) {
      const context = await browser.newContext({ serviceWorkers: 'block', baseURL: webUiEnv.webUrl, locale: 'en-US', timezoneId: 'Asia/Bangkok' });
      try {
        const guard = new RequestGuard();
        await guard.install(context);
        let linkCheck: 'pending' | 'linked' | string = 'pending';
        // ติดตั้งหลังตัวกัน จึงทำงานก่อนตัวกัน (route ที่ติดตั้งทีหลังได้คำขอก่อน) ผ่านแล้วส่งต่อให้ตัวกันด้วย fallback
        // qa-self-owner ไม่อยู่ใน qaAccounts: บทบาท guest + self_owner จึงตรวจด้วย GET /agent/leads/visa-types ต้องได้ 403 (ขั้นที่ 162 A1 เห็นแล้วบน SIT)
        const { path: probePath, forbidden: probeForbidden } = existenceProbe(role === 'self_owner' ? qaSelfOwner : qaAccounts[role]);
        // เทียบ path แบบเดียวกับตัวกัน (ตัวพิมพ์เล็ก ไม่สน query และ / ท้าย: test-reviewer รอบ 2 ข้อ E)
        const isSync = (url: URL): boolean => url.origin === webUiEnv.apiOrigin && url.pathname.toLowerCase().replace(/\/+$/, '') === '/api/v1/auth/sync';
        await context.route(isSync, async (route) => {
          if (linkCheck === 'pending') {
            const authorization = await route.request().headerValue('authorization').catch(() => null);
            const probe = await fetch(`${webUiEnv.apiOrigin}/api/v1/${probePath}`, {
              headers: { authorization: authorization ?? '' },
              redirect: 'manual',
              signal: AbortSignal.timeout(15_000),
            }).catch(() => null);
            const text = probe ? await probe.text().catch(() => '') : '';
            linkCheck =
              probe === null
                ? 'ตรวจไม่ได้ (เครือข่ายล้ม)'
                : probe.status === 403 && text.includes(`"${probeForbidden}"`)
                  ? 'linked'
                  : probe.status === 401 && text.includes(NOT_LINKED_MESSAGE)
                    ? `ยังไม่มีในตาราง users ของ ${deployed().label}`
                    : `ตรวจบัญชีด้วย GET /${probePath} ได้ ${probe.status} ไม่ใช่ 403 "${probeForbidden}" (บทบาทบน ${deployed().label} อาจไม่ตรงกับ qa-accounts.ts หรือ API เปลี่ยน)`;
          }
          if (linkCheck === 'linked') await route.fallback();
          else await route.abort('blockedbyclient');
        });
        const page = await context.newPage();
        const login = new LoginPage(page);
        const loggedInAt = Date.now();
        await login.goto();
        await login.email.fill('');
        await login.email.fill(emailOf(role));
        await login.setPasswordHidden(passwordOf(role) as string);
        recordSitLogin();
        let reason = '';
        try {
          await login.submit.click({ timeout: 10_000 });
          await page.waitForURL((url) => url.pathname !== '/login', { timeout: 45_000 });
          await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => undefined);
          if (linkCheck !== 'linked') reason = linkCheck === 'pending' ? 'เว็บไม่ได้เรียก POST /auth/sync' : linkCheck;
          else if (!(await saveSitSession(context, role, loggedInAt))) reason = 'ไม่พบ session ใน localStorage หลังล็อกอิน';
          // ยืนยันว่าเก็บแล้วนำกลับมาใช้ได้ (เช่น expires_at อ่านได้และเหลือพอ) ไม่อย่างนั้นทุก loginAs จะล็อกอินจริงจนครบงบ (รอบ 2 ข้อ D)
          else if (loadSitSession(role) === null) reason = 'เก็บ session แล้วแต่นำกลับมาใช้ไม่ได้ (expires_at อ่านไม่ได้ หรือ token อายุไม่ถึง 10 นาที)';
          // เว็บต้องใช้ Supabase project เดียวกับที่ตัวกันรู้จัก (ขั้นที่ 167) ไม่อย่างนั้นคำขอเขียนไป Supabase จะไม่ถูกตัด
          else if (!sitSessionRefMatches(role)) {
            reason = `session ของเว็บไม่ใช่ของ Supabase ${new URL(deployed().supabaseUrl).hostname} ที่ชุดเทสคาด (คีย์ที่เห็น: ${sitSessionKeyNames(role).join(', ') || 'ไม่มี'}) เว็บอาจเปลี่ยน project แจ้งบิวตี้`;
          }
        } catch {
          await login.setPasswordHidden('').catch(() => undefined);
          const alert = await login.alert.allInnerTexts().catch(() => []);
          reason = linkCheck !== 'pending' && linkCheck !== 'linked' ? linkCheck : `ไม่ออกจากหน้า login ภายใน 45 วินาที ข้อความบนหน้า: ${JSON.stringify(alert)}`;
        }
        const forbidden = guard.blocked.filter((entry) => NEVER_ALLOWED.includes(entry.kind));
        if (forbidden.length > 0) {
          throw new Error(`หยุด: ระหว่างล็อกอิน qa-${role.replace('_', '-')} บน ${deployed().label} ตัวกันตัดคำขอ ${forbidden.map((entry) => `${entry.kind} ${entry.method} ${entry.target}`).join(', ')}`);
        }
        if (reason && role === 'self_owner') {
          // qa-self-owner ล็อกอินไม่สำเร็จไม่หยุดทั้งชุด: ไม่จดใน E2E_WEB_SIT_LINKED ทุกข้อของ self-owner จึงข้ามที่ loginAs ไม่ล็อกอินจริงเอง
          //   (ต่างจาก 4 บัญชีหลักที่หยุดทั้งชุด เพราะข้อของบัญชีหลักมีหลายร้อยข้อ) คำขอต้องห้ามยังหยุดทั้งชุดที่บรรทัดก่อนหน้า
          console.log(`[เทส UI เว็บ] ${deployed().label}: ล็อกอิน qa-self-owner ไม่สำเร็จ (${reason}) ข้อของ self-owner จะข้าม ถ้าเป็น "ยังไม่มีในตาราง users" ให้แจ้ง Mos`);
          forgetSitSession(role);
          continue;
        }
        if (reason) {
          throw new Error(
            `หยุดก่อนรันเทส: ล็อกอิน qa-${role.replace('_', '-')} บน ${deployed().label} ผ่านหน้าเว็บไม่สำเร็จ (${reason})\n` +
              'ถ้าเป็น "ยังไม่มีในตาราง users" ห้ามล็อกอินบัญชีนี้บนเว็บเอง ให้แจ้ง Mos ; ถ้าเป็นรหัสผ่าน ตรวจรหัสที่ใส่ ; ถ้าขึ้นข้อความจำกัดจำนวนครั้ง รอ 5 นาที',
          );
        }
        done.push(role);
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
  process.env[SIT_LINKED_VARIABLE] = done.join(',');
  console.log(`[เทส UI เว็บ] ${deployed().label}: ตรวจบัญชีในตาราง users แล้ว ล็อกอินผ่านหน้าเว็บและเก็บ session ${done.length} บัญชี (${done.map((role) => `qa-${role.replace('_', '-')}`).join(', ')})`);
}

/**
 * ตรวจว่า API ของ staging เป็นรุ่นที่ GET บิลอ่านอย่างเดียว (ตั้งแต่ d2d4554) หรือไม่ ด้วย POST /bills/mine/refresh แบบไม่ส่ง token
 *   รุ่นใหม่: เส้นทางนี้มี และ AuthGuard ตอบ 401 ก่อนถึงโค้ดของเส้นทาง (apps/api/src/billing/bill-refresh.controller.ts:14-15
 *   @UseGuards(AuthGuard, RolesGuard) ที่ API a02e532) จึงไม่มีการเขียน
 *   รุ่นเก่า: ไม่มีเส้นทางนี้ Nest ตอบ 404
 * ค่าอื่นทุกแบบ (เครือข่ายล้ม หมดเวลา เลขอื่น) ถือว่าไม่รู้ จึงตัดต่อเหมือนเดิม
 * Aof ตั้ง E2E_WEB_BILL_READS=blocked ก่อนรันได้ เพื่อตัด GET บิลโดยไม่ตรวจ (ค่า allowed ที่ตั้งเองไม่ถูกเชื่อ ต้องตรวจทุกครั้ง)
 */
async function probeBillReads(): Promise<{ result: 'allowed' | 'blocked'; reason: string }> {
  if (process.env[BILL_READS_VARIABLE] === 'blocked') return { result: 'blocked', reason: `ตั้ง ${BILL_READS_VARIABLE}=blocked ไว้` };
  try {
    const response = await fetch(`${webUiEnv.apiOrigin}/api/v1/bills/mine/refresh`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
      redirect: 'manual',
      signal: AbortSignal.timeout(15_000),
    });
    if (response.status === 401) return { result: 'allowed', reason: 'POST /bills/mine/refresh แบบไม่ล็อกอินได้ 401 = API รุ่นที่ GET บิลอ่านอย่างเดียว' };
    return { result: 'blocked', reason: `POST /bills/mine/refresh แบบไม่ล็อกอินได้ ${response.status} (401 เท่านั้นที่ปล่อย) เทสหน้าบิลจะข้าม` };
  } catch (error) {
    return { result: 'blocked', reason: `ตรวจรุ่นของ API ไม่ได้ (${(error as Error).name}) เทสหน้าบิลจะข้าม` };
  }
}

/**
 * ตรวจว่า API บนเครื่องปิดการขอบทบาทแบบนักพัฒนา (POST /auth/dev/roles) ก่อนให้เว็บเรียก ถ้าไม่แน่ใจ หยุดทั้งชุด
 *   ส่ง POST /auth/dev/roles ด้วย dev token ของ qa-agent และชื่อบทบาทที่ไม่มีอยู่จริง
 *   - ปิดอยู่: assertDevGrantEnabled ตอบ 403 "Dev role grant is disabled" ก่อนตรวจชื่อบทบาท
 *     (apps/api/src/auth/auth.service.ts:255-257, :496-502 ที่ qa/e2e 03a45a3)
 *   - เปิดอยู่: ชื่อบทบาทไม่อยู่ใน DEV_GRANTABLE จึงตอบ 400 ก่อนเขียน (:257-261) ไม่มีบทบาทถูกบันทึกทั้ง 2 กรณี
 *   - AuthGuard กับ dev token อ่านผู้ใช้อย่างเดียว (auth.guard.ts canActivate, findBySupabaseUserId, loadUserWithRoles)
 *   ผลอื่นทุกแบบ (401 = API ไม่รับ dev token หรือ uuid ไม่ตรง, เครือข่ายล้ม, เลขอื่น) ถือว่าไม่แน่ใจ และหยุดทั้งชุด
 *   ไม่พิมพ์ token หรือ uuid
 */
const DEV_ROLE_PROBE = 'e2e-not-a-role';

async function assertLocalDevRoleGrantOff(): Promise<void> {
  const agent = qaAccounts.agent;
  if (agent.uuid === null) {
    throw new Error(`หยุดก่อนเปิดเว็บ: ตั้ง ${LOCAL_API_SWITCH}=yes ต้องตั้ง ${agent.uuidVariable} ด้วย เพื่อตรวจว่า API บนเครื่องปิดการขอบทบาทแล้ว`);
  }
  // uuid ผิดรูปแบบทำให้ API ตอบ 500 แทน 401 (บั๊กที่รู้แล้วใน auth.spec.ts) ตรวจก่อนส่ง
  if (malformedQaUuidVariables().includes(agent.uuidVariable)) {
    throw new Error(`หยุดก่อนเปิดเว็บ: ${agent.uuidVariable} ไม่ใช่รูปแบบ uuid`);
  }
  let status: number;
  let message = '';
  try {
    const response = await fetch(`${webUiEnv.apiOrigin}/api/v1/auth/dev/roles`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${qaDevToken(agent)}` },
      body: JSON.stringify({ role: DEV_ROLE_PROBE }),
      redirect: 'manual',
      signal: AbortSignal.timeout(15_000),
    });
    status = response.status;
    const body = (await response.json().catch(() => null)) as { message?: unknown } | null;
    message = typeof body?.message === 'string' ? body.message : '';
  } catch (error) {
    throw new Error(`หยุดก่อนเปิดเว็บ: เรียก API บนเครื่อง ${webUiEnv.apiOrigin} ไม่ได้ (${(error as Error).name}) ให้เปิด API ก่อน`, { cause: error });
  }
  if (status === 403 && message === 'Dev role grant is disabled') {
    console.log('[เทส UI เว็บ] API บนเครื่องปิดการขอบทบาทแล้ว (POST /auth/dev/roles ได้ 403 "Dev role grant is disabled")');
    return;
  }
  const hint =
    status === 400
      ? 'API บนเครื่องยังเปิดการขอบทบาทอยู่ ให้ตั้ง ALLOW_DEV_ROLE_GRANT=false ใน .env.api แล้วเปิด API ใหม่'
      : status === 401 && message.includes('Call POST /auth/sync first')
        ? `${agent.uuidVariable} ไม่อยู่ในตาราง users ของฐานข้อมูลที่ API ใช้ (uuid ผิด หรือบัญชียังไม่ได้ผูก) ห้ามเรียก POST /auth/sync เอง ให้แจ้งทีม`
        : status === 401
          ? 'API ไม่รับ dev token (ตั้ง ALLOW_DEV_AUTH=true ใน .env.api แล้วเปิด API ใหม่)'
          : 'ผลไม่ตรงกับที่คาด';
  throw new Error(`หยุดก่อนเปิดเว็บ: ตรวจการขอบทบาทของ API บนเครื่องได้ ${status}${message ? ` "${message.slice(0, 120)}"` : ''} ไม่ใช่ 403 "Dev role grant is disabled"\n${hint}`);
}

/**
 * ตรวจว่าทุกบัญชีที่ตั้งรหัสผ่านไว้ มีอยู่ในตาราง users ของฐานข้อมูลที่ API บนเครื่องใช้ ก่อนให้เว็บล็อกอิน (ข้อสังเกต test-reviewer 9 พ.ย. 2026)
 *   การล็อกอินทุกครั้งเรียก POST /auth/sync ถ้าบัญชีไม่มี sync จะสร้างผู้ใช้ใหม่ในฐานข้อมูลของทีม (apps/api/src/auth/auth.service.ts sync)
 *   ใช้ checkQaAccount ของชุด API (src/global-setup.ts): ขั้นที่ 1 อ่านอย่างเดียวว่าบัญชีมีอยู่ ถ้ามีจึงเรียก sync และเทียบอีเมลกับบทบาท
 *   บัญชีที่ตั้งรหัสผ่านต้องตั้ง E2E_QA_<ROLE>_UUID ด้วย ไม่อย่างนั้นหยุดทั้งชุด
 */
async function assertLocalQaAccountsLinked(): Promise<void> {
  const roles = (Object.keys(PASSWORD_VARIABLES) as WebUiRole[]).filter((role) => passwordOf(role) !== null);
  const noUuid = roles.filter((role) => qaAccounts[role].uuid === null).map((role) => qaAccounts[role].uuidVariable);
  if (noUuid.length > 0) {
    throw new Error(`หยุดก่อนเปิดเว็บ: ตั้ง ${LOCAL_API_SWITCH}=yes ต้องตั้ง ${noUuid.join(', ')} ของบัญชีที่ตั้งรหัสผ่านไว้ด้วย เพื่อตรวจว่าบัญชีมีในฐานข้อมูลก่อนล็อกอิน`);
  }
  const malformed = malformedQaUuidVariables().filter((name) => roles.some((role) => qaAccounts[role].uuidVariable === name));
  if (malformed.length > 0) {
    throw new Error(`หยุดก่อนเปิดเว็บ: ${malformed.join(', ')} ไม่ใช่รูปแบบ uuid`);
  }
  const api = await request.newContext({ baseURL: `${webUiEnv.apiOrigin}/api/v1/` });
  try {
    for (const role of roles) {
      await checkQaAccount(api, qaAccounts[role]);
    }
  } finally {
    await api.dispose();
  }
  console.log(`[เทส UI เว็บ] ตรวจบัญชีในฐานข้อมูลของ API บนเครื่องแล้ว ${roles.length} บัญชี (${roles.join(', ')})`);
}

/**
 * ตรวจ portal ที่เว็บถูก build มา เทียบกับ webUiEnv.portal (E2E_WEB_PORTAL) ก่อนล็อกอิน (ข้อสังเกต test-reviewer 9 พ.ย. 2026)
 *   ยังไม่ล็อกอินแล้วเปิด /tenant (คำขอ /api ยังถูกตัดทั้งหมดในขั้นนี้)
 *   - portal agent: /tenant ไม่อยู่ใน portal จึงถูกส่งไป portalHome (/agent) ก่อนตรวจการล็อกอิน แล้วไป /login?next=/agent
 *     (route-access.ts decideAccess, app/index.tsx loginHref ที่ pre/dev/review 163e354 อนุมานจากโค้ด)
 *   - portal all: /login?next=/tenant
 *   ผลตรงกับค่าตั้ง: ผ่าน ผลขัดกับค่าตั้ง: หยุดทั้งชุด ผลอื่น (ไม่ถึง /login หรือ next ไม่รู้จัก): ชุด portal agent หยุด ชุดอื่นพิมพ์เตือนแล้วไปต่อ
 */
async function assertWebPortal(page: import('@playwright/test').Page): Promise<void> {
  const expected = webUiEnv.portal;
  let seen: 'agent' | 'all' | null = null;
  let detail = '';
  try {
    await page.goto(`${webUiEnv.webUrl}/tenant`, { timeout: 30_000 });
    await page.waitForURL((url) => url.pathname === '/login', { timeout: 20_000 });
    // แอปอาจผ่าน /login?next=/tenant ชั่วขณะก่อนพาไป /agent แล้ว /login?next=/agent (ข้อสังเกต test-reviewer รอบ 2)
    // จึงรอหน้า login วาดเสร็จ แล้วรอให้ URL นิ่ง (เท่าเดิม 2 ครั้งติดกันห่าง 500 ms ภายใน 10 วินาที) ก่อนอ่าน next
    await page.getByTestId('login.footer').waitFor({ timeout: 20_000 }).catch(() => undefined);
    let last = '';
    for (let i = 0; i < 20; i += 1) {
      const now = page.url();
      if (now === last) break;
      last = now;
      await page.waitForTimeout(500);
    }
    const next = new URL(page.url()).searchParams.get('next') ?? '';
    const path = next.split('?')[0];
    detail = `/tenant -> /login?next=${path}`;
    if (path === '/agent' || path.startsWith('/agent/')) seen = 'agent';
    else if (path === '/tenant' || path.startsWith('/tenant/')) seen = 'all';
  } catch (error) {
    detail = `เปิด /tenant แบบไม่ล็อกอินแล้วไม่ถึง /login (${(error as Error).name}) อยู่ที่ ${new URL(page.url()).pathname}`;
  }
  if (seen === expected) {
    console.log(`[เทส UI เว็บ] portal ของเว็บ: ${seen} (${detail}) ตรงกับ E2E_WEB_PORTAL`);
    return;
  }
  if (seen !== null || expected === 'agent') {
    throw new Error(
      `หยุดก่อนล็อกอิน: เว็บ ${webUiEnv.webUrl} ดูเป็น portal ${seen ?? 'ไม่รู้'} (${detail}) แต่ชุดเทสคาด portal ${expected}\n` +
        (expected === 'agent'
          ? 'ชุด web-ui-portal-agent ต้องรันกับเว็บที่ build ด้วย EXPO_PUBLIC_WEB_PORTAL=agent และตั้ง E2E_CONSUMER_WEB_URL ให้ชี้เว็บนั้น (README "เทสบนเว็บ portal agent")'
          : 'ชุด web-ui อื่นคาดเว็บ portal all: เอา EXPO_PUBLIC_WEB_PORTAL ออกจาก .env แล้วเปิดเว็บใหม่ หรือ unset E2E_CONSUMER_WEB_URL ที่ชี้เว็บ portal agent'),
    );
  }
  console.log(`[เทส UI เว็บ] ตรวจ portal ของเว็บไม่ได้ (${detail}) ชุดนี้คาด portal all จึงไปต่อ`);
}
