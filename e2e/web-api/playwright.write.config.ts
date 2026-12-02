import { defineConfig } from '@playwright/test';
import { isSit } from './src/config/target';
import { SIT_FIXTURE_SPEC } from './src/write/write-guard';

/**
 * ค่าตั้งของเทสที่เขียนข้อมูลจริง (tests/write) แยกจาก playwright.config.ts โดยตั้งใจ
 *   - npm test กับ npm run test:api ใช้ playwright.config.ts จึงไม่รันเทสชุดนี้
 *   - รันด้วย E2E_ALLOW_WRITES=yes npm run test:write เท่านั้น (ตัวกันอยู่ใน src/write/write-guard.ts)
 */
export default defineConfig({
  testDir: './tests/write',

  // ตรวจตัวกันก่อน แล้วจึงรัน global-setup เดิมของชุดเทส
  globalSetup: './src/write/write-global-setup.ts',

  // เทสชุดนี้แก้ลีดถาวรตัวเดียวกัน จึงต้องรันทีละข้อตามลำดับในไฟล์
  fullyParallel: false,
  workers: 1,

  forbidOnly: !!process.env.CI,
  retries: 0,

  // E2E_ENV=sit (ขั้นที่ 154): รันได้ไฟล์เดียว คือข้อมูลตั้งต้น FX-001 ถึง FX-003 ที่ Mos อนุญาต (fixture อื่นหยุดใน write.fixture.ts ด้วย)
  ...(isSit() ? { testMatch: SIT_FIXTURE_SPEC } : {}),

  // เก็บรายงานแยกโฟลเดอร์ ไม่ทับรายงานของ npm test
  //   E2E_ENV=sit: ไม่สร้างรายงาน html (เก็บ call log ดิบ ซึ่งอาจมีหัว Authorization ที่มี token) ใช้ list กับ json
  //   json เก็บป้ายของข้อมูลและ id ที่สร้าง (annotation ของแต่ละข้อ) ให้สคริปต์ขั้นงานคัดลอกลงทะเบียนข้อมูลทดสอบ
  reporter: isSit()
    ? [['list'], ['json', { outputFile: 'test-results-write-sit/fixtures.json' }]]
    : [['list'], ['html', { open: 'never', outputFolder: 'playwright-report-write' }]],
  outputDir: 'test-results-write',

  timeout: 30_000,
  expect: { timeout: 5_000 },

  projects: [{ name: 'write', testDir: './tests/write' }],
});
