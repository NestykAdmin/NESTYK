import React, { useState } from 'react';
import { useLocale } from '@nestyk/i18n';
import { LeadRoomViewingBanner } from '../LeadRoomViewingBanner';
import { AdminDealViewingDialog } from './AdminDealViewingDialog';
import type { AdminDealRoomCardProps } from './AdminDealRoomCard.types';
import './ui/agent-web-ui.css';
import './admin-deal-viewing.css';

/**
 * C2 (admin web): the room of a NESTYK deal, with its viewing and the deal's buttons in the card (the agent keeps the
 * app's bottom bar and sheets). Same rules as LeadRoomActions: no action while the viewings load or once the lead is
 * booked or lost; booking needs a viewing (scheduled or done); a booked lead opens its tenant.
 */
export function AdminDealRoomCard({ lead, room, viewing, ready, onViewingSaved, onBook, onOpenTenant }: AdminDealRoomCardProps) {
  const { t } = useLocale();
  const copy = t.agent.leads.viewing;
  const [viewingOpen, setViewingOpen] = useState(false);
  const actionsDisabled = !ready || lead.status === 'booked' || lead.status === 'lost';
  const bookedTenantId = lead.status === 'booked' && (lead.rentRoomId ?? lead.selfOwnerRoomId) === room.id ? lead.tenantId : null;
  const canBook = !!viewing || room.viewed;
  return (
    <>
      <section className="admin-deal-room-card">
        <div>
          <h2>{room.property}</h2>
          {room.room ? <p>{copy.roomNumber.replace('{number}', room.room)}</p> : null}
          {room.bookedBy && lead.status !== 'booked' ? <p>{t.agent.tenants.reserveTaken.replace('{name}', room.bookedBy)}</p> : null}
        </div>
        <LeadRoomViewingBanner viewing={viewing} />
        <div className="admin-deal-room-actions">
          {bookedTenantId ? (
            <button type="button" className="awu-btn awu-btn-primary" onClick={() => onOpenTenant(bookedTenantId)}>
              {t.agent.leads.bookedOpenTenant}
            </button>
          ) : (
            <>
              <button
                type="button"
                className={canBook ? 'awu-btn' : 'awu-btn awu-btn-primary'}
                disabled={actionsDisabled}
                onClick={() => setViewingOpen(true)}
              >
                {viewing ? copy.editTitle : copy.book}
              </button>
              {canBook ? (
                <button type="button" className="awu-btn awu-btn-primary" disabled={actionsDisabled} onClick={onBook}>
                  {copy.reserve}
                </button>
              ) : null}
            </>
          )}
        </div>
      </section>
      {viewingOpen ? (
        <AdminDealViewingDialog
          leadId={lead.id}
          roomId={room.id}
          viewing={viewing}
          onClose={() => setViewingOpen(false)}
          onSaved={(saved) => {
            setViewingOpen(false);
            onViewingSaved(saved);
          }}
        />
      ) : null}
    </>
  );
}
