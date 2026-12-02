import { useEffect, useState } from 'react';
import type { LeadViewing, SelfOwnerViewing } from '@nestyk/types';
import { apiGet } from './api';

/**
 * Self owner «นัดดูห้อง» (Jom 2 Dec 2026): the viewings NESTYK booked on the owner's rooms, read only
 * (GET /self-owner/viewings: confirmed and done, first names only). The page is the agent calendar in read-only
 * mode, so each row is shaped as the calendar's LeadViewing; nothing here can edit it.
 */
export function listSelfOwnerViewings(): Promise<SelfOwnerViewing[]> {
  return apiGet('/self-owner/viewings');
}

/** The calendar's row: the visitor's first name is the "lead" name; ids are positions (rows are never saved back). */
export function selfOwnerViewingRows(rows: SelfOwnerViewing[], visitorLabel: string): LeadViewing[] {
  return rows.map((row, index) => ({
    id: index + 1,
    leadId: 0,
    leadName: visitorLabel.replace('{name}', row.visitorFirstName),
    rentRoomId: row.roomId,
    roomKind: 'self_owner',
    roomTitle: row.roomTitle,
    roomNumber: row.roomNumber,
    scheduledAt: row.scheduledAt,
    status: row.status,
    note: null,
    createdAt: row.scheduledAt,
  }));
}

type Status = 'loading' | 'available' | 'error';

/** A response belongs only to the account and refresh that asked for it (same rule as the agent calendar). */
export function useSelfOwnerViewings({ enabled, accountId, refreshToken, onSettled }: {
  enabled: boolean;
  accountId: string | null;
  refreshToken: number;
  onSettled?: (token: number) => void;
}): { status: Status; rows: SelfOwnerViewing[] } {
  const [result, setResult] = useState<{ accountId: string; refreshToken: number; status: Status; rows: SelfOwnerViewing[] } | null>(null);
  useEffect(() => {
    if (!enabled || !accountId) {
      setResult(null);
      return;
    }
    let active = true;
    listSelfOwnerViewings()
      .then((rows) => { if (active) setResult({ accountId, refreshToken, status: 'available', rows }); })
      .catch(() => { if (active) setResult({ accountId, refreshToken, status: 'error', rows: [] }); })
      .finally(() => { if (active) onSettled?.(refreshToken); });
    return () => { active = false; };
  }, [enabled, accountId, refreshToken, onSettled]);
  return enabled && accountId && result?.accountId === accountId && result.refreshToken === refreshToken
    ? { status: result.status, rows: result.rows }
    : { status: 'loading', rows: [] };
}
