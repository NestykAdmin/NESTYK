import { BadRequestException, Inject, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, type Repository, type SelectQueryBuilder } from 'typeorm';
import type {
  PublicAreaSummary,
  PublicFeaturedRail,
  PublicRoomCard,
  PublicRoomDetail,
  PublicRoomSearchResult,
} from '@nestyk/types';
import { RentRoomEntity } from '../entities/rent-room.entity';
import { SelfOwnerRoomEntity } from '../entities/self-owner-room.entity';
import { publicRoomRef, selfOwnerPublicId } from './public-room-ref';
import {
  SELF_OWNER_ROOM_BASE_RELATIONS,
  SELF_OWNER_ROOM_LISTS,
  selfOwnerPublicRooms,
  selfOwnerSearchRows,
  toPublicSelfOwnerRoomCard,
  toPublicSelfOwnerRoomDetail,
} from './public-self-owner-rooms';
import { PUBLIC_AREAS, areaOfDistrict } from './public-areas';
import { toPublicRoomCard, toPublicRoomDetail } from './public-room-mapper';
import { bangkokToday } from '../billing/rent-schedule';
import {
  SEARCH_CACHE_MS,
  SEARCH_CANDIDATES,
  parsePublicSearch,
  searchCandidates,
  toSearchCandidate,
  type RawSearchQuery,
  type SearchCandidateRow,
} from './public-search';

/** Rails of the home page (Mos 11 Nov 2026). */
export const PUBLIC_FEATURED_RAILS: readonly PublicFeaturedRail[] = ['recommended', 'near_transit', 'new'];
export const FEATURED_LIMIT_DEFAULT = 8;
export const FEATURED_LIMIT_MAX = 12;
export const AREAS_LIMIT_MAX = PUBLIC_AREAS.length;
/** "Near transit": a BTS or MRT station within this many metres (same as the web filter). */
export const NEAR_TRANSIT_METERS = 800;
/**
 * Newest public rooms the rails choose from. Stations come from the saved nearby places (JSON), so the near-transit
 * rail is picked in code rather than SQL; this cap keeps that cheap. Revisit with a stored column when rooms grow.
 */
export const FEATURED_CANDIDATES = 120;
export const AREA_CANDIDATES = 1000;
/** The three home rails read the same newest rooms, so one load serves them all for this long. */
export const FEATURED_CACHE_MS = 60_000;
/**
 * A loaded room is kept this long by its id (Mos 27 Nov 2026: search and room pages were slow), the same freshness as
 * the search summary (SEARCH_CACHE_MS). Whether a room is public is still checked on every call.
 */
export const ROOM_CACHE_MS = 30_000;
/** Most rooms kept at once; the oldest go first. */
export const ROOM_CACHE_MAX = 500;

/** The room with its building and room type: one row per room, so one joined query. */
const ROOM_BASE_RELATIONS = ['property', 'property.property_type', 'room_type'];
/**
 * Each list of a room in its own query (R1: joining them all multiplies the rows), with what it points to.
 * Together with ROOM_BASE_RELATIONS this is everything the public mapper reads (PUBLIC_ROOM_RELATIONS).
 */
const ROOM_LISTS = [
  { key: 'medias', relations: ['medias'] },
  { key: 'price_rows', relations: ['price_rows', 'price_rows.contract_type'] },
  { key: 'layout_values', relations: ['layout_values', 'layout_values.layout'] },
  { key: 'facilities', relations: ['facilities', 'facilities.facility'] },
] as const;

const ROOM_ID = /^[1-9]\d{0,8}$/;

/** Optional clock for tests ("new" badge). Not provided in the app, so the real time is used. */
export const PUBLIC_ROOMS_CLOCK = 'PUBLIC_ROOMS_CLOCK';

function clampLimit(raw: unknown, fallback: number, max: number): number {
  const value = Math.floor(Number(raw));
  if (!Number.isFinite(value) || value < 1) return fallback;
  return Math.min(value, max);
}

