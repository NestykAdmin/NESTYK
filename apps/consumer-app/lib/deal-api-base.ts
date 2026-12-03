import { setApiPathRewrite } from './api';
import { setDealSessionRole } from './agent-session';

/**
 * C2.4 (Project plans/2026-11-30-self-owner-admin-deals-c2.md): the admin web reuses the agent's deal screens for
 * NESTYK's deals on self owner rooms. Their API modules call the agent routes; while an admin works them, those calls
 * go to /admin/self-owner (same routes, admin role, NESTYK scope). Other paths are left alone.
 */
const DEAL_PREFIXES = ['/agent/contracts', '/agent/leads', '/agent/deal-offers', '/agent/viewings', '/agent/tenants', '/bills/agent'];

export function nestykDealPath(path: string): string {
  const hit = DEAL_PREFIXES.find((prefix) => path === prefix || path.startsWith(`${prefix}/`) || path.startsWith(`${prefix}?`));
  if (!hit) return path;
  return hit === '/bills/agent' ? `/admin/self-owner${path}` : path.replace(/^\/agent\//, '/admin/self-owner/');
}

let nestyk = false;
export function isNestykDeals(): boolean {
  return nestyk;
}

/** On while the signed-in admin's web shell is open (app/index.tsx); off for every other role. */
export function setNestykDeals(on: boolean): void {
  nestyk = on;
  setApiPathRewrite(on ? nestykDealPath : null);
  setDealSessionRole(on ? 'admin' : 'agent');
}
