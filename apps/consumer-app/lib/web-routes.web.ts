import { useEffect, useRef, useState } from 'react';
import { useGlobalSearchParams, usePathname, useRouter } from 'expo-router';
import type { UserRole } from '@nestyk/types';
import { cookieConsentAllows } from '@nestyk/ui/cookie-consent';
import {
  type AppRouteState,
  isParentRoute,
  loginPathFor,
  normalizeHref,
  pickLandingRole,
  postLoginPath,
  routeEntryKey,
  routeToState,
  NO_ACCESS_PATH,
  roleHomePath,
  guestWebBase,
  guestWebHandOff,
  guestWebUrlFor,
  signInTarget,
} from './app-routes';
import {
  afterSignOutPath,
  decideAccess,
  decideRoleAccess,
  elsewhereRoles,
  landingFor,
  portalFrom,
  portalUrlsFrom,
  roleElsewhere,
  signOutLandingFrom,
  switcherRoles,
  type Portal,
} from './route-access';

/**
 * Web side of the route helpers (route plan R1–R2, rules 1, 7, 17–21). The URL owns the page: "/" is guest,
 * "/agent/rooms" the agent's rooms, and so on. The app shell stays mounted in the root layout, so moving between
 * pages is router.push / router.replace and the browser back button returns without a reload.
 */
const LAST_ROLE_KEY = 'nestyk.web.lastRole';

/** Which roles this deploy shows (route-access.ts). agent.nestyk.com sets EXPO_PUBLIC_WEB_PORTAL=agent; default all. */
export const WEB_PORTAL: Portal = portalFrom(process.env.EXPO_PUBLIC_WEB_PORTAL);
/** The other portals' sites, e.g. "all=https://app.nestyk.com". Unset = roles of other portals are not offered. */
const PORTAL_URLS = portalUrlsFrom(process.env.EXPO_PUBLIC_WEB_PORTAL_URLS);
/** Where "Sign out" lands: EXPO_PUBLIC_WEB_SIGN_OUT_TO = guest | login, unset = by portal (route-access.ts). */
const AFTER_SIGN_OUT = afterSignOutPath(WEB_PORTAL, signOutLandingFrom(process.env.EXPO_PUBLIC_WEB_SIGN_OUT_TO));

export function afterSignOutHref(): string {
  return AFTER_SIGN_OUT;
}

function currentLocation(): string {
  try {
    const { pathname, search } = window.location;
    return `${pathname}${search}`;
  } catch {
    return '/';
  }
}

function readLastRole(): string | null {
  try {
    return window.localStorage.getItem(LAST_ROLE_KEY);
  } catch {
    return null;
  }
}

function rememberRole(role: UserRole): void {
  // PDPA cookie consent: a remembered setting, kept only when "Remember my settings" is allowed.
  if (role === 'guest' || !cookieConsentAllows('preferences')) return;
  try {
    window.localStorage.setItem(LAST_ROLE_KEY, role);
  } catch {
    // Private mode or blocked storage: Q5 falls back to the role order.
  }
}

/** The URL from the router (not window.location, which can lag one step behind a redirect). */
function useRouterUrl(): { pathname: string; query: Record<string, unknown> } {
  const pathname = usePathname();
  // Global params also carry the catch-all segments of app/[...path].tsx as "path"; that is not a query key.
  const { path: _segments, ...query } = useGlobalSearchParams() as Record<string, unknown>;
  return { pathname, query };
}

/** The page the shell opens on. EXPO_PUBLIC_DEFAULT_ROLE is not used on web (rule 13). */
export function useInitialRouteState(): AppRouteState | null {
  const { pathname, query } = useRouterUrl();
  const [route] = useState<AppRouteState | null>(() => routeToState(pathname, query)?.state ?? null);
  return route;
}

/** The pages this tab has seen (entry keys) and where it is now, to tell back/forward from a new page. */
interface SeenStack {
  list: string[];
  index: number;
}

function trackUrl(stack: SeenStack, key: string): void {
  if (stack.list[stack.index] === key) return;
  if (stack.index > 0 && stack.list[stack.index - 1] === key) {
    stack.index -= 1;
    return;
  }
  if (stack.list[stack.index + 1] === key) {
    stack.index += 1;
    return;
  }
  stack.list = [...stack.list.slice(0, stack.index + 1), key];
  stack.index = stack.list.length - 1;
}

/**
 * Keeps the shell and the URL together.
 * - URL changed from outside (link, typed address, back/forward): the shell opens that page (`applyRoute`).
 *   A URL written another way (old link, "/agent/more", unknown page, bad date) is replaced by its canonical one.
 * - The shell moved (menu, button, in-app back): a new page is router.push; a filter (date) is router.replace;
 *   going back up to the page we just came from is a browser back, so history does not fill with loops.
 * `routeHref` null = the shell shows a page without a path yet (R3 detail): the URL is left as it is.
 */
