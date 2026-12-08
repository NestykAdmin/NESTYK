import type { AgreementAttachment, AgreementAttachmentChecklist, RejectedAttachmentNotice } from "@nestyk/types";
import { fillTemplate } from "@nestyk/i18n";

export type AttachmentReviewCopy = {
  pending: string;
  accepted: string;
  rejected: string;
  rejectedWithNote: string;
};

/** One line under a file: whether the agent has checked it (`POST .../attachments/:documentId/review`). */
export function attachmentReviewText(document: AgreementAttachment, copy: AttachmentReviewCopy): string {
  if (document.reviewStatus === "accepted") return copy.accepted;
  if (document.reviewStatus === "rejected")
    return document.reviewNote?.trim() ? fillTemplate(copy.rejectedWithNote, { note: document.reviewNote.trim() }) : copy.rejected;
  return copy.pending;
}

/**
 * S49 (QA SIT 8 Dec 2026): the line on a locked attachments card. A cancelled or ended contract says so, not
 * "document created". An API without `lockReason` meant a generated document.
 */
export function attachmentLockText(
  reason: AgreementAttachmentChecklist["lockReason"],
  copy: { locked: string; lockedCancelled: string; lockedEnded: string },
): string {
  if (reason === "cancelled") return copy.lockedCancelled;
  if (reason === "ended") return copy.lockedEnded;
  return copy.locked;
}

/** The API reviews a file once, only while documents can still change, and only the current version. */
export function canReviewAttachment(document: AgreementAttachment, editable: boolean): boolean {
  return editable && document.isCurrent && document.reviewStatus === "pending";
}

/**
 * B3 (Aof, 21 Oct 2026): current attachments the agent rejected, so whoever signs knows before signing.
 * Signing is not blocked. Named by document type, or by file name when the type is unknown.
 */
export function rejectedAttachments(
  checklist: Pick<AgreementAttachmentChecklist, "documents" | "documentTypes"> | null | undefined,
): RejectedAttachmentNotice[] {
  if (!checklist) return [];
  return checklist.documents
    .filter((document) => document.isCurrent && document.reviewStatus === "rejected")
    .map((document) => ({
      name: checklist.documentTypes.find((type) => type.code === document.documentTypeCode)?.nameTh || document.fileName,
      note: document.reviewNote?.trim() || null,
    }));
}

export function coBrokeCorrectionUpload(checklist: AgreementAttachmentChecklist | null) {
  const subject = "property" as const;
  const documentTypeCode = "agent_commission_agreement";
  if (!checklist?.editable ||
    !checklist.requirements.some((item) => item.groupKey === "co_broke" &&
      item.subject === subject && item.documentTypeCodes.includes(documentTypeCode)) ||
    !checklist.documentTypes.some(({ code }) => code === documentTypeCode) ||
    !checklist.documents.some((doc) => doc.isCurrent && doc.reviewStatus === "rejected"))
    return null;

  const current = checklist.documents.filter((doc) =>
    doc.isCurrent && doc.subject === subject && doc.documentTypeCode === documentTypeCode);
  if (current.some((doc) => doc.reviewStatus !== "rejected")) return null;
  const replaced = current[0];
  return replaced
    ? { subject, documentTypeCode, supersedesDocumentId: replaced.id }
    : { subject, documentTypeCode };
}
