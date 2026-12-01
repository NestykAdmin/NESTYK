/**
 * หน้าโหลดตอนเปิดแอป (Page Object) ชื่อไฟล์ยังเป็น WelcomeScreen ตามของเดิม
 *
 * ก่อน c90340b หน้านี้เป็นหน้าต้อนรับที่ต้องแตะปุ่ม "แตะเพื่อเข้าใช้งาน" (testID preload.enter) ก่อนเข้าแอป
 * ตั้งแต่ c90340b ไม่มีปุ่มแล้ว หน้าแสดงข้อความ "กำลังเตรียมพื้นที่ของคุณ" แล้วจางหายเองเมื่อแอปพร้อม
 * ที่มา (c90340b): packages/ui/src/components/MobilePreloadScreen.tsx บรรทัด 33 (คอมเมนต์ "no tap needed"),
 *   62-70 (แถบเต็มแล้วจางออก 320 ms แล้วเรียก onEnter), 75-80 (รากของหน้ามี accessibilityLabel = mobile.preload.preparing)
 *   และ apps/consumer-app/app/_layout.tsx บรรทัด 36 (แสดงอย่างน้อย 600 ms) กับ 42-68 (บนมือถือรอ onEnter)
 * เวลาที่หน้านี้แสดง: อย่างน้อยประมาณ 1.3 วินาที (600 + แถบเติม 420 ms MobileSmileProgress.tsx:94 + จางออก 320 ms MobilePreloadScreen.tsx:24
 *   คิดจากค่าในโค้ด ยังไม่ได้วัดบนเครื่อง) นานกว่านั้นได้ตามเวลาโหลดฟอนต์และการตรวจการล็อกอินที่เก็บไว้
 *   ถ้าเครื่องตั้งลดการเคลื่อนไหว หน้าโหลดไม่จางออก หายทันทีเมื่อแถบเต็ม (MobilePreloadScreen.tsx:63-65)
 *
 * ข้อความ "กำลังเตรียมพื้นที่ของคุณ" อยู่ 2 ที่: accessibilityLabel ของราก (บรรทัด 77 รากไม่ได้ตั้ง accessible) และ Text ใต้แถบ (บรรทัด 93-95)
 *   ยังไม่ได้ยืนยันบนเครื่องว่า Appium หาเจอ (หน้าแสดงสั้นและจางหาย) ถ้าหาไม่เจอ waitUntilGone จะจบทันที
 *   ผู้เรียกจึงต้องรอหน้าถัดไปด้วยเวลารอเปิดแอป (env.appReadyWaitMs) ต่อเสมอ
 *   ผลว่าหาเจอหรือไม่ดูได้จาก tests/welcome.spec.ts (บันทึกในผลรัน)
 */
import { env } from '../config/env';
import { inEveryLanguage } from '../labels/index';
import { type ElementSpec, isPresent, isShown, waitUntilGone } from './locators';

export class WelcomeScreen {
  /** หน้าโหลด testID เป็นชื่อที่ QA เสนอให้ทีมเพิ่ม (แอปยังไม่มี) จึงหาด้วยข้อความ */
  private readonly preparing: ElementSpec = {
    description: 'หน้าโหลดตอนเปิดแอป',
    testId: 'preload.screen',
    labels: inEveryLanguage((labels) => labels.preload.preparing),
  };

  /**
   * ปุ่มของหน้าต้อนรับเดิมที่ถอดออกแล้วใน c90340b ใช้ตรวจว่าไม่มีปุ่มนี้แล้วเท่านั้น
   * testId นี้แอปจะไม่มีวันเพิ่ม (ปุ่มถูกถอด) จึงหาได้ด้วยข้อความอย่างเดียว ห้ามลบการหาด้วยข้อความใน locators.ts
   * ก่อนลบหรือเปลี่ยนการตรวจที่ใช้ชิ้นนี้และ preparing (README หัวข้อ "วิธีหาชิ้นส่วน")
   */
  private readonly removedEnterButton: ElementSpec = {
    description: 'ปุ่ม "แตะเพื่อเข้าใช้งาน" ของหน้าต้อนรับเดิม',
    testId: 'preload.enter',
    labels: inEveryLanguage((labels) => labels.preload.tapToEnter),
  };

  /** ตอนนี้ผู้ใช้เห็นหน้าโหลดอยู่หรือไม่ (false ด้วยถ้า iOS ไม่ให้หาข้อความนี้เจอ ดูข้อจำกัดในหัวไฟล์) */
  async isShown(): Promise<boolean> {
    return isShown(this.preparing);
  }

  /** ปุ่ม "แตะเพื่อเข้าใช้งาน" เดิมยังอยู่ในโครงสร้างหน้าจอหรือไม่ */
  async enterButtonPresent(): Promise<boolean> {
    return isPresent(this.removedEnterButton);
  }

  /**
   * รอจนหน้าโหลดหายไปเอง (ไม่ต้องแตะ) ด้วยเวลารอเปิดแอป
   * จบทันทีถ้าหาหน้าโหลดไม่เจอ หรือถูกเรียกก่อนหน้าโหลดถูกวาด (Layout คืน null จนฟอนต์และภาษาพร้อม _layout.tsx:110-112)
   * การรอที่กันจริงคือการรอหน้าถัดไปด้วย env.appReadyWaitMs ที่ผู้เรียกต้องทำต่อเสมอ เมธอดนี้ช่วยให้ข้อความตอนหมดเวลาบอกสาเหตุได้ชัดขึ้น
   * ข้อจำกัด: ถ้าภาพจางจบแต่ onEnter ไม่ถูกเรียก (MobilePreloadScreen.tsx:67-68) หน้าโหลดค้างแบบโปร่งใสและบังการแตะได้
   *   แต่ iOS อาจไม่นับว่าแสดงอยู่ กรณีนี้ welcome.spec จับไม่ได้ เทสที่แตะหน้า login จะจับได้แทน
   */
  async waitUntilGone(timeoutMs: number = env.appReadyWaitMs): Promise<void> {
    await waitUntilGone(this.preparing, timeoutMs);
  }
}
