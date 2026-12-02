import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { getTranslations } from '@nestyk/i18n/src/translations';
import { fillTemplate } from '@nestyk/i18n/src/template';
import type { SupportedLocale } from '@nestyk/i18n';
import logoOnBlack from '@nestyk/ui/assets/nestyk/svg/logo-nestyk-onBlack.svg';
import {
  CalendarIcon,
  ChevronRightIcon,
  DocumentIcon,
  HeartIcon,
  MapIcon,
  SearchIcon,
  SignIcon,
  SlidersIcon,
} from '../../../components/guest/GuestIcons';
import { Nesty } from '../../../components/guest/Nesty';
import { findHref } from '../../../../lib/guest-home';
import { guestPageMetadata } from '../../../../lib/guest-seo';
import { GUEST_CONTACT, localePath, mailHref, telHref } from '../../../../lib/guest-site';
import '../../guest-about.css';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = getTranslations(locale as SupportedLocale).guest;
  return guestPageMetadata({ locale, path: '/about', title: `${t.nav.about} · NESTYK`, description: t.aboutPage.intro });
}

/** The CI logo on dark (white letters, yellow smile), 618 × 219. */
const LOGO_WIDTH = 340;
const LOGO_HEIGHT = Math.round((LOGO_WIDTH * 219) / 618);

/** "Find Your Happy Nest" with "Happy" in brand yellow, as in the design. */
function AccentTitle({ text }: { text: string }) {
  const [before, after] = text.split('Happy');
  if (after === undefined) return <>{text}</>;
  return (
    <>
      {before}
      <span className="nk-ab-hero__accent">Happy</span>
      {after}
    </>
  );
}

/** The yellow smile under the "y" of the CI logo. Drawn here so it scales with the card; colour from guest-about.css. */
function Smile() {
  return (
    <svg className="nk-ab-smile" viewBox="0 0 40 24" aria-hidden="true">
      <path d="M5 6c8 14 22 14 30 0" />
    </svg>
  );
}

/**
 * About page /about (design A "AboutAWeb / AboutAPhone", canvas page "about", Mos 2 Dec 2026,
 * project-docs/nestyk-guest-about-page-plan-20261202.md). Services lead: the 3 steps of renting, the search tools,
 * then what the name means. Listing services only: the Agent CRM is sold separately and is not on this page. The logo
 * follows the latest CI (no bird in the "n"). Static: no API call.
 */
