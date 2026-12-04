import { useMemo, useSyncExternalStore } from 'react';
import type { DashboardSectionStatus } from '@nestyk/feature-listing';
import type { SelfOwnerViewing as SelfOwnerViewingRow, TenantBill } from '@nestyk/types';
import { createSelfOwnerRoomsDemo, useSelfOwnerRooms, type SelfOwnerRoom } from './self-owner-rooms';
import {
  createSelfOwnerContractsDemo,
  groupSelfOwnerContracts,
  ownerCanSign,
  rentRowsFromBills,
  selfOwnerContractStore,
  selfOwnerIncomeStore,
  selfOwnerRentForMonth,
  type SelfOwnerContract,
  type SelfOwnerMonth,
  type SelfOwnerRent,
  type SelfOwnerRentState,
} from './self-owner-contracts';

export type { SelfOwnerRoom, SelfOwnerRoomState } from './self-owner-rooms';

/**
 * Self owner Dashboard data (UI round, 19 Nov 2026, ClickUp z8rcteng6b).
 * No self owner API exists yet (docs/ROLE-CHANGE-PLAN.md 5.1), so the hook returns a demo snapshot.
 * When the API lands, only `useSelfOwnerDashboard` changes; the screens read this shape.
 */
// Rent rows live with the contracts (24 Nov 2026): the income page and this Dashboard read one demo set.
export type { SelfOwnerRent, SelfOwnerRentState } from './self-owner-contracts';
export type SelfOwnerWorkKind = 'overdue_rent' | 'new_interest' | 'awaiting_signature' | 'renewal';

export type SelfOwnerViewing = { id: string; startsAt: string; roomTitle: string; contactName: string };

export type SelfOwnerDashboardSnapshot = {
  isDemoPreview: boolean;
  greetingName: string;
  localDateLabel: string;
  currency: string;
  rooms: { status: DashboardSectionStatus; items: SelfOwnerRoom[] };
  rent: { status: DashboardSectionStatus; periodYear: number; periodMonth: number; items: SelfOwnerRent[] };
  todo: {
    status: DashboardSectionStatus;
    items: Array<{ kind: SelfOwnerWorkKind; count: number }>;
    /** Live data: the newest month with an overdue bill, where the overdue to-do opens the income page. */
    overdueMonth?: SelfOwnerMonth;
  };
  viewings: { status: DashboardSectionStatus; items: SelfOwnerViewing[] };
};

export type SelfOwnerLocale = 'th' | 'en' | 'ja' | 'zh';

/** How many rows each Dashboard list shows before "view all" (agent overview: 5 rooms, 4 appointments). */
export const SELF_OWNER_PREVIEW = { rooms: 5, rent: 5, viewings: 4 } as const;

export const SELF_OWNER_LOCALE_TAG: Record<SelfOwnerLocale, string> = {
  th: 'th-TH-u-ca-gregory',
  en: 'en-GB',
  ja: 'ja-JP',
  zh: 'zh-CN',
};

export function summarizeRooms(items: SelfOwnerRoom[]): { total: number; occupied: number; vacant: number } {
  const occupied = items.filter((room) => room.state === 'occupied').length;
  return { total: items.length, occupied, vacant: items.length - occupied };
}

export function summarizeRent(items: SelfOwnerRent[]): { total: number; received: number; overdue: number } {
  const sum = (state?: SelfOwnerRentState) =>
    items.filter((row) => !state || row.state === state).reduce((total, row) => total + row.amount, 0);
  return { total: sum(), received: sum('paid'), overdue: sum('overdue') };
}

/** YYYY-MM-DD of `date` in Bangkok. */
function bangkokYmd(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(date);
}

