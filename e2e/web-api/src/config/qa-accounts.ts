/**
 * บัญชี QA แยกบทบาทของทีม (qa-<role>@nestyk.test) ที่เทสใช้เมื่อต้องล็อกอิน
 *   - qa-agent เป็นผู้เรียกหลัก (fixture agent ใน src/fixtures/api.fixture.ts) เทสของกลุ่ม agent/* อ่านลีดและห้องของบัญชีนี้
 *   - qa-tenant และ qa-landlord ใช้กับเส้นทางที่รับเฉพาะบทบาทนั้น (bills/mine/*, bills/received/*, contracts/mine*)
 *     แบบอ่านอย่างเดียว หรือส่งคำขอที่ระบบปฏิเสธก่อนเขียน
 *   - qa-e2e-tenant และ qa-e2e-landlord (ดู qaE2eTenant, qaE2eLandlord ด้านล่าง) เป็นคู่สัญญาของเทสวงจรเช่าห้องเท่านั้น
 *   - ทั้ง 5 บัญชีตามบทบาทใช้กับเทสสิทธิ์ตามบทบาท (401/403) ใน roles.spec.ts
 *
 * ที่มา: supabase/migrations/20261019100000_link_qa_accounts.sql บรรทัด 23-27 (ในไฟล์ migration) ที่ develop a09e6d2
 *   migration นี้ไม่สร้างบัญชีล็อกอิน ทีมสร้างบัญชีไว้ใน Supabase Authentication เอง แล้ว migration ผูกบัญชีกับตาราง users
 *   และ user_roles ด้วยอีเมล บัญชีจึงมีในฐานข้อมูลเฉพาะเมื่อทีมสร้างล็อกอินไว้ก่อนขึ้น migration
 *
 * ชุดเทสล็อกอินด้วยบัตรผ่านแบบนักพัฒนา dev|<uuid>|<email> (ต้องเป็น API ที่ตั้ง ALLOW_DEV_AUTH=true)
 *   API หาผู้ใช้จาก uuid อย่างเดียว (คอลัมน์ users.supabase_user_id: auth.guard.ts canActivate และ findBySupabaseUserId)
 *   uuid ของบัญชีเหล่านี้ทีมไม่ได้กำหนดไว้ (Supabase สร้างให้ตอนสร้างล็อกอิน) และไม่อยู่ใน repo
 *   จึงต้องตั้งเป็นตัวแปรแวดล้อมตอนรัน เช่น E2E_QA_LANDLORD_UUID=<UID จากหน้า Supabase > Authentication > Users>
 *   E2E_QA_AGENT_UUID ต้องตั้งทุกครั้ง: ถ้าไม่ได้ตั้ง global-setup หยุดทั้งชุด (เทสเกือบทุกข้อใช้ qa-agent)
 *   บัญชีอื่นที่ไม่ได้ตั้งตัวแปร: เทสที่ต้องใช้บัญชีนั้นจะข้าม พร้อมเหตุผล
 *
 * ไม่ต้องใช้รหัสผ่าน และห้ามเขียน uuid จริงลงไฟล์ที่ commit (ใครรู้ uuid ก็ล็อกอินเป็นบัญชีนั้นได้กับ API ที่เปิดโหมดนักพัฒนา)
 *
 * ยกเว้น E2E_ENV=sit (เพิ่ม 2 ธ.ค. 2026) และ dev (ขั้นที่ 167): SIT และ dev ไม่รับบัตรผ่านแบบนักพัฒนา ชุดเทสล็อกอินด้วยรหัสผ่านแทน (qaAuthorization, src/support/sit-auth.ts)
 *   และ uuid มาจากผลล็อกอินใน global-setup ไม่ได้ตั้งเอง
 */

import { isDeployed } from './target';
import { sitAuthorization } from '../support/sit-auth';

export type QaRole = 'guest' | 'tenant' | 'landlord' | 'agent' | 'admin';

export interface QaAccount {
  role: QaRole;
  /** ชื่อตัวแปรแวดล้อมที่เก็บ uuid ของบัญชีนี้ */
  uuidVariable: string;
  /** uuid ที่ตั้งไว้ (null = ไม่ได้ตั้ง) */
  uuid: string | null;
  /** อีเมลตาม migration (ตัวพิมพ์เล็กทั้งหมด migration เทียบด้วย lower(email)) */
  email: string;
  /** บทบาทที่ migration ให้บัญชีนี้ทั้งหมด (ทุกบัญชีมี guest) */
  roles: readonly string[];
}

/** ทุกบทบาทของบัญชี QA เรียงตามลำดับใน migration */
export const QA_ROLES: readonly QaRole[] = ['guest', 'tenant', 'landlord', 'agent', 'admin'];

/** บทบาทของแต่ละบัญชี ตามคอลัมน์ roles ใน migration (บรรทัด 23-27) */
const ROLES_OF: Record<QaRole, readonly string[]> = {
  guest: ['guest'],
  tenant: ['guest', 'tenant'],
  landlord: ['guest', 'landlord'],
  agent: ['guest', 'agent'],
  admin: ['guest', 'admin'],
};

