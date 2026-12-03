import type { UserRole } from '@nestyk/types';

/**
 * Route plan R1 (Mos 3 Nov 2026, docs: nestyk-route-plan.md / nestyk-route-rules.md).
 * Pure path <-> role helpers shared by web and (later, R5) mobile deep links. No React, no platform code.
 * Build every in-app link with these helpers; never concatenate "/agent/..." by hand (rule 2).
 */

/** Roles that own a top-level path. Guest lives at "/". */
export const ROLE_PATH: Record<Exclude<UserRole, 'guest'>, string> = {
  agent: '/agent',
  tenant: '/tenant',
  landlord: '/landlord',
  admin: '/admin',
  // Round 2 (Mos 18 Nov 2026): "/owner" stays the old landlord link, so the self owner lives at "/self-owner".
  self_owner: '/self-owner',
};

/** Screens that are their own route files (expo-router renders them, the app shell stays out). */
export const AUTH_PATHS = ['/login', '/register', '/reset-password', '/no-access'] as const;

/** Signed in, but the account has none of this portal's roles (lib/route-access.ts). */
export const NO_ACCESS_PATH = '/no-access';

/** Public document pages (footer plan F-Q1, Mos 4 Nov 2026): own route files, open without login, never a `next`. */
export const LEGAL_PATHS = ['/privacy', '/terms'] as const;
export type LegalPath = (typeof LEGAL_PATHS)[number];

/** Guest paths below "/" that belong to the guest shell. */
const GUEST_SEGMENTS = new Set(['search', 'services']);

/** Order used when a signed-in user lands without a remembered role (Q5). Admin is never picked automatically. */
const LANDING_ORDER: UserRole[] = ['agent', 'landlord', 'tenant', 'self_owner'];

export type ParsedAppPath =
  | { kind: 'app'; role: UserRole; rest: string[] }
  | { kind: 'redirect'; to: string }
  | { kind: 'auth' }
  | { kind: 'legal'; page: 'privacy' | 'terms' }
  | { kind: 'notFound' };

function segmentsOf(pathname: string): string[] {
  return pathname.split('/').filter(Boolean).map((s) => s.toLowerCase());
}

/** Reads a pathname (no query) into the role that owns it. */
export function parseAppPath(pathname: string): ParsedAppPath {
  const raw = typeof pathname === 'string' && pathname.startsWith('/') ? pathname : '/';
  const clean = raw.length > 1 ? raw.replace(/\/+$/, '') : raw;
  const lower = clean.toLowerCase();
  if ((AUTH_PATHS as readonly string[]).includes(lower)) return { kind: 'auth' };
  if ((LEGAL_PATHS as readonly string[]).includes(lower)) return { kind: 'legal', page: lower.slice(1) as 'privacy' | 'terms' };
  const segments = segmentsOf(clean);
  if (segments.length === 0) return { kind: 'app', role: 'guest', rest: [] };
  const [head, ...rest] = segments;
  // Old links: the role "owner" is now "landlord" (docs/ROLE-CHANGE-PLAN.md).
  if (head === 'owner') return { kind: 'redirect', to: ['/landlord', ...rest].join('/') };
  for (const [role, path] of Object.entries(ROLE_PATH) as [Exclude<UserRole, 'guest'>, string][]) {
    if (head === path.slice(1)) return { kind: 'app', role, rest };
  }
  if (GUEST_SEGMENTS.has(head)) return { kind: 'app', role: 'guest', rest: segments };
  return { kind: 'notFound' };
}

/** The path a role starts at. */
export function roleHomePath(role: UserRole): string {
  return role === 'guest' ? '/' : ROLE_PATH[role];
}

/**
 * A `next` value is used only when it is a path inside this app: one leading "/", no "//", no backslash,
 * no scheme, and not an auth screen (so login never sends you back to login). Anything else is dropped (open redirect).
 */