/** Picks one rail from cards that are already ordered newest first. */
export function pickRail<T extends Pick<PublicRoomCard, 'coverImageUrl' | 'nearestStation'>>(
  cards: readonly T[],
  rail: PublicFeaturedRail,
  limit: number,
): T[] {
  if (rail === 'new') return cards.slice(0, limit);
  if (rail === 'near_transit') {
    return cards
      .filter((card) => card.nearestStation && card.nearestStation.distanceMeters <= NEAR_TRANSIT_METERS)
      .sort((a, b) => a.nearestStation!.distanceMeters - b.nearestStation!.distanceMeters)
      .slice(0, limit);
  }
  // Recommended: rooms with photos first, newest first within each group (stable sort keeps the order).
  return [...cards].sort((a, b) => Number(!!b.coverImageUrl) - Number(!!a.coverImageUrl)).slice(0, limit);
}

/**
 * Read-only queries for the guest web (S6). A room is public only when all of these hold (Mos 11 Nov 2026, H5):
 * listed by an agent (scout room), set to published, status available, and at least one price.
 * Uses the existing partial index idx_rent_rooms_public_scout_listing. Nothing here writes.
 */
@Injectable()
export class PublicRoomsService {
  private readonly now: () => Date;
  private readonly logger = new Logger(PublicRoomsService.name);
  private candidates: { loadedAt: number; rooms: Promise<RentRoomEntity[]> } | null = null;
  private searchRows: { loadedAt: number; rows: Promise<SearchCandidateRow[]> } | null = null;
  private readonly loadedRooms = new Map<number, { loadedAt: number; room: RentRoomEntity }>();
  // Self owner rooms (round A, Jom 30 Nov 2026): their own caches, same times as the agent rooms.
  private selfOwnerCandidates: { loadedAt: number; rooms: Promise<SelfOwnerRoomEntity[]> } | null = null;
  private selfOwnerSearch: { loadedAt: number; rows: Promise<SearchCandidateRow[]> } | null = null;
  private readonly loadedSelfOwnerRooms = new Map<number, { loadedAt: number; room: SelfOwnerRoomEntity }>();

  constructor(
    @InjectRepository(RentRoomEntity) private readonly roomsRepo: Repository<RentRoomEntity>,
    @Optional() @Inject(PUBLIC_ROOMS_CLOCK) now?: () => Date,
    // Optional: without it (older tests, a module without the table) only agent rooms are public.
    @Optional() @InjectRepository(SelfOwnerRoomEntity) private readonly selfOwnerRepo?: Repository<SelfOwnerRoomEntity>,
  ) {
    this.now = typeof now === 'function' ? now : () => new Date();
  }

  private publicRooms(): SelectQueryBuilder<RentRoomEntity> {
    return this.roomsRepo
      .createQueryBuilder('room')
      .innerJoin('room.room_status', 'roomStatus')
      .where('room.is_scout_room = TRUE')
      .andWhere('room.visibility = :published', { published: 'published' })
      .andWhere('roomStatus.code = :available', { available: 'available' })
      .andWhere('EXISTS (SELECT 1 FROM rent_room_prices price WHERE price.rent_room_id = room.id AND price.price > 0)');
  }

  /**
   * Loads whole rooms for the given ids, keeping their order. Rooms loaded in the last ROOM_CACHE_MS are reused; the
   * rest are read with their building and room type in one query, and each list (photos, prices, layout,
   * facilities) in its own query (R1), all at the same time: each find takes its own pooled connection, where
   * TypeORM's "query" strategy sent every relation one after another over one connection (Mos 27 Nov 2026).
   */
  private async loadRooms(ids: number[]): Promise<RentRoomEntity[]> {
    if (!ids.length) return [];
    const nowMs = this.now().getTime();
    const byId = new Map<number, RentRoomEntity>();
    for (const id of ids) {
      const kept = this.loadedRooms.get(id);
      if (kept && nowMs - kept.loadedAt < ROOM_CACHE_MS) byId.set(id, kept.room);
    }
    const missing = ids.filter((id) => !byId.has(id));
    if (missing.length) {
      const where = { id: In(missing) };
      const [rooms, ...lists] = await Promise.all([
        this.roomsRepo.find({ where, relations: [...ROOM_BASE_RELATIONS], relationLoadStrategy: 'join' }),
        ...ROOM_LISTS.map((list) => this.roomsRepo.find({ where, relations: [...list.relations], relationLoadStrategy: 'join' })),
      ]);
      const listsById = lists.map((found) => new Map(found.map((room) => [Number(room.id), room])));
      for (const room of rooms) {
        const id = Number(room.id);
        ROOM_LISTS.forEach((list, index) => {
          const withList = listsById[index].get(id) as Record<string, unknown> | undefined;
          (room as unknown as Record<string, unknown>)[list.key] = withList?.[list.key] ?? [];
        });
        byId.set(id, room);
        this.keepRoom(id, room, nowMs);
      }
    }
    return ids.map((id) => byId.get(id)).filter((room): room is RentRoomEntity => !!room);
  }

