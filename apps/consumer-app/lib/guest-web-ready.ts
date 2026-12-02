/**
 * Whether the preload should wait for the guest web (Mos 27 Nov 2026). When the app opens on Guest, the preload stays
 * until the guest web shows its first content, so the user sees the preload and then the page, with no grey outline
 * in between. Another role, or Guest once its page is up, never holds the preload; nor does a slow site past the cap.
 * Pure (no imports), so lib/guest-web-ready.test.cjs loads this file bare.
 */

/** Longest the preload waits for the guest web, counted from the app's start. After it the page's outline shows. */
export const GUEST_WEB_PRELOAD_CAP_MS = 4000;

let waiting = false;
const listeners = new Set<() => void>();

/** Guest is the role on screen and its page has not shown content yet. */
export function guestWebWaiting(): boolean {
  return waiting;
}

/** Set by the guest web view; listeners hear only real changes. */
export function setGuestWebWaiting(next: boolean): void {
  if (next === waiting) return;
  waiting = next;
  listeners.forEach((listener) => listener());
}

export function subscribeGuestWebWaiting(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The preload may close once the app is ready and the guest web is not holding it (or the wait reached its cap). */
export function preloadMayClose(input: { appReady: boolean; guestWaiting: boolean; capped: boolean }): boolean {
  return input.appReady && (!input.guestWaiting || input.capped);
}
