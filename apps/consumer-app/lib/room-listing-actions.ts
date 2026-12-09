import { useRef, useState } from 'react';
import { useLocale } from '@nestyk/i18n';

export type RoomListingVisibility = 'private' | 'published';

export function roomListingErrorCode(error: unknown): string | undefined {
  const code = error && typeof error === 'object' ? (error as { code?: unknown }).code : undefined;
  return typeof code === 'string' ? code : undefined;
}

type ListingRoom = {
  id: string | number;
  title: string;
  published: boolean;
  occupied: boolean;
};

type Intent = {
  roomId: ListingRoom['id'];
  step: 'publish' | 'unpublish' | 'locked';
  editAfter?: boolean;
  onCancel?: () => void;
};

export type RoomListingDialogProps = {
  title: string;
  paragraphs: string[];
  cancelLabel: string;
  confirmLabel: string | null;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onConfirm: () => void;
  testID: string;
};

export function useRoomListingActions({
  room,
  onEdit,
  setVisibility,
  onRented,
  hasRequiredPhotos = true,
}: {
  room: ListingRoom | null;
  onEdit: () => void;
  setVisibility: (visibility: RoomListingVisibility) => Promise<void>;
  onRented: () => void;
  hasRequiredPhotos?: boolean;
}) {
  const { t } = useLocale();
  const copy = t.selfOwnerRooms;
  const [intent, setIntent] = useState<Intent | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pending = useRef(false);
  const currentRoom = useRef<ListingRoom['id'] | undefined>(undefined);
  currentRoom.current = room?.id;
  const active = intent?.roomId === room?.id ? intent : null;

  const open = (next: Intent) => {
    setError(null);
    setIntent(next);
  };

  const requestLockedEdit = (onCancel?: () => void) => {
    if (room) open({ roomId: room.id, step: 'locked', editAfter: true, onCancel });
  };

  const requestEdit = () => {
    if (!room || pending.current) return;
    if (room.published) requestLockedEdit();
    else onEdit();
  };

  const requestToggle = () => {
    if (!room || room.occupied || pending.current) return;
    open({ roomId: room.id, step: room.published ? 'unpublish' : 'publish' });
  };

  const cancel = () => {
    if (pending.current) return;
    setIntent(null);
    active?.onCancel?.();
  };

  const confirm = async () => {
    if (!active || !room || pending.current || room.occupied) return;
    if (active.step === 'locked') {
      open({ ...active, step: 'unpublish' });
      return;
    }
    const publish = active.step === 'publish';
    if (publish && !hasRequiredPhotos) {
      setError(copy.publishNeedsPhotos);
      return;
    }

    pending.current = true;
    setBusy(true);
    setError(null);
    try {
      await setVisibility(publish ? 'published' : 'private');
      if (currentRoom.current !== active.roomId) return;
      setIntent(null);
      if (active.editAfter) onEdit();
    } catch (err) {
      if (currentRoom.current !== active.roomId) return;
      const code = roomListingErrorCode(err);
      if (code === 'ROOM_RENTED') onRented();
      setError(code === 'ROOM_RENTED' ? copy.occupiedNoToggle
        : code === 'PUBLISH_NEEDS_PHOTOS' ? copy.publishNeedsPhotos
        : copy.toggleFailed);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };

  const dialog = active && room ? {
    title: active.step === 'locked' ? t.agent.listings.editRoom
      : active.step === 'publish' ? copy.publishConfirmTitle : copy.unpublishConfirmTitle,
    paragraphs: active.step === 'locked' ? [copy.publishedLocked]
      : active.step === 'publish'
        ? [copy.publishConfirm.replace('{title}', () => room.title), copy.publishLocksEditing, copy.publishReviewDetails]
        : [copy.unpublishConfirm, copy.unpublishKeepsDeals, copy.unpublishCanRelist],
    cancelLabel: active.step === 'publish' ? copy.publishReview : t.common.cancel,
    confirmLabel: room.occupied ? null : active.step === 'locked' ? copy.unpublishAndEdit
      : active.step === 'publish' ? copy.publish : copy.unpublish,
    busy,
    error: error ?? (active.step === 'locked' && room.occupied ? copy.occupiedNoToggle : null),
    onClose: cancel,
    onConfirm: confirm,
  } : null;

  return {
    dialog,
    busy,
    toggleLabel: room?.published ? copy.unpublish : copy.publish,
    canToggle: Boolean(room && !room.occupied),
    requestEdit,
    requestLockedEdit,
    requestToggle,
  };
}