  private keepRoom(id: number, room: RentRoomEntity, nowMs: number): void {
    this.loadedRooms.delete(id);
    this.loadedRooms.set(id, { loadedAt: nowMs, room });
    while (this.loadedRooms.size > ROOM_CACHE_MAX) {
      const oldest = this.loadedRooms.keys().next().value;
      if (oldest === undefined) break;
      this.loadedRooms.delete(oldest);
    }
  }

  /** The newest public rooms, shared by every rail for FEATURED_CACHE_MS. A failed load is dropped at once. */
  private newestRooms(): Promise<RentRoomEntity[]> {
    const nowMs = this.now().getTime();
    if (this.candidates && nowMs - this.candidates.loadedAt < FEATURED_CACHE_MS) return this.candidates.rooms;
    const rooms = this.publicRooms()
      .select('room.id', 'id')
      .orderBy('room.created_at', 'DESC')
      .addOrderBy('room.id', 'DESC')
      .limit(FEATURED_CANDIDATES)
      .getRawMany<{ id: number | string }>()
      .then((rows) => this.loadRooms(rows.map((row) => Number(row.id))));
    const entry = { loadedAt: nowMs, rooms };
    this.candidates = entry;
    rooms.catch(() => {
      if (this.candidates === entry) this.candidates = null;
    });
    return rooms;
  }

  /** Self owner rooms for these ids, in the given order (ROOM_CACHE_MS, like loadRooms). */
  private async loadSelfOwnerRooms(ids: number[]): Promise<SelfOwnerRoomEntity[]> {
    if (!ids.length || !this.selfOwnerRepo) return [];
    const nowMs = this.now().getTime();
    const byId = new Map<number, SelfOwnerRoomEntity>();
    for (const id of ids) {
      const kept = this.loadedSelfOwnerRooms.get(id);
      if (kept && nowMs - kept.loadedAt < ROOM_CACHE_MS) byId.set(id, kept.room);
    }
    const missing = ids.filter((id) => !byId.has(id));
    if (missing.length) {
      // Each list in its own query, all at the same time, like loadRooms (R1: one join multiplies the rows).
      const repo = this.selfOwnerRepo;
      const where = { id: In(missing) };
      const [rooms, ...lists] = await Promise.all([
        repo.find({ where, relations: [...SELF_OWNER_ROOM_BASE_RELATIONS], relationLoadStrategy: 'join' }),
        ...SELF_OWNER_ROOM_LISTS.map((list) => repo.find({ where, relations: [...list.relations], relationLoadStrategy: 'join' })),
      ]);
      const listsById = lists.map((found) => new Map(found.map((room) => [Number(room.id), room])));
      for (const room of rooms) {
        const id = Number(room.id);
        SELF_OWNER_ROOM_LISTS.forEach((list, index) => {
          const withList = listsById[index].get(id) as Record<string, unknown> | undefined;
          (room as unknown as Record<string, unknown>)[list.key] = withList?.[list.key] ?? [];
        });
        byId.set(id, room);
        this.loadedSelfOwnerRooms.delete(id);
        this.loadedSelfOwnerRooms.set(id, { loadedAt: nowMs, room });
        while (this.loadedSelfOwnerRooms.size > ROOM_CACHE_MAX) {
          const oldest = this.loadedSelfOwnerRooms.keys().next().value;
          if (oldest === undefined) break;
          this.loadedSelfOwnerRooms.delete(oldest);
        }
      }
    }
    return ids.map((id) => byId.get(id)).filter((room): room is SelfOwnerRoomEntity => !!room);
  }

  /** A failing self owner query must not take the agent rooms down with it: log it and leave the self owner rooms out. */
  private withoutSelfOwnerOnError<T>(load: Promise<T[]>, what: string): Promise<T[]> {
    return load.catch((error: unknown) => {
      this.logger.warn(`Self owner rooms left out of ${what}: ${error instanceof Error ? error.message : String(error)}`);
      return [];
    });
  }