export default async function AboutPage({ params }: Props) {
  const { locale } = await params;
  const t = getTranslations(locale as SupportedLocale).guest;
  const copy = t.aboutPage;
  // A search needs a place (Mos 27 Nov 2026): as on the home page, the buttons open /find.
  const searchHref = localePath(locale, findHref());

  const steps = [
    { Icon: SearchIcon, title: copy.findTitle, body: copy.findBody },
    { Icon: CalendarIcon, title: copy.viewingTitle, body: copy.viewingBody },
    { Icon: SignIcon, title: copy.signTitle, body: copy.signBody },
  ];
  const tools = [
    { Icon: SearchIcon, title: copy.toolSearchTitle, body: copy.toolSearchBody },
    { Icon: MapIcon, title: copy.toolMapTitle, body: copy.toolMapBody },
    { Icon: SlidersIcon, title: copy.toolFilterTitle, body: copy.toolFilterBody },
    { Icon: DocumentIcon, title: copy.toolDetailTitle, body: copy.toolDetailBody },
    { Icon: HeartIcon, title: copy.toolSaveTitle, body: copy.toolSaveBody },
  ];
  // The letters are the brand name itself: the same in every language, lowercase like the CI wordmark "nestyk" (Mos 2 Dec 2026).
  const letters = [
    { mark: 'nest', title: copy.nestTitle, body: copy.nestBody },
    { mark: 'y', title: copy.yourTitle, body: copy.yourBody },
    { mark: 'k', title: copy.keyTitle, body: copy.keyBody },
  ];

  return (
    <div className="nk-ab" data-testid="aboutPage">
      <section className="nk-ab-hero" data-testid="aboutPage.hero">
        <div className="nk-ab-hero__inner">
          <div className="nk-ab-hero__copy">
            <p className="nk-ab-hero__eyebrow">{copy.eyebrow}</p>
            <h1 className="nk-ab-hero__title">
              <AccentTitle text={copy.title} />
            </h1>
            <p className="nk-ab-hero__intro">{copy.intro}</p>
            <div className="nk-ab-hero__actions">
              <Link href={searchHref} className="nk-btn nk-btn--primary" data-testid="aboutPage.search">
                {copy.startSearch}
                <ChevronRightIcon size={18} />
              </Link>
              <a href="#services" className="nk-btn nk-ab-btn--ghost">
                {copy.seeServices}
              </a>
            </div>
          </div>
          <div className="nk-ab-hero__logo-box">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={logoOnBlack.src} alt={copy.logoAlt} width={LOGO_WIDTH} height={LOGO_HEIGHT} className="nk-ab-hero__logo" />
          </div>
        </div>
      </section>

      <section id="services" className="nk-section nk-section--surface nk-ab-sec" aria-labelledby="about-services-title" data-testid="aboutPage.services">
        <div className="nk-section__inner">
          <div className="nk-ab-head">
            <span className="nk-ab-bar" aria-hidden="true" />
            <h2 id="about-services-title" className="nk-section__title">
              {copy.servicesTitle}
            </h2>
            <p className="nk-section__subtitle">{copy.servicesTagline}</p>
          </div>
          <ol className="nk-ab-steps">
            {steps.map(({ Icon, title, body }, index) => (
              <li key={title} className="nk-ab-card">
                <div className="nk-ab-step__top">
                  <span className="nk-ab-icon">
                    <Icon />
                  </span>
                  <span className="nk-ab-step__label">{fillTemplate(copy.step, { count: index + 1 })}</span>
                </div>
                <h3 className="nk-ab-step__title">{title}</h3>
                <p className="nk-ab-text">{body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="nk-section nk-ab-tools" aria-labelledby="about-tools-title" data-testid="aboutPage.tools">
        <div className="nk-section__inner">
          <div className="nk-ab-head">
            <span className="nk-ab-bar" aria-hidden="true" />
            <h2 id="about-tools-title" className="nk-section__title">
              {copy.toolsTitle}
            </h2>
          </div>
          <ul className="nk-ab-tools__grid">
            {tools.map(({ Icon, title, body }) => (
              <li key={title} className="nk-ab-card nk-ab-tool">
                <span className="nk-ab-icon nk-ab-icon--brand">
                  <Icon size={20} />
                </span>
                <span className="nk-ab-tool__text">
                  <span className="nk-ab-tool__title">{title}</span>
                  <span className="nk-ab-text">{body}</span>
                </span>
              </li>
            ))}
            <li className="nk-ab-try">
              <span className="nk-ab-try__title">{copy.tryTitle}</span>
              <Link href={searchHref} className="nk-btn nk-btn--primary">
                {copy.startSearch}
              </Link>
            </li>
          </ul>
        </div>
      </section>

      <section className="nk-section nk-section--surface" aria-labelledby="about-name-title" data-testid="aboutPage.name">
        <div className="nk-section__inner">
          <div className="nk-ab-head">
            <span className="nk-ab-bar" aria-hidden="true" />
            <h2 id="about-name-title" className="nk-section__title">
              {copy.nameTitle}
            </h2>
          </div>
          <ul className="nk-ab-letters">
            {letters.map(({ mark, title, body }) => (
              <li key={mark} className="nk-ab-card">
                <span className="nk-ab-letter__mark">{mark}</span>
                <h3 className="nk-ab-letter__title">{title}</h3>
                <p className="nk-ab-text">{body}</p>
              </li>
            ))}
            <li className="nk-ab-card">
              <span className="nk-ab-letter__mark">
                <Smile />
              </span>
              <h3 className="nk-ab-letter__title">{copy.smileTitle}</h3>
              <p className="nk-ab-text">{copy.smileBody}</p>
            </li>
          </ul>
          {/* The mascot is the key of the "k" card (design ข, Mos 2 Dec 2026). */}
          <div className="nk-ab-nesty" data-testid="aboutPage.nesty">
            <div className="nk-ab-nesty__art">
              <Nesty motion="hop" />
            </div>
            <div className="nk-ab-nesty__text">
              <p className="nk-ab-nesty__eyebrow">{copy.nestyEyebrow}</p>
              <h3 className="nk-ab-nesty__title">{copy.nestyTitle}</h3>
              <p className="nk-ab-text">{copy.nestyBody}</p>
            </div>
          </div>
        </div>
      </section>

      <section className="nk-closing" data-testid="aboutPage.closing">
        <div className="nk-closing__inner">
          <div className="nk-ab-closing__copy">
            <h2 className="nk-closing__title">{t.home.ctaTitle}</h2>
            <p className="nk-ab-closing__contact">
              <a href={telHref(GUEST_CONTACT.phone)}>{GUEST_CONTACT.phone}</a>
              {' · '}
              <a href={mailHref(GUEST_CONTACT.email)}>{GUEST_CONTACT.email}</a>
            </p>
          </div>
          <Link href={searchHref} className="nk-btn nk-btn--primary">
            {t.home.ctaButton}
          </Link>
        </div>
      </section>
    </div>
  );
}
