import type { Page } from '@playwright/test';
import { test, expect } from '../../src/web-ui/web-ui.fixture';
import type { RequestGuard } from '../../src/web-ui/guard';
import { UI_LOCALE } from '../../src/web-ui/labels';
import { SO } from '../../src/web-ui/labels.self-owner';
import { apiPath, fulfillJson, SelfOwnerContracts, type SoContractRow } from '../../src/web-ui/pages/self-owner.page';
import { okJson, waitForApi } from '../../src/web-ui/support/api';

/**
 * การเซ็นสัญญาของ self-owner บนหน้าเว็บ: เคส SOC-008 ถึง 010 และข้อพบจากการอ่านโค้ด 2 ข้อ (แผนรอบ 1 Aof อนุมัติ 1 ธ.ค. 2026)
 *   ทีมแก้ข้อพบใน feature/self-owner 614e7fa (1 ธ.ค. 2026) ข้อเปิดไฟล์ไม่ได้กับข้อ Escape ตรวจพฤติกรรมใหม่แล้ว
 *   งานที่ Mos ฝาก QA 27 พ.ย. 2026: เปิดไฟล์ PDF อ่านถึงหน้าสุดท้ายแล้วเซ็น, กดซ้ำ, เซ็นไม่ผ่านแล้วโหลดใหม่
 *   โค้ด (pre/dev/review c90340b, path ใต้ apps/consumer-app/): FLOW = components/self-owner/SelfOwnerContractSignFlow.web.tsx,
 *   DOC = components/self-owner/SelfOwnerContractDocument.web.tsx, STORE = lib/self-owner-contracts.ts,
 *   PAD = components/ContractSignaturePad.web.tsx ; API = apps/api/src/agent/contracts/agent-contracts.service.ts
 *
 * ทำไมอยู่ในชุดเขียนข้อมูล: การเปิดไฟล์สัญญาเรียก POST /contracts/mine/:id/document ซึ่งสร้าง PDF ตัวอย่างลง Storage ในเครื่อง
 *   (API:2891-2905) ทุกข้อจึงเปิด allowWrites ให้เส้นทางนี้เท่านั้น
 * การเซ็น: ข้อที่จำลองให้เซ็นไม่ผ่านใช้ page.route ตอบแทน API (คำขอไม่ถึง API) และไม่เปิด allowWrites ให้ /sign
 *   ถ้าคำขอเซ็นหลุดจาก page.route ตัวกัน (guard.ts) จะตัดและทำให้ข้อนั้นไม่ผ่าน
 *   มีข้อเดียวที่เซ็นจริง (สัญญาเช่าห้อง A) ลายเซ็นถอนไม่ได้ (ไม่มีเส้นทางถอนใน party-contracts.controller.ts)
 *
 * สิ่งที่ต้องมีก่อนรัน
 *   - API และ Supabase ในเครื่อง, E2E_QA_SELF_OWNER_UUID, E2E_QA_SELF_OWNER_PASSWORD (ไม่ครบ = ข้าม: web-ui.fixture.ts assertSelfOwnerReady)
 *   - สัญญาที่เพิ่งสร้างด้วย ALLOW_SELF_OWNER_CONTRACT_SEED=true npm run db:self-owner-contracts -w @nestyk/api
 *     ข้อจำลองใช้สัญญาต่ออายุ (เจ้าของยังไม่เซ็น) ข้อเซ็นจริงใช้สัญญาเช่าห้อง A (ผู้เช่าเซ็นแล้ว รอเจ้าของ) ถ้าเคยเซ็นแล้ว ข้อนั้นข้าม
 */

test.skip(UI_LOCALE !== 'en', 'ข้อความของหน้า self-owner ในชุดนี้มีเฉพาะภาษาอังกฤษ (labels.self-owner.ts)');
test.use({ viewport: { width: 1440, height: 900 } });

const SEED = 'self-owner-contracts';
const RESEED = 'รัน ALLOW_SELF_OWNER_CONTRACT_SEED=true npm run db:self-owner-contracts -w @nestyk/api ใหม่ แล้ว reload หน้าเว็บ';
const SIGN_PATH = /^\/contracts\/mine\/\d+\/sign$/;
const DOCUMENT_PATH = /^\/contracts\/mine\/\d+\/document$/;

