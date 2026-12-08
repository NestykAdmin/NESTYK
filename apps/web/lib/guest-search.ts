import type { PropertyType, PublicMoveIn, PublicRoomSearchQuery } from '@nestyk/types';
import {
  criteriaToSearchParams,
  RENT_PRICE_LIMIT,
  RENT_PRICE_PRESETS,
  RENT_PRICE_STEP,
  type GuestQuickFilter,
  type GuestSearchCriteria,
  type RentPricePreset,
} from '@nestyk/feature-search';
import { formatPublicPrice, publicSearchParams } from '@nestyk/feature-listing/public';

/**
 * Search page rules (S4.2, design v2.3 SearchWebV23 / SearchMobileV22 / SearchSheetV22).
 * Pure helpers: lib/guest-search.test.cjs loads this file bare, so no React or Next here.
 */

/** Orders offered on the page. "distance" needs a location search, which the page does not have yet. */
export const SEARCH_SORT_OPTIONS = ['recommended', 'price_asc', 'price_desc', 'newest'] as const;
/** Bedroom chips: studio, 1, 2 and 3+ (the API reads 3 as "3 or more"). */
export const BEDROOM_FILTERS = [0, 1, 2, 3] as const;
export const BEDROOMS_OR_MORE = 3;
export const MOVE_IN_OPTIONS: readonly PublicMoveIn[] = ['now', '30d', '90d'];
/** "อื่น ๆ" checkboxes. "พร้อมเข้าอยู่" is the move-in choice "now" (Mos 12 Nov 2026, Q3). */
export const OTHER_FILTERS = ['nearTransit', 'petFriendly', 'shortTerm'] as const;
/** Townhome joins when the database has that type (plan K5); the home page shows it as "เร็ว ๆ นี้" until then. */
export const SEARCH_PROPERTY_TYPES: readonly PropertyType[] = ['condo', 'apartment', 'house'];
/** Deepest page the API serves (apps/api public-search.ts SEARCH_PAGE_MAX). */
export const SEARCH_PAGE_MAX = 50;
/** The first page load shows at most this many rooms (the API page-size cap). */
export const SEARCH_FIRST_LOAD_MAX = 48;

function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match));
}

/**
 * One way to say each filter: the home "พร้อมเข้าอยู่" chip (quick=moveInReady) becomes move-in "now", and bedroom
 * counts above 3 fold into "3+". A location (lat/lng, "near me") is kept: the page names it in the heading and shows a
 * chip that removes it (location search, Mos 20 Nov 2026; it was dropped before, review L3).
 */
export function normalizeSearchCriteria(criteria: GuestSearchCriteria): GuestSearchCriteria {
  const next: GuestSearchCriteria = {
    ...criteria,
    quick: criteria.quick.filter((code) => code !== 'moveInReady'),
  };
  if (criteria.quick.includes('moveInReady')) next.moveIn = 'now';
  if (criteria.bedrooms?.length) {
    next.bedrooms = [...new Set(criteria.bedrooms.map((count) => Math.min(count, BEDROOMS_OR_MORE)))].sort((a, b) => a - b);
  }
  return next;
}

/** "/search?…" for these criteria (values equal to the defaults are left out). */
export function searchHref(criteria: Partial<GuestSearchCriteria>): string {
  const query = criteriaToSearchParams(criteria).toString();
  return query ? `/search?${query}` : '/search';
}

/** Criteria with some filters changed. Any change starts again from the first page. */
export function withFilters(criteria: GuestSearchCriteria, patch: Partial<GuestSearchCriteria>): GuestSearchCriteria {
  return { ...criteria, ...patch, page: 1 };
}

