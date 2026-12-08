const path = require('path');

// Load monorepo root `.env` (frontend) before reading API_URL
require('dotenv').config({ path: path.join(__dirname, '../../.env') });

const API_URL = process.env.API_URL || 'http://localhost:4000';

// Account web (consumer-app) on this same site: /login, /register, legal pages, role sites.
// Unset ACCOUNT_WEB_UPSTREAM = no hand-over (links go to NEXT_PUBLIC_ACCOUNT_WEB_ORIGIN as before).
const { accountWebUpstream, accountRewrites, accountDevFallback } = require('./lib/account-routes');
const ACCOUNT_WEB_UPSTREAM = accountWebUpstream(process.env.ACCOUNT_WEB_UPSTREAM);

// Content-Security-Policy of the guest pages (AUTH-2.6): own scripts only, connections to this site and Supabase.
const { guestCsp, GUEST_CSP_SOURCE, GUEST_ROOM_CSP_SOURCES, GUEST_SEARCH_CSP_SOURCES } = require('./lib/guest-csp');
const CSP_INPUT = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.EXPO_PUBLIC_SUPABASE_URL,
  dev: process.env.NODE_ENV === 'development',
};
const GUEST_CSP = guestCsp(CSP_INPUT);
/** Room pages (S7.3 plan D1) and the search page's map view (S4.3) may show a Google map. */
const GUEST_ROOM_CSP = guestCsp({ ...CSP_INPUT, maps: true });

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Also expose root `.env` / `.env.*` via Next env loading
  envDir: path.join(__dirname, '../..'),
  env: {
    // Share the existing frontend Maps key when Expo web already defines one.
    NEXT_PUBLIC_GOOGLE_MAPS_API_KEY:
      process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ||
      process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY ||
      '',
    // Map ID for the price pins (Advanced Markers, S4.3). Unset: Google's DEMO_MAP_ID (local and dev only).
    NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID: process.env.NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID || '',
    // Supabase public URL and anon key: the same pair as the consumer-app (EXPO_PUBLIC_*), so both read one sign-in.
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.EXPO_PUBLIC_SUPABASE_URL || '',
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '',
    // Account links stay on this site when it hands the account pages across (lib/guest-site.ts accountOrigin).
    NEXT_PUBLIC_ACCOUNT_SAME_SITE: ACCOUNT_WEB_UPSTREAM ? '1' : '',
  },
  transpilePackages: [
    '@nestyk/ui',
    '@nestyk/config',
    '@nestyk/types',
    '@nestyk/i18n',
    '@nestyk/feature-search',
    '@nestyk/feature-services',
    '@nestyk/feature-listing',
  ],
  async headers() {
    const headers = [{ key: 'Content-Security-Policy', value: GUEST_CSP }];
    const roomHeaders = [{ key: 'Content-Security-Policy', value: GUEST_ROOM_CSP }];
    const signingHeaders = [
      { key: 'Cache-Control', value: 'private, no-store' },
      { key: 'Referrer-Policy', value: 'no-referrer' },
    ];
    return [
      { source: '/', headers },
      { source: GUEST_CSP_SOURCE, headers },
      { source: '/sign/:token', headers: [...headers, ...signingHeaders] },
      { source: '/:locale(en|ja|zh)/sign/:token', headers: signingHeaders },
      ...GUEST_ROOM_CSP_SOURCES.map((source) => ({ source, headers: roomHeaders })),
      ...GUEST_SEARCH_CSP_SOURCES.map((source) => ({ source, headers: roomHeaders })),
    ];
  },
  async rewrites() {
    return {
      // Before the guest pages, so /login never reaches the [locale] route.
      beforeFiles: accountRewrites(ACCOUNT_WEB_UPSTREAM),
      afterFiles: [
        // The consumer-app on this site (account pages) calls "/api/v1/..." in local dev (its dev API proxy path,
        // lib/web-api-proxy.ts). Send it to the API as it is; the rule below would make it /api/v1/v1/...
        {
          source: '/api/v1/:path*',
          destination: `${API_URL}/api/v1/:path*`,
        },
        // ⚡ Unified Backend API (/api/* -> localhost:4000/api/v1/*)
        {
          source: '/api/:path*',
          destination: `${API_URL}/api/v1/:path*`,
        },
      ],
      // Local dev with the Expo dev server as upstream: its bundle paths too (off on a deploy).
      fallback: accountDevFallback(ACCOUNT_WEB_UPSTREAM, process.env.NODE_ENV),
    };
  },
};

module.exports = nextConfig;