/** Deterministic demo data for the layout; never live data. */
export function createSelfOwnerDashboardDemoFixture(input: {
  greetingName: string;
  localDateLabel: string;
  now?: Date;
  /** The owner's rooms (the shared room store); defaults to the demo set. */
  rooms?: SelfOwnerRoom[];
  /** Load state of `rooms` (the API rooms once connected); the demo set is 'demo'. */
  roomsStatus?: DashboardSectionStatus;
}): SelfOwnerDashboardSnapshot {
  const now = input.now ?? new Date();
  const today = bangkokYmd(now);
  const [year, month] = today.split('-').map(Number);

  const rooms = input.rooms ?? createSelfOwnerRoomsDemo(now);
  // Rent this month and the contract to-dos come from the demo contracts (always demo, like the income page), so the
  // numbers here agree with the income page even when the rooms above are the owner's real rooms (24 Nov 2026).
  const contracts = createSelfOwnerContractsDemo(now);
  const rent: SelfOwnerRent[] = selfOwnerRentForMonth(contracts, year, month, now);

  const viewings: SelfOwnerViewing[] = [
    { id: 'v1', startsAt: `${today}T10:30:00+07:00`, roomTitle: 'ห้อง 2101', contactName: 'คุณกานต์' },
    { id: 'v2', startsAt: `${today}T16:00:00+07:00`, roomTitle: 'ห้อง 2101', contactName: 'Mr. Tanaka' },
  ];

  return {
    isDemoPreview: true,
    greetingName: input.greetingName,
    localDateLabel: input.localDateLabel,
    currency: 'THB',
    rooms: { status: input.roomsStatus ?? 'demo', items: rooms },
    rent: { status: 'demo', periodYear: year, periodMonth: month, items: rent },
    todo: {
      status: 'demo',
      items: [
        { kind: 'overdue_rent', count: rent.filter((row) => row.state === 'overdue').length },
        { kind: 'new_interest', count: rooms.reduce((total, room) => total + (room.interestCount ?? 0), 0) },
        { kind: 'awaiting_signature', count: contracts.filter((c) => c.status === 'awaiting_signature').length },
        { kind: 'renewal', count: renewalRoomCount(contracts) },
      ],
    },
    viewings: { status: 'demo', items: viewings },
  };
}

/** Rooms whose lease ends soon and have no renewal awaiting signature yet (contract kinds, Jom 24 Nov 2026). */
function renewalRoomCount(contracts: SelfOwnerContract[]): number {
  return groupSelfOwnerContracts(contracts).filter(
    (room) => room.status === 'ending_soon' && !room.contracts.some((c) => c.kind === 'renewal' && c.status === 'awaiting_signature'),
  ).length;
}

/** Every overdue bill of the owner's rooms, any month (the rows the income page shows as overdue month by month). */
export function overdueRentRows(bills: TenantBill[], today: string): Array<SelfOwnerRent & SelfOwnerMonth> {
  const periods = [...new Set(bills.map((bill) => bill.period))].sort();
  return periods.flatMap((period) => {
    const [year, month] = period.split('-').map(Number);
    return rentRowsFromBills(bills, year, month, today)
      .filter((row) => row.state === 'overdue')
      .map((row) => ({ ...row, year, month }));
  });
}

/** Two load states as one: an error or a load in progress wins, then available. */
function combined(...statuses: DashboardSectionStatus[]): DashboardSectionStatus {
  if (statuses.includes('error')) return 'error';
  if (statuses.includes('loading')) return 'loading';
  if (statuses.includes('not_configured')) return 'not_configured';
  return 'available';
}

/**
 * QA 4 Dec 2026: a signed-in owner's Dashboard on live data. Rent this month and the overdue to-do come from the
 * bills the income page reads (GET /bills/received), so both pages show the same numbers; contracts to sign and
 * renewals from the owner's contracts; today's viewings from GET /self-owner/viewings. The API has no interest count,
 * so "new interest" is left out.
 */
