import type { Repository, SelectQueryBuilder } from 'typeorm';
import type { PropertyType, PublicRoomCard, PublicRoomDetail, PublicRoomDuration, PublicRoomPriceOption } from '@nestyk/types';
import type { SelfOwnerRoomEntity } from '../entities/self-owner-room.entity';
import { NEW_LISTING_DAYS, nearestRailStation, publicPosition } from './public-room-mapper';
import type { SearchCandidateRow } from './public-search';
import { selfOwnerPublicId } from './public-room-ref';

/**
 * Self owner rooms as the public sees them (round A, Jom 30 Nov 2026): the same cards and details as agent rooms
 * (public-room-mapper.ts), id "so-<id>". WHITELIST ONLY: every field is picked by name. Left out on purpose: the
 * owner and every contact (name, phone, LINE, Facebook), the room number, the owner's own room name, custom facility
 * text and the exact position (rounded like agent rooms).
 */

export const SELF_OWNER_PUBLIC_RELATIONS = [
  'property',
  'property.property_type',
  'room_type',
  'prices',
  'prices.contract_type',
  'medias',
  'facilities',
  'facilities.facility',
] as const;

/** The same relations split like the agent rooms (R1): the room with its building, then each list on its own. */
export const SELF_OWNER_ROOM_BASE_RELATIONS = ['property', 'property.property_type', 'room_type'] as const;
export const SELF_OWNER_ROOM_LISTS = [
  { key: 'prices', relations: ['prices', 'prices.contract_type'] },
  { key: 'medias', relations: ['medias'] },
  { key: 'facilities', relations: ['facilities', 'facilities.facility'] },
] as const;

const PROPERTY_TYPES: readonly PropertyType[] = ['condo', 'apartment', 'house', 'townhome'];
const DURATIONS: readonly PublicRoomDuration[] = [1, 3, 6, 12];

/**
 * A self owner room is public when the owner published it, it is available, it has a price, and no tenant lives
 * in it (an active tenancy; the status may not have caught up yet). A deleted account's kept rooms are private.
 */
export function selfOwnerPublicRooms(repo: Pick<Repository<SelfOwnerRoomEntity>, 'createQueryBuilder'>): SelectQueryBuilder<SelfOwnerRoomEntity> {
  return repo
    .createQueryBuilder('room')
    .innerJoin('room.room_status', 'roomStatus')
    .where('room.visibility = :published', { published: 'published' })
    .andWhere('roomStatus.code = :available', { available: 'available' })
    .andWhere('EXISTS (SELECT 1 FROM self_owner_room_prices price WHERE price.room_id = room.id AND price.price > 0)')
    .andWhere("NOT EXISTS (SELECT 1 FROM room_tenancies tenancy WHERE tenancy.self_owner_room_id = room.id AND tenancy.status = 'active')");
}

/** One summary row per public self owner room, named like the agent summary so public-search.ts treats both alike. */
export function selfOwnerSearchRows(repo: Pick<Repository<SelfOwnerRoomEntity>, 'createQueryBuilder'>, limit: number = 1000): Promise<SearchCandidateRow[]> {
  return selfOwnerPublicRooms(repo)
    .leftJoin('room.property', 'property')
    .leftJoin('property.property_type', 'propertyType')
    .select('room.id', 'id')
    .addSelect('room.created_at', 'created_at')
    .addSelect('(SELECT MIN(p.price) FROM self_owner_room_prices p WHERE p.room_id = room.id AND p.price > 0)', 'price_from')
    .addSelect('NULL', 'bedroom_layout')
    .addSelect('room.bedrooms', 'bedroom_count')
    .addSelect('room.latitude', 'room_lat')
    .addSelect('room.longitude', 'room_lng')
    .addSelect('property.latitude', 'property_lat')
    .addSelect('property.longitude', 'property_lng')
    .addSelect('room.nearby_places', 'nearby_places')
    .addSelect("to_char(room.available_from_date, 'YYYY-MM-DD')", 'available_from')
    .addSelect(
      '(EXISTS (SELECT 1 FROM self_owner_room_facilities rf INNER JOIN master_facilities mf ON mf.id = rf.facility_id ' +
        "WHERE rf.room_id = room.id AND mf.code = 'pet_friendly'))",
      'pet_friendly',
    )
    .addSelect(
      '(EXISTS (SELECT 1 FROM self_owner_room_prices sp INNER JOIN master_contract_types sct ON sct.id = sp.contract_type_id ' +
        'WHERE sp.room_id = room.id AND sp.price > 0 AND sct.term_months < 12))',
      'short_term',
    )
    .addSelect('(EXISTS (SELECT 1 FROM self_owner_room_medias cm WHERE cm.room_id = room.id))', 'has_cover')
    .addSelect('propertyType.code', 'property_type')
    .addSelect(
      '(SELECT ARRAY(SELECT DISTINCT dct.term_months FROM self_owner_room_prices dp ' +
        'INNER JOIN master_contract_types dct ON dct.id = dp.contract_type_id WHERE dp.room_id = room.id AND dp.price > 0))',
      'durations',
    )
    .addSelect('property.name', 'project_name')
    .addSelect('property.district', 'district')
    .addSelect('property.subdistrict', 'subdistrict')
    .addSelect('room.promo_title', 'promo_title')
    .orderBy('room.created_at', 'DESC')
    .addOrderBy('room.id', 'DESC')
    .limit(limit)
    .getRawMany<SearchCandidateRow>();
}

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function imageUrls(room: SelfOwnerRoomEntity): string[] {
  return [...(room.medias ?? [])]
    .sort((a, b) => Number(b.is_cover) - Number(a.is_cover) || a.sort_order - b.sort_order || a.id - b.id)
    .map((media) => media.media_url);
}

