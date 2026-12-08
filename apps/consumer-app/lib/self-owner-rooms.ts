import { useMemo, useSyncExternalStore } from 'react';
import type {
  ContractTypeOption,
  CreateRoomWizardSubmitData,
  DashboardSectionStatus,
  PropertyTypeOption,
  RoomPhoto,
  RoomTypeOption,
} from '@nestyk/feature-listing';
import type { FacilityOption } from '@nestyk/types';

/**
 * Self owner rooms (UI round, 19 Nov 2026, ClickUp z8rcteng6c). One room set shared by the Dashboard and the rooms
 * page: demo rooms until the app connects the self owner API (`selfOwnerRoomStore.connect`).
 */
export type SelfOwnerRoomState = 'occupied' | 'listed' | 'unlisted';

export type SelfOwnerRoom = {
  id: string;
  title: string;
  project: string;
  monthlyRent: number;
  state: SelfOwnerRoomState;
  /** 0 = studio */
  bedrooms: number;
  sizeSqm: number;
  /** ISO timestamp */
  updatedAt: string;
  /** ISO timestamp the room was created (API rooms); its year is part of the room UID. */
  createdAt?: string;
  tenantName?: string;
  /** ISO date (YYYY-MM-DD) */
  leaseEndsAt?: string;
  interestCount?: number;
  /** Cover photo (API rooms). */
  coverUrl?: string;
};

export type SelfOwnerRoomFilter = 'all' | SelfOwnerRoomState;
export type SelfOwnerRoomSort = 'updated_desc' | 'updated_asc' | 'rent_asc' | 'rent_desc';
/** Table columns that sort (web table view sorts from the column headers, like the agent rooms page). */
export type SelfOwnerSortColumn = 'rent' | 'updated';

export const SELF_OWNER_ROOMS_PAGE_SIZE = 10;
/** Web rooms page: 24 a page, like the agent rooms page (6 rows of the 4-column card grid). */
export const SELF_OWNER_ROOMS_WEB_PAGE_SIZE = 24;

/**
 * Filters of the web rooms page (Jom 20 Nov 2026): the ones the demo rooms have, with the agent's names and values.
 * `bedrooms` '0' = studio, '4' = 4 or more; prices are plain digit strings, '' = no limit.
 */
export type SelfOwnerRoomFilters = { bedrooms: string; minPrice: string; maxPrice: string };
export const EMPTY_SELF_OWNER_FILTERS: SelfOwnerRoomFilters = { bedrooms: '', minPrice: '', maxPrice: '' };
export const SELF_OWNER_BEDROOM_FILTERS = ['0', '1', '2', '3', '4'];

/** Chips on the toolbar: bedrooms is one, the rent range (either end) is one. */
export function activeSelfOwnerFilterCount(filters: SelfOwnerRoomFilters): number {
  return (filters.bedrooms ? 1 : 0) + (filters.minPrice || filters.maxPrice ? 1 : 0);
}

const priceOf = (text: string): number | null => (text && Number.isFinite(Number(text)) ? Number(text) : null);

export function applySelfOwnerRoomFilters(rooms: SelfOwnerRoom[], filters: SelfOwnerRoomFilters): SelfOwnerRoom[] {
  const beds = filters.bedrooms === '' ? null : Number(filters.bedrooms);
  const min = priceOf(filters.minPrice);
  const max = priceOf(filters.maxPrice);
  return rooms.filter(
    (room) =>
      (beds == null || (beds >= 4 ? room.bedrooms >= 4 : room.bedrooms === beds)) &&
      (min == null || room.monthlyRent >= min) &&
      (max == null || room.monthlyRent <= max),
  );
}

type DemoRoom = Omit<SelfOwnerRoom, 'updatedAt' | 'leaseEndsAt'> & { updatedDaysAgo: number; leaseEnds?: [yearOffset: number, monthDay: string] };