/** รูปแบบ uuid (คอลัมน์ users.supabase_user_id เป็นชนิด uuid: entities/user.entity.ts) */
const UUID_FORMAT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function readAccount(role: QaRole): QaAccount {
  const uuidVariable = `E2E_QA_${role.toUpperCase()}_UUID`;
  const uuid = process.env[uuidVariable]?.trim() || null;
  return {
    role,
    uuidVariable,
    uuid,
    // โดเมนเริ่มต้นของสคริปต์ทีม (apps/api/scripts/db-test-users.cjs TEST_USER_EMAIL_DOMAIN) และของ migration คือ nestyk.test
    email: `qa-${role}@${process.env.E2E_QA_EMAIL_DOMAIN?.trim().toLowerCase() || 'nestyk.test'}`,
    roles: ROLES_OF[role],
  };
}

/** บัญชี QA ทั้ง 5 บัญชี อ่านตัวแปรแวดล้อมครั้งเดียวตอนโหลดไฟล์ */
export const qaAccounts: Record<QaRole, QaAccount> = Object.fromEntries(
  QA_ROLES.map((role) => [role, readAccount(role)]),
) as Record<QaRole, QaAccount>;

/**
 * นายหน้าคนที่ 2 (qa-agent2) สำหรับเทสว่านายหน้าคนหนึ่งเห็นหรือแก้ข้อมูลของนายหน้าอีกคนไม่ได้
 *   ทีมสร้างให้ตามคำขอฉบับที่ 8 (2 พ.ย. 2026) บทบาท guest + agent เหมือน qa-agent
 *   ไม่อยู่ใน QA_ROLES เพราะเทสสิทธิ์ตามบทบาท (roles.spec.ts) วนตามบทบาท ไม่ใช่ตามบัญชี
 *   ตั้ง uuid ด้วย E2E_QA_AGENT2_UUID ถ้าไม่ได้ตั้ง เทสข้ามนายหน้าจะข้ามพร้อมเหตุผล
 */
export const qaAgent2: QaAccount = {
  role: 'agent',
  uuidVariable: 'E2E_QA_AGENT2_UUID',
  uuid: process.env.E2E_QA_AGENT2_UUID?.trim() || null,
  email: `qa-agent2@${process.env.E2E_QA_EMAIL_DOMAIN?.trim().toLowerCase() || 'nestyk.test'}`,
  roles: ROLES_OF.agent,
};

/**
 * คู่สัญญาของเทสวงจรเช่าห้อง (tests/write/rental-lifecycle.write.spec.ts): ผู้เช่า qa-e2e-tenant และเจ้าของห้อง qa-e2e-landlord
 *   ทีมสร้างให้ตามคำขอฉบับที่ 10 (ส่ง 3 พ.ย. 2026) บทบาท guest + tenant และ guest + landlord
 *   ทำไมแยกจาก qa-tenant/qa-landlord: ทีมใช้ 2 บัญชีเดิมทดสอบในแอปด้วย รอบแรกบน dev (2 พ.ย. 2026) จึงได้ 409 TENANT_EMAIL_IN_USE
 *     เพราะ qa-tenant ผูกกับผู้เช่าคนอื่นอยู่แล้ว และเทสนับสัญญาในบัญชี ถ้ามีคนใช้บัญชีระหว่างรัน ผลจะเพี้ยน
 *   ทีมรับว่าจะไม่ใช้ 2 บัญชีนี้ทดสอบเอง ตั้ง uuid ด้วย E2E_QA_E2E_TENANT_UUID และ E2E_QA_E2E_LANDLORD_UUID ถ้าไม่ได้ตั้ง เทสวงจรเช่าข้าม
 *   ไม่อยู่ใน QA_ROLES ด้วยเหตุผลเดียวกับ qaAgent2
 */
export const qaE2eTenant: QaAccount = {
  role: 'tenant',
  uuidVariable: 'E2E_QA_E2E_TENANT_UUID',
  uuid: process.env.E2E_QA_E2E_TENANT_UUID?.trim() || null,
  email: `qa-e2e-tenant@${process.env.E2E_QA_EMAIL_DOMAIN?.trim().toLowerCase() || 'nestyk.test'}`,
  roles: ROLES_OF.tenant,
};

export const qaE2eLandlord: QaAccount = {
  role: 'landlord',
  uuidVariable: 'E2E_QA_E2E_LANDLORD_UUID',
  uuid: process.env.E2E_QA_E2E_LANDLORD_UUID?.trim() || null,
  email: `qa-e2e-landlord@${process.env.E2E_QA_EMAIL_DOMAIN?.trim().toLowerCase() || 'nestyk.test'}`,
  roles: ROLES_OF.landlord,
};

/** บัญชีที่ทีมสร้างให้ตามคำขอ (ไม่ได้มาจาก migration): นายหน้าคนที่ 2 และคู่สัญญาของเทสวงจรเช่าห้อง */
export const requestedQaAccounts: readonly QaAccount[] = [qaAgent2, qaE2eTenant, qaE2eLandlord];

