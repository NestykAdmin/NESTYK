import React from 'react';
import nestyThumbsUp from '@nestyk/ui/assets/nestyk/svg/nesty-thumbs-up.svg';

/** How the whole figure moves. The eye, the sparkles and the cheeks move inside the SVG itself. */
export type NestyMotion = 'pop' | 'float' | 'hop' | 'peek';

/**
 * The mascot Nesty (design ข, Mos 2 Dec 2026, project-docs/nestyk-mascot-nesty-plan-20261202.md): pop plays once
 * (a success), float, hop and peek (home page, rocking behind the search box) play 3 times and rest (D7, Mos 3 Dec 2026); all of it stops under
 * prefers-reduced-motion. Decoration only, so no alt
 * text: the text next to it must make sense alone. Its height comes from guest.css (--nk-nesty-h), width follows.
 */
export function Nesty({ motion, className, eager }: { motion: NestyMotion; className?: string; eager?: boolean }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={nestyThumbsUp.src}
      alt=""
      aria-hidden="true"
      width={811}
      height={1111}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      className={`nk-nesty nk-nesty--${motion}${className ? ` ${className}` : ''}`}
      data-testid="nesty"
    />
  );
}