const DEMO_ROOMS: DemoRoom[] = [
  { id: 'r1', title: 'ห้อง 1204', project: 'Ideo Q สยาม-ราชเทวี', monthlyRent: 18000, state: 'occupied', bedrooms: 1, sizeSqm: 34, tenantName: 'ณัฐวุฒิ ใจดี', leaseEnds: [1, '03-31'], updatedDaysAgo: 12 },
  { id: 'r2', title: 'ห้อง 805', project: 'Life One Wireless', monthlyRent: 25000, state: 'occupied', bedrooms: 1, sizeSqm: 42, tenantName: 'Emily Carter', leaseEnds: [0, '12-31'], updatedDaysAgo: 2 },
  { id: 'r3', title: 'เพนต์เฮาส์ชั้น 32 วิวแม่น้ำเจ้าพระยา ห้องมุม 3 ห้องนอน', project: 'Four Seasons Private Residences', monthlyRent: 185000, state: 'occupied', bedrooms: 3, sizeSqm: 245, tenantName: 'สมศักดิ์ วงศ์ทอง', leaseEnds: [1, '08-15'], updatedDaysAgo: 30 },
  { id: 'r4', title: 'ห้อง 417', project: 'The Base พระราม 9', monthlyRent: 15500, state: 'occupied', bedrooms: 1, sizeSqm: 28, tenantName: 'ปิยะนุช แสงทอง', leaseEnds: [1, '05-31'], updatedDaysAgo: 7 },
  { id: 'r5', title: 'ห้อง 2101', project: 'Noble Ploenchit', monthlyRent: 42000, state: 'listed', bedrooms: 2, sizeSqm: 68, interestCount: 3, updatedDaysAgo: 0 },
  { id: 'r6', title: 'ห้อง 309', project: 'Aspire สาทร-ท่าพระ', monthlyRent: 12000, state: 'unlisted', bedrooms: 0, sizeSqm: 24, updatedDaysAgo: 45 },
  { id: 'r7', title: 'ห้อง 1510', project: 'Rhythm สุขุมวิท 36-38', monthlyRent: 28000, state: 'occupied', bedrooms: 1, sizeSqm: 45, tenantName: 'Kenji Watanabe', leaseEnds: [1, '01-31'], updatedDaysAgo: 18 },
  { id: 'r8', title: 'ห้อง 702', project: 'Lumpini Suite ดินแดง', monthlyRent: 9500, state: 'occupied', bedrooms: 0, sizeSqm: 23, tenantName: 'ธนพล ศรีสุข', leaseEnds: [1, '06-30'], updatedDaysAgo: 60 },
  { id: 'r9', title: 'ห้อง 1803', project: 'Noble Revo สยาม', monthlyRent: 35000, state: 'listed', bedrooms: 1, sizeSqm: 48, interestCount: 1, updatedDaysAgo: 4 },
  { id: 'r10', title: 'ห้อง 2208', project: 'Ashton อโศก', monthlyRent: 55000, state: 'occupied', bedrooms: 2, sizeSqm: 70, tenantName: 'Li Wei', leaseEnds: [1, '02-28'], updatedDaysAgo: 9 },
  { id: 'r11', title: 'ห้อง 612', project: 'Ideo Mobi พญาไท', monthlyRent: 16000, state: 'occupied', bedrooms: 1, sizeSqm: 30, tenantName: 'วรรณา ทองดี', leaseEnds: [1, '04-30'], updatedDaysAgo: 21 },
  { id: 'r12', title: 'ห้อง 1106', project: 'Supalai Premier อโศก', monthlyRent: 22000, state: 'listed', bedrooms: 1, sizeSqm: 40, interestCount: 0, updatedDaysAgo: 1 },
  { id: 'r13', title: 'ห้อง 905', project: 'The Line จตุจักร-หมอชิต', monthlyRent: 19500, state: 'occupied', bedrooms: 1, sizeSqm: 35, tenantName: 'Sarah Kim', leaseEnds: [1, '10-31'], updatedDaysAgo: 40 },
  { id: 'r14', title: 'ห้อง 2502', project: 'Park Origin พระราม 4', monthlyRent: 31000, state: 'unlisted', bedrooms: 1, sizeSqm: 41, updatedDaysAgo: 3 },
];

