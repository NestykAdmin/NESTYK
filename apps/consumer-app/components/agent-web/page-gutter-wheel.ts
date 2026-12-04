/**
 * Fixed web pages (forms: add room, add lead, add tenant) do not scroll themselves; the form scrolls inside its
 * centred column. A wheel over the grey margins beside that column then scrolled nothing (QA 4 Dec 2026).
 * This sends such a wheel to the page's own scroll area. A wheel over anything that scrolls by itself is left alone.
 */

type ScrollBox = Pick<HTMLElement, 'scrollHeight' | 'clientHeight' | 'scrollBy' | 'parentElement' | 'isConnected'>;
export type GutterWheelEnv = {
  /** `getComputedStyle(el).overflowY` */
  overflowY: (el: ScrollBox) => string;
  /** Every element under the page body, in document order. */
  descendants: (root: ScrollBox) => Iterable<ScrollBox>;
};

/** Pixels per line and per page for wheel events in line or page mode (Firefox). */
const LINE = 16;

export function scrollsY(el: ScrollBox, env: GutterWheelEnv): boolean {
  const overflow = env.overflowY(el);
  return (overflow === 'auto' || overflow === 'scroll') && el.scrollHeight > el.clientHeight + 1;
}

/** The page's main scroll area: the tallest element under `root` that scrolls vertically. */
export function pageScroller(root: ScrollBox, env: GutterWheelEnv): ScrollBox | null {
  let best: ScrollBox | null = null;
  for (const el of env.descendants(root)) {
    if (scrollsY(el, env) && (!best || el.clientHeight > best.clientHeight)) best = el;
  }
  return best;
}

/**
 * Handles one wheel on `root` (the fixed page body). Returns the element scrolled, or null when the wheel was over
 * something that scrolls by itself (the browser does that) or there is nothing to scroll.
 */
export function forwardGutterWheel(
  event: { target: unknown; deltaY: number; deltaMode: number },
  root: ScrollBox,
  env: GutterWheelEnv,
  cached?: { current: ScrollBox | null },
): ScrollBox | null {
  if (!event.deltaY) return null;
  for (let el = event.target as ScrollBox | null; el && el !== root; el = el.parentElement) {
    if (scrollsY(el, env)) return null;
  }
  let target = cached?.current ?? null;
  if (!target || !target.isConnected || !scrollsY(target, env)) target = pageScroller(root, env);
  if (cached) cached.current = target;
  if (!target) return null;
  const top = event.deltaMode === 1 ? event.deltaY * LINE : event.deltaMode === 2 ? event.deltaY * target.clientHeight : event.deltaY;
  target.scrollBy({ top });
  return target;
}

/** The browser's own lookups. */
export const browserWheelEnv: GutterWheelEnv = {
  overflowY: (el) => getComputedStyle(el as HTMLElement).overflowY,
  descendants: (root) => (root as HTMLElement).querySelectorAll('*') as unknown as Iterable<ScrollBox>,
};

const scrollers = new WeakMap<object, { current: ScrollBox | null }>();

/** `onWheel` for a fixed area (the room editor in the room popup): a wheel over its margins scrolls its form. */
export function onGutterWheel(event: { target: unknown; currentTarget: ScrollBox; deltaY: number; deltaMode: number }): void {
  let cached = scrollers.get(event.currentTarget);
  if (!cached) scrollers.set(event.currentTarget, (cached = { current: null }));
  forwardGutterWheel(event, event.currentTarget, browserWheelEnv, cached);
}