export function safeNextPath(next: unknown): string | null {
  const value = Array.isArray(next) ? next[0] : next;
  if (typeof value !== 'string' || value.length === 0 || value.length > 512) return null;
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return null;
  if (/^\/[^?#]*:/.test(value) || /[\u0000-\u001f]/.test(value)) return null;
  const pathOnly = value.split(/[?#]/)[0];
  const parsed = parseAppPath(pathOnly);
  if (parsed.kind === 'auth' || parsed.kind === 'legal' || parsed.kind === 'notFound') return null;
  return value;
}

/** "/login", or "/login?next=<path>" when the path is a safe in-app destination. */
export function loginPathFor(nextPath?: string | null): string {
  const next = safeNextPath(nextPath);
  return next && next !== '/' ? `/login?next=${encodeURIComponent(next)}` : '/login';
}

/**
 * "/Login", "/PRIVACY/" and the like: the lower-case path of a screen that has its own route file (expo-router matches
 * those files case-sensitively, so the catch-all route gets them). Null for any other path. QA web test 4 Nov 2026 item 9.
 */
export function ownScreenPath(pathname: string): string | null {
  const kind = parseAppPath(pathname).kind;
  if (kind !== 'auth' && kind !== 'legal') return null;
  return pathname.replace(/\/+$/, '').toLowerCase();
}

/**
 * Whether a signed-in account may open a role's pages: guest pages are public, any other role must be one of the
 * account's roles. A typed or linked URL of another role sends the account to its own home (QA web role URL bug,
 * 4 Nov 2026). The API still refuses the data either way.
 */
export function canOpenRole(role: UserRole, roles: readonly string[] | null | undefined): boolean {
  return role === 'guest' || (roles ?? []).includes(role);
}

/** Q5: the remembered role if the account still has it, else agent → landlord → tenant → self_owner → guest. */
export function pickLandingRole(roles: readonly string[] | null | undefined, lastRole?: string | null): UserRole {
  const have = new Set(roles ?? []);
  if (lastRole && lastRole !== 'guest' && lastRole !== 'admin' && have.has(lastRole)) return lastRole as UserRole;
  return LANDING_ORDER.find((role) => have.has(role)) ?? 'guest';
}

/** Where to go right after signing in: a safe `next` the account may open, else the landing role's home. */
export function postLoginPath(next: unknown, roles: readonly string[] | null | undefined, lastRole?: string | null): string {
  const target = safeNextPath(next);
  if (target) {
    const parsed = parseAppPath(target.split(/[?#]/)[0]);
    if (parsed.kind === 'redirect') return parsed.to;
    if (parsed.kind === 'app' && canOpenRole(parsed.role, roles)) return target;
  }
  return roleHomePath(pickLandingRole(roles, lastRole));
}

/* ------------------------------------------------------------------------------------------------------------------
 * Guest web on the same site (nestyk-guest-session-plan-20261112.md A5–A6, Mos D1 12 Nov 2026). On nestyk.com the
 * guest pages are the guest web (apps/web, Next.js); this app keeps sign-in, sign-up and the role pages. Sign-in
 * started on a guest page comes back to it with a full page load (it is another app on the same site).
 * ---------------------------------------------------------------------------------------------------------------- */

/** Language prefixes of the guest web (Thai has none). Kept in step with apps/web/i18n/routing.ts by a test. */
export const GUEST_WEB_LOCALES = ['en', 'ja', 'zh'] as const;
/** One-segment guest web pages. */
export const GUEST_WEB_PAGES = ['search', 'saved', 'profile', 'areas', 'viewing-requests', 'find', 'about', 'commute', 'articles'] as const;
/** Guest web pages with one id below them: /rooms/<id>, /rent/<area>. */
export const GUEST_WEB_TREES = ['rooms', 'rent'] as const;

/**
 * EXPO_PUBLIC_GUEST_WEB_URL: unset (or not usable) = off, as before. "/" = the guest web is this same site
 * (production nestyk.com). An http(s) address = the guest web there (local dev: http://localhost:3000).
 */
export function guestWebBase(value: unknown): string | null {
  const text = typeof value === 'string' ? value.trim() : '';
  if (text === '/') return '';
  if (!/^https?:\/\/[^/]/i.test(text)) return null;
  try {
    return new URL(text).origin;
  } catch {
    return null;
  }
}

/**
 * A `next` that is a guest web page (path + query, optional language prefix), else null. Same safety as safeNextPath.
 * The path comes back in lower case (the guest web's paths are; review R7); the query keeps its case.
 */
export function guestWebPath(next: unknown): string | null {
  const value = Array.isArray(next) ? next[0] : next;
  if (typeof value !== 'string' || value.length === 0 || value.length > 512) return null;
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return null;
  if (/^\/[^?#]*:/.test(value) || /[\u0000-\u001f]/.test(value)) return null;
  const cut = value.search(/[?#]/);
  const pathname = (cut === -1 ? value : value.slice(0, cut)).toLowerCase();
  const back = cut === -1 ? pathname : `${pathname}${value.slice(cut)}`;
  const segments = segmentsOf(pathname);
  const rest = (GUEST_WEB_LOCALES as readonly string[]).includes(segments[0] ?? '') ? segments.slice(1) : segments;
  if (rest.length === 0) return back;
  if (rest.length === 1 && (GUEST_WEB_PAGES as readonly string[]).includes(rest[0])) return back;
  if (rest.length === 2 && (GUEST_WEB_TREES as readonly string[]).includes(rest[0])) return back;
  return null;
}

/**
 * Where a move of this app to a guest page goes when the guest web is on (`base` not null): that page on the guest
 * web (its home when it has no such page). Null for role, sign-in and legal pages, or with the guest web off.
 */
export function guestWebUrlFor(appHref: string, base: string | null): string | null {
  if (base === null) return null;
  const parsed = parseAppPath(appHref.split(/[?#]/)[0]);
  if (parsed.kind !== 'app' || parsed.role !== 'guest') return null;
  return `${base}${guestWebPath(appHref) ?? '/'}`;
}

/**
 * Where the web shell hands the guest role off to the guest web, or null to draw this app's old guest home as before
 * (Mos 3 Dec 2026: switching to Guest showed that home, with demo listings, until the guest web had loaded).
 * Null when the guest web is off, for other roles, and when the target is the page already open (same origin and
 * path): on a site where this app serves "/" itself, leaving would only reload it again and again.
 */
export function guestWebHandOff(role: string, appHref: string | null, base: string | null, currentHref: string): string | null {
  if (role !== 'guest' || base === null) return null;
  const url = guestWebUrlFor(appHref ?? '/', base) ?? `${base}/`;
  try {
    const target = new URL(url, currentHref);
    const here = new URL(currentHref);
    if (target.origin === here.origin && target.pathname === here.pathname) return null;
  } catch {
    return null;
  }
  return url;
}

export type SignInTarget = { kind: 'app'; href: string } | { kind: 'guestWeb'; url: string };

/**
 * Where to go after sign-in / sign-up. `appHref` is this app's answer (postLoginHref). With the guest web on
 * (`base` not null): a guest web `next` goes back there, and a landing on the guest home goes to the guest web.
 * Role pages always stay in this app. With it off: `appHref`, exactly as before.
 */
export function signInTarget(next: unknown, base: string | null, appHref: string): SignInTarget {
  if (base === null) return { kind: 'app', href: appHref };
  const back = guestWebPath(next);
  if (back) return { kind: 'guestWeb', url: `${base}${back}` };
  const guestWeb = guestWebUrlFor(appHref, base);
  return guestWeb ? { kind: 'guestWeb', url: guestWeb } : { kind: 'app', href: appHref };
}

/** Languages the guest web and this app share. */
const PAGE_LOCALES = ['th', 'en', 'ja', 'zh'] as const;
export type PageLocale = (typeof PAGE_LOCALES)[number];

/**
 * D6 (Mos 13 Nov 2026): the language of a sign-in page (login, register, reset, no-access) opened from a guest web
 * page: `?lang=` when given, else the `next` page's language prefix (none = Thai). Null otherwise, so the language
 * the app remembers stays (role pages keep their own setting).
 */
export function authPageLocale(pathname: string, search: string): PageLocale | null {
  if (parseAppPath(pathname).kind !== 'auth') return null;
  const query = parseQuery(search);
  const lang = (query.lang ?? '').toLowerCase();
  if ((PAGE_LOCALES as readonly string[]).includes(lang)) return lang as PageLocale;
  const back = guestWebPath(query.next);
  if (!back) return null;
  const head = back.split(/[/?#]/)[1] ?? '';
  return (GUEST_WEB_LOCALES as readonly string[]).includes(head) ? (head as PageLocale) : 'th';
}

/** "/register?next=…" / "/login?next=…" when `next` is a safe in-app or guest web page, so switching keeps it. */
export function withNextParam(pathname: string, next: unknown): string {
  const value = Array.isArray(next) ? next[0] : next;
  const keep = safeNextPath(value) ?? guestWebPath(value);
  return keep ? `${pathname}?next=${encodeURIComponent(keep)}` : pathname;
}

/* ------------------------------------------------------------------------------------------------------------------
 * Route plan R2 (web tab paths). One table maps every page that has a path to the shell state behind it, so
 * routeToState and stateToRoute always agree (rule 15: going there and back gives the same value).
 * Detail pages (a lead, a tenant, a contract, a bill room) are R3: stateToRoute returns null for them and the
 * URL stays on the list they were opened from.
 * ---------------------------------------------------------------------------------------------------------------- */

/** Shell tabs that own a path. Same names as MobileAppTab in @nestyk/ui (kept here so this file has no imports). */
export type AppRouteTab =
  | 'home'
  | 'search'
  | 'services'
  | 'dashboard'
  | 'listingRoom'
  | 'createListing'
  | 'listingLead'
  | 'createLead'
  | 'clients'
  | 'contracts'
  | 'calendar'
  | 'contact'
  | 'living'
  | 'bills'
  | 'income'
  | 'viewingRequests';

export interface AppRouteState {
  role: UserRole;
  tab: AppRouteTab;
  /** Agent Clients: the new-tenant form. */
  creatingTenant?: boolean;
  /** Tenant / landlord contract inbox drawn over `tab`; landlord "tenants" is the inbox in history mode. */
  partyInbox?: 'contracts' | 'tenants';
  /** Agent calendar: selected day, YYYY-MM-DD. */
  calendarDate?: string;
  /** Tenant bills: payment history. */
  billHistory?: boolean;
  /** Web settings page (Mos 18 Nov 2026): "/<role>/settings[/security|display|help]" for every role but guest. */
  settings?: SettingsSection;
}

/** Sections of the web settings page; "profile" is "/<role>/settings". */
export type SettingsSection = 'profile' | 'security' | 'display' | 'help';
export const SETTINGS_SECTIONS: SettingsSection[] = ['profile', 'security', 'display', 'help'];

/** What the shell passes in to get its URL. `detailOpen` = an R3 page is showing (no path yet). */
export interface AppRouteSnapshot {
  role: UserRole;
  tab: string;
  creatingTenant?: boolean;
  partyInbox?: 'contracts' | 'tenants' | null;
  calendarDate?: string | null;
  billHistory?: boolean;
  settings?: SettingsSection | null;
  detailOpen?: boolean;
}

type PageState = Omit<AppRouteState, 'role' | 'calendarDate' | 'billHistory'>;
interface RoutePage {
  path: string[];
  state: PageState;
}

const ROUTE_PAGES: Record<UserRole, RoutePage[]> = {
  guest: [
    { path: [], state: { tab: 'home' } },
    { path: ['search'], state: { tab: 'search' } },
    { path: ['services'], state: { tab: 'services' } },
  ],
  agent: [
    { path: [], state: { tab: 'dashboard' } },
    { path: ['rooms'], state: { tab: 'listingRoom' } },
    { path: ['rooms', 'new'], state: { tab: 'createListing' } },
    { path: ['leads'], state: { tab: 'listingLead' } },
    { path: ['leads', 'new'], state: { tab: 'createLead' } },
    { path: ['clients'], state: { tab: 'clients' } },
    { path: ['clients', 'new'], state: { tab: 'clients', creatingTenant: true } },
    { path: ['contracts'], state: { tab: 'contracts' } },
    { path: ['calendar'], state: { tab: 'calendar' } },
    { path: ['contacts'], state: { tab: 'contact' } },
    { path: ['services'], state: { tab: 'services' } },
    { path: ['settings'], state: { tab: 'dashboard', settings: 'profile' } },
    { path: ['settings', 'security'], state: { tab: 'dashboard', settings: 'security' } },
    { path: ['settings', 'display'], state: { tab: 'dashboard', settings: 'display' } },
    { path: ['settings', 'help'], state: { tab: 'dashboard', settings: 'help' } },
  ],
  tenant: [
    { path: [], state: { tab: 'dashboard' } },
    { path: ['home'], state: { tab: 'living' } },
    { path: ['contracts'], state: { tab: 'dashboard', partyInbox: 'contracts' } },
    { path: ['bills'], state: { tab: 'bills' } },
    { path: ['services'], state: { tab: 'services' } },
    { path: ['settings'], state: { tab: 'dashboard', settings: 'profile' } },
    { path: ['settings', 'security'], state: { tab: 'dashboard', settings: 'security' } },
    { path: ['settings', 'display'], state: { tab: 'dashboard', settings: 'display' } },
    { path: ['settings', 'help'], state: { tab: 'dashboard', settings: 'help' } },
  ],
  landlord: [
    { path: [], state: { tab: 'dashboard' } },
    { path: ['contracts'], state: { tab: 'dashboard', partyInbox: 'contracts' } },
    { path: ['tenants'], state: { tab: 'dashboard', partyInbox: 'tenants' } },
    { path: ['income'], state: { tab: 'income' } },
    { path: ['services'], state: { tab: 'services' } },
    { path: ['settings'], state: { tab: 'dashboard', settings: 'profile' } },
    { path: ['settings', 'security'], state: { tab: 'dashboard', settings: 'security' } },
    { path: ['settings', 'display'], state: { tab: 'dashboard', settings: 'display' } },
    { path: ['settings', 'help'], state: { tab: 'dashboard', settings: 'help' } },
  ],
  // Admin pages are samples for now (plan 3.5): its home and the settings page (web shell, Mos 18 Nov 2026),
  // plus the viewing request queue (plan step 3, Mos 24 Nov 2026).
  admin: [
    { path: [], state: { tab: 'dashboard' } },
    { path: ['viewing-requests'], state: { tab: 'viewingRequests' } },
    // C2.4: NESTYK's deals of self owner rooms on the agent's pages (leads, tenants with their contracts).
    { path: ['deals'], state: { tab: 'listingLead' } },
    { path: ['tenants'], state: { tab: 'clients' } },
    { path: ['tenants', 'new'], state: { tab: 'clients', creatingTenant: true } },
    { path: ['settings'], state: { tab: 'dashboard', settings: 'profile' } },
    { path: ['settings', 'security'], state: { tab: 'dashboard', settings: 'security' } },
    { path: ['settings', 'display'], state: { tab: 'dashboard', settings: 'display' } },
    { path: ['settings', 'help'], state: { tab: 'dashboard', settings: 'help' } },
  ],
  // Self owner (round 2): sample home plus the settings page.
  self_owner: [
    { path: [], state: { tab: 'dashboard' } },
    // Rooms and listings (UI round, 19 Nov 2026, ClickUp z8rcteng6c)
    { path: ['rooms'], state: { tab: 'listingRoom' } },
    // Add a room (listing UI round, 20 Nov 2026, ClickUp z8rcteng6d)
    { path: ['rooms', 'new'], state: { tab: 'createListing' } },
    // Viewings of the owner's rooms, read only (Jom 2 Dec 2026)
    { path: ['viewings'], state: { tab: 'calendar' } },
    // Contracts and income, read only (24 Nov 2026, ClickUp z8rcteng6e / z8rcteng6f)
    { path: ['contracts'], state: { tab: 'contracts' } },
    { path: ['income'], state: { tab: 'income' } },
    { path: ['settings'], state: { tab: 'dashboard', settings: 'profile' } },
    { path: ['settings', 'security'], state: { tab: 'dashboard', settings: 'security' } },
    { path: ['settings', 'display'], state: { tab: 'dashboard', settings: 'display' } },
    { path: ['settings', 'help'], state: { tab: 'dashboard', settings: 'help' } },
  ],
};

/** Old or mobile-only paths that open another page. "/agent/more" is the mobile More tab; the web sidebar has it all. */
const ROUTE_ALIASES: Partial<Record<UserRole, Record<string, string[]>>> = {
  agent: { more: [] },
};

/** Query keys that only filter the page (router.replace); any other change is a new history entry (router.push). */
const REPLACE_ONLY_KEYS = new Set(['date', 'view', 'filter', 'q']);

function isValidDateKey(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

function firstValue(value: unknown): string | undefined {
  const v = Array.isArray(value) ? value[0] : value;
  return typeof v === 'string' ? v : undefined;
}

/** "a=1&b=2" (keys sorted, values encoded); empty string when nothing is set. */
function queryString(query: Record<string, string | undefined>): string {
  return Object.keys(query)
    .filter((key) => query[key] !== undefined && query[key] !== '')
    .sort()
    .map((key) => `${encodeURIComponent(key)}=${encodeURIComponent(query[key] as string)}`)
    .join('&');
}

function withQuery(path: string, query: Record<string, string | undefined>): string {
  const qs = queryString(query);
  return qs ? `${path}?${qs}` : path;
}

/** Reads "?a=1&b=2" (or "a=1&b=2") without URLSearchParams (React Native's copy is incomplete). */
export function parseQuery(search: string): Record<string, string> {
  const out: Record<string, string> = {};
  const raw = search.startsWith('?') ? search.slice(1) : search;
  for (const part of raw.split('&')) {
    if (!part) continue;
    const [k, ...rest] = part.split('=');
    try {
      const key = decodeURIComponent(k.replace(/\+/g, ' '));
      if (!(key in out)) out[key] = decodeURIComponent(rest.join('=').replace(/\+/g, ' '));
    } catch {
      // Broken escape: skip that pair.
    }
  }
  return out;
}

/** The same URL written one way: path from the router plus its query with keys sorted. */
export function normalizeHref(pathname: string, query: Record<string, unknown>): string {
  const clean: Record<string, string | undefined> = {};
  for (const key of Object.keys(query)) clean[key] = firstValue(query[key]);
  return withQuery(pathname || '/', clean);
}

function samePath(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((s, i) => s === b[i]);
}

/** The page of a shell state, or null when that state has no path (R3 detail pages, sample tabs). */
export function stateToRoute(snapshot: AppRouteSnapshot): string | null {
  if (snapshot.detailOpen) return null;
  const pages = ROUTE_PAGES[snapshot.role] ?? [];
  const inbox = snapshot.partyInbox ?? undefined;
  // A role without a settings page (guest) ignores the settings flag and gets its normal page (review R1).
  const settingsPage = snapshot.settings ? pages.find((p) => p.state.settings === snapshot.settings) : undefined;
  const page = settingsPage
    ? settingsPage
    : pages.find((p) =>
        !p.state.settings &&
        (inbox
          ? p.state.partyInbox === inbox
          : !p.state.partyInbox &&
            p.state.tab === snapshot.tab &&
            (snapshot.tab !== 'clients' || !!p.state.creatingTenant === !!snapshot.creatingTenant)),
      );
  if (!page) return null;
  const base = snapshot.role === 'guest' ? '' : roleHomePath(snapshot.role);
  const path = [base, ...page.path].join('/') || '/';
  const query: Record<string, string | undefined> = {};
  if (page.state.tab === 'calendar' && !inbox && isValidDateKey(snapshot.calendarDate)) query.date = snapshot.calendarDate;
  if (page.state.tab === 'bills' && !inbox && snapshot.billHistory) query.history = '1';
  return withQuery(path === '' ? '/' : path, query);
}

/**
 * The shell state of a URL and its canonical href (the one stateToRoute gives back). Unknown pages under a role
 * open that role's home (a not-found page is R3). Not an app path → null.
 */
export function routeToState(
  pathname: string,
  query: Record<string, unknown> = {},
): { state: AppRouteState; href: string } | null {
  let parsed = parseAppPath(pathname);
  if (parsed.kind === 'redirect') parsed = parseAppPath(parsed.to);
  if (parsed.kind !== 'app') return null;
  const { role } = parsed;
  const alias = ROUTE_ALIASES[role]?.[parsed.rest.join('/')];
  const rest = alias ?? parsed.rest;
  const pages = ROUTE_PAGES[role] ?? ROUTE_PAGES.guest;
  const page = pages.find((p) => samePath(p.path, rest)) ?? pages[0];
  const state: AppRouteState = { role, ...page.state };
  const date = firstValue(query.date);
  if (state.tab === 'calendar' && !state.partyInbox && isValidDateKey(date)) state.calendarDate = date;
  if (state.tab === 'bills' && !state.partyInbox && firstValue(query.history) === '1') state.billHistory = true;
  const href = stateToRoute({ ...state, partyInbox: state.partyInbox ?? null }) ?? roleHomePath(role);
  return { state, href };
}

/** The history entry a URL stands for: its path plus the query keys that are not just filters. */
export function routeEntryKey(href: string): string {
  const [path, search = ''] = href.split('?');
  const query = parseQuery(search);
  for (const key of Object.keys(query)) if (REPLACE_ONLY_KEYS.has(key)) delete query[key];
  return withQuery(path, query);
}

/** True when `target` is the same page or a page above `from` ("/agent/rooms" is above "/agent/rooms/new"). */
export function isParentRoute(target: string, from: string): boolean {
  const t = segmentsOf(target.split('?')[0]);
  const f = segmentsOf(from.split('?')[0]);
  return t.length <= f.length && t.every((s, i) => s === f[i]);
}