export interface SearchTitleLabels {
  titleAll: string;
  titleAllNearTransit: string;
  titleType: string;
  titleTypeNearTransit: string;
  titleKeyword: string;
  propertyType: Record<PropertyType, string>;
  /** "ห้องเช่า {name}" when the search is one area (SEO-1 area pages). */
  areaTitle?: string;
  areaNames?: Record<string, string>;
  /** "ห้องเช่าใกล้ตำแหน่งของคุณ" for a "near me" search. */
  nearMeTitle?: string;
  /** "ห้องเช่าใกล้ {place}" for a place picked in the keyword box. */
  nearPlaceTitle?: string;
  /** "ห้องเช่าในบริเวณแผนที่" after the map was moved (S4.3). */
  mapAreaTitle?: string;
}

/** Name of an area slug in the reader's language; an unknown slug (an old link) shows as it is. */
function areaName(slug: string, names: Record<string, string> | undefined): string {
  return names?.[slug] ?? slug;
}

/** Page heading from the filters: the keyword, else one property type, plus "near transit" when that chip is on. */
export function searchTitle(criteria: GuestSearchCriteria, labels: SearchTitleLabels): string {
  if (criteria.keyword) return fill(labels.titleKeyword, { keyword: criteria.keyword });
  if (criteria.area && labels.areaTitle) return fill(labels.areaTitle, { name: areaName(criteria.area, labels.areaNames) });
  if (criteria.nearGps && criteria.placeName && labels.nearPlaceTitle) return fill(labels.nearPlaceTitle, { place: criteria.placeName });
  if (criteria.nearGps && criteria.nearMap && labels.mapAreaTitle) return labels.mapAreaTitle;
  if (criteria.nearGps && labels.nearMeTitle) return labels.nearMeTitle;
  const nearTransit = criteria.quick.includes('nearTransit');
  const types = criteria.propertyType ?? [];
  if (types.length === 1) {
    return fill(nearTransit ? labels.titleTypeNearTransit : labels.titleType, { type: labels.propertyType[types[0]] });
  }
  return nearTransit ? labels.titleAllNearTransit : labels.titleAll;
}

export interface FilterChipLabels {
  propertyType: Record<PropertyType, string>;
  quick: Record<GuestQuickFilter, string>;
  priceUnder: string;
  priceBetween: string;
  priceOver: string;
  studio: string;
  bedroomOne: string;
  bedroomMany: string;
  threePlus: string;
  moveIn: Record<PublicMoveIn, string>;
  durationChip: string;
  /** "ทำเล: {name}" (SEO-1 area pages). */
  areaChip?: string;
  areaNames?: Record<string, string>;
  /** "ใกล้ตำแหน่งของฉัน" for a "near me" search. */
  nearMeChip?: string;
  /** "ใกล้ {place} · {km} กม." for a place picked in the keyword box. */
  nearPlaceChip?: string;
  /** "บริเวณแผนที่" after the map was moved (S4.3). */
  mapAreaChip?: string;
}

export interface FilterChip {
  key: string;
  label: string;
  /** The search without this filter. */
  href: string;
}

export function priceRangeLabel(min: number | undefined, max: number | undefined, labels: Pick<FilterChipLabels, 'priceUnder' | 'priceBetween' | 'priceOver'>): string | null {
  const low = min !== undefined ? formatPublicPrice(min) : null;
  const high = max !== undefined ? formatPublicPrice(max) : null;
  if (low && high) return fill(labels.priceBetween, { min: low, max: high });
  if (high) return fill(labels.priceUnder, { max: high });
  if (low) return fill(labels.priceOver, { min: low });
  return null;
}

export function bedroomLabel(count: number, labels: Pick<FilterChipLabels, 'studio' | 'bedroomOne' | 'bedroomMany' | 'threePlus'>): string {
  if (count === 0) return labels.studio;
  if (count >= BEDROOMS_OR_MORE) return labels.threePlus;
  return fill(count === 1 ? labels.bedroomOne : labels.bedroomMany, { count });
}