  /** The newest public self owner rooms, shared for FEATURED_CACHE_MS like newestRooms. */
  private newestSelfOwnerRooms(): Promise<SelfOwnerRoomEntity[]> {
    if (!this.selfOwnerRepo) return Promise.resolve([]);
    const nowMs = this.now().getTime();
    if (this.selfOwnerCandidates && nowMs - this.selfOwnerCandidates.loadedAt < FEATURED_CACHE_MS) return this.selfOwnerCandidates.rooms;
    const rooms = selfOwnerPublicRooms(this.selfOwnerRepo)
      .select('room.id', 'id')
      .orderBy('room.created_at', 'DESC')
      .addOrderBy('room.id', 'DESC')
      .limit(FEATURED_CANDIDATES)
      .getRawMany<{ id: number | string }>()
      .then((rows) => this.loadSelfOwnerRooms(rows.map((row) => Number(row.id))));
    const entry = { loadedAt: nowMs, rooms };
    this.selfOwnerCandidates = entry;
    rooms.catch(() => {
      if (this.selfOwnerCandidates === entry) this.selfOwnerCandidates = null;
    });
    return rooms;
  }

  /** Summary rows of the public self owner rooms, shared for SEARCH_CACHE_MS like searchSummary. */
  private selfOwnerSummary(): Promise<SearchCandidateRow[]> {
    if (!this.selfOwnerRepo) return Promise.resolve([]);
    const nowMs = this.now().getTime();
    if (this.selfOwnerSearch && nowMs - this.selfOwnerSearch.loadedAt < SEARCH_CACHE_MS) return this.selfOwnerSearch.rows;
    const rows = selfOwnerSearchRows(this.selfOwnerRepo, SEARCH_CANDIDATES);
    const entry = { loadedAt: nowMs, rows };
    this.selfOwnerSearch = entry;
    rows.catch(() => {
      if (this.selfOwnerSearch === entry) this.selfOwnerSearch = null;
    });
    return rows;
  }

  /**
   * Round B (Jom 30 Nov 2026): which of these public ids ("6", "so-6") are public now, in the given order. Bad ids and
   * hidden rooms are dropped; agent ids keep the rules of publicIdsAmong.
   */
  async publicRefsAmong(refs: string[]): Promise<string[]> {
    const parsed = refs.map((ref) => ({ ref, room: publicRoomRef(ref) }));
    const agentIds = [...new Set(parsed.filter((row) => row.room?.kind === 'agent').map((row) => row.room!.id))];
    const selfOwnerIds = [...new Set(parsed.filter((row) => row.room?.kind === 'self_owner').map((row) => row.room!.id))];
    const [agentOpen, selfOwnerOpen] = await Promise.all([
      agentIds.length ? this.publicIdsAmong(agentIds) : Promise.resolve([]),
      selfOwnerIds.length && this.selfOwnerRepo
        ? selfOwnerPublicRooms(this.selfOwnerRepo)
            .andWhere('room.id IN (:...ids)', { ids: selfOwnerIds })
            .select('room.id', 'id')
            .getRawMany<{ id: number | string }>()
            .then((rows) => rows.map((row) => Number(row.id)))
        : Promise.resolve([] as number[]),
    ]);
    const open = new Set([...agentOpen.map(String), ...selfOwnerOpen.map(selfOwnerPublicId)]);
    return parsed.filter((row) => row.room && open.has(row.ref)).map((row) => row.ref);
  }

  /** Round B: public cards for these public ids, in the given order (callers pass public refs only). */
  async cardsForRefs(refs: string[]): Promise<PublicRoomCard[]> {
    const parsed = refs.map(publicRoomRef);
    const agentIds = parsed.filter((ref) => ref?.kind === 'agent').map((ref) => ref!.id);
    const selfOwnerIds = parsed.filter((ref) => ref?.kind === 'self_owner').map((ref) => ref!.id);
    const now = this.now();
    const [agentRooms, selfOwnerRooms] = await Promise.all([this.loadRooms(agentIds), this.loadSelfOwnerRooms(selfOwnerIds)]);
    const cards = new Map<string, PublicRoomCard>([
      ...agentRooms.map((room) => [String(room.id), toPublicRoomCard(room, now)] as const),
      ...selfOwnerRooms.map((room) => [selfOwnerPublicId(Number(room.id)), toPublicSelfOwnerRoomCard(room, now)] as const),
    ]);
    return refs.map((ref) => cards.get(ref)).filter((card): card is PublicRoomCard => !!card);
  }

