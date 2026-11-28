// Every weapon of the strikes on one page, on the whole screen: Russia's and Ukraine's, each with its
// figures from Wikipedia, what it is made of (GUR) and its 3D model. Some (Banderol, Geran-4 and -5)
// are in no event yet, so this is where they can be read about.

import { useState } from 'react';
import { loadWeapons } from '../../data/warEvents';
import { useLoaded } from '../../hooks/useLoaded';
import { useStudio } from '../../i18n/useStudio';
import { EventFull } from './EventFull';
import { Icon } from './Icon';
import { WeaponList } from './WeaponList';

export function WeaponCatalogButton() {
  const t = useStudio().weapon;
  const [open, setOpen] = useState(false);
  const data = useLoaded(loadWeapons, open);
  return (
    <>
      <button type="button" className="chip-btn weapon-catalog__open" onClick={() => setOpen(true)}>
        <Icon name="missile" size={15} />
        {t.catalog}
      </button>
      {open && (
        <EventFull kicker={t.catalogKicker} title={t.catalog} onBack={() => setOpen(false)}>
          <p className="note">{t.catalogNote}</p>
          {!data && <p className="note">…</p>}
          {data &&
            (['ru', 'ua'] as const).map((side) => (
              <section key={side} className="weapon-catalog__side">
                <h2>{side === 'ru' ? t.catalogRu : t.catalogUa}</h2>
                <WeaponList ids={data.weapons.filter((w) => w.side === side).map((w) => w.id)} data={data} />
              </section>
            ))}
        </EventFull>
      )}
    </>
  );
}
