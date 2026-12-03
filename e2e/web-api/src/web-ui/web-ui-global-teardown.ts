import { clearSitSessions } from './sit-sessions';

/**
 * global-teardown ของเทส UI เว็บ: ลบ session ที่เก็บไว้ตอนรันกับ SIT (.auth-sit/) หรือ dev (.auth-dev/ ขั้นที่ 167) มี token ของบัญชี QA ดู sit-sessions.ts
 *   ลบโฟลเดอร์ของระบบที่ตั้งไว้ใน E2E_ENV (ไม่ตั้ง = .auth-sit) ไม่มีโฟลเดอร์ก็ไม่ทำอะไร
 *   ถ้าการรันถูกหยุดกลางทาง (Ctrl+C ครั้งที่ 2) teardown อาจไม่ทำงาน global-setup รอบถัดไปจะลบให้ และสคริปต์ขั้นที่ 152 (SIT) / 168 (dev) ลบซ้ำตอนจบ
 */
export default async function webUiGlobalTeardown(): Promise<void> {
  clearSitSessions();
}