/** ล็อกอินเป็น qa-self-owner เปิดหน้าสัญญา และคืนสัญญาของ seed ที่หน้าโหลดมา */
async function openContracts(page: Page, loginAs: (role: 'self_owner', options?: { next?: string }) => Promise<void>): Promise<SoContractRow[]> {
  // ตั้งก่อน loginAs ซึ่งรอล็อกอินได้ถึง 45 วินาที (web-ui.fixture.ts LOGIN_WAIT_MS) จึงให้เวลา 90 วินาที
  const response = waitForApi(page, 'GET', '/contracts/mine', { timeout: 90_000 });
  await loginAs('self_owner', { next: '/self-owner/contracts' });
  const rows = (await okJson<SoContractRow[]>(await response)).filter((row) => row.data?.seed === SEED);
  test.skip(rows.length === 0, `ยังไม่มีสัญญาจากสคริปต์: ${RESEED}`);
  await expect(page.getByTestId('self-owner-contracts-page')).toBeVisible();
  return rows;
}

/** สัญญาต่ออายุที่เจ้าของยังไม่เซ็น (ปุ่มเซ็นแสดงเมื่อสถานะรอเซ็นและ owner ยังไม่เซ็น: STORE:248-249, 408-411) */
function unsignedRenewal(rows: SoContractRow[]): SoContractRow {
  const renewal = rows.find((row) => row.formKind === 'renewal' && ['draft', 'awaiting_signatures'].includes(row.status) && !row.ownerSignedAt);
  test.skip(!renewal, `สัญญาต่ออายุของ seed ถูกเจ้าของเซ็นไปแล้ว: ${RESEED}`);
  return renewal!;
}

/** นับคำขอเซ็นที่หน้าส่ง และตอบแทน API ด้วยคำตอบที่กำหนด (หน่วงได้ เพื่อเทสการกดซ้ำระหว่างส่ง) */
async function fakeSign(page: Page, status: number, delayMs = 0): Promise<{ count: number }> {
  const seen = { count: 0 };
  await page.route(apiPath(SIGN_PATH), async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    seen.count += 1;
    if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs));
    return fulfillJson(route, status, { statusCode: status, message: 'Internal server error' });
  });
  return seen;
}

/** เปิดสัญญาแล้วกด "Sign contract" (soc-sign: SelfOwnerContractSigning.web.tsx:41) */
async function startSigning(page: Page, guard: RequestGuard, contract: SoContractRow): Promise<SelfOwnerContracts> {
  guard.allowWrites({ method: 'POST', path: new RegExp(`^/contracts/mine/${contract.id}/document$`) });
  const ui = new SelfOwnerContracts(page);
  await ui.openContract(contract);
  await page.getByTestId('soc-sign').click();
  await expect(ui.signFlow).toBeVisible();
  return ui;
}

/**
 * รอ 2 เฟรมของเบราว์เซอร์แล้วอีก 1 รอบงาน ก่อนกด Escape หลังติ๊ก (ทางชั่วคราว: เป็นการรอเฟรม ไม่ใช่การรอเงื่อนไข)
 *   หน้าเซ็นบอกกล่องว่า "ติ๊กแล้ว" ผ่าน useEffect (onDirtyChange: SelfOwnerContractSignFlow.web.tsx:96-102 ที่ 614e7fa)
 *   และบนหน้าไม่มีสัญญาณให้รอว่ากล่องรับรู้แล้ว ทุกทางที่ตรวจได้ (Esc, X, คลิกนอกกล่อง, Back) ปิดกล่องถ้ายังไม่รับรู้
 *   ขั้นที่ 137 (1 ธ.ค. 2026): ติ๊กแล้วมี page.evaluate คั่น 2 ครั้งก่อนกด Escape กล่องปิดโดยไม่ถาม 2 รอบจาก 2
 *   ทั้งที่ Chrome ส่ง cancel ที่ยกเลิกได้และหน้ายกเลิกแล้ว ส่วนรอ 1 วินาทีก่อนกด และกดปุ่ม Back กล่องถามขึ้น
 *   (อนุมาน) กล่องยังไม่รู้ว่าติ๊กแล้วในช่วงนั้น ช่วงนี้ยาวเท่าไรยังไม่รู้ ขั้นที่ 138 วัดเพิ่ม และแจ้งทีมขอสัญญาณบนหน้าหรือส่ง dirty ทันที
 */