/** The filters in use, each with a link that removes only that one (design: chips above the results). */
export function activeFilterChips(criteria: GuestSearchCriteria, labels: FilterChipLabels): FilterChip[] {
  const chips: FilterChip[] = [];
  const add = (key: string, label: string, patch: Partial<GuestSearchCriteria>) =>
    chips.push({ key, label, href: searchHref(withFilters(criteria, patch)) });
  const without = <T>(list: readonly T[] | undefined, item: T): T[] | undefined => {
    const rest = (list ?? []).filter((value) => value !== item);
    return rest.length ? rest : undefined;
  };

  if (criteria.nearGps) {
    const label =
      criteria.placeName && labels.nearPlaceChip
        ? fill(labels.nearPlaceChip, { place: criteria.placeName, km: criteria.nearGps.radiusKm })
        : criteria.nearMap && labels.mapAreaChip
          ? labels.mapAreaChip
          : labels.nearMeChip;
    if (label) add('near', label, { nearGps: undefined, placeName: undefined, nearMap: undefined });
  }
  if (criteria.area) {
    const name = areaName(criteria.area, labels.areaNames);
    add('area', labels.areaChip ? fill(labels.areaChip, { name }) : name, { area: undefined });
  }
  if (criteria.keyword) add('keyword', criteria.keyword, { keyword: undefined });
  for (const type of criteria.propertyType ?? []) {
    add(`type-${type}`, labels.propertyType[type], { propertyType: without(criteria.propertyType, type) });
  }
  const price = priceRangeLabel(criteria.minPrice, criteria.maxPrice, labels);
  if (price) add('price', price, { minPrice: undefined, maxPrice: undefined });
  for (const count of criteria.bedrooms ?? []) {
    add(`beds-${count}`, bedroomLabel(count, labels), { bedrooms: without(criteria.bedrooms, count) });
  }
  if (criteria.moveIn) add('movein', labels.moveIn[criteria.moveIn], { moveIn: undefined });
  for (const code of criteria.quick) add(`quick-${code}`, labels.quick[code], { quick: criteria.quick.filter((value) => value !== code) });
  if (criteria.stationType || criteria.stationName) {
    add('station', [criteria.stationType, criteria.stationName].filter(Boolean).join(' '), {
      stationType: undefined,
      stationName: undefined,
    });
  }
  if (criteria.durationMonths) {
    add('duration', fill(labels.durationChip, { count: criteria.durationMonths }), { durationMonths: undefined });
  }
  return chips;
}

/** Number on the mobile "ตัวกรอง" button: every filter in the sheet (the keyword has its own box). */
export function activeFilterCount(criteria: GuestSearchCriteria): number {
  return (
    (criteria.propertyType?.length ?? 0) +
    (criteria.minPrice !== undefined || criteria.maxPrice !== undefined ? 1 : 0) +
    (criteria.bedrooms?.length ?? 0) +
    (criteria.moveIn ? 1 : 0) +
    criteria.quick.length +
    (criteria.stationType || criteria.stationName ? 1 : 0) +
    (criteria.durationMonths ? 1 : 0)
  );
}

/**
 * The server's first request. "Load more" keeps the page number in the URL, so a shared link opens with the same
 * pages showing, up to SEARCH_FIRST_LOAD_MAX rooms in one request; later pages are loaded on demand.
 */
export function firstLoad(criteria: Pick<GuestSearchCriteria, 'page' | 'limit'>): { page: 1; limit: number; loadedPages: number } {
  const maxPages = Math.max(1, Math.floor(SEARCH_FIRST_LOAD_MAX / criteria.limit));
  const loadedPages = Math.min(criteria.page, maxPages);
  return { page: 1, limit: loadedPages * criteria.limit, loadedPages };
}