/** Each price keeps its own deposit months (the owner sets them per contract length), else the room's. */
function prices(room: SelfOwnerRoomEntity): { months: number | null; price: number; depositMonths: number | null }[] {
  const rows: { months: number | null; price: number; depositMonths: number | null }[] = [];
  for (const row of room.prices ?? []) {
    const price = toNumber(row.price);
    if (price !== null && price > 0) {
      rows.push({ months: row.contract_type?.term_months ?? null, price, depositMonths: toNumber(row.deposit_months) ?? toNumber(room.deposit_months) });
    }
  }
  return rows;
}

export function toPublicSelfOwnerRoomCard(room: SelfOwnerRoomEntity, now: Date = new Date()): PublicRoomCard {
  const property = room.property;
  const typeCode = property?.property_type?.code;
  const priceList = prices(room);
  const created = room.created_at ? new Date(room.created_at).getTime() : NaN;
  const promo = room.promo_title?.trim();
  return {
    id: selfOwnerPublicId(Number(room.id)),
    title: promo ? promo : null,
    propertyType: PROPERTY_TYPES.includes(typeCode as PropertyType) ? (typeCode as PropertyType) : null,
    projectName: property?.name?.trim() || null,
    district: property?.district?.trim() || null,
    priceFrom: priceList.length ? Math.min(...priceList.map((row) => row.price)) : null,
    bedrooms: toNumber(room.bedrooms) ?? room.room_type?.bedroom_count ?? null,
    bathrooms: toNumber(room.bathrooms),
    areaSqm: toNumber(room.size_sqm),
    coverImageUrl: imageUrls(room)[0] ?? null,
    latitude: publicPosition(room.latitude) ?? publicPosition(property?.latitude),
    longitude: publicPosition(room.longitude) ?? publicPosition(property?.longitude),
    nearestStation: nearestRailStation(room.nearby_places),
    availableFrom: room.available_from_date ?? null,
    petFriendly: (room.facilities ?? []).some((row) => row.facility?.code === 'pet_friendly'),
    shortTermAvailable: priceList.some((row) => row.months !== null && row.months < 12),
    isNew: Number.isFinite(created) && now.getTime() - created <= NEW_LISTING_DAYS * 24 * 60 * 60 * 1000,
  };
}

export function toPublicSelfOwnerRoomDetail(room: SelfOwnerRoomEntity, now: Date = new Date()): PublicRoomDetail {
  const priceOptions: PublicRoomPriceOption[] = prices(room)
    .filter((row) => DURATIONS.includes(row.months as PublicRoomDuration))
    .sort((a, b) => (a.months ?? 0) - (b.months ?? 0))
    .map((row) => ({
      durationMonths: row.months as PublicRoomDuration,
      pricePerMonth: row.price,
      depositAmount: row.depositMonths === null ? null : row.price * row.depositMonths,
    }));
  const floor = room.floor;
  const floorNumber = floor !== null && floor !== undefined && /^\d{1,3}$/.test(floor.trim()) ? Number(floor.trim()) : null;
  return {
    ...toPublicSelfOwnerRoomCard(room, now),
    description: room.listing_description?.trim() ?? '',
    imageUrls: imageUrls(room),
    amenityCodes: (room.facilities ?? []).map((row) => row.facility?.code).filter((code): code is string => !!code),
    priceOptions,
    floor: floorNumber,
  };
}
