// The playback speed of a player: the button shows the speed now; pointing at it (or a click, on a
// touch screen) slides out the choices from a quarter of the speed to four times it.

import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../../i18n/I18n';

const SPEEDS = [0.25, 0.5, 1, 2, 4] as const;
export type Speed = (typeof SPEEDS)[number];

export function SpeedPicker({ value, onChange, label }: { value: Speed; onChange: (speed: Speed) => void; label: string }) {
  const { lang } = useI18n();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const text = (v: number) => `${new Intl.NumberFormat(lang === 'uk' ? 'uk-UA' : 'en-GB', { maximumFractionDigits: 2 }).format(v)}×`;

  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener('pointerdown', down);
    return () => window.removeEventListener('pointerdown', down);
  }, [open]);

  return (
    <div ref={ref} className="speed" data-open={open || undefined} onMouseLeave={() => setOpen(false)}>
      <button type="button" className="speed-btn" aria-label={`${label}: ${text(value)}`} aria-haspopup="true" aria-expanded={open} onClick={() => setOpen(!open)}>
        {text(value)}
      </button>
      <div className="speed__menu" role="group" aria-label={label}>
        {[...SPEEDS].reverse().map((s) => (
          <button
            key={s}
            type="button"
            className="speed__opt"
            aria-pressed={s === value}
            onClick={() => {
              onChange(s);
              setOpen(false);
            }}
          >
            {text(s)}
          </button>
        ))}
      </div>
    </div>
  );
}
