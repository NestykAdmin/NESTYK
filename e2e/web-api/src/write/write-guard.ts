import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { env } from '../config/env';
import { ENV_VARIABLE, isDev, isSit, SIT, SIT_FIXTURES_VARIABLE } from '../config/target';

/**
 * ตัวกันของเทสที่เขียนข้อมูลจริง (tests/write)
 *
 * เทสชุดนี้สร้างและแก้ข้อมูลในฐานข้อมูลที่ API ต่ออยู่ ด้วยบัญชี qa-agent (เทสลีด) และ qa-agent, qa-e2e-tenant, qa-e2e-landlord (เทสวงจรเช่าห้อง)
 * ตรวจก่อนส่งคำขอใด ๆ ไปที่ API (write-global-setup.ts เรียกเป็นอย่างแรก) ถ้าข้อไหนไม่ผ่านให้หยุด
 *   1. ผู้รันตั้ง E2E_ALLOW_WRITES=yes เอง (ตั้งใจรันเทสที่เขียนข้อมูล)
 *   2. ฐานปลายทาง ตรวจต่างกันตามค่า TEAM_DB_WRITES_AGREED
 *      เมื่อเป็น true (ตอนนี้): ผู้รันต้องตั้ง E2E_WRITE_DB เป็น dev, prod หรือ local เพื่อบอกว่าตั้งใจเขียนฐานไหน
 *        และ DATABASE_URL กับ SUPABASE_URL ทุกบรรทัดในไฟล์ .env.api ที่รากของ repo ต้องเป็นของฐานนั้น (assertTeamWriteTarget)
 *        ถ้าเป็น prod วันนี้ตามเวลากรุงเทพต้องไม่เลย PROD_WRITES_UNTIL (วันสุดท้ายที่ทีมให้เขียนข้อมูลเทสบน PROD) ตรวจตอนเริ่มรอบ ไม่ได้ตรวจระหว่างรัน
 *      เมื่อเป็น false: ผู้รันต้องตั้ง E2E_WRITE_TARGET=own-db เพื่อยืนยันว่า API ต่อฐานข้อมูลที่ QA เป็นเจ้าของ ไม่ใช่ของทีม
 *        และ DATABASE_URL ทุกบรรทัดในไฟล์ .env.api ที่รากของ repo ต้องชี้ไปที่เครื่องนี้ (assertEnvFileDatabaseIsLocal)
 *   3. API อยู่ในเครื่องที่รัน (localhost, 127.0.0.1 หรือ [::1])
 *   ข้อยกเว้น E2E_ENV=sit (ขั้นที่ 154): ข้อ 2 กับ 3 ใช้ assertSitFixtureEnvironment แทน ยอมเฉพาะรอบลงข้อมูลตั้งต้นครั้งเดียวที่ Mos อนุญาต
 *   เทสที่อัปโหลดไฟล์ (วงจรเช่าห้อง) ตรวจเพิ่มใน fixture เฉพาะเมื่อ TEAM_DB_WRITES_AGREED = false: SUPABASE_URL ทุกบรรทัดใน .env.api
 *   ต้องชี้เครื่องนี้ด้วย (assertEnvFileStorageIsLocal)
 * ข้อจำกัด: API อ่าน .env.api ที่รากของ repo ครั้งเดียวตอนเปิด (apps/api/src/main.ts บรรทัด 5-21 ที่ qa/e2e a7eb77c) ส่วนตัวกันอ่านไฟล์ตอนรันเทส
 *   ตัวกันจึงมองไม่เห็นค่าที่ API ใช้อยู่จริงในกรณีเหล่านี้: ตั้ง DATABASE_URL ใน Terminal ตอนเปิด API (dotenv ไม่ทับตัวแปรที่ตั้งไว้แล้ว),
 *   แก้ไฟล์แล้วไม่ได้เปิด API ใหม่, เปิด API จากสำเนาอื่นของ repo, หรือ localhost เป็นทางผ่าน (port forward, tunnel) ไปยังฐานข้อมูลของทีม
 *   ข้อ 2 จึงยังต้องพึ่งการยืนยันของผู้รันด้วย ทั้งเมื่อค่าเป็น true และ false
 * ตาข่ายสำรอง (assertWriteSetupDone): fixture ของเทสต้องเห็นรหัสรอบที่ write-global-setup ตั้งหลังยืนยันบัญชี qa-agent
 */