/** บัญชี QA ทุกบัญชีที่ global-setup ตรวจ: 5 บัญชีตามบทบาท และบัญชีที่ทีมสร้างตามคำขอ */
export function allQaAccounts(): QaAccount[] {
  return [...QA_ROLES.map((role) => qaAccounts[role]), ...requestedQaAccounts];
}

/**
 * ตรวจรูปแบบ uuid ที่ตั้งไว้ คืนรายการชื่อตัวแปรที่รูปแบบผิด
 * ตรวจก่อนส่งให้ API เพราะ dev token ที่ uuid ผิดรูปแบบทำให้ API ตอบ 500 (บั๊กที่รู้แล้ว ดู auth.spec.ts) ไม่ใช่ 401
 * ไม่คืนค่าที่ตั้งไว้ เพื่อไม่ให้ uuid ไปอยู่ในผลรัน
 */
export function malformedQaUuidVariables(): string[] {
  return allQaAccounts()
    .filter((account) => account.uuid !== null && !UUID_FORMAT.test(account.uuid))
    .map((account) => account.uuidVariable);
}

/**
 * เจ้าของห้องที่ลงประกาศเอง (บทบาท self_owner) 2 บัญชี สำหรับเทสห้อง self-owner (tests/write/self-owner-rooms.write.spec.ts)
 *   qa-self-owner สร้างด้วยสคริปต์ของทีม apps/api/scripts/db-test-users.cjs ; qa-self-owner2 (เจ้าของคนที่ 2 ของเคสเจ้าของ A กับ B)
 *   QA สร้างเองในฐานในเครื่อง 30 พ.ย. 2026 (handoff ขั้น 76-77) ทั้ง 2 บัญชีมีเฉพาะฐานในเครื่อง ตาราง self_owner_* ยังไม่มีบนฐานของทีม
 *   จึงไม่อยู่ใน QA_ROLES หรือ requestedQaAccounts (global-setup ของชุดอื่นไม่ตรวจ) ตั้ง uuid ด้วย E2E_QA_SELF_OWNER_UUID และ E2E_QA_SELF_OWNER2_UUID
 */
export type SelfOwnerAccount = Omit<QaAccount, 'role'> & { role: 'self_owner' };

function selfOwnerAccount(local: string, uuidVariable: string): SelfOwnerAccount {
  return {
    role: 'self_owner',
    uuidVariable,
    uuid: process.env[uuidVariable]?.trim() || null,
    email: `${local}@${process.env.E2E_QA_EMAIL_DOMAIN?.trim().toLowerCase() || 'nestyk.test'}`,
    roles: ['guest', 'self_owner'],
  };
}

export const qaSelfOwner: SelfOwnerAccount = selfOwnerAccount('qa-self-owner', 'E2E_QA_SELF_OWNER_UUID');
export const qaSelfOwner2: SelfOwnerAccount = selfOwnerAccount('qa-self-owner2', 'E2E_QA_SELF_OWNER2_UUID');

/** ชื่อตัวแปร uuid ของเจ้าของห้องที่รูปแบบผิด (แยกจาก malformedQaUuidVariables เพราะไม่อยู่ใน allQaAccounts) */
export function malformedSelfOwnerUuidVariables(): string[] {
  return [qaSelfOwner, qaSelfOwner2]
    .filter((account) => account.uuid !== null && !UUID_FORMAT.test(account.uuid))
    .map((account) => account.uuidVariable);
}

/**
 * หัวคำขอ Authorization ของบัญชี QA: บัตรผ่านนักพัฒนาแบบเดิม หรือ token จากการล็อกอินด้วยรหัสผ่านเมื่อ E2E_ENV=sit หรือ dev
 *   (SIT และ dev ไม่รับบัตรผ่านนักพัฒนา: global-setup ตรวจทุกครั้งก่อนรัน src/global-setup.ts assertSitRejectsDevToken)
 */
export function qaAuthorization(account: Pick<QaAccount, 'uuid' | 'uuidVariable' | 'email'>): string {
  return isDeployed() ? sitAuthorization(account.email) : `Bearer ${qaDevToken(account)}`;
}

/** บัตรผ่านแบบนักพัฒนาของบัญชี QA (เรียกได้เฉพาะบัญชีที่ตั้ง uuid แล้ว) */
export function qaDevToken(account: Pick<QaAccount, 'uuid' | 'uuidVariable' | 'email'>): string {
  if (account.uuid === null) {
    throw new Error(`ยังไม่ได้ตั้ง ${account.uuidVariable}`);
  }
  return `dev|${account.uuid}|${account.email}`;
}

/** เหตุผลที่เทสข้าม เมื่อยังไม่ได้ตั้ง uuid ของบัญชีที่ต้องใช้ */
export function qaSkipReason(account: Pick<QaAccount, 'uuidVariable' | 'email'>): string {
  return `ยังไม่ได้ตั้ง ${account.uuidVariable} (uuid ของ ${account.email} จาก Supabase > Authentication > Users)`;
}
