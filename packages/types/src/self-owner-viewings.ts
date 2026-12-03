/**
 * Self owner web «นัดดูห้อง» (Jom 2 Dec 2026): the viewings of the owner's rooms, read only. NESTYK books and runs
 * them; the owner sees when someone comes. Only confirmed (scheduled) and done viewings, and only the visitor's
 * first name: no surname, phone or email (NESTYK is the broker).
 */
export type SelfOwnerViewingStatus = "scheduled" | "done";

export type SelfOwnerViewing = {
  /** Unique in the list: `deal-<lead viewing id>` or `request-<viewing request id>`. */
  key: string;
  roomId: number;
  /** Project name, else the room's title. */
  roomTitle: string;
  roomNumber: string | null;
  scheduledAt: string;
  status: SelfOwnerViewingStatus;
  /** The visitor's first name only. */
  visitorFirstName: string;
};