/**
 * ทีมตกลงให้ QA เขียนข้อมูลที่ติดป้าย E2E- ลงฐานข้อมูลของทีมแล้วหรือยัง
 * 30 ต.ค. 2026 ยังไม่ตกลง (ค่า false: รันได้เฉพาะฐานข้อมูลและที่เก็บไฟล์ของ QA เอง)
 * 2 พ.ย. 2026 ทีมตอบคำขอฉบับที่ 8 แล้ว (Aof แจ้ง): QA สร้างข้อมูล E2E- ด้วยบัญชี qa-* ในฐานข้อมูลและ Storage ของ dev ได้
 *   ทีมไม่ลบ ไม่แก้ และไม่จองข้อมูลนี้ และไม่มีข้อจำกัดเรื่องชนิดข้อมูลหรือช่วงเวลา จึงเปลี่ยนเป็น true ใน commit แยกนี้
 *   ข้อที่ยังใช้ทุกครั้ง: E2E_ALLOW_WRITES=yes, API ในเครื่องนี้, worker เดียว และบัญชี qa-* ที่ global-setup ยืนยันบทบาทแล้ว
 *   ถ้าทีมขอให้หยุด ให้เปลี่ยนกลับเป็น false ใน commit แยก ตัวกันข้อ 2 แบบ own-db กับการตรวจ SUPABASE_URL ว่าชี้เครื่องนี้จะกลับมาทำงานเอง
 *   (เมื่อเป็น false ตัวกันไม่อ่าน E2E_WRITE_DB)
 * 18 พ.ย. 2026 ทีมตอบคำถาม Q1 ถึง Q7 เรื่องข้อมูลเทสบนฐาน Supabase ของ project PROD (Aof แจ้ง): QA สร้างข้อมูล E2E- ด้วยบัญชี qa-*
 *   ในฐานข้อมูลและ Storage ของ PROD ได้ด้วย โดยต้องหยุดเขียนภายใน 28 พ.ย. 2026 ทีมจะล้างข้อมูลเทสและบัญชี QA ช่วง 29 ถึง 30 พ.ย. ก่อน demo
 *   ค่านี้ยังเป็น true แต่ข้อตกลงของ 2 ฐานไม่เหมือนกัน ตั้งแต่ commit นี้ตัวกันจึงให้ผู้รันบอกฐานปลายทางด้วย E2E_WRITE_DB
 *   แล้วเทียบกับ .env.api (assertTeamWriteTarget) และปฏิเสธการเขียน PROD หลัง PROD_WRITES_UNTIL
 */
export const TEAM_DB_WRITES_AGREED: boolean = true;

/** ชื่อตัวแปรที่ผู้รันต้องตั้งเป็น yes */
export const WRITE_SWITCH = 'E2E_ALLOW_WRITES';

/** ชื่อตัวแปรที่ผู้รันตั้งเป็น own-db เพื่อยืนยันว่า API ไม่ได้ต่อฐานข้อมูลของทีม (ใช้ระหว่างที่ TEAM_DB_WRITES_AGREED = false) */
export const TARGET_VARIABLE = 'E2E_WRITE_TARGET';

/** ชื่อตัวแปรที่ผู้รันตั้งเพื่อบอกว่าตั้งใจเขียนฐานไหน: dev, prod หรือ local (ใช้เมื่อ TEAM_DB_WRITES_AGREED = true) */
export const TEAM_DB_VARIABLE = 'E2E_WRITE_DB';

/** ฐานปลายทางที่ตัวกันรู้จัก: dev กับ prod คือ project ของทีมบน Supabase ส่วน local คือฐานข้อมูลและที่เก็บไฟล์ในเครื่องที่รัน */
export type WriteDb = 'dev' | 'prod' | 'local';

/**
 * รหัส project ของทีมบน Supabase (เป็นส่วนหนึ่งของที่อยู่ ไม่ใช่ค่าลับ) ที่มา: เอกสารตั้งค่า PROD ของ QA 13 พ.ย. 2026
 * ที่อยู่ฐานข้อมูลของ Supabase มีรหัสนี้ 2 แบบ: ท้ายชื่อผู้ใช้เมื่อต่อผ่าน pooler (postgres.<รหัส> ที่เครื่อง *.pooler.supabase.com) หรือในชื่อเครื่องเมื่อต่อตรง (db.<รหัส>.supabase.co)
 * รหัสของ prod ผ่านการใช้จริงแล้ว: สคริปต์ของ QA ที่อ่านฐานอย่างเดียว (Claude outputs/prod_master_data_check.sh และขั้นที่ 59) ใช้รหัสนี้เป็นด่านก่อนต่อ
 *   และต่อฐาน PROD จากเครื่องของ QA ได้ (18 พ.ย. 2026)
 * รหัสของ dev ยังไม่เคยถูกเทียบกับ .env.api ของ dev ด้วยโค้ดนี้ ถ้ารหัสไม่ตรง ตัวกันจะหยุด (ไม่ใช่ปล่อยผ่าน)
 * ส่วน SUPABASE_URL คือ https://<รหัส>.supabase.co
 */
const TEAM_PROJECT_REFS: Record<'dev' | 'prod', string> = {
  dev: 'smlklxkvkfxkkldlqubm',
  prod: 'htdydxwwroartmnzyjbv',
};

