/**
 * เทสหน้าโหลดตอนเปิดแอป (เดิมคือหน้าต้อนรับที่ต้องแตะ)
 *
 * ตั้งแต่ c90340b หน้าโหลดไม่มีปุ่มแล้ว แสดง "กำลังเตรียมพื้นที่ของคุณ" แล้วจางหายเองเมื่อแอปพร้อม
 *   ที่มา: packages/ui/src/components/MobilePreloadScreen.tsx บรรทัด 33, 62-70, 75-80 และ apps/consumer-app/app/_layout.tsx บรรทัด 36, 42-68
 *   รายละเอียดและข้อจำกัดของการหาหน้าโหลดอยู่ในหัวไฟล์ src/screens/WelcomeScreen.ts
 *
 * สิ่งที่ต้องมีก่อนรัน
 *   - iPhone จำลองเปิดอยู่ และมีแอป NESTYK รุ่น c90340b ขึ้นไปลงอยู่
 *   - แอปเป็น build ที่บทบาทตั้งต้นต้องล็อกอิน (EXPO_PUBLIC_DEFAULT_ROLE ไม่ใช่ guest) หลังหน้าโหลดจึงเป็นหน้า login
 *     ที่มา: apps/consumer-app/app/index.tsx บรรทัด 706-732 (ที่ c90340b)
 *   - ไม่ต้องเปิด API
 * ไฟล์นี้ไม่สร้างหรือแก้ข้อมูลในระบบ เทสล้างข้อมูลที่แอปเก็บไว้ในเครื่องจำลองก่อนเปิดแอป (ภาษาที่เลือก และการล็อกอิน)
 */
import assert from 'node:assert/strict';
import { env } from '../src/config/env';
import { LoginScreen } from '../src/screens/LoginScreen';
import { WelcomeScreen } from '../src/screens/WelcomeScreen';
import { startApp } from '../src/support/app';

describe('Loading screen', () => {
  const welcome = new WelcomeScreen();
  const login = new LoginScreen();

  it('opens the login screen by itself on a cold start, without a tap @smoke', async () => {
    // ขั้นที่ 1: เปิดแอปใหม่โดยไม่มีข้อมูลค้าง (เหตุผลอยู่ใน src/support/app.ts)
    await startApp({ clearData: true });

    // ขั้นที่ 2: รอหน้า login โดยไม่แตะอะไรเลย ภายในเวลารอเปิดแอป
    //   ระหว่างรอ ถ้าเห็นหน้าโหลด จดเพิ่ม 2 เรื่อง: หน้า login ถูกรายงานว่าแสดงซ้อนอยู่ข้างใต้ไหม และมีปุ่ม "แตะเพื่อเข้าใช้งาน" เดิมไหม
    //   ถามหน้า login ก่อนหน้าโหลดทุกรอบ: หน้าโหลดถูกวาดครั้งเดียวแล้วหายถาวร (entered ถูกตั้งเป็น true ครั้งเดียว ไม่มีที่ตั้งกลับ
    //   apps/consumer-app/app/_layout.tsx บรรทัด 45, 58, 63-64 ที่ c90340b) ถ้าถามตามลำดับนี้แล้วได้ true ทั้งคู่
    //   แปลว่าแสดงซ้อนกันจริง ไม่ได้เกิดจากหน้าโหลดหายระหว่างการถาม 2 ครั้ง
    //   ข้อจำกัด: หน้าโหลดแสดงแค่ราว 1.3 วินาที (หัวไฟล์ WelcomeScreen.ts) ถ้าไม่เคยหาเจอ การตรวจ 2 เรื่องนี้ไม่ได้ทำงาน
    //   บรรทัด [หน้าโหลด] ในผลรันบอกว่าเจอหรือไม่ ข้อนี้จึงยังไม่ได้ยืนยันว่าหน้าโหลดแสดงจริง จนกว่าผลจะบอกว่า "เจอ"
    let preloadSeen = false;
    let loginUnderPreload = false;
    let enterButtonSeen = false;
    await browser.waitUntil(
      async () => {
        const loginShown = await login.isShown();
        if (await welcome.isShown()) {
          preloadSeen = true;
          if (loginShown) loginUnderPreload = true;
          if (await welcome.enterButtonPresent()) enterButtonSeen = true;
          return false;
        }
        return loginShown;
      },
      {
        timeout: env.appReadyWaitMs,
        // ช่วงถามซ้ำเท่ากับ POLL_INTERVAL_MS ของ src/screens/locators.ts (เหตุผลอยู่ที่นั่น)
        interval: 250,
        timeoutMsg: `ไม่เห็นหน้า login ภายใน ${env.appReadyWaitMs / 1000} วินาทีหลังเปิดแอป โดยไม่ได้แตะอะไร`,
      },
    );
    console.log(`[หน้าโหลด] หาหน้าโหลดเจอระหว่างรอ: ${preloadSeen ? 'เจอ' : 'ไม่เจอ (iOS อาจไม่ให้หาข้อความนี้ หรือหน้าโหลดหายก่อนถามครั้งแรก)'}`);

    // ขั้นที่ 3: ระหว่างที่หน้าโหลดบังอยู่ หน้า login ต้องไม่ถูกรายงานว่าแสดง (รากหน้าโหลดตั้ง accessibilityViewIsModal: MobilePreloadScreen.tsx:79)
    //   และไม่มีปุ่ม "แตะเพื่อเข้าใช้งาน" ของหน้าต้อนรับเดิม (ทั้ง 2 ข้อมีความหมายเฉพาะรอบที่หาหน้าโหลดเจอ)
    //   ถ้าบรรทัดแรกแดง: อาจเป็นข้อจำกัดของ WebDriverAgent ที่ไม่ซ่อนหน้าข้างใต้ตาม accessibilityViewIsModal ไม่ใช่แอปผิดเสมอไป
    //   ให้ดูภาพกับโครงสร้างหน้าจอใน test-results/ ก่อนสรุป และถ้าเป็นข้อจำกัดของเครื่องมือ ต้องทบทวนการรอใน openLoginScreen
    //   (แปลว่าใช้ login.isShown() บอกว่าหน้าโหลดหายแล้วไม่ได้)
    assert.equal(loginUnderPreload, false, 'หน้า login ถูกรายงานว่าแสดงอยู่ขณะหน้าโหลดยังบังอยู่ (ดูคอมเมนต์ขั้นที่ 3)');
    assert.equal(enterButtonSeen, false, 'ยังมีปุ่ม "แตะเพื่อเข้าใช้งาน" บนหน้าโหลด ซึ่งถูกถอดใน c90340b');
  });
});
