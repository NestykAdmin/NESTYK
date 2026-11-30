import type { APIResponse } from '@playwright/test';
import type { ApiClient } from './api-client';
import type { UploadFile } from './rooms.api';

/**
 * เส้นทางกลุ่ม /self-owner/rooms : ห้องที่เจ้าของลงประกาศเอง (ตาราง self_owner_* แยกจากห้องของนายหน้า)
 * ที่มา (pre/dev/review c90340b): apps/api/src/self-owner/rooms/self-owner-rooms.controller.ts
 *   ทั้ง controller ใช้ AuthGuard + RolesGuard และ @Roles('self_owner') (บรรทัด 16-18) บทบาทอื่นได้ 403 ก่อนถึง service
 *   ทุกการอ่านและเขียนจำกัดที่ห้องของผู้ล็อกอิน ห้องของคนอื่นหรือไม่มีจริงตอบ 404 "Room not found" (self-owner-rooms.service.ts:316-323)
 *
 * GET 3 เส้นทางอ่านอย่างเดียว ; POST media/upload เขียนไฟล์ลงที่เก็บไฟล์ ; POST / กับ PATCH 2 เส้นทางเขียนฐานข้อมูล
 *   ตาราง self_owner_* มีเฉพาะฐานที่รัน migration 20261120081500 แล้ว (ฐานในเครื่องของ QA ตั้งแต่ 30 พ.ย. 2026)
 *   ผู้เรียกของชุด write จึงยอมรันเฉพาะ E2E_WRITE_DB=local (src/write/write.fixture.ts selfOwners)
 */
export class SelfOwnerRoomsApi {
  constructor(private readonly client: ApiClient) {}

  /** GET /self-owner/rooms/options : ประเภทโครงการ ชนิดสัญญา ประเภทห้อง และสิ่งอำนวยความสะดวกที่ฟอร์มเลือกได้ (service:51-67) */
  options(): Promise<APIResponse> {
    return this.client.get('self-owner/rooms/options');
  }

  /** GET /self-owner/rooms : ห้องของผู้ล็อกอิน เรียงตามแก้ล่าสุด (service:69-99) */
  list(): Promise<APIResponse> {
    return this.client.get('self-owner/rooms');
  }

  /** GET /self-owner/rooms/:id : ห้องของผู้ล็อกอินในรูปข้อมูลของฟอร์ม (service:101-160) */
  detail(id: number | string): Promise<APIResponse> {
    return this.client.get(`self-owner/rooms/${id}`);
  }

  /** POST /self-owner/rooms/media/upload (multipart ช่อง file) ตอบ 200 { mediaUrl } (controller:37-42 ; room-photo-storage.service.ts:72-78) */
  upload(file: UploadFile): Promise<APIResponse> {
    return this.client.postMultipart('self-owner/rooms/media/upload', { file });
  }

  /** POST /self-owner/rooms : สร้างห้อง ตอบ 201 { id, visibility, state } ห้องใหม่เป็น private และว่างเสมอ (service:163-165, 240-241) */
  create(body: unknown): Promise<APIResponse> {
    return this.client.post('self-owner/rooms', body);
  }

  /** PATCH /self-owner/rooms/:id : แทนข้อมูลของฟอร์มทั้งชุด visibility คงเดิม (service:168-170) */
  update(id: number | string, body: unknown): Promise<APIResponse> {
    return this.client.patch(`self-owner/rooms/${id}`, body);
  }

  /** PATCH /self-owner/rooms/:id/visibility { visibility } (service:172-189) */
  setVisibility(id: number | string, visibility: unknown): Promise<APIResponse> {
    return this.client.patch(`self-owner/rooms/${id}/visibility`, { visibility });
  }
}