/** วันสุดท้ายที่ทีมให้เขียนข้อมูลเทสบน PROD (เวลากรุงเทพ นับรวมวันนี้) ที่มา: คำตอบข้อ Q3 ของทีม 18 พ.ย. 2026 */
export const PROD_WRITES_UNTIL = '2026-11-28';

/**
 * เวลาแรกที่ห้ามเขียน PROD = 00:00 เวลากรุงเทพของวันถัดจาก PROD_WRITES_UNTIL (กรุงเทพเป็น UTC+7 ตลอดปี ไม่มีเวลาออมแสง)
 * เทียบเป็นเวลา ไม่เทียบข้อความวันที่ ผลจึงไม่ขึ้นกับเขตเวลาของเครื่องหรือข้อมูลภาษาของ Node
 */
const PROD_WRITES_END_MS = Date.parse(`${PROD_WRITES_UNTIL}T00:00:00+07:00`) + 24 * 60 * 60 * 1000;

/** ชื่อตัวแปรที่ write-global-setup ตั้งหลังยืนยันบัญชีแล้ว ค่าคือรหัสรอบ (ผู้รันไม่ต้องตั้งเอง) */
export const RUN_ID_VARIABLE = 'E2E_WRITE_RUN_ID';

/** ที่อยู่ที่ถือว่าเป็นเครื่องที่รัน (URL.hostname ของ IPv6 มีวงเล็บเหลี่ยม) */
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/** ไฟล์ .env.api ที่รากของ repo (ไฟล์นี้อยู่ที่ e2e/web-api/src/write/) */
const ROOT_ENV_API = resolve(__dirname, '../../../../.env.api');

/**
 * ข้อ 2 ส่วนที่โค้ดตรวจได้: ทุกบรรทัด DATABASE_URL ใน .env.api ที่รากของ repo ต้องเป็นที่อยู่ในเครื่องนี้
 * อ่านไฟล์โดยไม่พิมพ์ค่าใด ๆ ออกมา (ข้อความหยุดบอกแค่ว่าผิดข้อไหน) ไม่มีไฟล์ หรือไม่มี DATABASE_URL = หยุด เพราะตรวจไม่ได้
 */
export function assertEnvFileDatabaseIsLocal(path: string = ROOT_ENV_API): void {
  if (!existsSync(path)) {
    throw new Error(`หยุดก่อนเรียก API: ไม่พบ .env.api ที่รากของ repo จึงตรวจไม่ได้ว่า API ต่อฐานข้อมูลไหน (${path})`);
  }
  // อ่านแบบเดียวกับ dotenv (envFileValues) ซึ่งรับทั้ง KEY=value และ KEY: value
  const values = envFileValues(path, 'DATABASE_URL');
  if (values.length === 0) {
    throw new Error('หยุดก่อนเรียก API: .env.api ที่รากของ repo ไม่มี DATABASE_URL จึงตรวจไม่ได้ว่า API ต่อฐานข้อมูลไหน');
  }
  for (const value of values) {
    let host: string;
    let hostInQuery: boolean;
    try {
      const url = new URL(value);
      host = url.hostname.toLowerCase();
      // ตัวต่อ PostgreSQL (pg-connection-string) ให้ ?host= ทับ host ในส่วนต้นของ URL
      hostInQuery = url.searchParams.has('host') || url.searchParams.has('hostaddr');
    } catch {
      throw new Error('หยุดก่อนเรียก API: อ่าน DATABASE_URL ใน .env.api ที่รากของ repo ไม่ได้ (ไม่พิมพ์ค่า)');
    }
    if (hostInQuery) {
      throw new Error('หยุดก่อนเรียก API: DATABASE_URL ใน .env.api ที่รากของ repo มี host ในส่วน ?host= หรือ ?hostaddr= ตัวกันตรวจแบบนี้ไม่ได้ (ไม่พิมพ์ค่า)');
    }
    if (!LOCAL_HOSTS.has(host)) {
      throw new Error(
        'หยุดก่อนเรียก API: DATABASE_URL ใน .env.api ที่รากของ repo ไม่ได้ชี้ไปที่เครื่องนี้ (ไม่พิมพ์ค่า) ' +
          'จึงน่าจะเป็นฐานข้อมูลของทีม ทีมยังไม่ได้ตกลงให้เทสเขียนข้อมูลลงฐานข้อมูลของทีม',
      );
    }
  }
}