/** Deterministic demo rooms; never live data. */
export function createSelfOwnerRoomsDemo(now: Date = new Date()): SelfOwnerRoom[] {
  const year = Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok', year: 'numeric' }).format(now));
  return DEMO_ROOMS.map(({ updatedDaysAgo, leaseEnds, ...room }) => ({
    ...room,
    updatedAt: new Date(now.getTime() - updatedDaysAgo * 86_400_000).toISOString(),
    ...(leaseEnds ? { leaseEndsAt: `${year + leaseEnds[0]}-${leaseEnds[1]}` } : {}),
  }));
}

const tieBreak = (a: SelfOwnerRoom, b: SelfOwnerRoom) => a.id.localeCompare(b.id, 'en', { numeric: true });

/** Demo rooms have prefixed local IDs and must not be reported as real rooms. */
/**
 * SO = self owner room: the year it was created in Thailand (UTC+7) + the 6-digit room ID, e.g. SO-26000022. The same
 * rule as formatRoomUid in feature-listing (kept here so this store does not load the listing UI package).
 */
export function selfOwnerRoomUid(room: Pick<SelfOwnerRoom, 'id' | 'createdAt'>): string | null {
  const time = room.createdAt ? Date.parse(room.createdAt) : NaN;
  if (!/^[1-9]\d{0,9}$/.test(room.id) || Number(room.id) > 2147483647 || !Number.isFinite(time)) return null;
  const year = String(new Date(time + 7 * 60 * 60 * 1000).getUTCFullYear() % 100).padStart(2, '0');
  return `SO-${year}${room.id.padStart(6, '0')}`;
}

/** Search by exact UID or by room, project or tenant, then filter by state and sort. */
export function filterSelfOwnerRooms(
  rooms: SelfOwnerRoom[],
  q: string,
  filter: SelfOwnerRoomFilter,
  sort: SelfOwnerRoomSort,
): SelfOwnerRoom[] {
  const needle = q.trim().toLowerCase();
  // A UID is found as shown (SO-26000022) or by the plain room ID (SO-22); 8 or more digits read as the shown UID.
  const uid = needle.match(/^(nk|so)-(\d{1,12})$/);
  const uidSearch = Boolean(uid);
  const uidMatches = (room: SelfOwnerRoom) => {
    const shown = selfOwnerRoomUid(room);
    if (!uid || uid[1] !== 'so' || !shown) return false;
    return uid[2].length >= 8 ? shown.toLowerCase() === needle : Number(uid[2]) > 0 && Number(room.id) === Number(uid[2]);
  };
  const out = rooms.filter(
    (room) =>
      (filter === 'all' || room.state === filter) &&
      (!needle || (uidSearch
        ? uidMatches(room)
        : [room.title, room.project, room.tenantName ?? ''].some((text) => text.toLowerCase().includes(needle)))),
  );
  if (sort === 'rent_asc') return out.sort((a, b) => a.monthlyRent - b.monthlyRent || tieBreak(a, b));
  if (sort === 'rent_desc') return out.sort((a, b) => b.monthlyRent - a.monthlyRent || tieBreak(a, b));
  if (sort === 'updated_asc') return out.sort((a, b) => Date.parse(a.updatedAt) - Date.parse(b.updatedAt) || tieBreak(a, b));
  return out.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt) || tieBreak(a, b));
}

export function sortToColumn(sort: SelfOwnerRoomSort): { key: SelfOwnerSortColumn; direction: 'asc' | 'desc' } {
  const [key, direction] = sort.split('_') as [SelfOwnerSortColumn, 'asc' | 'desc'];
  return { key, direction };
}

/** Header click → room sort; a column without a sort falls back to newest first. */
export function columnToSort(key: string, direction: 'asc' | 'desc'): SelfOwnerRoomSort {
  return key === 'rent' || key === 'updated' ? (`${key}_${direction}` as SelfOwnerRoomSort) : 'updated_desc';
}

/** Pager buttons like the agent rooms page: every page up to 7, else first · around the current page · last, with gaps (null). */
export function pageButtons(page: number, pages: number): Array<number | null> {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const lo = Math.max(1, Math.min(page - 1, pages - 2));
  const hi = lo + 2;
  const window = [lo, lo + 1, hi];
  return [
    ...(lo > 1 ? [1] : []),
    ...(lo > 2 ? [null] : []),
    ...window,
    ...(hi < pages - 1 ? [null] : []),
    ...(hi < pages ? [pages] : []),
  ];
}

