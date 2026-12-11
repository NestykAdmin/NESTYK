import React from 'react';
import type { RoomListingDialogProps } from '../lib/room-listing-actions';
import { WebDialog } from './agent-web/ui/WebDialog';

export function RoomListingDialog({
  title, paragraphs, cancelLabel, confirmLabel, busy, error, onClose, onConfirm, testID,
}: RoomListingDialogProps) {
  return (
    <WebDialog
      open
      title={title}
      onClose={onClose}
      size="sm"
      testID={`${testID}-dialog`}
      footer={
        <>
          <button type="button" className="awu-btn" disabled={busy} onClick={onClose}>
            {cancelLabel}
          </button>
          {confirmLabel && (
            <button
              type="button"
              className="awu-btn awu-btn-primary"
              data-testid={`${testID}-confirm`}
              disabled={busy}
              aria-busy={busy}
              onClick={onConfirm}
            >
              {confirmLabel}
            </button>
          )}
        </>
      }
    >
      <div className="awu-dialog-desc">
        {paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
      </div>
      {error && <p className="awu-dialog-desc" role="alert">{error}</p>}
    </WebDialog>
  );
}
