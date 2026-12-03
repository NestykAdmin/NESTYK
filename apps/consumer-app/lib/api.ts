import { APP_CONFIG, toDeviceUrls, toServerUrls } from './config';
import { getOrCreateDevIdentity, toDevBearer } from './dev-identity';
import { loadAuthSession } from './auth/session-storage';
import { getSupabaseClient } from './auth/supabase';

export class ApiError extends Error {
  status: number;
  /** Machine-readable reason some endpoints send next to `message` (e.g. `BROKER_APPOINTMENT_REQUIRED`). */
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

function codeFromBody(body: unknown): string | undefined {
  const code = body && typeof body === 'object' ? (body as { code?: unknown }).code : undefined;
  return typeof code === 'string' && code ? code : undefined;
}

/** `code` of the ApiError thrown when a signed-in user's session can no longer be renewed. */
export const SESSION_EXPIRED = 'SESSION_EXPIRED';
/**
 * 401 from RecentAuthGuard (apps/api/src/auth/guards/recent-auth.guard.ts): the token is fine but the password
 * check is too old for this action (delete account). The user stays signed in and is asked for the password again
 * (review b41a56f N2, Mos 4 Nov 2026).
 */
export const REAUTH_REQUIRED = 'REAUTH_REQUIRED';
/**
 * `code` (status 0) of the ApiError thrown when the request got no answer: offline, server down, blocked. The browser's
 * own message ("Failed to fetch", Safari "Load failed", React Native "Network request failed") is kept for logs, and
 * localizedError shows the screen's translated fallback instead (QA web flow bugs 6 Nov 2026 item 3).
 */
export const NETWORK_ERROR = 'NETWORK_ERROR';

let onSessionExpired: (() => void) | null = null;

/** AuthContext registers here to sign the user out and show the "session expired" notice. */
export function setSessionExpiredHandler(handler: (() => void) | null): void {
  onSessionExpired = handler;
}

function bearer(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token}` };
}

type AuthInfo = {
  headers: Record<string, string>;
  /** The request carries a Supabase login token, so a 401 may mean the session ran out. */
  supabase: boolean;
};

async function authHeader(overrideToken?: string): Promise<AuthInfo> {
  if (overrideToken) {
    return { headers: bearer(overrideToken), supabase: false };
  }
  const session = await loadAuthSession();
  // Only a signed-in Supabase user asks Supabase. A guest may still have an old Supabase session
  // in storage and must not send that user's token; dev login has its own token.
  const client = session && session.mode !== 'dev' ? getSupabaseClient() : null;
  if (client) {
    try {
      // The token saved at sign-in is never updated, so ask Supabase for the current one.
      // getSession() also renews the access token first when it has expired (or is about to).
      const { data } = await client.auth.getSession();
      const token = data.session?.access_token;
      if (token) return { headers: bearer(token), supabase: true };
    } catch {
      // Storage or Supabase error: use the saved copy below; a 401 then goes through renewal.
    }
  }
  if (session?.accessToken) {
    return { headers: bearer(session.accessToken), supabase: Boolean(client) };
  }
  // Signed out: a dev build sends its dev identity; a production build sends no token (PDPA plan FE4).
  const identity = await getOrCreateDevIdentity();
  return { headers: identity ? bearer(toDevBearer(identity)) : {}, supabase: false };
}

/**
 * The signed-in user's current access token (renewed first when it is due) and its user, or null.
 * For the guest web shown in the app (W1, components/GuestWebView). Never a signed-out dev identity, never the saved
 * copy of an old token, and null when Supabase holds another user's session than the one saved (review R7).
 */
export async function signedInAccessToken(): Promise<{ token: string; userId: string } | null> {
  const saved = await loadAuthSession();
  if (!saved) return null;
  if (saved.mode === 'dev') return saved.accessToken ? { token: saved.accessToken, userId: saved.userId } : null;
  const client = getSupabaseClient();
  if (!client) return null;
  try {
    const session = (await client.auth.getSession()).data.session;
    if (!session?.access_token || session.user.id !== saved.userId) return null;
    return { token: session.access_token, userId: saved.userId };
  } catch {
    return null;
  }
}

/**
 * After a 401: ask Supabase for a new access token once.
 * `offline` means the refresh could not reach Supabase (no network, server down); the session may
 * still be fine, so the user is not signed out.
 */
async function renewAfterUnauthorized(): Promise<{ token?: string; offline: boolean }> {
  const client = getSupabaseClient();
  if (!client) return { offline: false };
  try {
    const { data, error } = await client.auth.refreshSession();
    const token = data.session?.access_token;
    if (token) return { token, offline: false };
    // auth-js names network failures and 5xx replies (NETWORK_ERROR_CODES in @supabase/auth-js
    // lib/fetch.js) 'AuthRetryableFetchError' and keeps the session for them; other failures mean
    // the session is gone.
    return { offline: error?.name === 'AuthRetryableFetchError' };
  } catch {
    // Unexpected error (not an auth error): do not sign the user out because of it.
    return { offline: true };
  }
}

let renewing: Promise<{ token?: string; offline: boolean }> | null = null;

/** Requests that get 401 at the same time share one renewal. */
function renewOnce(): Promise<{ token?: string; offline: boolean }> {
  if (!renewing) {
    renewing = renewAfterUnauthorized().finally(() => {
      renewing = null;
    });
  }
  return renewing;
}

function messageFromBody(body: unknown, fallback: string): string {
  if (!body || typeof body !== 'object') return fallback;
  const msg = (body as { message?: unknown }).message;
  if (typeof msg === 'string' && msg.trim()) return msg;
  if (Array.isArray(msg)) return msg.map(String).join('\n');
  return fallback;
}

/** C2.4: the admin web sends the agent's deal calls to NESTYK's routes; deal-api-base.ts sets this. */
let rewritePath: (path: string) => string = (path) => path;
export function setApiPathRewrite(rewrite: ((path: string) => string) | null): void {
  rewritePath = rewrite ?? ((path) => path);
}

export async function apiRequest<T>(
  path: string,
  init?: RequestInit,
  accessToken?: string,
): Promise<T> {
  const body = typeof init?.body === 'string' ? toServerUrls(init.body) : init?.body;
  const send = async (auth: Record<string, string>) => {
    const headers = {
      Accept: 'application/json',
      ...(init?.body && !(init.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
      ...auth,
      ...(init?.headers as Record<string, string> | undefined),
    };
    let res: Response;
    try {
      res = await fetch(`${APP_CONFIG.apiUrl}${rewritePath(path)}`, { ...init, body, headers });
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') throw error; // the caller cancelled it
      throw new ApiError(error instanceof Error && error.message ? error.message : 'Network error', 0, NETWORK_ERROR);
    }
    const text = toDeviceUrls(await res.text());
    let parsed: unknown = null;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = { message: text };
      }
    }
    return { res, parsed };
  };

  const auth = await authHeader(accessToken);
  let { res, parsed } = await send(auth.headers);

  if (res.status === 401 && auth.supabase && codeFromBody(parsed) !== REAUTH_REQUIRED) {
    // Every 401 in the API is thrown before anything is written, so sending the same request again
    // is safe. Checked 2026-10-21: apps/api/src/auth/guards/auth.guard.ts, auth/guards/roles.guard.ts,
    // auth/auth.controller.ts (requireUser), agent/listings/agent-listings.controller.ts.
    // A new endpoint that throws 401 after writing would be sent twice.
    const renewed = await renewOnce();
    if (renewed.token) ({ res, parsed } = await send(bearer(renewed.token)));
    if (res.status === 401 && !renewed.offline) {
      try {
        onSessionExpired?.();
      } catch {
        // The caller must still get SESSION_EXPIRED.
      }
      throw new ApiError(messageFromBody(parsed, 'HTTP 401'), 401, SESSION_EXPIRED);
    }
  }

  if (!res.ok) {
    throw new ApiError(messageFromBody(parsed, `HTTP ${res.status}`), res.status, codeFromBody(parsed));
  }
  return parsed as T;
}

export function apiGet<T>(path: string, accessToken?: string): Promise<T> {
  return apiRequest<T>(path, { method: 'GET' }, accessToken);
}

export function apiPost<T>(path: string, body: unknown, accessToken?: string): Promise<T> {
  return apiRequest<T>(path, { method: 'POST', body: JSON.stringify(body) }, accessToken);
}

export function apiDelete<T>(path: string, accessToken?: string): Promise<T> {
  return apiRequest<T>(path, { method: 'DELETE' }, accessToken);
}

export function apiPatch<T>(path: string, body: unknown, accessToken?: string): Promise<T> {
  return apiRequest<T>(path, { method: 'PATCH', body: JSON.stringify(body) }, accessToken);
}
