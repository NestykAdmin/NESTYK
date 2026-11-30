export interface AdminViewingRequestsPageProps {
  /** The number of new requests, for the count on the admin menu item. */
  onNewCount?: (count: number) => void;
  /** C2.4: "สร้างดีล" made (or found) NESTYK's lead of a self owner room request the admins took; open it. */
  onOpenDeal?: (lead: import("@nestyk/types").AgentLead) => void;
}
