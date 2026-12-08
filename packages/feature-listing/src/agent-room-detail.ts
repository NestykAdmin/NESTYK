import type { NearbyPlace } from '@nestyk/types';

export type AgentRoomDetail = {
  id: number;
  /** Room UID for self owners, or null for a demo. Agent views use the original NK prefix. */
  roomUid?: string | null;
  listingTitle: string | null;
  /** Public share headline. */
  promoTitle?: string | null;
  description: string | null;
  roomId: string | null;
  visibility: 'private' | 'published' | null;
  roomStatusCode: string | null;
  /** D8: a soon-vacant room is free from this day (null otherwise). */
  vacantFrom?: string | null;
  roomTypeCode: string | null;
  roomTypeId: number | null;
  listingSourceCode: string | null;
  availableFromDate: string;
  property: {
    id: number;
    propertyTypeId: number | null;
    latitude: string | null;
    longitude: string | null;
    name: string;
    address: string;
    subdistrict: string;
    district: string;
    province: string;
    postalCode: string;
    propertyTypeCode: string | null;
  } | null;
  latitude: string | null;
  longitude: string | null;
  prices: {
    contractTypeId?: number;
    contractTypeCode: string;
    termMonths: number | null;
    price: number;
    advanceRentMonths?: number;
    depositMonths?: number;
  }[];
  advanceRentMonths: number;
  depositMonths: number;
  waterRatePerUnit: string | null;
  electricRatePerUnit: string | null;
  medias: { id: number; mediaUrl: string; mediaType: string; isCover: boolean }[];
  layout: { code: string; value: string }[];
  facilities: string[];
  nearbyOther: string | null;
  facilityItems?: { code: string; groupCode?: string | null }[];
  customFacilities?: string[];
  nearbyPlaces?: NearbyPlace[];
  /** Client-only warning when listing copy may be out of date. */
  promoCopyStale?: boolean;
  documents?: {
    kind: 'id_passport' | 'bookbank' | 'ownership' | 'other';
    mediaUrl: string;
    sortOrder: number;
  }[];
  contacts: {
    id: number;
    name: string;
    phone: string;
    email: string | null;
    lineId?: string | null;
    facebook?: string | null;
    note: string | null;
    isPrimary: boolean;
  }[];
};

/** Room UID digits after the prefix (Jom, 8 Dec 2026): zero-padded, e.g. NK-00000022. A larger ID keeps all its digits. */
export const ROOM_UID_DIGITS = 8;

/** NK = an agent room (rent_rooms), SO = a self owner room (self_owner_rooms); the number is the room's database ID. */
export function formatRoomUid(prefix: 'NK' | 'SO', id: number | string): string {
  return `${prefix}-${String(id).padStart(ROOM_UID_DIGITS, '0')}`;
}

export function roomDetailUid(room: Pick<AgentRoomDetail, 'id' | 'roomUid'>): string | null {
  return room.roomUid === undefined ? formatRoomUid('NK', room.id) : room.roomUid;
}