export function countSelfOwnerRooms(rooms: SelfOwnerRoom[]): Record<SelfOwnerRoomFilter, number> {
  const count = (state: SelfOwnerRoomState) => rooms.filter((room) => room.state === state).length;
  return { all: rooms.length, occupied: count('occupied'), listed: count('listed'), unlisted: count('unlisted') };
}

/** 1-based page kept inside the results (back to page 1 when a filter leaves fewer pages). */
export function clampPage(page: number, total: number, size: number = SELF_OWNER_ROOMS_PAGE_SIZE): number {
  const pages = Math.max(1, Math.ceil(total / size));
  return Math.min(Math.max(1, Math.floor(page) || 1), pages);
}

/**
 * What the store needs from the self owner API (lib/self-owner-rooms-api.ts). Kept as an interface so this file stays
 * free of network code and the tests can hand in a fake.
 */
export interface SelfOwnerRoomsBackend {
  list(): Promise<SelfOwnerRoom[]>;
  setVisibility(id: string, visibility: 'private' | 'published'): Promise<SelfOwnerRoomState>;
  /** One room as the listing form's data (edit and the detail view). */
  detail(id: string): Promise<CreateRoomWizardSubmitData>;
  /** New room (no id) or replace one; resolves to the room's id. */
  save(id: string | undefined, data: CreateRoomWizardSubmitData): Promise<string>;
  options(): Promise<SelfOwnerRoomOptions>;
  uploadPhoto(photo: RoomPhoto): Promise<string>;
}

/** The four choice lists of the listing form. */
export type SelfOwnerRoomOptions = {
  propertyTypes: PropertyTypeOption[];
  contractTypes: ContractTypeOption[];
  roomTypes: RoomTypeOption[];
  facilities: FacilityOption[];
};

type RoomStoreState = { source: 'demo' | 'api'; status: DashboardSectionStatus; rooms: SelfOwnerRoom[] };

/**
 * The owner's rooms, shared by the Dashboard and the rooms page. Demo rooms until the app connects the self owner
 * API (20 Nov 2026, D4); connected, it holds the signed-in owner's rooms and local changes until the next load.
 */
function createRoomStore() {
  let state: RoomStoreState = { source: 'demo', status: 'demo', rooms: createSelfOwnerRoomsDemo() };
  let backend: SelfOwnerRoomsBackend | null = null;
  let accountKey: string | null = null;
  let loadId = 0;
  // Changes made while a load is on its way (a toggle, a save); laid over its result so it cannot undo them.
  let changedDuringLoad: Map<string, Partial<SelfOwnerRoom>> | null = null;
  const listeners = new Set<() => void>();
  const set = (next: Partial<RoomStoreState>) => {
    state = { ...state, ...next };
    listeners.forEach((listener) => listener());
  };
  const load = async (): Promise<void> => {
    if (!backend) return;
    const id = ++loadId;
    const source = backend;
    changedDuringLoad = new Map();
    try {
      const loaded = await source.list();
      if (id !== loadId || backend !== source) return;
      const changed = changedDuringLoad ?? new Map<string, Partial<SelfOwnerRoom>>();
      changedDuringLoad = null;
      const rooms = loaded.map((room) => (changed.has(room.id) ? { ...room, ...changed.get(room.id), id: room.id } : room));
      // A room added while loading that the list does not have yet.
      for (const [roomId, patch] of changed) {
        if (!rooms.some((room) => room.id === roomId) && 'title' in patch) rooms.push(patch as SelfOwnerRoom);
      }
      set({ status: 'available', rooms });
    } catch {
      if (id !== loadId || backend !== source) return;
      changedDuringLoad = null;
      set({ status: 'error' });
    }
  };
  return {
    get: (): SelfOwnerRoom[] => state.rooms,
    getState: (): RoomStoreState => state,
    backend: (): SelfOwnerRoomsBackend | null => backend,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    add(room: SelfOwnerRoom): void {
      changedDuringLoad?.set(room.id, room);
      set({ rooms: [...state.rooms.filter((item) => item.id !== room.id), room] });
    },
    update(id: string, patch: Partial<SelfOwnerRoom>): void {
      if (changedDuringLoad) changedDuringLoad.set(id, { ...changedDuringLoad.get(id), ...patch });
      set({ rooms: state.rooms.map((room) => (room.id === id ? { ...room, ...patch, id } : room)) });
    },
    /** Use the API for this account; the same account again is a no-op, another account loads its own rooms. */
    connect(next: SelfOwnerRoomsBackend, account: string): void {
      if (backend === next && accountKey === account) return;
      backend = next;
      accountKey = account;
      set({ source: 'api', status: 'loading', rooms: [] });
      void load();
    },
    /** Load the rooms again (after a save, or pull to refresh); nothing to do on the demo. */
    refresh: (): Promise<void> => load(),
    /** Signed out: back to the demo rooms. */
    disconnect(now: Date = new Date()): void {
      backend = null;
      accountKey = null;
      loadId++;
      changedDuringLoad = null;
      set({ source: 'demo', status: 'demo', rooms: createSelfOwnerRoomsDemo(now) });
    },
    /** Back to the 14 demo rooms, not connected (tests). */
    reset(now: Date = new Date()): void {
      backend = null;
      accountKey = null;
      loadId++;
      changedDuringLoad = null;
      set({ source: 'demo', status: 'demo', rooms: createSelfOwnerRoomsDemo(now) });
    },
  };
}