/**
 * ส่วนของเทสที่อัปโหลดไฟล์: ระหว่างที่ TEAM_DB_WRITES_AGREED = false ทุกบรรทัด SUPABASE_URL ใน .env.api ที่รากของ repo ต้องชี้เครื่องนี้
 * เหตุผล: API เขียนไฟล์ลงที่เก็บไฟล์ที่ SUPABASE_URL ชี้ (apps/api/src/agent/contracts/contract-document-storage.service.ts
 * storage() บรรทัด 65-74 ที่ develop bc77a8b) ถ้าเปลี่ยนแค่ DATABASE_URL เป็นฐานข้อมูลในเครื่อง ไฟล์ของทุกรอบจะไปอยู่ใน Storage ของทีม
 * ไม่มีไฟล์หรือไม่มี SUPABASE_URL = หยุด เพราะตรวจไม่ได้ ข้อความหยุดไม่พิมพ์ค่า ข้อจำกัดเดียวกับ DATABASE_URL (ค่าที่ตั้งใน Terminal ตอนเปิด API ตัวกันไม่เห็น)
 */
export function assertEnvFileStorageIsLocal(path: string = ROOT_ENV_API): void {
  if (TEAM_DB_WRITES_AGREED) return;
  if (!existsSync(path)) {
    throw new Error(`หยุดก่อนเรียก API: ไม่พบ .env.api ที่รากของ repo จึงตรวจไม่ได้ว่า API เขียนไฟล์ลงที่เก็บไฟล์ไหน (${path})`);
  }
  const values = envFileValues(path, 'SUPABASE_URL');
  if (values.length === 0) {
    throw new Error('หยุดก่อนเรียก API: .env.api ที่รากของ repo ไม่มี SUPABASE_URL จึงตรวจไม่ได้ว่า API เขียนไฟล์ลงที่เก็บไฟล์ไหน');
  }
  for (const value of values) {
    let host: string;
    try {
      host = new URL(value).hostname.toLowerCase();
    } catch {
      throw new Error('หยุดก่อนเรียก API: อ่าน SUPABASE_URL ใน .env.api ที่รากของ repo ไม่ได้ (ไม่พิมพ์ค่า)');
    }
    if (!LOCAL_HOSTS.has(host)) {
      throw new Error(
        'หยุดก่อนเรียก API: SUPABASE_URL ใน .env.api ที่รากของ repo ไม่ได้ชี้ไปที่เครื่องนี้ (ไม่พิมพ์ค่า) ' +
          'เทสวงจรเช่าห้องจะอัปโหลดไฟล์ลงที่เก็บไฟล์ของทีม ซึ่งทีมยังไม่ได้ตกลง',
      );
    }
  }
}

/**
 * รูปแบบ 1 บรรทัดของไฟล์ .env แบบเดียวกับที่ dotenv ใช้ (คัดมาจาก node_modules/dotenv/lib/main.js บรรทัด 9 ของรุ่น 16.4.7 ซึ่ง API ใช้โหลด .env.api)
 * ใช้รูปแบบเดียวกันเพื่อให้ตัวกันเห็นทุกบรรทัดที่ dotenv เห็น รวมบรรทัดที่คั่นด้วย \r เดี่ยวหรืออักขระขึ้นบรรทัดแบบอื่น ค่าในเครื่องหมายคำพูด 3 แบบ
 *   และคอมเมนต์ท้ายบรรทัด ถ้าแบ่งบรรทัดต่างจาก dotenv ตัวกันอาจมองไม่เห็นบรรทัดที่ API ใช้จริง
 */
