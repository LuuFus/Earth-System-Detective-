// A photo of a soil profile for each reference soil group (WRB) of the area report's soil panel, from
// Wikimedia Commons: Rockwurm's photos of soil monoliths (most credited on Commons to ISRIC World Soil
// Information) and two of ISRIC's own monolith uploads. Each file page was read on 2026-12-04 and its
// author and licence are copied as Commons states them. A group with no photo here shows its words only.

import type { Photo } from './photos';

/** One of Rockwurm's soil-profile photos (CC BY-SA 3.0 on every file page). */
const rockwurm = (file: string, uk: string, en: string): Photo => ({ file, author: 'Rockwurm', license: 'CC BY-SA 3.0', caption: { uk, en } });

export const soilPhotos: Partial<Record<string, Photo>> = {
  Chernozems: rockwurm('Chernozem.JPG', 'Профіль ґрунту: чорнозем', 'Soil profile: Chernozem'),
  Phaeozems: rockwurm('Lubic Greyic Phaeozem.JPG', 'Профіль ґрунту: феозем (Lubic Greyic Phaeozem)', 'Soil profile: Lubic Greyic Phaeozem'),
  Kastanozems: rockwurm('Calcic Kastanozem.JPG', 'Профіль ґрунту: каштановий (Calcic Kastanozem)', 'Soil profile: Calcic Kastanozem'),
  Luvisols: {
    file: 'ISRIC monolith GR-003.jpg',
    author: 'Koroxenides, N',
    license: 'CC BY-SA 3.0',
    caption: { uk: 'Моноліт ґрунту з колекції ISRIC: лювісоль, Греція', en: 'ISRIC soil monolith: Luvisol, Greece' },
  },
  Fluvisols: rockwurm('Calcaric Fluvisol.JPG', 'Профіль ґрунту: алювіальний (Calcaric Fluvisol), Перу', 'Soil profile: Calcaric Fluvisol, Peru'),
  Andosols: rockwurm('Andosol.JPG', 'Профіль ґрунту: вулканічний (Andosol)', 'Soil profile: Andosol'),
  Vertisols: rockwurm('Calcari-eutric Vertisol.JPG', 'Профіль ґрунту: вертисоль (Calcari-eutric Vertisol)', 'Soil profile: Calcari-eutric Vertisol'),
  Cambisols: rockwurm('Lithi-dystric Cambisol.JPG', 'Профіль ґрунту: камбісоль (Lithi-dystric Cambisol), Самоа', 'Soil profile: Lithi-dystric Cambisol, Samoa'),
  // Commons names this one "Albeluvisol/Retisol": WRB 2014 renamed the group.
  Retisols: rockwurm('Albeluvisol.JPG', 'Профіль ґрунту: дерново-підзолистий (Albeluvisol/Retisol)', 'Soil profile: Albeluvisol/Retisol'),
  Albeluvisols: rockwurm('Albeluvisol.JPG', 'Профіль ґрунту: дерново-підзолистий (Albeluvisol/Retisol)', 'Soil profile: Albeluvisol/Retisol'),
  Umbrisols: rockwurm('Umbrisol.JPG', 'Профіль ґрунту: умбрісоль', 'Soil profile: Umbrisol'),
  Nitisols: {
    file: 'ISRIC monolith ZM-010.jpg',
    author: 'Van Baren, JHV and PGF, Heilmann',
    license: 'CC BY-SA 3.0',
    caption: { uk: 'Моноліт ґрунту з колекції ISRIC: нітісоль, Замбія', en: 'ISRIC soil monolith: Nitisol, Zambia' },
  },
  Planosols: rockwurm('Stagni-eutric Planosol.JPG', 'Профіль ґрунту: планосоль (Stagni-eutric Planosol)', 'Soil profile: Stagni-eutric Planosol'),
  Stagnosols: rockwurm('Stagnosol.JPG', 'Профіль ґрунту: стагносоль', 'Soil profile: Stagnosol'),
  Lixisols: rockwurm('Ferric Lixisol.JPG', 'Профіль ґрунту: ліксисоль (Ferric Lixisol)', 'Soil profile: Ferric Lixisol'),
  Calcisols: rockwurm('Haplic Calcisol.JPG', 'Профіль ґрунту: кальцисоль (Haplic Calcisol)', 'Soil profile: Haplic Calcisol'),
  Gleysols: rockwurm('Gleysol.JPG', 'Профіль ґрунту: глейовий (Gleysol)', 'Soil profile: Gleysol'),
  Histosols: rockwurm('Histosol2.JPG', 'Профіль ґрунту: торф (Histosol)', 'Soil profile: Histosol (peat)'),
  Podzols: rockwurm('Podzol2.JPG', 'Профіль ґрунту: підзол', 'Soil profile: Podzol'),
  Arenosols: rockwurm('Arenosol.JPG', 'Профіль ґрунту: піщаний (Arenosol), Малі', 'Soil profile: a sandy Arenosol, Mali'),
  Leptosols: rockwurm('Leptosol.JPG', 'Профіль ґрунту: тонкий на камені (Leptosol)', 'Soil profile: Leptosol'),
  Regosols: rockwurm('Regosol.JPG', 'Профіль ґрунту: реґосоль', 'Soil profile: Regosol'),
  Solonetz: rockwurm('Haplic Solonetz.JPG', 'Профіль ґрунту: солонець (Haplic Solonetz)', 'Soil profile: Haplic Solonetz'),
  Solonchaks: rockwurm('Sodic Solonchak.JPG', 'Профіль ґрунту: солончак із сольовою кіркою зверху (Petrosalic Solonchak), пустеля Турфан, Китай', 'Soil profile: Petrosalic Solonchak with a salt crust on top, Turpan desert, China'),
  Gypsisols: rockwurm('Calcic Gypsisol.JPG', 'Профіль ґрунту: гіпсовий (Calcic Gypsisol)', 'Soil profile: Calcic Gypsisol'),
  Durisols: rockwurm('Durisol.JPG', 'Профіль ґрунту: дурисоль', 'Soil profile: Durisol'),
  Ferralsols: rockwurm('Ferralsol.JPG', 'Профіль ґрунту: фералітний (Ferralsol)', 'Soil profile: Ferralsol'),
  Acrisols: rockwurm('Haplic Acrisol.JPG', 'Профіль ґрунту: акрисоль (Haplic Acrisol)', 'Soil profile: Haplic Acrisol'),
  Alisols: rockwurm('Alumi-haplic Alisol.JPG', 'Профіль ґрунту: алісоль (Alumi-haplic Alisol)', 'Soil profile: Alumi-haplic Alisol'),
  Plinthosols: rockwurm('Plinthosol.JPG', 'Профіль ґрунту: плінтосоль, Нігерія', 'Soil profile: Plinthosol, Nigeria'),
  Cryosols: rockwurm('Turbic Cryosol.JPG', 'Профіль ґрунту: мерзлотний (Turbic Cryosol)', 'Soil profile: Turbic Cryosol'),
  Technosols: rockwurm('Technosol.JPG', 'Профіль ґрунту: техногенний (Technosol)', 'Soil profile: Technosol'),
};
