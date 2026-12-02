import { clearSitSessions } from './sit-sessions';

/**
 * global-teardown ของเทส UI เว็บ: ลบ session ที่เก็บไว้ตอนรันกับ SIT (.auth-sit/ มี token ของบัญชี QA ดู sit-sessions.ts)
 *   ลบทุกครั้งไม่ว่ารันกับระบบไหน ไม่มีโฟลเดอร์ก็ไม่ทำอะไร
 *   ถ้าการรันถูกหยุดกลางทาง (Ctrl+C ครั้งที่ 2) teardown อาจไม่ทำงาน global-setup รอบถัดไปจะลบให้ และสคริปต์ขั้นที่ 152 ลบซ้ำตอนจบ
 */
export default async function webUiGlobalTeardown(): Promise<void> {
  clearSitSessions();
}