export function createSelfOwnerDashboardLive(input: {
  greetingName: string;
  localDateLabel: string;
  now?: Date;
  rooms: SelfOwnerRoom[];
  roomsStatus: DashboardSectionStatus;
  bills: { status: DashboardSectionStatus; bills: TenantBill[] };
  contracts: { status: DashboardSectionStatus; contracts: SelfOwnerContract[] };
  viewings: { status: DashboardSectionStatus; rows: SelfOwnerViewingRow[] };
}): SelfOwnerDashboardSnapshot {
  const now = input.now ?? new Date();
  const today = bangkokYmd(now);
  const [year, month] = today.split('-').map(Number);
  const billsReady = input.bills.status === 'available';
  const contractsReady = input.contracts.status === 'available';
  const overdue = billsReady ? overdueRentRows(input.bills.bills, today) : [];
  const newest = overdue.reduce<SelfOwnerMonth | undefined>(
    (best, row) => (!best || row.year * 12 + row.month > best.year * 12 + best.month ? { year: row.year, month: row.month } : best),
    undefined,
  );
  const contracts = contractsReady ? input.contracts.contracts : [];
  const viewings: SelfOwnerViewing[] = input.viewings.rows
    .filter((row) => row.status === 'scheduled' && bangkokYmd(new Date(row.scheduledAt)) === today)
    .map((row) => ({
      id: row.key,
      startsAt: row.scheduledAt,
      roomTitle: row.roomNumber ? `${row.roomTitle} · ${row.roomNumber}` : row.roomTitle,
      contactName: row.visitorName,
    }));
  return {
    isDemoPreview: false,
    greetingName: input.greetingName,
    localDateLabel: input.localDateLabel,
    currency: 'THB',
    rooms: { status: input.roomsStatus, items: input.rooms },
    rent: {
      status: combined(input.bills.status),
      periodYear: year,
      periodMonth: month,
      items: billsReady ? rentRowsFromBills(input.bills.bills, year, month, today) : [],
    },
    todo: {
      status: combined(input.bills.status, input.contracts.status),
      items: [
        { kind: 'overdue_rent', count: overdue.length },
        { kind: 'awaiting_signature', count: contracts.filter(ownerCanSign).length },
        { kind: 'renewal', count: renewalRoomCount(contracts) },
      ],
      overdueMonth: newest,
    },
    viewings: { status: combined(input.viewings.status), items: viewings },
  };
}

/**
 * The self owner Dashboard data. Signed out (the room store on its demo): the demo snapshot. Signed in: live data
 * from the room, contract and income stores (connected in app/index.tsx) and `viewings` (useSelfOwnerViewings).
 */
export function useSelfOwnerDashboard(input: {
  greetingName: string;
  locale: SelfOwnerLocale;
  /** The signed-in owner's account; the stores' data counts only when it is theirs. */
  accountKey?: string;
  viewings?: { status: DashboardSectionStatus; rows: SelfOwnerViewingRow[] };
}): SelfOwnerDashboardSnapshot {
  const { greetingName, locale, accountKey, viewings } = input;
  const { rooms, status: roomsStatus, isDemoPreview } = useSelfOwnerRooms();
  const income = useSyncExternalStore(selfOwnerIncomeStore.subscribe, selfOwnerIncomeStore.getState, selfOwnerIncomeStore.getState);
  const leases = useSyncExternalStore(selfOwnerContractStore.subscribe, selfOwnerContractStore.getState, selfOwnerContractStore.getState);
  return useMemo(() => {
    const localDateLabel = new Date().toLocaleDateString(SELF_OWNER_LOCALE_TAG[locale], {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'Asia/Bangkok',
    });
    if (isDemoPreview || accountKey === undefined) return createSelfOwnerDashboardDemoFixture({ greetingName, localDateLabel, rooms, roomsStatus });
    // Another account's data (a switch in progress) is not this owner's: show it loading.
    const own = (state: { source: string; accountKey?: string; status: DashboardSectionStatus }) =>
      state.source === 'api' && state.accountKey === accountKey ? state.status : 'loading';
    return createSelfOwnerDashboardLive({
      greetingName,
      localDateLabel,
      rooms,
      roomsStatus,
      bills: { status: own(income), bills: income.bills },
      contracts: { status: own(leases), contracts: leases.contracts },
      viewings: viewings ?? { status: 'loading', rows: [] },
    });
  }, [greetingName, locale, accountKey, rooms, roomsStatus, isDemoPreview, income, leases, viewings]);
}
