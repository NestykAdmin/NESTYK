import React, { useEffect, useRef, useState } from 'react';
import { localizedError, useLocale } from '@nestyk/i18n';
import type { LeadViewing } from '@nestyk/types';
import { createLeadViewing, listAgentViewings, updateLeadViewing } from '../../lib/agent-leads-api';
import { calendarDateKey, calendarLocalDate } from '../../lib/agent-calendar-demo';
import { WebDialog } from './ui/WebDialog';
import type { AdminDealViewingDialogProps } from './AdminDealViewingDialog.types';
import './admin-viewing-requests.css';
import './admin-deal-viewing.css';

function timeKey(date: Date) {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/** Review R3 #2 (Mos 4 Dec 2026): a viewing copied from a viewing request is found by this note; the API locks it. */
export const REQUEST_VIEWING_NOTE = /^จากคำร้องนัดดูห้อง #\d+$/;

function initialDate(viewing: AdminDealViewingDialogProps['viewing']) {
  if (viewing) return new Date(viewing.scheduledAt);
  const at = new Date();
  at.setHours(at.getHours() + 1, 0, 0, 0);
  return at;
}

export function AdminDealViewingDialog({ leadId, roomId, viewing, onClose, onSaved }: AdminDealViewingDialogProps) {
  const { t, locale } = useLocale();
  const copy = t.agent.leads.viewing;
  const [initial] = useState(() => initialDate(viewing));
  const [date, setDate] = useState(() => calendarDateKey(initial));
  const [time, setTime] = useState(() => timeKey(initial));
  const [note, setNote] = useState(viewing?.note ?? '');
  const noteLocked = REQUEST_VIEWING_NOTE.test(viewing?.note ?? '');
  const [dayViewings, setDayViewings] = useState<LeadViewing[] | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const viewingId = viewing?.id;

  useEffect(() => {
    if (!date) return;
    let active = true;
    setDayViewings(null);
    const start = calendarLocalDate(date);
    start.setHours(0, 0, 0, 0);
    const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1);
    listAgentViewings(start.toISOString(), end.toISOString())
      .then((rows) => {
        if (active) setDayViewings(rows.filter((row) => row.status === 'scheduled' && row.id !== viewingId));
      })
      .catch(() => {
        if (active) setDayViewings([]);
      });
    return () => { active = false; };
  }, [date, viewingId]);

  const selectedAt = date && time ? new Date(`${date}T${time}`).getTime() : NaN;
  const past = selectedAt <= Date.now();
  const near = dayViewings?.find((row) => Math.abs(new Date(row.scheduledAt).getTime() - selectedAt) < 60 * 60 * 1000);
  const canSave = Number.isFinite(selectedAt) && !past && dayViewings !== null;

  const submit = async () => {
    if (saving.current || (confirmCancel ? !viewing : !canSave || selectedAt <= Date.now())) return;
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      if (confirmCancel && viewing) {
        onSaved(await updateLeadViewing(viewing.id, { status: 'cancelled' }));
        return;
      }
      const scheduledAt = new Date(selectedAt).toISOString();
      const saved = viewing
        ? await updateLeadViewing(viewing.id, noteLocked ? { scheduledAt } : { scheduledAt, note: note.trim() || null })
        : await createLeadViewing(leadId, { rentRoomId: roomId, scheduledAt, note: note.trim() || null });
      onSaved(saved);
    } catch (err) {
      setError(localizedError(err, confirmCancel ? copy.cancelError : copy.saveError, locale));
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };

  return (
    <WebDialog
      open
      size="sm"
      title={confirmCancel ? copy.cancelConfirm : viewing ? copy.editTitle : copy.title}
      onClose={() => { if (!saving.current) onClose(); }}
      testID="admin-deal-viewing"
      footer={
        <>
          {confirmCancel ? (
            <button type="button" className="awu-btn" disabled={busy} onClick={() => {
              setError('');
              setConfirmCancel(false);
            }}>
              {copy.keep}
            </button>
          ) : viewing ? (
            <button type="button" className="awu-btn" disabled={busy} onClick={() => {
              setError('');
              setConfirmCancel(true);
            }}>
              {copy.cancel}
            </button>
          ) : null}
          <button type="button" className="awu-btn awu-btn-primary" disabled={busy || (!confirmCancel && !canSave)} onClick={() => void submit()}>
            {busy ? t.common.loading : confirmCancel ? copy.cancel : viewing ? copy.saveChange : copy.save}
          </button>
        </>
      }
    >
      {!confirmCancel ? (
        <>
          <div className="avr-grid2">
            <label className="avr-field">
              <span>{copy.date}</span>
              <input type="date" min={calendarDateKey(new Date())} value={date} disabled={busy} onChange={(event) => {
                setDayViewings(null);
                setDate(event.target.value);
                setError('');
              }} />
            </label>
            <label className="avr-field">
              <span>{copy.time}</span>
              <input type="time" step={900} value={time} disabled={busy} onChange={(event) => {
                setTime(event.target.value);
                setError('');
              }} />
            </label>
          </div>
          <label className="avr-field">
            <span>{copy.notePlaceholder}</span>
            <textarea rows={2} maxLength={500} value={note} disabled={busy || noteLocked} onChange={(event) => setNote(event.target.value)} />
          </label>
          {past ? <p className="avr-notice is-error" role="alert">{copy.timePast}</p> : null}
          {!past && near ? (
            <p className="admin-deal-viewing-warning" role="status">
              {(near.rentRoomId === roomId ? copy.nearViewingSameRoom : copy.nearViewing)
                .replace('{time}', timeKey(new Date(near.scheduledAt)))}
            </p>
          ) : null}
          {date ? (
            <div className="admin-deal-viewing-day">
              <strong>{copy.dayViewings}</strong>
              {dayViewings == null ? <p>{t.common.loading}</p> : dayViewings.length ? (
                <ul>{dayViewings.map((row) => (
                  <li key={row.id}>{timeKey(new Date(row.scheduledAt))} · {row.leadName} · {row.roomTitle}</li>
                ))}</ul>
              ) : <p>{copy.noDayViewings}</p>}
            </div>
          ) : null}
        </>
      ) : null}
      {error ? <p className="avr-notice is-error" role="alert">{error}</p> : null}
    </WebDialog>
  );
}
