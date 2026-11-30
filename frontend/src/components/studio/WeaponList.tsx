// The weapons of an event: what each one is, its range, warhead and speed from its Wikipedia
// article, and a 3D model to turn around. The model (Sketchfab's own viewer) loads only when asked
// for: it is heavy, and it comes from another site.

import { useState } from 'react';
import { type Weapon, type Weapons } from '../../data/warEvents';
import { useI18n } from '../../i18n/I18n';
import { useStudio } from '../../i18n/useStudio';
import { Icon } from './Icon';
import { GLYPHS, weaponGlyph } from '../glyphs';
import { ukFigure } from '../../data/ukWords';

function WeaponItem({ w }: { w: Weapon }) {
  const { lang } = useI18n();
  const t = useStudio().weapon;
  const [open, setOpen] = useState(false);
  const text = w.text[lang] ?? w.text.en;
  const facts = ([['range', w.range], ['warhead', w.warhead], ['speed', w.speed]] as const).filter(([, v]) => v);
  return (
    <li className={`weapon weapon--${w.side}`}>
      <div className="weapon__head">
        <span className="weapon__icon" aria-hidden="true">
          <svg viewBox="0 0 20 20" width={20} height={20} focusable="false">
            <path d={GLYPHS[weaponGlyph(w.id)].d} fill="currentColor" fillRule={GLYPHS[weaponGlyph(w.id)].rule ?? 'nonzero'} />
          </svg>
        </span>
        <div>
          <p className="weapon__name">{w.name[lang]}</p>
          <p className="weapon__side">{t[w.side]}</p>
        </div>
      </div>
      {facts.length > 0 && (
        <dl className="weapon__facts">
          {facts.map(([k, v]) => (
            <div key={k}>
              <dt>{t[k]}</dt>
              <dd>{ukFigure(v as string, lang)}</dd>
            </div>
          ))}
        </dl>
      )}
      {text && <p className="weapon__text">{text}</p>}
      {w.parts && (
        <details className="weapon__parts">
          <summary>{t.parts(w.parts[lang].total)}</summary>
          {w.parts[lang].modules.length > 0 && (
            <>
              <p className="weapon__parts-h">{t.modules}</p>
              <ul className="weapon__chips">
                {w.parts[lang].modules.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            </>
          )}
          {w.parts[lang].countries.length > 0 && (
            <p className="weapon__text">
              <span className="weapon__parts-h">{t.countries}: </span>
              {w.parts[lang].countries.map(([c, n]) => `${c} — ${n}`).join(', ')}
            </p>
          )}
          {w.parts[lang].makers.length > 0 && (
            <p className="weapon__text">
              <span className="weapon__parts-h">{t.makers}: </span>
              {w.parts[lang].makers.join(', ')}
            </p>
          )}
          <p className="legend__src">
            <a href={w.parts.url[lang]} target="_blank" rel="noreferrer">
              {t.gur}
            </a>
          </p>
        </details>
      )}
      {w.model && (
        <>
          <button type="button" className="chip-btn weapon__3d" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            <Icon name="globe" size={15} />
            {open ? t.hide3d : t.show3d}
          </button>
          {open && (
            <div className="weapon__model">
              <iframe
                title={w.model.name}
                src={`https://sketchfab.com/models/${w.model.uid}/embed?autostart=1&preload=1&ui_theme=dark&ui_infos=0&ui_hint=2&dnt=1`}
                allow="autoplay; fullscreen; xr-spatial-tracking"
                allowFullScreen
                loading="lazy"
              />
              <p className="legend__src">
                <a href={w.model.url} target="_blank" rel="noreferrer">
                  {t.model(w.model.name, w.model.author, w.model.license)}
                </a>
              </p>
            </div>
          )}
        </>
      )}
      <p className="legend__src">
        {t.facts}:{' '}
        <a href={(lang === 'uk' && w.wiki.uk) || w.wiki.en} target="_blank" rel="noreferrer">
          Wikipedia
        </a>
      </p>
    </li>
  );
}

export function WeaponList({ ids, data }: { ids: string[]; data: Weapons }) {
  const list = ids.map((id) => data.weapons.find((w) => w.id === id)).filter((w): w is Weapon => !!w);
  if (!list.length) return null;
  return (
    <ul className="weapon-list">
      {list.map((w) => (
        <WeaponItem key={w.id} w={w} />
      ))}
    </ul>
  );
}