  /** AUTH-3 saved rooms: which of these room ids are public now (same rules as every public list). */
  async publicIdsAmong(ids: number[]): Promise<number[]> {
    if (!ids.length) return [];
    const rows = await this.publicRooms()
      .andWhere('room.id IN (:...ids)', { ids })
      .select('room.id', 'id')
      .getRawMany<{ id: number | string }>();
    const open = new Set(rows.map((row) => Number(row.id)));
    return ids.filter((id) => open.has(id));
  }

  /** AUTH-3 saved rooms: public cards for these ids, in the given order (callers pass public ids only). */
  async cardsFor(ids: number[]): Promise<PublicRoomCard[]> {
    const now = this.now();
    return (await this.loadRooms(ids)).map((room) => toPublicRoomCard(room, now));
  }

  async featured(rail: string | undefined, limit: unknown): Promise<PublicRoomCard[]> {
    const chosen = (rail ?? 'recommended') as PublicFeaturedRail;
    if (!PUBLIC_FEATURED_RAILS.includes(chosen)) throw new BadRequestException('Unknown rail');
    const take = clampLimit(limit, FEATURED_LIMIT_DEFAULT, FEATURED_LIMIT_MAX);
    const [rows, selfOwnerRows] = await Promise.all([this.newestRooms(), this.withoutSelfOwnerOnError(this.newestSelfOwnerRooms(), 'featured')]);
    const now = this.now();
    // Both sources, newest first (then the larger id), as each list already is on its own.
    const createdMs = (value: Date | string | null | undefined) => (value ? new Date(value).getTime() || 0 : 0);
    const cards = [
      ...rows.map((row) => ({ at: createdMs(row.created_at), id: Number(row.id), card: toPublicRoomCard(row, now) })),
      ...selfOwnerRows.map((row) => ({ at: createdMs(row.created_at), id: Number(row.id), card: toPublicSelfOwnerRoomCard(row, now) })),
    ].sort((a, b) => b.at - a.at || b.id - a.id).map((row) => row.card);
    return pickRail(cards, chosen, take);
  }

  async detail(id: string): Promise<PublicRoomDetail> {
    const ref = publicRoomRef(id);
    if (ref?.kind === 'self_owner') return this.selfOwnerDetail(ref.id);
    if (!ROOM_ID.test(id ?? '')) throw new NotFoundException('Room not found');
    const found = await this.publicRooms()
      .select('room.id', 'id')
      .andWhere('room.id = :id', { id: Number(id) })
      .getRawOne<{ id: number | string }>();
    const [row] = found ? await this.loadRooms([Number(found.id)]) : [];
    // Rented, private, needs edit or unknown: the same answer, so nobody can tell a hidden room exists (D3).
    if (!row) throw new NotFoundException('Room not found');
    return toPublicRoomDetail(row, this.now());
  }

  /** A self owner room's page: the same 404 as an agent room for a room that is not public (D3). */
  private async selfOwnerDetail(id: number): Promise<PublicRoomDetail> {
    if (!this.selfOwnerRepo) throw new NotFoundException('Room not found');
    const found = await selfOwnerPublicRooms(this.selfOwnerRepo)
      .select('room.id', 'id')
      .andWhere('room.id = :id', { id })
      .getRawOne<{ id: number | string }>();
    const [row] = found ? await this.loadSelfOwnerRooms([Number(found.id)]) : [];
    if (!row) throw new NotFoundException('Room not found');
    return toPublicSelfOwnerRoomDetail(row, this.now());
  }