async function settle(page: Page): Promise<void> {
  await page.evaluate(
    () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 0)))),
  );
}

/** ขั้นที่ 1 ครบ: เลื่อน PDF จนสุด ติ๊ก แล้วกดถัดไป */
async function passReview(page: Page, ui: SelfOwnerContracts): Promise<void> {
  await ui.readToEnd();
  await page.getByTestId('soc-sign-accept').check();
  await page.getByTestId('soc-sign-next').click();
  await expect(page.getByTestId('soc-sign-confirm')).toBeVisible();
}

test.describe('signing without saving a signature', () => {
  test('SOC-008 the tick and Next stay off until the document is scrolled to the end', async ({ page, loginAs, guard }) => {
    const sign = await fakeSign(page, 500);
    const renewal = unsignedRenewal(await openContracts(page, loginAs));
    const ui = await startSigning(page, guard, renewal);
    // reachedEnd เริ่ม false เมื่อมีไฟล์ (FLOW:65-67) ช่องติ๊ก disabled จน reachedEnd (FLOW:159) ปุ่มถัดไปต้องทั้งติ๊กและ reachedEnd (FLOW:168)
    await expect(ui.signFlow.getByText(SO.contracts.readToEnd, { exact: true })).toBeVisible();
    await expect(page.getByTestId('soc-sign-accept')).toBeDisabled();
    await expect(page.getByTestId('soc-sign-next')).toBeDisabled();
    await ui.readToEnd();
    await expect(page.getByTestId('soc-sign-accept')).toBeEnabled();
    await expect(page.getByTestId('soc-sign-next')).toBeDisabled();
    await page.getByTestId('soc-sign-accept').check();
    await expect(page.getByTestId('soc-sign-next')).toBeEnabled();
    expect(sign.count, 'ยังไม่ถึงขั้นเซ็น ต้องไม่มีคำขอเซ็น').toBe(0);
    expect(guard.allowedWrites.every((write) => DOCUMENT_PATH.test(write.replace(/^POST /, ''))), 'คำขอเขียนที่ผ่านต้องเป็นการเปิดไฟล์อย่างเดียว').toBe(true);
  });

  test('SOC-009 confirming without a drawing, or after Clear, asks for a signature and sends no request', async ({ page, loginAs, guard }) => {
    const sign = await fakeSign(page, 500);
    const renewal = unsignedRenewal(await openContracts(page, loginAs));
    const ui = await startSigning(page, guard, renewal);
    await passReview(page, ui);
    const alert = ui.signFlow.getByRole('alert');
    // ยังไม่วาด: readSignature เรียก onEmpty ไม่ส่งคำขอ (PAD:33-40 ; FLOW:190-191)
    await page.getByTestId('soc-sign-confirm').click();
    await expect(alert).toHaveText(SO.contracts.signEmpty);
    expect(sign.count, 'ยังไม่วาด ต้องไม่มีคำขอเซ็น').toBe(0);
    // วาดแล้วยืนยัน: ส่ง 1 ครั้ง (page.route ตอบ 500) ข้อความเปลี่ยนเป็น signFailed ทำให้ขั้นต่อไปตรวจได้ว่าข้อความเปลี่ยนจริง
    //   (ปุ่ม Clear ไม่ล้างข้อความ FLOW:206 ถ้าไม่ทำขั้นนี้ ข้อความ signEmpty เดิมจะค้างและทำให้ขั้นต่อไปผ่านเสมอ)
    await ui.drawSignature();
    await page.getByTestId('soc-sign-confirm').click();
    await expect(alert).toHaveText(SO.contracts.signFailed, { timeout: 15_000 });
    expect(sign.count).toBe(1);
    // กด Clear แล้วยืนยัน: dirty กลับเป็น false (PAD:41-47) ต้องได้ signEmpty และไม่ส่งเพิ่ม
    await page.getByTestId('soc-sign-clear').click();
    await page.getByTestId('soc-sign-confirm').click();
    await expect(alert).toHaveText(SO.contracts.signEmpty);
    expect(sign.count, 'หลัง Clear ต้องไม่มีคำขอเซ็นเพิ่ม').toBe(1);
  });

  test('SOC-010 a failed signing says so, a double click sends once, and after reload the contract is still unsigned', async ({ page, loginAs, guard }) => {
    // คำตอบ 500 ทางเทคนิค หน้าแสดง signFailed (STORE:538-548) ; หน่วง 1.5 วินาทีให้ดับเบิลคลิกเกิดระหว่างส่ง
    const sign = await fakeSign(page, 500, 1_500);
    const renewal = unsignedRenewal(await openContracts(page, loginAs));
    const ui = await startSigning(page, guard, renewal);
    await passReview(page, ui);
    await ui.drawSignature();
    // กันส่งซ้ำ 2 ชั้น: ref sendingNow และปุ่ม disabled ขณะส่ง (FLOW:64, 77-79, 209)
    await page.getByTestId('soc-sign-confirm').dblclick();
    await expect(ui.signFlow.getByRole('alert')).toHaveText(SO.contracts.signFailed, { timeout: 15_000 });
    expect(sign.count, 'ดับเบิลคลิกต้องส่งคำขอเซ็นครั้งเดียว').toBe(1);

    // reload: สถานะของ dialog ไม่อยู่ใน URL หน้ากลับไปที่ตาราง แล้วอ่านจาก API ใหม่ (STORE:478-490)
    //   คำขอเซ็นไม่ถึง API (page.route ตอบแทน) จึงไม่ตรวจฐาน ตรวจเฉพาะว่าหน้ากลับมาเริ่มเซ็นใหม่ได้ที่ขั้นอ่าน (ตารางเคส SOC-010)
    await page.reload();
    await expect(ui.root).toBeVisible();
    await ui.openContract(renewal);
    await page.getByTestId('soc-sign').click();
    await expect(ui.signFlow).toBeVisible();
    await expect(page.getByTestId('soc-sign-accept')).toBeVisible();
    await expect(page.getByTestId('soc-sign-confirm')).toHaveCount(0);
  });

  test('when the contract file fails to open the tick stays off with a note, and Try again recovers', async ({ page, loginAs, guard }) => {
    // "pdf-end" มาจากตัวดูเท่านั้น (DOC:45) ถ้าเปิดไฟล์ไม่สำเร็จจึงติ๊กไม่ได้ ทีมตอบ 1 ธ.ค. 2026 ว่าตั้งใจ (ต้องเห็นเอกสารก่อนลงนาม)
    //   614e7fa เพิ่มข้อความบอกทางไปต่อใต้เอกสาร (soc-read: SelfOwnerContractSignFlow.web.tsx:127-131 ที่ 614e7fa)
    let failDocument = true;
    await page.route(apiPath(DOCUMENT_PATH), (route) => {
      if (route.request().method() !== 'POST' || !failDocument) return route.fallback();
      return fulfillJson(route, 503, { statusCode: 503, message: 'ยังไม่ได้ตั้งค่าที่เก็บเอกสารสัญญา' });
    });
    const sign = await fakeSign(page, 500);
    const renewal = unsignedRenewal(await openContracts(page, loginAs));
    const ui = await startSigning(page, guard, renewal);
    const failed = ui.signFlow.locator('p.soc-pdf-state[role="alert"]');
    await expect(failed).toContainText(SO.contracts.documentFailed);
    await expect(page.getByTestId('soc-sign-accept')).toBeDisabled();
    const readNote = ui.signFlow.locator('p.soc-read');
    await expect(readNote).toHaveText(SO.contracts.readNeedsDocument);

    failDocument = false;
    await failed.getByRole('button', { name: SO.states.retry }).click();
    // เปิดไฟล์ได้แล้ว ข้อความกลับเป็นคำแนะนำให้เลื่อนอ่าน (docFailed กลับเป็น false) แล้วเลื่อนจนสุดจึงติ๊กได้
    await expect(readNote).toHaveText(SO.contracts.readToEnd);
    await ui.readToEnd();
    await expect(page.getByTestId('soc-sign-accept')).toBeEnabled();
    expect(sign.count).toBe(0);
  });

  test('Escape closes signing at once before the tick, and asks first after the tick and on the pad', async ({ page, loginAs, guard }) => {
    // QA แจ้ง 1 ธ.ค. 2026 ทีมแก้ใน 614e7fa (SelfOwnerContractsPage.web.tsx:117-126, 160-186 ; SelfOwnerContractSignFlow.web.tsx:96)
    //   dirty = ติ๊กแล้ว หรืออยู่ขั้นวาดลายเซ็น ; Esc คลิกนอกกล่อง X หรือ Back เมื่อ dirty ขึ้นกล่อง self-owner-contract-leave ก่อน
    //   Jom ขอให้ลอง Esc 3 จังหวะ: ก่อนติ๊ก หลังติ๊ก และตอนวาดลายเซ็น ทุกจังหวะต้องไม่ส่งลายเซ็น
    const sign = await fakeSign(page, 500);
    const renewal = unsignedRenewal(await openContracts(page, loginAs));
    const leave = page.getByTestId('self-owner-contract-leave');

    await test.step('before the tick: Escape closes at once', async () => {
      const ui = await startSigning(page, guard, renewal);
      await expect(page.getByTestId('soc-sign-accept')).not.toBeChecked();
      await page.keyboard.press('Escape');
      await expect(ui.signFlow).toBeHidden();
      await expect(leave).toHaveCount(0);
    });

    await test.step('after the tick: Escape asks, Keep signing stays, Leave signing closes', async () => {
      const ui = await startSigning(page, guard, renewal);
      await ui.readToEnd();
      await page.getByTestId('soc-sign-accept').check();
      await settle(page);
      await page.keyboard.press('Escape');
      await expect(leave).toBeVisible();
      await expect(leave).toContainText(SO.contracts.leave.title);
      await expect(leave).toContainText(SO.contracts.leave.body);
      await page.getByTestId('soc-leave-stay').click();
      await expect(leave).toBeHidden();
      await expect(ui.signFlow).toBeVisible();
      await expect(page.getByTestId('soc-sign-accept')).toBeChecked();
      await page.keyboard.press('Escape');
      await expect(leave).toBeVisible();
      await page.getByTestId('soc-leave-confirm').click();
      await expect(ui.signFlow).toBeHidden();
    });

    await test.step('on the pad after drawing: Escape asks, Leave signing closes', async () => {
      const ui = await startSigning(page, guard, renewal);
      await passReview(page, ui);
      await ui.drawSignature();
      // dirty ของขั้นนี้มาจาก shown === "sign" (FLOW:96) ผ่าน effect เดียวกัน จึงรอแบบเดียวกัน
      await settle(page);
      await page.keyboard.press('Escape');
      await expect(leave).toBeVisible();
      await page.getByTestId('soc-leave-confirm').click();
      await expect(ui.signFlow).toBeHidden();
    });

    await test.step('Escape on the leave question itself (recorded only)', async () => {
      // ทีมไม่ได้บอกว่า Esc บนกล่องถามควรเป็นอย่างไร (กล่องถามซ้อนในกล่องเซ็น ทั้งคู่มี onCancel WebDialog.tsx:39-42 ที่ 614e7fa)
      //   อนุมานจากกติกา close request ของ HTML (ยังไม่มีผลรันยืนยัน): Chromium ให้ <dialog> ยกเลิกการปิดด้วย Esc ได้เฉพาะเมื่อผู้ใช้ทำอะไรบนหน้าหลังการยกเลิกครั้งก่อน (user activation)
      //   Esc 2 ครั้งติดกันผลจึงขึ้นกับเบราว์เซอร์ ไม่ใช่แอปอย่างเดียว ขั้นนี้จึงบันทึกอย่างเดียว ไม่ตรวจ และไม่ทำอะไรกับกล่องต่อ
      const ui = await startSigning(page, guard, renewal);
      await ui.readToEnd();
      await page.getByTestId('soc-sign-accept').check();
      await settle(page);
      await page.keyboard.press('Escape');
      await expect(leave).toBeVisible();
      await page.keyboard.press('Escape');
      const askClosed = await leave.waitFor({ state: 'hidden', timeout: 2_000 }).then(() => true, () => false);
      const flowOpen = await ui.signFlow.isVisible();
      test.info().annotations.push({ type: 'Esc บนกล่อง Leave signing?', description: `กล่องถาม${askClosed ? 'ปิด' : 'ยังเปิด'} / กล่องเซ็น${flowOpen ? 'ยังเปิด' : 'ปิดแล้ว'}` });
    });

    expect(sign.count, 'Esc และการออกจากการลงนามต้องไม่ส่งคำขอเซ็น').toBe(0);
  });
});