export function toPublicQuery(criteria: GuestSearchCriteria, page: number, limit: number): PublicRoomSearchQuery {
  return {
    mode: criteria.mode,
    keyword: criteria.keyword,
    area: criteria.area,
    propertyType: criteria.propertyType,
    minPrice: criteria.minPrice,
    maxPrice: criteria.maxPrice,
    bedrooms: criteria.bedrooms,
    stationType: criteria.stationType,
    stationName: criteria.stationName,
    nearGps: criteria.nearGps,
    durationMonths: criteria.durationMonths,
    moveIn: criteria.moveIn,
    quick: criteria.quick,
    sortBy: criteria.sortBy,
    page,
    limit,
  };
}

/** Same-site URL for the browser: next.config rewrites /api/* to the API (API_URL/api/v1/*). */
export function publicSearchUrl(query: PublicRoomSearchQuery): string {
  return `/api/public/rooms/search?${publicSearchParams(query).toString()}`;
}

/**
 * Whether the search has a place (Mos 27 Nov 2026): an area, a position (a picked place or station, "near me", a map
 * area), a station filter or an explicit keyword. Unscoped filters alone still go back to the home page.
 */
export function hasSearchPlace(criteria: Pick<GuestSearchCriteria, 'area' | 'nearGps' | 'stationName' | 'keyword'>): boolean {
  return Boolean(criteria.area || criteria.nearGps || criteria.stationName || criteria.keyword?.trim());
}

/**
 * Every filter off ("ล้างตัวกรอง"). The place and the order stay (a search always has a place); a station filter stays
 * only when it is the place. The keyword of an old link stays unless `keyword` is set.
 */
export function clearedFilters(criteria: GuestSearchCriteria, options: { keyword?: boolean } = {}): GuestSearchCriteria {
  const stationIsPlace = Boolean(criteria.stationName) && !criteria.area && !criteria.nearGps;
  return withFilters(criteria, {
    keyword: options.keyword ? undefined : criteria.keyword,
    propertyType: undefined,
    minPrice: undefined,
    maxPrice: undefined,
    bedrooms: undefined,
    moveIn: undefined,
    quick: [],
    stationType: stationIsPlace ? criteria.stationType : undefined,
    stationName: stationIsPlace ? criteria.stationName : undefined,
    durationMonths: undefined,
  });
}

/** Monthly rent slider (Mos 12 Nov 2026), on the scale shared with the app. The far ends mean "no limit". */
export const PRICE_SLIDER = { min: 0, max: RENT_PRICE_LIMIT, step: RENT_PRICE_STEP } as const;
/** Preset chips under the slider, the same six as the app's room filter. */
export const RENT_PRESET_CHOICES: readonly RentPricePreset[] = RENT_PRICE_PRESETS;

export interface PriceWords {
  priceAny: string;
  priceUnder: string;
  priceBetween: string;
  priceOver: string;
}

/** "฿10k" for whole thousands, "฿12,500" otherwise. */
function shortBaht(value: number): string {
  return value % 1000 === 0 ? `฿${value / 1000}k` : `฿${value.toLocaleString('en-US')}`;
}

/** Short chip text of a preset: "ทุกช่วงราคา", "ไม่เกิน ฿10k", "฿10k–฿20k", "ตั้งแต่ ฿50k". */
export function presetLabel(preset: RentPricePreset, words: PriceWords): string {
  if (preset.min === undefined && preset.max === undefined) return words.priceAny;
  if (preset.min === undefined) return fill(words.priceUnder, { max: shortBaht(preset.max!) });
  if (preset.max === undefined) return fill(words.priceOver, { min: shortBaht(preset.min) });
  return fill(words.priceBetween, { min: shortBaht(preset.min), max: shortBaht(preset.max) });
}

/** Text of the price button in the home search box. */
export function priceButtonText(minPrice: number | undefined, maxPrice: number | undefined, words: PriceWords): string {
  return priceRangeLabel(minPrice, maxPrice, words) ?? words.priceAny;
}
export type SliderRange = [number, number];