  /**
   * One summary row per public room, shared by every search for SEARCH_CACHE_MS (review R4: a search's cost does
   * not depend on its filters, and changing the keyword cannot bypass the cache). No user value reaches this SQL.
   */
  private searchSummary(): Promise<SearchCandidateRow[]> {
    const nowMs = this.now().getTime();
    if (this.searchRows && nowMs - this.searchRows.loadedAt < SEARCH_CACHE_MS) return this.searchRows.rows;
    const rows = this.publicRooms()
      .leftJoin('room.property', 'property')
      .leftJoin('property.property_type', 'propertyType')
      .leftJoin('room.room_type', 'roomType')
      .select('room.id', 'id')
      .addSelect('room.created_at', 'created_at')
      .addSelect(
        '(SELECT MIN(p.price) FROM rent_room_prices p WHERE p.rent_room_id = room.id AND p.price > 0)',
        'price_from',
      )
      .addSelect(
        '(SELECT lv.value FROM room_layout_values lv INNER JOIN master_layouts ml ON ml.id = lv.layout_id ' +
          "WHERE lv.rent_room_id = room.id AND ml.code = 'bedroom' LIMIT 1)",
        'bedroom_layout',
      )
      .addSelect('roomType.bedroom_count', 'bedroom_count')
      .addSelect('room.latitude', 'room_lat')
      .addSelect('room.longitude', 'room_lng')
      .addSelect('property.latitude', 'property_lat')
      .addSelect('property.longitude', 'property_lng')
      .addSelect('room.nearby_places', 'nearby_places')
      .addSelect("to_char(room.available_from_date, 'YYYY-MM-DD')", 'available_from')
      .addSelect(
        '(EXISTS (SELECT 1 FROM room_facilities rf INNER JOIN master_facilities mf ON mf.id = rf.f_id ' +
          "WHERE rf.rent_room_id = room.id AND mf.code = 'pet_friendly'))",
        'pet_friendly',
      )
      .addSelect(
        '(EXISTS (SELECT 1 FROM rent_room_prices sp INNER JOIN master_contract_types sct ON sct.id = sp.contract_type_id ' +
          'WHERE sp.rent_room_id = room.id AND sp.price > 0 AND sct.term_months < 12))',
        'short_term',
      )
      .addSelect(
        "(EXISTS (SELECT 1 FROM room_medias cm WHERE cm.rent_id = room.id AND cm.media_type = 'image'))",
        'has_cover',
      )
      .addSelect('propertyType.code', 'property_type')
      .addSelect(
        '(SELECT ARRAY(SELECT DISTINCT dct.term_months FROM rent_room_prices dp ' +
          'INNER JOIN master_contract_types dct ON dct.id = dp.contract_type_id ' +
          'WHERE dp.rent_room_id = room.id AND dp.price > 0))',
        'durations',
      )
      .addSelect('property.name', 'project_name')
      .addSelect('property.district', 'district')
      .addSelect('property.subdistrict', 'subdistrict')
      .addSelect('room.promo_title', 'promo_title')
      .orderBy('room.created_at', 'DESC')
      .addOrderBy('room.id', 'DESC')
      .limit(SEARCH_CANDIDATES)
      .getRawMany<SearchCandidateRow>()
      .then((found) => {
        if (found.length >= SEARCH_CANDIDATES) {
          this.logger.warn(`Search reads only the newest ${SEARCH_CANDIDATES} public rooms; older rooms are not found (plan R1)`);
        }
        return found;
      });
    const entry = { loadedAt: nowMs, rows };
    this.searchRows = entry;
    rows.catch(() => {
      if (this.searchRows === entry) this.searchRows = null;
    });
    return rows;
  }

  /**
   * Guest search (S6). Every filter, the order and the page run in code over the shared summary rows (stations come
   * from the saved nearby places, which SQL cannot read well), then only the rooms on the page are loaded.
   */
  async search(raw: RawSearchQuery = {}): Promise<PublicRoomSearchResult> {
    const query = parsePublicSearch(raw);
    const empty = { items: [], total: 0, page: query.page, limit: query.limit };
    // No sale listings exist yet, so "buy" is an honest empty result rather than rent rooms.
    if (query.mode === 'buy') return empty;

    const [rows, selfOwnerRows] = await Promise.all([this.searchSummary(), this.withoutSelfOwnerOnError(this.selfOwnerSummary(), 'search')]);
    const now = this.now();
    const candidates = [
      ...rows.map(toSearchCandidate),
      ...selfOwnerRows.map((row) => ({ ...toSearchCandidate(row), publicId: selfOwnerPublicId(Number(row.id)) })),
    ];
    const { refs, total } = searchCandidates(candidates, query, bangkokToday(now));
    if (!refs.length) return { ...empty, total };
    const parsed = refs.map(publicRoomRef);
    const agentIds = parsed.filter((ref) => ref?.kind === 'agent').map((ref) => ref!.id);
    const selfOwnerIds = parsed.filter((ref) => ref?.kind === 'self_owner').map((ref) => ref!.id);
    const [agentRooms, selfOwnerRooms] = await Promise.all([this.loadRooms(agentIds), this.withoutSelfOwnerOnError(this.loadSelfOwnerRooms(selfOwnerIds), 'search')]);
    const cards = new Map<string, PublicRoomCard>([
      ...agentRooms.map((room) => [String(room.id), toPublicRoomCard(room, now)] as const),
      ...selfOwnerRooms.map((room) => [selfOwnerPublicId(Number(room.id)), toPublicSelfOwnerRoomCard(room, now)] as const),
    ]);
    const items = refs.map((ref) => cards.get(ref)).filter((card): card is PublicRoomCard => !!card);
    return { items, total, page: query.page, limit: query.limit };
  }