test.describe('signing for real', () => {
  test('the owner signs the room A lease on the web and it waits for NESTYK review', async ({ page, loginAs, guard }) => {
    const rows = await openContracts(page, loginAs);
    // สัญญาเช่าห้อง A: ผู้เช่าเซ็นแล้ว รอเจ้าของ (self-owner-contracts-plan.cjs ห้อง A lease awaiting_signatures)
    const lease = rows.find((row) => row.formKind === 'lease' && row.status === 'awaiting_signatures' && row.tenantSignedAt && !row.ownerSignedAt);
    test.skip(!lease, `สัญญาเช่าห้อง A ของ seed ถูกเซ็นไปแล้ว: ${RESEED}`);
    const ui = await startSigning(page, guard, lease!);
    await passReview(page, ui);
    await ui.drawSignature();
    guard.allowWrites({ method: 'POST', path: new RegExp(`^/contracts/mine/${lease!.id}/sign$`) });
    const signed = waitForApi(page, 'POST', `/contracts/mine/${lease!.id}/sign`);
    await page.getByTestId('soc-sign-confirm').click();
    const result = await okJson<SoContractRow>(await signed);
    // lease ครบเมื่อ owner + tenant เซ็น สถานะเปลี่ยนเป็น awaiting_agent_review (API:3089-3098) หน้าแปลเป็น processing (STORE:391-395)
    expect(result.status).toBe('awaiting_agent_review');
    const done = ui.signFlow.locator('.soc-sign-done[role="status"]');
    await expect(done).toContainText(SO.contracts.signedTitle);
    await expect(page.getByTestId('soc-signer-owner')).toHaveClass(/is-signed/);
    // ทีมรู้แล้ว (Mos 27 พ.ย. 2026 ข้อ 3 ของ Jom): หลังเซ็นครบขึ้น "All parties have signed. The contract is in force." ทั้งที่ยังรอตรวจ
    //   (contract-detail-rows.ts:128, FLOW:220) บันทึกข้อความที่เห็นไว้ ไม่ตัดสิน เมื่อทีมแก้แล้วข้อความจะเปลี่ยน
    test.info().annotations.push({ type: 'ทีมรู้แล้ว: ข้อความหลังเซ็น', description: (await done.innerText()).replace(/\s+/g, ' ').trim() });
    expect(guard.allowedWrites.filter((write) => SIGN_PATH.test(write.replace(/^POST /, ''))), 'เซ็นจริงครั้งเดียว').toHaveLength(1);

    // กลับไปรายละเอียดแล้วสถานะของสัญญาต้องเป็น processing (store ใช้คำตอบของ sign แทนแถว: STORE:531-536)
    //   ไม่ตรวจป้ายในตาราง เพราะแถวแสดงสถานะของ "สัญญาปัจจุบัน" ของห้อง (STORE:267-286) ซึ่งห้อง A อาจเป็นฉบับอื่น
    await page.getByTestId('soc-sign-done').click();
    await expect(ui.dialogDetail).toContainText(SO.contracts.status.processing);
  });
});
