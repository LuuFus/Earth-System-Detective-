// An event (a news item, a strike, a fire) on the whole screen, to read it in comfort: wide text,
// big pictures, every part open. "Back to the map" (or Escape) returns to the globe or the map,
// which stays as it was underneath: the button is in a bar over the text, always in sight, and
// again at the end of the text.

import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useStudio } from '../../i18n/useStudio';
import { Icon } from './Icon';

export function EventFull({ kicker, title, onBack, children }: { kicker?: string; title: string; onBack: () => void; children: ReactNode }) {
  const t = useStudio().eventFull;
  const ref = useRef<HTMLDivElement>(null);
  const back = useRef(onBack);
  useEffect(() => {
    back.current = onBack;
  }, [onBack]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && back.current();
    window.addEventListener('keydown', key);
    // Every folded part is open here: this view is for reading all of it (tables of a chart's numbers,
    // marked data-folded, stay folded: the chart already shows them).
    ref.current?.querySelectorAll<HTMLDetailsElement>('details:not([data-folded])').forEach((d) => (d.open = true));
    ref.current?.querySelector<HTMLButtonElement>('.event-full__back')?.focus();
    // The page underneath does not scroll while this one is open.
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', key);
      document.body.style.overflow = overflow;
    };
  }, []);
  return createPortal(
    <div ref={ref} className="event-full" role="dialog" aria-modal="true" aria-label={title}>
      <div className="event-full__bar">
        <div className="event-full__bar-in">
          <button type="button" className="pill-btn event-full__back" onClick={onBack}>
            <Icon name="back" size={18} />
            {t.back}
          </button>
          <span className="event-full__bar-title" aria-hidden="true">
            {title}
          </span>
        </div>
      </div>
      <article className="event-full__page">
        {kicker && <p className="event-full__kicker">{kicker}</p>}
        <h1 className="event-full__title">{title}</h1>
        {children}
        <p className="event-full__end">
          <button type="button" className="pill-btn event-full__back event-full__back--end" onClick={onBack}>
            <Icon name="back" size={18} />
            {t.back}
          </button>
        </p>
      </article>
    </div>,
    document.body,
  );
}

/** The small button in a card's header that opens the event on the whole screen. */
export function FullButton({ onClick }: { onClick: () => void }) {
  const t = useStudio().eventFull;
  return (
    <button type="button" className="icon-btn icon-btn--bare" aria-label={t.open} title={t.open} onClick={onClick}>
      <Icon name="expand" size={18} />
    </button>
  );
}
