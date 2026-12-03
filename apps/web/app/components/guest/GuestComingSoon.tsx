import React from 'react';
import Link from 'next/link';
import { localePath, type GuestSoonPageKey } from '../../../lib/guest-site';
import { Nesty } from './Nesty';

export type GuestComingSoonCopy = { tag: string; title: string; body: string; backHome: string; seeAreas: string };

/**
 * A page of the menu that is not built yet (/commute, /articles; design "SoonPageWeb / SoonPagePhone", canvas page
 * "mascot", Mos 3 Dec 2026). The menu opens it instead of showing a "เร็ว ๆ นี้" pill. Static, no API call. The page
 * passes the copy in (components do not import the translations, see guest-i18n-bundle.test.cjs). Nesty floats in
 * place and stops under prefers-reduced-motion (guest.css).
 */
export function GuestComingSoon({
  locale,
  page,
  copy,
  showTag = true,
}: {
  locale: string;
  page: GuestSoonPageKey;
  copy: GuestComingSoonCopy;
  /** Off where the title already says it is coming (/commute: "เช็กเวลาเดินทาง เร็ว ๆ นี้", Mos 3 Dec 2026). */
  showTag?: boolean;
}) {
  return (
    <section className="nk-soonpage" aria-labelledby={`soon-${page}-title`} data-testid={`soonPage.${page}`}>
      <span className="nk-soonpage__halo" aria-hidden="true">
        <Nesty motion="float" eager />
      </span>
      {showTag ? <span className="nk-soonpage__tag">{copy.tag}</span> : null}
      <h1 id={`soon-${page}-title`} className="nk-soonpage__title">
        {copy.title}
      </h1>
      <p className="nk-soonpage__text">{copy.body}</p>
      <div className="nk-soonpage__actions">
        <Link href={localePath(locale, '/')} className="nk-btn nk-btn--primary" data-testid="soonPage.home">
          {copy.backHome}
        </Link>
        <Link href={localePath(locale, '/areas')} className="nk-btn nk-btn--outline" data-testid="soonPage.areas">
          {copy.seeAreas}
        </Link>
      </div>
    </section>
  );
}