  /**
   * One row per public room with only what the area cards need; the database works out the lowest price and the
   * cover photo (same order as the room cards: cover first, then sort order).
   */
  async areas(limit: unknown): Promise<PublicAreaSummary[]> {
    const take = clampLimit(limit, AREAS_LIMIT_MAX, AREAS_LIMIT_MAX);
    const rows = await this.publicRooms()
      .leftJoin('room.property', 'property')
      .select('room.id', 'id')
      .addSelect('property.district', 'district')
      .addSelect(
        '(SELECT MIN(p.price) FROM rent_room_prices p WHERE p.rent_room_id = room.id AND p.price > 0)',
        'price_from',
      )
      .addSelect(
        "(SELECT m.media_url FROM room_medias m WHERE m.rent_id = room.id AND m.media_type = 'image' " +
          'ORDER BY m.is_cover DESC, m.sort_order ASC, m.id ASC LIMIT 1)',
        'cover',
      )
      .orderBy('room.created_at', 'DESC')
      .addOrderBy('room.id', 'DESC')
      .limit(AREA_CANDIDATES)
      .getRawMany<{ id: number | string; district: string | null; price_from: string | number | null; cover: string | null }>();
    // Self owner rooms count in their building's area too (round A, Jom 30 Nov 2026).
    if (this.selfOwnerRepo) {
      rows.push(...(await this.withoutSelfOwnerOnError(selfOwnerPublicRooms(this.selfOwnerRepo)
        .leftJoin('room.property', 'property')
        .select('room.id', 'id')
        .addSelect('property.district', 'district')
        .addSelect('(SELECT MIN(p.price) FROM self_owner_room_prices p WHERE p.room_id = room.id AND p.price > 0)', 'price_from')
        .addSelect(
          '(SELECT m.media_url FROM self_owner_room_medias m WHERE m.room_id = room.id ' +
            'ORDER BY m.is_cover DESC, m.sort_order ASC, m.id ASC LIMIT 1)',
          'cover',
        )
        .orderBy('room.created_at', 'DESC')
        .addOrderBy('room.id', 'DESC')
        .limit(AREA_CANDIDATES)
        .getRawMany<{ id: number | string; district: string | null; price_from: string | number | null; cover: string | null }>(), 'areas')));
    }
    const groups = new Map<string, { count: number; priceFrom: number | null; cover: string | null }>();
    for (const row of rows) {
      const area = areaOfDistrict(row.district);
      if (!area) continue;
      const price = row.price_from === null || row.price_from === undefined ? null : Number(row.price_from);
      const group = groups.get(area.slug) ?? { count: 0, priceFrom: null, cover: null };
      group.count += 1;
      if (price !== null && Number.isFinite(price) && (group.priceFrom === null || price < group.priceFrom)) group.priceFrom = price;
      if (!group.cover && row.cover) group.cover = row.cover;
      groups.set(area.slug, group);
    }
    return PUBLIC_AREAS.filter((area) => groups.has(area.slug))
      .map((area) => {
        const group = groups.get(area.slug)!;
        return {
          slug: area.slug,
          name: area.nameTh,
          region: area.region,
          transitLines: [...area.transitLines],
          roomCount: group.count,
          priceFrom: group.priceFrom,
          coverImageUrl: group.cover,
        };
      })
      .slice(0, take);
  }
}