/**
 * Sign out to a page other than "/" (EXPO_PUBLIC_WEB_SIGN_OUT_TO=login): the shell resets to guest ("/") in the same
 * step as router.replace("/login"). The router has not moved yet when the sync effect runs, so it pushed "/" on top
 * and the user never saw /login (A0.1, 9 Nov 2026). The sign-out code holds that one shell move instead.
 */
let heldShellMove: string | null = null;
/** Sign-out to /login holds the guest hand-off too (review R1, 3 Dec 2026): until a role other than guest is open. */
let guestHandOffHeld = false;
export function holdShellMove(href: string): void {
  heldShellMove = href;
  guestHandOffHeld = true;
}

/** True once this page has started loading the guest web: the shell then shows the loading screen until it goes. */
let leftForGuestWeb = false;
if (typeof window !== 'undefined') {
  // Back to this page from the browser's cache after leaving: load it again, so it is not stuck on the loading screen.
  window.addEventListener('pageshow', (event) => {
    if (event.persisted && leftForGuestWeb) window.location.reload();
  });
}

/** Load the guest web page. Already on that path (sign-out after router.replace('/')): no second history entry. */
function leaveToGuestWeb(url: string): void {
  if (leftForGuestWeb) return;
  leftForGuestWeb = true;
  if (window.location.pathname === new URL(url, window.location.href).pathname) window.location.replace(url);
  else window.location.assign(url);
}

/**
 * Guest on the web with the guest web on (Mos 3 Dec 2026): true while the page hands off to the guest web, so the
 * shell draws the loading screen and never this app's old guest home. The route sync usually starts the load; this
 * also covers a guest page opened in this app from the start. False where this app must show the guest home itself.
 */
export function useGuestWebHandOff(activeRole: UserRole, routeHref: string | null): boolean {
  if (activeRole !== 'guest') guestHandOffHeld = false;
  const url =
    typeof window === 'undefined' || guestHandOffHeld
      ? null
      : guestWebHandOff(activeRole, routeHref, GUEST_WEB_BASE, window.location.href);
  useEffect(() => {
    if (url) leaveToGuestWeb(url);
  }, [url]);
  return leftForGuestWeb || url !== null;
}