const DOTENV_LINE = /(?:^|^)\s*(?:export\s+)?([\w.-]+)(?:\s*=\s*?|:\s+?)(\s*'(?:\\'|[^'])*'|\s*"(?:\\"|[^"])*"|\s*`(?:\\`|[^`])*`|[^#\r\n]+)?\s*(?:#.*)?(?:$|$)/gm;

/**
 * ค่าของตัวแปร 1 ชื่อจากทุกบรรทัดใน .env.api อ่านด้วยขั้นตอนเดียวกับ dotenv (lib/main.js บรรทัด 12-46 ของรุ่น 16.4.7) ไม่พิมพ์ค่า
 * ต่างจาก dotenv จุดเดียว: dotenv ใช้ค่าของบรรทัดสุดท้ายเมื่อชื่อซ้ำ ส่วนฟังก์ชันนี้คืนทุกค่า เพื่อให้ผู้เรียกบังคับว่าทุกบรรทัดต้องผ่าน
 * ส่งออกเพื่อให้ทดสอบเทียบกับ dotenv ตัวจริงได้ (ค่าสุดท้ายที่คืนต้องเท่ากับที่ dotenv.parse ให้)
 */
export function envFileValues(path: string, name: 'DATABASE_URL' | 'SUPABASE_URL'): string[] {
  const text = readFileSync(path, 'utf8').replace(/\r\n?/gm, '\n');
  const values: string[] = [];
  for (const match of text.matchAll(DOTENV_LINE)) {
    if (match[1] !== name) continue;
    let value = (match[2] ?? '').trim();
    const firstCharacter = value[0];
    value = value.replace(/^(['"`])([\s\S]*)\1$/gm, '$2');
    if (firstCharacter === '"') value = value.replace(/\\n/g, '\n').replace(/\\r/g, '\r');
    values.push(value);
  }
  return values;
}

/** ส่วน query ของ DATABASE_URL ที่ตัวต่อ PostgreSQL ใช้ทับค่าในส่วนต้นของที่อยู่ (pg-connection-string index.js บรรทัด 40-56 ของรุ่น 2.14.0) */
const OVERRIDING_QUERY_KEYS = ['host', 'hostaddr', 'user', 'options'];

/** ชื่อเครื่องของ pooler ของ Supabase ลงท้ายแบบนี้ (เช่น aws-0-<ภูมิภาค>.pooler.supabase.com) */
const POOLER_HOST_SUFFIX = '.pooler.supabase.com';

/** ที่อยู่ปกติไม่มีช่องว่าง ขึ้นบรรทัด หรืออักขระควบคุม (new URL ตัดขึ้นบรรทัดกับแท็บทิ้งโดยไม่แจ้ง ค่าที่มีอักขระพวกนี้จึงถือว่าอ่านไม่ได้) */
const ODD_CHARACTERS = /[\u0000-\u0020\u007f\u2028\u2029]/;

/** ฐานที่ DATABASE_URL 1 ค่าชี้ไป หรือ null เมื่อไม่ใช่ฐานที่ตัวกันรู้จัก (โยน error เมื่ออ่านค่าไม่ได้ ไม่พิมพ์ค่า) */
function writeDbOfDatabaseUrl(value: string): WriteDb | null {
  let host: string;
  let user: string;
  let decoded: string;
  let overridingKey: string | undefined;
  try {
    if (ODD_CHARACTERS.test(value)) throw new Error('odd characters');
    const url = new URL(value);
    host = url.hostname.toLowerCase();
    user = decodeURIComponent(url.username);
    decoded = decodeURIComponent(value).toLowerCase();
    overridingKey = OVERRIDING_QUERY_KEYS.find((key) => url.searchParams.has(key));
  } catch {
    throw new Error('หยุดก่อนเรียก API: อ่าน DATABASE_URL ใน .env.api ที่รากของ repo ไม่ได้ (ไม่พิมพ์ค่า)');
  }
  if (overridingKey) {
    throw new Error(
      `หยุดก่อนเรียก API: DATABASE_URL ใน .env.api ที่รากของ repo มี ?${overridingKey}= ซึ่งทับค่าในส่วนต้นของที่อยู่ ตัวกันตรวจแบบนี้ไม่ได้ (ไม่พิมพ์ค่า)`,
    );
  }
  // ต่อผ่าน pooler: รหัส project อยู่ท้ายชื่อผู้ใช้ และเครื่องปลายทางต้องเป็น pooler ของ Supabase / ต่อตรง: รหัสอยู่ในชื่อเครื่อง
  const byUser = (['dev', 'prod'] as const).filter((db) => user.endsWith(`.${TEAM_PROJECT_REFS[db]}`));
  const byHost = (['dev', 'prod'] as const).filter((db) => host === `db.${TEAM_PROJECT_REFS[db]}.supabase.co`);
  if (LOCAL_HOSTS.has(host)) {
    // ที่อยู่ในเครื่องที่ใช้ชื่อผู้ใช้แบบ pooler ของทีม น่าจะเป็นทางผ่านไปยังฐานของทีม จึงไม่นับเป็นฐานในเครื่อง
    return byUser.length === 0 ? 'local' : null;
  }
  const teamDbs = [...new Set([...byUser, ...byHost])];
  if (teamDbs.length !== 1) return null;
  if (byHost.length === 0 && !host.endsWith(POOLER_HOST_SUFFIX)) return null;
  // ต้องไม่มีรหัสของอีก project อยู่ในที่อยู่เดียวกัน (เทียบหลังถอดรหัส % และแปลงเป็นตัวพิมพ์เล็ก)
  const other = teamDbs[0] === 'dev' ? 'prod' : 'dev';
  return decoded.includes(TEAM_PROJECT_REFS[other]) ? null : teamDbs[0];
}

/** ฐานที่ SUPABASE_URL 1 ค่าชี้ไป (ที่เก็บไฟล์และบัญชีล็อกอิน) หรือ null เมื่อไม่ใช่ฐานที่ตัวกันรู้จัก */
function writeDbOfSupabaseUrl(value: string): WriteDb | null {
  let host: string;
  try {
    if (ODD_CHARACTERS.test(value)) throw new Error('odd characters');
    host = new URL(value).hostname.toLowerCase();
  } catch {
    throw new Error('หยุดก่อนเรียก API: อ่าน SUPABASE_URL ใน .env.api ที่รากของ repo ไม่ได้ (ไม่พิมพ์ค่า)');
  }
  if (LOCAL_HOSTS.has(host)) return 'local';
  for (const db of ['dev', 'prod'] as const) {
    if (host === `${TEAM_PROJECT_REFS[db]}.supabase.co`) return db;
  }
  return null;
}

/**
 * ฐานที่ .env.api ที่รากของ repo ชี้ไป: ทุกบรรทัด DATABASE_URL (ฐานข้อมูล) กับ SUPABASE_URL (ที่เก็บไฟล์) ต้องเป็นของฐานเดียวกัน
 * หยุดเมื่อ ไม่มีไฟล์ ไม่มีบรรทัดใดบรรทัดหนึ่ง มีค่าที่ไม่ใช่ฐานที่รู้จัก หรือ 2 ตัวแปรชี้คนละฐาน ข้อความหยุดไม่พิมพ์ค่า
 * ข้อจำกัดเดียวกับหัวไฟล์: ตัวกันอ่านไฟล์ตอนรันเทส ไม่เห็นค่าที่ API ใช้อยู่จริง
 */
export function writeDbOfEnvFile(path: string = ROOT_ENV_API): WriteDb {
  if (!existsSync(path)) {
    throw new Error(`หยุดก่อนเรียก API: ไม่พบ .env.api ที่รากของ repo จึงตรวจไม่ได้ว่า API ต่อฐานข้อมูลไหน (${path})`);
  }
  const databases = envFileValues(path, 'DATABASE_URL');
  const storages = envFileValues(path, 'SUPABASE_URL');
  if (databases.length === 0 || storages.length === 0) {
    throw new Error('หยุดก่อนเรียก API: .env.api ที่รากของ repo ไม่มี DATABASE_URL หรือ SUPABASE_URL จึงตรวจไม่ได้ว่า API ต่อฐานไหน');
  }
  const found = new Set<WriteDb | null>([...databases.map(writeDbOfDatabaseUrl), ...storages.map(writeDbOfSupabaseUrl)]);
  if (found.has(null)) {
    throw new Error(
      'หยุดก่อนเรียก API: DATABASE_URL หรือ SUPABASE_URL ใน .env.api ที่รากของ repo ไม่ใช่ฐาน dev, prod หรือฐานในเครื่องที่ตัวกันรู้จัก (ไม่พิมพ์ค่า)',
    );
  }
  if (found.size !== 1) {
    throw new Error(
      'หยุดก่อนเรียก API: DATABASE_URL กับ SUPABASE_URL ใน .env.api ที่รากของ repo ชี้คนละฐาน (ไม่พิมพ์ค่า) ' +
        'ข้อมูลกับไฟล์ของเทสจะไปอยู่คนละที่',
    );
  }
  return [...found][0] as WriteDb;
}

/**
 * ข้อ 2 เมื่อ TEAM_DB_WRITES_AGREED = true: ผู้รันบอกฐานปลายทางด้วย E2E_WRITE_DB และ .env.api ต้องชี้ฐานเดียวกัน
 * เหตุผล: ข้อตกลงกับทีมของฐาน dev (2 พ.ย. 2026) กับฐาน PROD (18 พ.ย. 2026 ถึง 28 พ.ย. 2026) ไม่เหมือนกัน และ API ในเครื่องสลับฐานได้
 *   ด้วยการแก้ .env.api อย่างเดียว ถ้าไม่เทียบ เทสจะเขียนฐานที่ผู้รันไม่ได้ตั้งใจ
 * คืนฐานปลายทางที่ผ่านการตรวจ
 */
export function assertTeamWriteTarget(now: Date = new Date(), path: string = ROOT_ENV_API): WriteDb {
  const declared = process.env[TEAM_DB_VARIABLE];
  if (declared !== 'dev' && declared !== 'prod' && declared !== 'local') {
    throw new Error(
      `หยุดก่อนเรียก API: ${TEAM_DB_VARIABLE} ต้องเป็น dev, prod หรือ local (ตัวพิมพ์เล็ก ไม่มีช่องว่าง) แต่ยังไม่ได้ตั้ง หรือตั้งเป็นค่าอื่น\n` +
        'ตั้งเป็นฐานที่ตั้งใจเขียน: dev หรือ prod คือฐานของทีมบน Supabase ส่วน local คือฐานข้อมูลในเครื่องนี้ ตัวกันจะเทียบกับ .env.api ที่รากของ repo',
    );
  }
  const actual = writeDbOfEnvFile(path);
  if (actual !== declared) {
    throw new Error(
      `หยุดก่อนเรียก API: ตั้ง ${TEAM_DB_VARIABLE}=${declared} แต่ .env.api ที่รากของ repo ชี้ฐาน ${actual}\n` +
        'ถ้าตั้งใจเขียนฐานที่ .env.api ชี้ ให้แก้ค่าของตัวแปร ถ้าไม่ใช่ ให้แก้ .env.api แล้วเปิด API ใหม่ก่อนรัน',
    );
  }
  // ตรวจตอนเริ่มรอบ (global-setup) และตอน worker เริ่ม (fixture) ไม่ได้ตรวจระหว่างที่เทสแต่ละข้อรัน
  if (declared === 'prod' && !(now.getTime() < PROD_WRITES_END_MS)) {
    throw new Error(
      `หยุดก่อนเรียก API: เลยวันสุดท้ายที่ทีมให้เขียนข้อมูลเทสบน PROD แล้ว (${PROD_WRITES_UNTIL} เวลากรุงเทพ)\n` +
        'ทีมล้างข้อมูลเทสก่อน demo ถ้าทีมตกลงช่วงใหม่ ให้แก้ PROD_WRITES_UNTIL ใน src/write/write-guard.ts ใน commit แยก',
    );
  }
  return declared;
}

/** ค่าของ E2E_WRITE_DB ในรอบลงข้อมูลตั้งต้นบน SIT (ไม่ใช่ WriteDb เพราะไม่ได้เทียบกับ .env.api: ไม่มี API ในเครื่องที่ต่อ SIT) */
export const SIT_WRITE_DB = 'sit';

/** ไฟล์เทสไฟล์เดียวที่รันได้บน SIT (playwright.write.config.ts ใช้ตัวเดียวกัน) */
export const SIT_FIXTURE_SPEC = /[\\/]prod-fixtures\.write\.spec\.ts$/;

/**
 * ตัวกันของรอบลงข้อมูลตั้งต้นบน SIT (E2E_ENV=sit, ขั้นที่ 154) ใช้แทนข้อ 2 กับ 3 ของหัวไฟล์
 *   1. ตั้งครบ: E2E_ALLOW_WRITES=yes, E2E_WRITE_DB=sit, E2E_SIT_FIXTURES=yes, E2E_ALLOW_FIXTURE_WRITES=yes
 *   2. API คือ API ของ SIT (ค่าตายตัวใน src/config/target.ts) ไม่ใช่ API ในเครื่อง
 *   3. .env.api ที่รากของ repo (ถ้ามี) ต้องไม่มีรหัส project ของ Supabase SIT เลย
 *      เหตุผล: Mos ห้ามรัน API บนเครื่องต่อฐาน SIT (งานตั้งเวลาจะทำงานซ้ำกับ server) ตรวจทั้งไฟล์ ไม่พิมพ์ค่า
 *   ข้ออื่นที่ทำที่อื่น: เฉพาะไฟล์ prod-fixtures (testMatch ใน playwright.write.config.ts และ fixture อื่นหยุดใน write.fixture.ts),
 *   worker เดียว (write-global-setup.ts), ไม่เริ่มช่วง 23:50 ถึง 00:10 (write-global-setup.ts และในไฟล์เทส),
 *   รันครั้งเดียว (สคริปต์ขั้นที่ 154 สร้างไฟล์บอกว่าเริ่มแล้วก่อนรัน และ FX-003 หยุดก่อนเขียนถ้า qa-tenant หรือ qa-landlord มีสัญญาอยู่แล้ว)
 */
export function assertSitFixtureEnvironment(path: string = ROOT_ENV_API): void {
  const required: Array<[string, string]> = [
    [WRITE_SWITCH, 'yes'],
    [TEAM_DB_VARIABLE, SIT_WRITE_DB],
    [SIT_FIXTURES_VARIABLE, 'yes'],
    ['E2E_ALLOW_FIXTURE_WRITES', 'yes'],
  ];
  const missing = required.filter(([name, value]) => process.env[name] !== value).map(([name, value]) => `${name}=${value}`);
  if (missing.length > 0) {
    throw new Error(
      `หยุดก่อนเรียก API: ตั้ง ${ENV_VARIABLE}=sit กับชุดเขียนข้อมูล ซึ่งยอมเฉพาะรอบลงข้อมูลตั้งต้น FX-001 ถึง FX-003 แต่ยังไม่ได้ตั้ง ${missing.join(', ')}\n` +
        'รอบนี้ต้องรันผ่านสคริปต์ขั้นที่ 154 เท่านั้น (Mos ให้รันครั้งเดียว)',
    );
  }
  // ด่านเผื่อ: env.ts ใช้ที่อยู่ตายตัวของ SIT อยู่แล้วเมื่อ E2E_ENV=sit ข้อนี้จับกรณีที่ใครแก้ env.ts ในอนาคต
  if (env.apiBaseUrl !== SIT.apiBaseUrl) {
    throw new Error(`หยุดก่อนเรียก API: รอบลงข้อมูลตั้งต้นบน SIT ต้องยิง ${SIT.apiBaseUrl} แต่ที่อยู่ของ API คือ ${env.apiBaseUrl}`);
  }
  const sitRef = new URL(SIT.supabaseUrl).hostname.split('.')[0].toLowerCase();
  if (existsSync(path) && readFileSync(path, 'utf8').toLowerCase().includes(sitRef)) {
    throw new Error(
      'หยุดก่อนเรียก API: .env.api ที่รากของ repo มีรหัส project ของ Supabase SIT (ไม่พิมพ์ค่า)\n' +
        'Mos ห้ามรัน API บนเครื่องต่อฐาน SIT ให้เปลี่ยน .env.api กลับเป็นฐานในเครื่อง แล้วปิด API ที่เปิดค้างไว้ก่อนรัน',
    );
  }
}

/** ข้อ 1 ถึง 3: เรียกก่อนส่งคำขอแรกไปที่ API (รวมคำขอของ global-setup) E2E_ENV=sit ใช้ assertSitFixtureEnvironment แทน */
export function assertWriteEnvironment(): void {
  // E2E_ENV=dev (ขั้นที่ 167): ช่วงแรกบน dev อ่านอย่างเดียว ยังไม่มีรอบเขียนที่อนุมัติ (Mos อนุญาตเขียน E2E- บน dev แล้ว แต่ต้องมีแผนแยกก่อน)
  if (isDev()) {
    throw new Error(`หยุดก่อนเรียก API: ชุดเขียนข้อมูลยังไม่รองรับ ${ENV_VARIABLE}=dev (ช่วงแรกบน dev อ่านอย่างเดียว ขั้นที่ 167)`);
  }
  if (isSit()) {
    assertSitFixtureEnvironment();
    return;
  }
  if (process.env[WRITE_SWITCH] !== 'yes') {
    throw new Error(
      `หยุดก่อนเรียก API: ยังไม่ได้ตั้ง ${WRITE_SWITCH}=yes\n` +
        'เทสชุด tests/write สร้างและแก้ข้อมูลจริงในฐานข้อมูลที่ API ต่ออยู่ ให้ตั้งตัวแปรนี้เองเมื่อตั้งใจรันเท่านั้น (ดู README หัวข้อเทสที่เขียนข้อมูล)',
    );
  }
  if (!TEAM_DB_WRITES_AGREED && process.env[TARGET_VARIABLE] !== 'own-db') {
    throw new Error(
      `หยุดก่อนเรียก API: ทีมยังไม่ได้ตกลงให้เทสเขียนข้อมูลลงฐานข้อมูลของทีม จึงต้องตั้ง ${TARGET_VARIABLE}=own-db\n` +
        'ตั้งได้เฉพาะเมื่อ API ต่อฐานข้อมูลที่ QA เป็นเจ้าของ (DATABASE_URL ใน .env.api ไม่ใช่ฐานข้อมูลของทีม) ถ้าไม่แน่ใจ ห้ามตั้ง',
    );
  }
  if (!TEAM_DB_WRITES_AGREED) assertEnvFileDatabaseIsLocal();
  if (TEAM_DB_WRITES_AGREED) assertTeamWriteTarget();
  let host: string;
  try {
    host = new URL(env.apiBaseUrl).hostname.toLowerCase();
  } catch {
    throw new Error(`หยุดก่อนเรียก API: อ่านที่อยู่ของ API ไม่ได้ (${env.apiBaseUrl})`);
  }
  if (!LOCAL_HOSTS.has(host)) {
    throw new Error(
      `หยุดก่อนเรียก API: เทสที่เขียนข้อมูลรันได้เฉพาะกับ API ในเครื่องที่รัน แต่ที่อยู่ของ API คือ ${env.apiBaseUrl}\n` +
        'ใช้ได้เฉพาะ localhost, 127.0.0.1 หรือ [::1]',
    );
  }
}

/** ตาข่ายสำรอง: เรียกใน fixture ก่อนสร้างผู้เรียกที่เขียนข้อมูล คืนรหัสรอบ */
export function assertWriteSetupDone(): string {
  assertWriteEnvironment();
  const runId = process.env[RUN_ID_VARIABLE];
  if (!runId) {
    throw new Error(
      'หยุดก่อนเรียก API: ไม่มีรหัสรอบจาก src/write/write-global-setup.ts (ยังไม่ได้ยืนยันบัญชี qa-agent)\n' +
        'เทสชุดนี้ต้องรันด้วย npm run test:write ซึ่งใช้ playwright.write.config.ts',
    );
  }
  return runId;
}

/** รหัสรอบ = วันเวลาที่เริ่มรันตามเวลาของเครื่อง เช่น 20261030-111502 ใช้ใส่ในข้อความที่เทสเขียน เพื่อรู้ว่ามาจากรอบไหน */
export function makeRunId(now: Date = new Date()): string {
  const two = (value: number) => String(value).padStart(2, '0');
  return (
    `${now.getFullYear()}${two(now.getMonth() + 1)}${two(now.getDate())}-` +
    `${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}`
  );
}