export const selfOwnerRoomStore = createRoomStore();

/** A rented room stays listed off the public site; only listed / unlisted rooms switch. */
export function canToggleListing(room: SelfOwnerRoom): boolean {
  return room.state !== 'occupied';
}

/** Reasons the self owner API gives for a refusal the owner can act on (body `code`); the app words each itself. */
export type SelfOwnerRoomErrorCode = 'PUBLISH_NEEDS_PHOTOS' | 'ROOM_RENTED' | 'LISTED_ROOM_NEEDS_PHOTOS';
const ROOM_ERROR_CODES: readonly string[] = ['PUBLISH_NEEDS_PHOTOS', 'ROOM_RENTED', 'LISTED_ROOM_NEEDS_PHOTOS'];

export function selfOwnerRoomErrorCode(error: unknown): SelfOwnerRoomErrorCode | null {
  const code = error && typeof error === 'object' ? (error as { code?: unknown }).code : undefined;
  return typeof code === 'string' && ROOM_ERROR_CODES.includes(code) ? (code as SelfOwnerRoomErrorCode) : null;
}

export type ToggleListingResult = { ok: true } | { ok: false; error?: unknown };

/**
 * Listed <-> unlisted for one room; a rented or unknown room is left as is. Connected, the API decides (it refuses a
 * room with fewer than 5 photos) and the room changes only when it agrees; on the demo it changes at once.
 */
export function toggleListing(id: string, now: Date = new Date()): Promise<ToggleListingResult> {
  const room = selfOwnerRoomStore.get().find((item) => item.id === id);
  if (!room || !canToggleListing(room)) return Promise.resolve({ ok: false });
  const visibility = room.state === 'listed' ? 'private' : 'published';
  const backend = selfOwnerRoomStore.backend();
  if (!backend) {
    selfOwnerRoomStore.update(id, { state: visibility === 'published' ? 'listed' : 'unlisted', updatedAt: now.toISOString() });
    return Promise.resolve({ ok: true });
  }
  return backend.setVisibility(id, visibility).then(
    (state): ToggleListingResult => {
      selfOwnerRoomStore.update(id, { state, updatedAt: now.toISOString() });
      return { ok: true };
    },
    (error): ToggleListingResult => ({ ok: false, error }),
  );
}

/** The owner's rooms: the demo until the app connects the API, then the signed-in owner's rooms. */
export function useSelfOwnerRooms(): { status: DashboardSectionStatus; rooms: SelfOwnerRoom[]; isDemoPreview: boolean } {
  const state = useSyncExternalStore(selfOwnerRoomStore.subscribe, selfOwnerRoomStore.getState, selfOwnerRoomStore.getState);
  return useMemo(() => ({ status: state.status, rooms: state.rooms, isDemoPreview: state.source === 'demo' }), [state]);
}