export function useAppRouteSync(
  routeHref: string | null,
  activeRole: UserRole,
  applyRoute: (route: AppRouteState) => void,
): void {
  const router = useRouter();
  const { pathname, query } = useRouterUrl();
  const urlHref = normalizeHref(pathname, query);
  const target = routeToState(pathname, query);
  const synced = useRef<string | null>(target?.href ?? null);
  const stack = useRef<SeenStack>({ list: target ? [routeEntryKey(target.href)] : [], index: 0 });

  useEffect(() => {
    if (!target) return;
    if (target.href !== synced.current) {
      // Guest web on this site: a URL that turns into a guest page from outside the shell (router.replace('/'),
      // Back) loads the guest web too (review R2, AUTH-2), not this app's old guest shell.
      const guestWeb = guestWebUrlFor(target.href, GUEST_WEB_BASE);
      if (guestWeb) {
        synced.current = target.href;
        leaveToGuestWeb(guestWeb);
        return;
      }
      heldShellMove = null; // a new URL from outside: nothing left to hold
      trackUrl(stack.current, routeEntryKey(target.href));
      synced.current = target.href;
      applyRoute(target.state);
    }
    if (target.href !== urlHref) router.replace(target.href as never);
    // Only a new URL should move the shell here; the next effect handles shell moves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlHref]);

  useEffect(() => {
    if (!routeHref || routeHref === synced.current) return;
    if (heldShellMove === routeHref) {
      heldShellMove = null;
      synced.current = routeHref; // the shell is there now; the URL is the sign-out page's business
      return;
    }
    // Guest web on this site (review R4): guest pages are the guest web's, so sign-out, the logo, switching to Guest
    // and another tab signing out all load it instead of this app's old guest shell.
    const guestWeb = guestWebUrlFor(routeHref, GUEST_WEB_BASE);
    if (guestWeb) {
      synced.current = routeHref;
      leaveToGuestWeb(guestWeb);
      return;
    }
    const from = synced.current;
    const key = routeEntryKey(routeHref);
    const seen = stack.current;
    synced.current = routeHref;
    if (from && routeEntryKey(from) === key) {
      seen.list[seen.index] = key;
      router.replace(routeHref as never);
      return;
    }
    if (from && seen.index > 0 && seen.list[seen.index - 1] === key && isParentRoute(routeHref, from)) {
      seen.index -= 1;
      window.history.back();
      return;
    }
    seen.list = [...seen.list.slice(0, seen.index + 1), key];
    seen.index = seen.list.length - 1;
    router.push(routeHref as never);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeHref]);

  useEffect(() => {
    rememberRole(activeRole);
  }, [activeRole]);
}

/** "/login?next=<where the user was>" (or the given in-app path). */
export function loginHref(nextPath?: string | null): string {
  return loginPathFor(nextPath ?? currentLocation());
}

/**
 * After sign-in: a safe `next` the account may open, else the remembered role, else agent → landlord → tenant (Q5),
 * all limited to this portal. An account with none of the portal's roles goes to the "no access" page.
 */
export function postLoginHref(next: unknown, roles: readonly string[] | null | undefined): string {
  const lastRole = readLastRole();
  if (WEB_PORTAL !== 'all' && !landingFor(WEB_PORTAL, roles, lastRole)) return NO_ACCESS_PATH;
  const target = postLoginPath(next, roles, lastRole);
  const [pathname, ...rest] = target.split('?');
  const decision = decideAccess(pathname, rest.length ? `?${rest.join('?')}` : '', {
    portal: WEB_PORTAL, signedIn: true, accountRoles: roles, lastRole,
  });
  if (decision.kind === 'redirect') return decision.to;
  if (decision.kind === 'noRole') return NO_ACCESS_PATH;
  return target;
}

/**
 * The guest web on this site (nestyk-guest-session-plan-20261112.md A6): EXPO_PUBLIC_GUEST_WEB_URL is "/" on
 * nestyk.com and http://localhost:3000 in local dev. Unset (agent.nestyk.com and the other role sites) = off.
 */
export const GUEST_WEB_BASE = guestWebBase(process.env.EXPO_PUBLIC_GUEST_WEB_URL);

type Router = ReturnType<typeof useRouter>;

/** After sign-in / sign-up: back to the guest web page with a page load, else this app's page (postLoginHref). */
export function goAfterSignIn(router: Router, next: unknown, roles: readonly string[] | null | undefined): void {
  const target = signInTarget(next, GUEST_WEB_BASE, postLoginHref(next, roles));
  if (target.kind === 'guestWeb') window.location.assign(target.url);
  else router.replace(target.href as never);
}

/** "Continue as guest": the guest web home when it is on, else this app's guest home as before. */
export function goToGuestHome(router: Router): void {
  if (GUEST_WEB_BASE !== null) window.location.assign(`${GUEST_WEB_BASE}/`);
  else router.replace('/' as never);
}

/** The role a signed-in account goes to when the page it asked for belongs to a role it does not have (Q5 order). */
export function landingRoleFor(roles: readonly string[] | null | undefined): UserRole {
  return landingFor(WEB_PORTAL, roles, readLastRole()) ?? pickLandingRole(roles, readLastRole());
}

/**
 * Where to send someone who opens `role`'s pages, or null when they may stay (route-access.ts). `roles` null = signed
 * out or not loaded yet: only a role outside this portal moves (signing in is the login flow's job).
 */
export function roleRedirect(role: UserRole, roles: readonly string[] | null | undefined): string | null {
  const decision = decideRoleAccess(role, roleHomePath(role), {
    portal: WEB_PORTAL, signedIn: !!roles, accountRoles: roles, lastRole: readLastRole(),
  });
  if (decision.kind === 'redirect') return decision.to;
  if (decision.kind === 'noRole') return NO_ACCESS_PATH;
  return null;
}

/** Roles the role switcher lists: this portal's, then the account's roles that open on another site. */
export function portalSwitcherRoles(roles: readonly string[] | null | undefined): UserRole[] | undefined {
  return roles ? [...switcherRoles(WEB_PORTAL, roles), ...elsewhereRoles(WEB_PORTAL, roles, PORTAL_URLS)] : undefined;
}

/** The account's roles that open on another site (the switcher marks them, the no-access page links them). */
export function otherSiteRoles(roles: readonly string[] | null | undefined): UserRole[] {
  return elsewhereRoles(WEB_PORTAL, roles, PORTAL_URLS);
}

/** The other site's page for `role`, or null when this portal shows it. */
export function roleSiteHref(role: UserRole): string | null {
  return roleElsewhere(WEB_PORTAL, role, PORTAL_URLS);
}

/** Switching to a role of another portal: open that site in this tab. True when it did. */
export function openRoleElsewhere(role: UserRole): boolean {
  const href = roleSiteHref(role);
  if (!href || typeof window === 'undefined') return false;
  window.location.assign(href);
  return true;
}
