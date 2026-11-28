// Short figures that come from English infoboxes (a weapon's range, a disaster's dates and toll):
// in Ukrainian their months, units and few common words are said the Ukrainian way. Longer text is
// never translated like this: it comes translated or in Ukrainian from its source.

const MONTHS: [RegExp, string][] = [
  [/\bJanuary\b/g, 'січня'],
  [/\bFebruary\b/g, 'лютого'],
  [/\bMarch\b/g, 'березня'],
  [/\bApril\b/g, 'квітня'],
  [/\bMay\b/g, 'травня'],
  [/\bJune\b/g, 'червня'],
  [/\bJuly\b/g, 'липня'],
  [/\bAugust\b/g, 'серпня'],
  [/\bSeptember\b/g, 'вересня'],
  [/\bOctober\b/g, 'жовтня'],
  [/\bNovember\b/g, 'листопада'],
  [/\bDecember\b/g, 'грудня'],
];

const WORDS: [RegExp, string][] = [
  [/km\/h/g, 'км/год'],
  [/km\/s/g, 'км/с'],
  [/\bm\/s\b/g, 'м/с'],
  [/\bkm2\b|\bkm²/g, 'км²'],
  [/\bsq mi\b/g, 'кв. милі'],
  [/\bkm\b/g, 'км'],
  [/\bkg\b/g, 'кг'],
  [/(\d)kg\b/g, '$1 кг'],
  [/(\d)km\b/g, '$1 км'],
  [/\bm\b/g, 'м'],
  [/\bha\b|\bhectares\b/g, 'га'],
  [/\bacres\b/g, 'акрів'],
  [/\bbillion\b/gi, 'млрд'],
  [/\bmillion\b/gi, 'млн'],
  [/\bMach\b/gi, 'Мах'],
  [/\bAround\b|\babout\b|\bapprox(?:imately|\.)?/gi, 'близько'],
  [/\bat least\b/gi, 'щонайменше'],
  [/\bmore than\b|\bover\b/gi, 'понад'],
  [/\bup to\b/gi, 'до'],
  [/\bMaximum\b/gi, 'максимум'],
  [/\bcruise\b/gi, 'крейсерська'],
  [/\bpresent\b/gi, 'тепер'],
  [/\bestimated\b|\best\./gi, 'за оцінками'],
  [/\bdeaths\b|\bdead\b|\bkilled\b/gi, 'загиблих'],
  [/\binjured\b/gi, 'поранених'],
  [/\bmissing\b/gi, 'зниклих'],
  [/\bpeople\b/gi, 'людей'],
  [/\bincluding range of launching aircraft\b/gi, 'разом з польотом літака-носія'],
  [/\bdepending on altitude\b/gi, 'залежно від висоти'],
  [/\bfor Long Neptune\b/gi, 'для «Довгого Нептуна»'],
  [/\bStandard round\b/gi, 'звичайний снаряд'],
  [/\bBase bleed\b/gi, 'з донним газогенератором'],
  [/\bRAP\b/g, 'активно-реактивний'],
  [/(\d) to (\d)/g, '$1–$2'],
  [/(\d),(\d{3})/g, '$1 $2'],
];

export function ukFigure(v: string, lang: 'uk' | 'en'): string {
  if (lang !== 'uk') return v;
  // "January 7, 2025" -> "7 January 2025" first, then the month's name.
  let s = v.replace(/\b(January|February|March|April|May|June|July|August|September|October|November|December) (\d{1,2})(?:,)?/g, '$2 $1');
  for (const [rx, to] of [...MONTHS, ...WORDS]) s = s.replace(rx, to);
  return s;
}
