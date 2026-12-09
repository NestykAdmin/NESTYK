import { useState } from 'react';
import type { AgentRoomDetail } from '@nestyk/feature-listing';
import { useLocale } from '@nestyk/i18n';
import { setAgentRoomVisibility } from '../lib/agent-listings-api';
import { useRoomListingActions } from '../lib/room-listing-actions';

export function useAgentRoomListingActions({
  room, onEdit, onCancelEdit, onRoomChange, onSaved,
}: {
  room: AgentRoomDetail | null;
  onEdit: () => void;
  onCancelEdit: () => void;
  onRoomChange: (id: number, patch: Partial<AgentRoomDetail>) => void;
  onSaved?: () => void;
}) {
  const { t } = useLocale();
  // roomStatusCode here is derived from deals, not the stored room status the
  // API checks, so only the API's ROOM_RENTED answer hides the toggle.
  const [rentedRoomId, setRentedRoomId] = useState<number | null>(null);
  const actions = useRoomListingActions({
    room: room && {
      id: room.id,
      title: room.listingTitle || room.property?.name || room.roomId || t.agent.listings.details,
      published: room.visibility === 'published',
      occupied: rentedRoomId === room.id,
    },
    onEdit,
    setVisibility: async (visibility) => {
      if (!room) return;
      const saved = await setAgentRoomVisibility(room.id, visibility);
      onRoomChange(saved.id, { visibility: saved.visibility });
      onSaved?.();
    },
    onRented: () => {
      if (!room) return;
      setRentedRoomId(room.id);
      onSaved?.();
    },
  });

  return {
    ...actions,
    onPublishedLocked: () => {
      if (!room) return;
      onRoomChange(room.id, { visibility: 'published' });
      onSaved?.();
      actions.requestLockedEdit(onCancelEdit);
    },
  };
}
