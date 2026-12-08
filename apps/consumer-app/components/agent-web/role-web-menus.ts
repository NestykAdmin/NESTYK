import type { AppIconName } from "@nestyk/ui/native";
import type { WorkspaceNavItem, WorkspaceNavSection } from "./AgentWorkspace.types";

/**
 * Web sidebars of the admin and the self owner (Mos 18 Nov 2026, canvas page "setting" A1 and O1).
 * Only the overview works yet (admin: also the viewing request queue, plan step 3, Mos 24 Nov 2026); every other
 * item shows "coming soon" (admin pages are samples, plan 3.5;
 * self_owner is round 2 of docs/ROLE-CHANGE-PLAN.md with sample menus only). Pure: no React.
 */
export interface RoleWebMenuCopy {
  comingSoon: string;
  dashboard: string;
  services: string;
  drawer: { users: string; tickets: string; system: string; audit: string; opsSettings: string };
  admin: { main: string; viewing: { menu: string; newCount: string }; deals: { group: string; menu: string; tenants: string } };
  selfOwner: {
    main: string;
    money: string;
    listings: string;
    /** Sub menu of "listings" (Jom 20 Nov 2026), like the agent's Listing group. */
    listingsView: string;
    listingsCreate: string;
    interested: string;
    viewings: string;
    tenants: string;
    contracts: string;
    billsIncome: string;
    repairs: string;
  };
}

function soon(id: string, icon: AppIconName, label: string, comingSoon: string): WorkspaceNavItem {
  return { id, icon, label, disabled: true, badge: comingSoon, title: `${label} · ${comingSoon}`, onPress: () => {} };
}

function overview(copy: RoleWebMenuCopy, active: boolean, onOverview: () => void): WorkspaceNavItem {
  return { id: "dashboard", icon: "grid", label: copy.dashboard, active, onPress: onOverview };
}

/** C2.4: the admin also opens NESTYK's deals of self owner rooms on the agent's pages (leads, tenants with contracts). */
export type AdminWebPage = "dashboard" | "viewingRequests" | "listingLead" | "clients";

export function adminWebNavSections(
  copy: RoleWebMenuCopy,
  active: AdminWebPage | null,
  onOpen: (page: AdminWebPage) => void,
  newViewingRequests = 0,
): WorkspaceNavSection[] {
  const s = copy.comingSoon;
  const viewing: WorkspaceNavItem = {
    id: "viewingRequests",
    icon: "calendar",
    label: copy.admin.viewing.menu,
    active: active === "viewingRequests",
    count: newViewingRequests > 0 ? newViewingRequests : undefined,
    countLabel: newViewingRequests > 0 ? copy.admin.viewing.newCount.replace("{count}", String(newViewingRequests)) : undefined,
    onPress: () => onOpen("viewingRequests"),
  };
  return [
    {
      id: "main",
      caption: copy.admin.main,
      items: [
        overview(copy, active === "dashboard", () => onOpen("dashboard")),
        viewing,
        soon("users", "user", copy.drawer.users, s),
        soon("tickets", "ticket", copy.drawer.tickets, s),
        soon("services", "wrench", copy.services, s),
      ],
    },
    {
      id: "ownerRooms",
      caption: copy.admin.deals.group,
      items: [
        { id: "listingLead", icon: "handshake", label: copy.admin.deals.menu, active: active === "listingLead", onPress: () => onOpen("listingLead") },
        { id: "clients", icon: "users", label: copy.admin.deals.tenants, active: active === "clients", onPress: () => onOpen("clients") },
      ],
    },
    {
      id: "system",
      caption: copy.drawer.system,
      items: [soon("audit", "clipboard", copy.drawer.audit, s), soon("opsSettings", "gear", copy.drawer.opsSettings, s)],
    },
  ];
}

/** Self owner tabs that have a page (19 Nov 2026: overview and rooms and listings; 24 Nov 2026: contracts and income). */
export type SelfOwnerWebTab = "dashboard" | "listingRoom" | "createListing" | "calendar" | "contracts" | "income";

export function selfOwnerWebNavSections(
  copy: RoleWebMenuCopy,
  activeTab: string,
  onSelect: (tab: SelfOwnerWebTab) => void,
): WorkspaceNavSection[] {
  const s = copy.comingSoon;
  const o = copy.selfOwner;
  return [
    {
      id: "main",
      caption: o.main,
      items: [
        overview(copy, activeTab === "dashboard", () => onSelect("dashboard")),
        {
          id: "listings",
          navigateOnExpand: true,
          icon: "buildings",
          label: o.listings,
          active: activeTab === "listingRoom" || activeTab === "createListing",
          onPress: () => onSelect("listingRoom"),
          children: [
            { id: "rooms", icon: "buildings", label: o.listingsView, active: activeTab === "listingRoom", onPress: () => onSelect("listingRoom") },
            { id: "add", icon: "plus", label: o.listingsCreate, active: activeTab === "createListing", onPress: () => onSelect("createListing") },
          ],
        },
        soon("interested", "clipboard", o.interested, s),
        // Read only (Jom 2 Dec 2026): the viewings NESTYK booked on the owner's rooms.
        { id: "viewings", icon: "calendar", label: o.viewings, active: activeTab === "calendar", onPress: () => onSelect("calendar") },
      ],
    },
    {
      id: "money",
      caption: o.money,
      items: [
        soon("tenants", "user", o.tenants, s),
        // Read-only pages (24 Nov 2026, ClickUp z8rcteng6e / z8rcteng6f): NESTYK admin will create contracts.
        { id: "contracts", icon: "file-text", label: o.contracts, active: activeTab === "contracts", onPress: () => onSelect("contracts") },
        { id: "billsIncome", icon: "credit-card", label: o.billsIncome, active: activeTab === "income", onPress: () => onSelect("income") },
        soon("repairs", "wrench", o.repairs, s),
      ],
    },
  ];
}