function snap(value: number): number {
  const stepped = Math.round(value / PRICE_SLIDER.step) * PRICE_SLIDER.step;
  return Math.min(PRICE_SLIDER.max, Math.max(PRICE_SLIDER.min, stepped));
}

/** Handle positions for a price filter. A typed price snaps to the nearest step; no bound sits at the end. */
export function sliderFromPrice(minPrice: number | undefined, maxPrice: number | undefined): SliderRange {
  const low = minPrice === undefined ? PRICE_SLIDER.min : Math.floor(Math.min(minPrice, PRICE_SLIDER.max) / PRICE_SLIDER.step) * PRICE_SLIDER.step;
  const high = maxPrice === undefined ? PRICE_SLIDER.max : snap(maxPrice);
  return [low, Math.max(low, high)];
}

/** The price filter for handle positions: a handle at its end of the track sets no bound. */
export function priceFromSlider(low: number, high: number): { minPrice: number | undefined; maxPrice: number | undefined } {
  return {
    minPrice: low <= PRICE_SLIDER.min ? undefined : low,
    maxPrice: high >= PRICE_SLIDER.max ? undefined : high,
  };
}

/** Moves one handle, keeping it at least one step away from the other so they never cross. */
export function moveSliderHandle(range: SliderRange, handle: 'min' | 'max', value: number): SliderRange {
  const [low, high] = range;
  const next = snap(value);
  return handle === 'min' ? [Math.min(next, high - PRICE_SLIDER.step), high] : [low, Math.max(next, low + PRICE_SLIDER.step)];
}

function baht(value: number): string {
  return `฿${value.toLocaleString('en-US')}`;
}

/** Text above the slider: "฿x – ฿y", the top end as "฿100,000+" (openMax template, e.g. "{max}+"). */
export function sliderText(range: SliderRange, openMax: string): string {
  const high = range[1] >= PRICE_SLIDER.max ? fill(openMax, { max: baht(PRICE_SLIDER.max) }) : baht(range[1]);
  return `${baht(range[0])} – ${high}`;
}

/** Spoken value of one handle. */
export function sliderValueText(value: number, openMax: string): string {
  return value >= PRICE_SLIDER.max ? fill(openMax, { max: baht(PRICE_SLIDER.max) }) : baht(value);
}

export interface FilterSummaryWords {
  typeAll: string;
  propertyType: Record<PropertyType, string>;
  price: PriceWords;
  bedroomsAny: string;
  bedroom: { studio: string; one: string; many: string; threePlus: string };
  moveInAny: string;
  moveIn: Record<PublicMoveIn, string>;
  quick: Record<GuestQuickFilter, string>;
  moreNone: string;
}

export interface FilterSummaries {
  type: string;
  price: string;
  beds: string;
  moveIn: string;
  more: string;
}

/** Button text of each filter dropdown (Mos 20 Nov 2026): what is chosen, or "all" / "any". */
export function filterSummaries(criteria: GuestSearchCriteria, words: FilterSummaryWords): FilterSummaries {
  const types = criteria.propertyType ?? [];
  const beds = criteria.bedrooms ?? [];
  const bedText = (count: number) => {
    if (count === 0) return words.bedroom.studio;
    if (count >= BEDROOMS_OR_MORE) return words.bedroom.threePlus;
    return fill(count === 1 ? words.bedroom.one : words.bedroom.many, { count });
  };
  const more = criteria.quick.filter((code) => code !== 'moveInReady');
  return {
    type: types.length ? types.map((type) => words.propertyType[type]).join(', ') : words.typeAll,
    price: priceButtonText(criteria.minPrice, criteria.maxPrice, words.price),
    beds: beds.length ? beds.map(bedText).join(', ') : words.bedroomsAny,
    moveIn: criteria.moveIn ? words.moveIn[criteria.moveIn] : words.moveInAny,
    more: more.length ? more.map((code) => words.quick[code]).join(', ') : words.moreNone,
  };
}
