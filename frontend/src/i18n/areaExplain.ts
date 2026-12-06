// Words for the "What is this?" panels under the area report's number cards (components/area/Explain.tsx),
// and what each reference soil group (WRB) is good and bad for, for a garden or a field and for a house.

import type { Text } from '../data/variables';
import { useI18n } from './I18n';

type N = (n: number, digits?: number) => string;

export type SoilTraits = { plus: Text[]; minus: Text[]; where: Text };

const p = (uk: string, en: string): Text => ({ uk, en });

/** Albeluvisols were renamed Retisols in WRB 2014: one soil, two names. */
const retisols: SoilTraits = {
  plus: [p('Добре ростуть ліс, луки, картопля й жито', 'Forest, meadows, potatoes and rye do well')],
  minus: [p('Кислий і бідний на гумус — потрібні вапно й гній', 'Acid and low in humus: needs lime and manure'), p('Навесні на щільному підґрунті застоюється вода', 'In spring water stands on the dense subsoil')],
  where: p('Полісся й північ України, Білорусь, Прибалтика, центр і північ Росії', 'Polissia and northern Ukraine, Belarus, the Baltic states, central and northern Russia'),
};

/** Every group of the fertility table (data/areaVerdict.ts): one short line each. */
export const SOIL_TRAITS: Record<string, SoilTraits> = {
  Chernozems: {
    plus: [p('Один із найродючіших ґрунтів світу: товстий чорний шар гумусу', 'One of the most fertile soils on Earth: a thick black layer of humus'), p('Добре тримає воду й поживні речовини, легко обробляти', 'Holds water and nutrients well, easy to work')],
    minus: [
      p('Без рослин на схилах його змиває дощ і видуває вітер', 'Left bare on a slope, rain washes it and wind blows it away'),
      p('У степу часті посухи — урожай залежить від дощів', 'Droughts are common in the steppe: harvests depend on rain'),
      p('Лес під ним може просідати від води — перед будівництвом потрібні вишукування', 'The loess beneath can sink when soaked: survey before building'),
    ],
    where: p('Лісостеп і степ України, південь Росії, Казахстан, прерії Північної Америки', 'The forest-steppe and steppe of Ukraine, southern Russia, Kazakhstan, the North American prairies'),
  },
  Phaeozems: {
    plus: [p('Темний і родючий, як чорнозем, а дощів більше', 'Dark and fertile like chernozem, with more rain'), p('Добрий для полів, садів і городів', 'Good for fields, orchards and gardens')],
    minus: [p('Без рослин на схилах змивається й видувається', 'Left bare on a slope, it washes and blows away'), p('Бувають посушливі роки', 'Some years are dry')],
    where: p('Вологіші краї степів: лісостеп, Середній Захід США, пампа Аргентини й Уругваю', 'The wetter edges of the steppes: the forest-steppe, the US Midwest, the Pampas of Argentina and Uruguay'),
  },
  Kastanozems: {
    plus: [p('Родючий і добре тримає поживні речовини', 'Fertile, holds nutrients well'), p('Легкий в обробітку', 'Easy to work')],
    minus: [p('Мало дощів — потрібен полив', 'Little rain: needs irrigation'), p('Буває засолений глибше', 'Sometimes salty deeper down')],
    where: p('Сухі степи півдня України, Казахстан, Монголія', 'The dry steppes of southern Ukraine, Kazakhstan, Mongolia'),
  },
  Luvisols: {
    plus: [p('Багатий на поживні речовини — добрий для полів і садів', 'Rich in nutrients: good for fields and orchards'), p('Глинистий нижній шар тримає вологу', 'The clayey subsoil holds moisture')],
    minus: [p('Верхній шар запливає кіркою й ущільнюється важкою технікою', 'The top layer crusts and is packed hard by heavy machines'), p('На схилах змивається', 'Washes away on slopes')],
    where: p('Лісостеп України (сірі лісові ґрунти), Центральна й Західна Європа', 'Ukraine’s forest-steppe (grey forest soils), Central and Western Europe'),
  },
  Fluvisols: {
    plus: [p('Родючий річковий мул, який оновлюють повені', 'Fertile river silt, renewed by floods'), p('Вода близько: добре для овочів, лук і поливу', 'Water is close: good for vegetables, meadows and irrigation')],
    minus: [p('Повені: поля й хати може залити', 'Floods: fields and houses can go under water'), p('Високі ґрунтові води — підвали мокнуть', 'High groundwater: cellars get wet')],
    where: p('Долини й дельти річок: Дніпро, Дунай, Ніл, Ганг', 'River valleys and deltas: the Dnipro, the Danube, the Nile, the Ganges'),
  },
  Andosols: {
    plus: [p('Дуже родючий, пухкий, тримає багато води', 'Very fertile, loose, holds much water'), p('Легко обробляти', 'Easy to work')],
    minus: [p('Зв’язує фосфор — потрібні фосфорні добрива', 'Locks up phosphorus: phosphate fertiliser is needed'), p('Біля вулканів: виверження, на схилах — зсуви після злив', 'Near volcanoes: eruptions, and landslides on slopes after heavy rain')],
    where: p('Біля вулканів: Японія, Індонезія, Анди, Ісландія, Камчатка', 'Around volcanoes: Japan, Indonesia, the Andes, Iceland, Kamchatka'),
  },
  Vertisols: {
    plus: [p('Родючий, тримає багато води й поживних речовин', 'Fertile, holds much water and many nutrients')],
    minus: [p('Мокрий — липкий, сухий — твердий як камінь: важко обробляти', 'Sticky when wet, rock-hard when dry: hard to work'), p('Набухає й осідає — тріскаються стіни й фундаменти', 'Swells and shrinks: walls and foundations crack')],
    where: p('Рівнини з дощовим і сухим сезоном: Індія, Судан, Австралія, Техас', 'Plains with wet and dry seasons: India, Sudan, Australia, Texas'),
  },
  Cambisols: {
    plus: [p('Зазвичай непогана земля для полів, пасовищ і лісу', 'Usually decent land for fields, pasture and forest'), p('Добре пропускає воду й повітря', 'Lets water and air through well')],
    minus: [p('Кислі різновиди бідніші — потрібне вапнування', 'Acid kinds are poorer: they need lime'), p('У горах — тонкий і кам’янистий', 'In the mountains: thin and stony')],
    where: p('Пагорби й гори з молодими ґрунтами: Карпати, поширений по всій Європі', 'Hills and mountains with young soils: the Carpathians, common all over Europe'),
  },
  Retisols: retisols,
  Albeluvisols: retisols,
  Umbrisols: {
    plus: [p('Темний і багатий на гумус', 'Dark and rich in humus'), p('Добрий для пасовищ, сіна й лісу', 'Good for pasture, hay and forest')],
    minus: [p('Кислий — більшості культур потрібне вапнування', 'Acid: most crops need lime'), p('Здебільшого на прохолодних вологих схилах гір', 'Mostly on cool, wet mountain slopes')],
    where: p('Прохолодні вологі гори й узбережжя: Карпати, північний захід Європи, Анди', 'Cool, wet mountains and coasts: the Carpathians, north-western Europe, the Andes'),
  },
  Nitisols: {
    plus: [p('Глибокий червоний ґрунт — один із найкращих у тропіках', 'A deep red soil, one of the best in the tropics'), p('Добре ростуть кава, чай, какао', 'Coffee, tea and cocoa grow well')],
    minus: [p('Зв’язує фосфор — потрібні фосфорні добрива', 'Locks up phosphorus: phosphate fertiliser is needed')],
    where: p('Тропічні височини: Ефіопія, Кенія, Танзанія, Бразилія', 'Tropical highlands: Ethiopia, Kenya, Tanzania, Brazil'),
  },
  Planosols: {
    plus: [p('Підходить для рису, сіна й пасовищ', 'Fits rice, hay and pasture')],
    minus: [p('У вологий сезон вода стоїть на щільному глинистому шарі', 'In the wet season water stands on a dense clay layer'), p('Верхній шар бідний; у посуху твердне', 'The top layer is poor and sets hard in drought')],
    where: p('Рівнини з дощовим і сухим сезоном: Південна Америка, Африка, Бангладеш, Австралія', 'Flat land with wet and dry seasons: South America, Africa, Bangladesh, Australia'),
  },
  Stagnosols: {
    plus: [p('Добре ростуть трава, сіно й ліс', 'Grass, hay and forest do well')],
    minus: [p('Навесні перезволожений — пізня сівба, корінню бракує повітря', 'Waterlogged in spring: late sowing, roots short of air'), p('Підвали й фундаменти мокнуть — потрібен дренаж', 'Cellars and foundations get wet: drainage is needed')],
    where: p('Рівнини з глинистим підґрунтям: Центральна й Західна Європа, Прикарпаття, Закарпаття', 'Flat land on clayey subsoil: Central and Western Europe, Prykarpattia and Zakarpattia in Ukraine'),
  },
  Lixisols: {
    plus: [p('З добривами — непогана земля в сухих тропіках', 'With fertiliser, decent land in the dry tropics')],
    minus: [p('Мало гумусу й поживних речовин', 'Little humus and few nutrients'), p('Легко запливає кіркою й змивається', 'Crusts and washes away easily')],
    where: p('Савани з довгим сухим сезоном: Західна Африка, Бразилія, Індія', 'Savannas with a long dry season: West Africa, Brazil, India'),
  },
  Calcisols: {
    plus: [p('З поливом добре родить: пшениця, виноград, бавовна', 'With irrigation it yields well: wheat, grapes, cotton')],
    minus: [p('Сухо — без поливу росте мало що', 'Dry: little grows without irrigation'), p('Багато вапна: рослинам бракує заліза', 'Much lime: plants run short of iron'), p('Глибше буває твердий вапняний шар', 'A hard lime layer may lie deeper down')],
    where: p('Посушливі землі: Близький Схід, Північна Африка, Середня Азія, Іспанія', 'Dry lands: the Middle East, North Africa, Central Asia, Spain'),
  },
  Gleysols: {
    plus: [p('Добрий для лук, сіна й рису: вода близько', 'Good for meadows, hay and rice: water is close')],
    minus: [p('Перезволожений — більшості культур потрібне осушення', 'Waterlogged: most crops need drainage'), p('Підвали підтоплює, фундамент треба захищати від води', 'Cellars flood; foundations need waterproofing')],
    where: p('Низькі вологі місця: заплави, Полісся, дельти, тундра', 'Low wet places: floodplains, Polissia, deltas, the tundra'),
  },
  Histosols: {
    plus: [p('Осушений — родить овочі, картоплю, сіно', 'Drained, it grows vegetables, potatoes, hay'), p('Торфовища зберігають воду й вуглець', 'Peat bogs store water and carbon')],
    minus: [p('Мокрий і кислий; осушений — осідає й може горіти', 'Wet and acid; once drained it sinks and can burn'), p('Дуже погана основа для будинку', 'A very poor base for a house')],
    where: p('Болота: Полісся, Білорусь, Фінляндія, Сибір, Канада', 'Bogs: Polissia, Belarus, Finland, Siberia, Canada'),
  },
  Podzols: {
    plus: [p('Добре ростуть сосна й чорниця', 'Pines and blueberries do well'), p('Піщаний — швидко просихає', 'Sandy: dries quickly')],
    minus: [p('Кислий і бідний — потрібні вапно, гній і добрива', 'Acid and poor: needs lime, manure and fertiliser'), p('Погано тримає воду — улітку пересихає', 'Holds little water: dries out in summer')],
    where: p('Хвойні ліси на пісках: Полісся, Скандинавія, Сибір, Канада', 'Conifer forests on sand: Polissia, Scandinavia, Siberia, Canada'),
  },
  Arenosols: {
    plus: [p('Легко копати, швидко прогрівається', 'Easy to dig, warms up quickly'), p('Добре для баштанних, винограду й сосни', 'Good for melons, grapes and pines')],
    minus: [p('Не тримає ні води, ні добрив — частий полив і підживлення', 'Holds neither water nor fertiliser: frequent watering and feeding'), p('Без рослин його видуває вітер', 'Left bare, it blows away')],
    where: p('Піщані рівнини й пустелі: Сахара, Калахарі, Олешківські піски', 'Sandy plains and deserts: the Sahara, the Kalahari, the Oleshky Sands in Ukraine'),
  },
  Leptosols: {
    plus: [p('Скеля близько — тверда основа для будинку', 'Rock is close: a firm base for a house'), p('Підходить для пасовищ і лісу', 'Fits pasture and forest')],
    minus: [p('Тонкий і кам’янистий — орати майже неможливо', 'Thin and stony: it can hardly be ploughed'), p('Швидко пересихає; погріб доведеться довбати в камені', 'Dries out fast; a cellar has to be cut into rock')],
    where: p('Гори й скелясті пагорби: Карпати, Кримські гори, Альпи', 'Mountains and rocky hills: the Carpathians, the Crimean Mountains, the Alps'),
  },
  Regosols: {
    plus: [p('Пухкий, легко копати', 'Loose, easy to dig')],
    minus: [p('Молодий і бідний — мало гумусу', 'Young and poor: little humus'), p('Швидко пересихає, на схилах змивається', 'Dries out fast, washes away on slopes')],
    where: p('Розмиті схили, посушливі землі й свіжі наноси по всьому світу', 'Eroded slopes, dry lands and fresh deposits all over the world'),
  },
  Solonetz: {
    plus: [p('Росте солестійка трава — можна випасати', 'Salt-tolerant grass grows: fit for grazing')],
    minus: [p('Через натрій мокрий — липкий, сухий — твердий як камінь', 'Sodium makes it sticky when wet and rock-hard when dry'), p('Для полів потрібне гіпсування', 'Fields need gypsum')],
    where: p('Сухі степи: південь України, Поволжя, Казахстан, Угорщина', 'Dry steppes: southern Ukraine, the Volga region, Kazakhstan, Hungary'),
  },
  Solonchaks: {
    plus: [p('Ростуть солестійкі рослини — можна випасати', 'Salt-tolerant plants grow: fit for grazing')],
    minus: [p('Такий солоний, що більшість культур гине', 'So salty that most crops die'), p('Сіль руйнує бетон і цеглу фундаментів', 'Salt eats into concrete and brick foundations')],
    where: p('Пустелі й солоні узбережжя: Присивашшя, Прикаспій, Середня Азія', 'Deserts and salty coasts: around the Sivash and the Caspian, Central Asia'),
  },
  Gypsisols: {
    plus: [p('З обережним поливом може родити', 'With careful irrigation it can yield')],
    minus: [p('Дуже сухо, мало гумусу', 'Very dry, little humus'), p('Гіпс розчиняється водою — ґрунт і фундаменти просідають', 'Gypsum dissolves in water: the ground and foundations sink')],
    where: p('Пустелі: Близький Схід, Середня Азія, Північна Африка', 'Deserts: the Middle East, Central Asia, North Africa'),
  },
  Durisols: {
    plus: [p('Підходить для випасу', 'Fit for grazing')],
    minus: [p('Під землею тверда кремениста плита — корінь і лопата не пройдуть', 'A hard silica pan underground stops roots and spades'), p('Сухий клімат — потрібен полив', 'A dry climate: irrigation is needed')],
    where: p('Посушливі землі: Австралія, Південна Африка, Намібія, захід США', 'Dry lands: Australia, South Africa, Namibia, the western USA'),
  },
  Ferralsols: {
    plus: [p('Глибокий, пухкий, легко обробляти, мало змивається', 'Deep, loose, easy to work, resists erosion')],
    minus: [p('Дуже бідний на поживні речовини — потрібні вапно й добрива', 'Very poor in nutrients: needs lime and fertiliser'), p('Після вирубки лісу швидко виснажується', 'Wears out fast once the forest is cleared')],
    where: p('Старі рівнини вологих тропіків: Амазонія, басейн Конго', 'Old plains of the wet tropics: Amazonia, the Congo basin'),
  },
  Acrisols: {
    plus: [p('Ростуть чай, каучук, олійна пальма, ананаси', 'Tea, rubber, oil palm and pineapples grow')],
    minus: [p('Кислий і бідний — потрібні вапно й добрива', 'Acid and poor: needs lime and fertiliser'), p('Легко змивається на схилах', 'Washes away easily on slopes')],
    where: p('Вологі тропіки й субтропіки: Південно-Східна Азія, південь Китаю, південний схід США, Західна Африка', 'The wet tropics and subtropics: Southeast Asia, southern China, the south-eastern USA, West Africa'),
  },
  Alisols: {
    plus: [p('Ростуть стійкі до кислоти культури: чай, каучук', 'Acid-tolerant crops grow: tea, rubber')],
    minus: [p('Дуже кислий, з алюмінієм, що шкодить корінню', 'Very acid, with aluminium that harms roots'), p('Легко змивається', 'Washes away easily')],
    where: p('Вологі субтропіки й тропіки: південь Китаю, Південно-Східна Азія, Західна Африка', 'The wet subtropics and tropics: southern China, Southeast Asia, West Africa'),
  },
  Plinthosols: {
    plus: [p('Затверділий шар здавна ріжуть на будівельний камінь (латерит)', 'Its hardened layer has long been cut as building stone (laterite)'), p('Підходить для випасу й лісу', 'Fit for grazing and forest')],
    minus: [p('Бідний на поживні речовини; у дощі перезволожений', 'Poor in nutrients; waterlogged in the rains'), p('Висихаючи, твердне як цегла', 'Sets hard as brick when it dries')],
    where: p('Вологі тропіки з високою водою: Західна Африка, Амазонія, Індія, Південно-Східна Азія', 'The wet tropics with a high water table: West Africa, Amazonia, India, Southeast Asia'),
  },
  Cryosols: {
    plus: [p('Тундра: пасовища для оленів, ягоди', 'Tundra: grazing for reindeer, berries')],
    minus: [p('Глибше мерзлий цілий рік — звичайне землеробство неможливе', 'Frozen below all year round: no ordinary farming'), p('Мерзлота відтає — земля осідає; будинки ставлять на палі', 'Thawing ground sinks: houses stand on piles')],
    where: p('Арктика й високогір’я: Сибір, північ Канади, Аляска, Гренландія', 'The Arctic and high mountains: Siberia, northern Canada, Alaska, Greenland'),
  },
  Technosols: {
    plus: [p('Часто вже вирівняний і ущільнений — після перевірки годиться під доріжки, двір і легкі споруди', 'Often already levelled and compacted: once checked, fine for paving, yards and light buildings')],
    minus: [p('Може містити будівельне сміття, золу чи забруднення — перевірте перед городом', 'May hold rubble, ash or pollution: test it before growing food'), p('Насип може осідати — перевірте основу перед будівництвом', 'Fill can settle: check the ground before building')],
    where: p('Міста, промзони, шахти, звалища — тож дороги, вода й світло зазвичай поруч', 'Towns, industrial sites, mines, landfills — so roads, water and power are usually near'),
  },
};

const uk = {
  what: 'Що це?',
  close: 'Згорнути',
  dot: 'Кружечок на шкалі — ця ділянка.',
  height: {
    title: 'Висота над морем',
    text: 'Найнижча й найвища точки ділянки над рівнем моря. Від висоти залежить, чи дійде сюди вода з річки чи моря, і клімат: на кожні 100 м угору в середньому на 0,65 °C холодніше.',
  },
  rain: {
    title: 'Опади за рік',
    text: (mm: string) => `Дощ і сніг за рік: ${mm} мм. 1 мм опадів — це 1 літр води на квадратний метр, тож за рік тут випадає ${mm} л на кожен м².`,
    stops: [
      { at: 250, label: 'пустеля 250' },
      { at: 450, label: 'степ 450' },
      { at: 620, label: 'Київ ~620' },
      { at: 1500, label: 'вологий ліс 1500' },
    ],
  },
  temp: {
    title: 'Середня температура року',
    text: (t: string) => `Середнє всіх днів і ночей року за 2001–2025: ${t} °C (NASA POWER).`,
    vsKyiv: (here: string, kyiv: string, diff: number, nf: N) =>
      `З Києвом — за тими самими даними для обох місць (ERA5, 2021–2025): тут ≈ ${here} °C, у Києві ≈ ${kyiv} °C — ${Math.abs(diff) < 0.5 ? 'приблизно так само' : `тут на ${nf(Math.round(Math.abs(diff) * 2) / 2, 1)} °C ${diff > 0 ? 'тепліше' : 'холодніше'}`}.`,
    vsWait: 'Порівняння з Києвом ще завантажується…',
    vsNone: 'Порівняти з Києвом немає даних: щоденні дані ERA5 для ділянки не завантажились.',
    note: 'Число на картці з Києвом прямо не порівнюємо: інша модель та інші роки дали б хибну різницю.',
  },
  humus: {
    title: 'Органічний вуглець у ґрунті',
    text: (soc: string) =>
      `Органічний вуглець — основа гумусу, темної частини ґрунту, що живить рослини й тримає воду; гумусу в ґрунті приблизно в 1,7 раза більше, ніж вуглецю. Тут у кілограмі ґрунту з верхніх 30 см — ${soc} г вуглецю.`,
    stops: [
      { at: 5, label: 'бідний 5' },
      { at: 10, label: 'середній 10' },
      { at: 20, label: 'родючий 20' },
      { at: 30, label: 'чорнозем 30' },
    ],
  },
  soil: {
    title: 'Тип ґрунту',
    plus: 'Чим добрий',
    minus: 'Чим поганий',
    where: 'Де такий буває',
    photo: 'Фото',
    photoNote: 'На фото — розріз ґрунту: угорі поверхня, нижче — глибші шари.',
    model: 'Тип ґрунту в центрі ділянки за моделлю ISRIC SoilGrids: на самій ділянці може бути й інший — точно покаже розріз чи аналіз ґрунту.',
    unknown: (name: string) => `ISRIC називає тип ґрунту «${name}», але опису цього типу в нас немає.`,
  },
  fires: {
    title: 'Дні, коли супутник бачив вогонь',
    text: (n: string) => `Скільки днів на рік супутник бачить вогонь у цій рамці: ≈ ${n}. Це оцінка: за останні 2 роки перевірено знімки NASA FIRMS одного дня на тиждень і перераховано на рік.`,
    scale: 'Від 20 днів на рік — супутник бачив вогонь часто, 5–19 — іноді, менше 5 — рідко. Ці межі — орієнтир (правило грубого підрахунку), а не стандарт.',
    link: 'Кожна пожежа — у розділі «Пожежі»',
  },
  village: {
    title: 'Найближчий населений пункт',
    text: (name: string, km: string) => `${name} — найближчий населений пункт за картою OpenStreetMap: ${km} км по прямій від центру ділянки. Дорогою зазвичай довше.`,
    inside: (name: string, km: string) => `${name} — на самій ділянці: ${km} км по прямій від центру ділянки (за картою OpenStreetMap).`,
    link: 'Населені пункти позначено на знімку',
  },
  water: {
    title: 'Ділянка під водою',
    text: (pct: string) =>
      `${pct} ділянки супутники хоч раз бачили під водою з 1984 по 2021 рік. Сюди входить і постійна вода — річки, ставки, озера, — і місця, де вода бувала: повені, розливи, а ще озера й водосховища, рівень яких то росте, то спадає.`,
    share: (pct: string) => `${pct} ділянки`,
    always: 'Майже завжди — це 75% часу й більше; бувала — рідше.',
    link: 'Воду, що бувала (оцінка), можна ввімкнути на знімку',
  },
  green: {
    title: 'Зелень улітку (NDVI)',
    text: (v: string) => `NDVI — наскільки зелена земля на знімку супутника в розпал літа: 0 і нижче — голий ґрунт, пісок, камінь чи вода, ближче до 1 — густа зелень. Тут — ${v}.`,
    stops: [
      { at: 0.1, label: 'голо 0,1' },
      { at: 0.3, label: 'степ улітку 0,3' },
      { at: 0.5, label: 'поле 0,5' },
      { at: 0.8, label: 'ліс 0,8' },
    ],
  },
  sun: {
    title: 'Сонце',
    text: (sun: string) => `Скільки сонячної енергії в середньому за день падає на 1 м² землі: ${sun} кВт·год.`,
    panels: (n: string, m: string) => `1 кВт панелей під нахилом 35° на південь ≈ ${n} кВт·год на рік (оцінка, зведена до PVGIS) ≈ ${m}% того, що споживає звичайна квартира (~2000 кВт·год — наше грубе припущення, не з джерела).`,
  },
};

const en: typeof uk = {
  what: 'What is this?',
  close: 'Close',
  dot: 'The dot on the scale is this area.',
  height: {
    title: 'Height above the sea',
    text: 'The lowest and the highest point of the area above sea level. The height tells whether water from a river or the sea can reach it, and shapes the climate: every 100 m up is on average 0.65 °C colder.',
  },
  rain: {
    title: 'Rain a year',
    text: (mm) => `Rain and snow in a year: ${mm} mm. 1 mm of rain is 1 litre of water on a square metre, so ${mm} l fall on every m² here in a year.`,
    stops: [
      { at: 250, label: 'desert 250' },
      { at: 450, label: 'steppe 450' },
      { at: 620, label: 'Kyiv ~620' },
      { at: 1500, label: 'wet forest 1500' },
    ],
  },
  temp: {
    title: 'Mean yearly temperature',
    text: (t) => `The mean of all the days and nights of the year over 2001–2025: ${t} °C (NASA POWER).`,
    vsKyiv: (here, kyiv, diff, nf) =>
      `Against Kyiv, with the same data for both places (ERA5, 2021–2025): here ≈ ${here} °C, Kyiv ≈ ${kyiv} °C — ${Math.abs(diff) < 0.5 ? 'about the same' : `${nf(Math.round(Math.abs(diff) * 2) / 2, 1)} °C ${diff > 0 ? 'warmer' : 'colder'} here`}.`,
    vsWait: 'The comparison with Kyiv is still loading…',
    vsNone: 'No data to compare with Kyiv: the daily ERA5 data for the area did not load.',
    note: 'The card’s number is not compared with Kyiv directly: another model and other years would give a false difference.',
  },
  humus: {
    title: 'Organic carbon in the soil',
    text: (soc) =>
      `Organic carbon is the heart of humus, the dark part of the soil that feeds plants and holds water; a soil holds about 1.7 times more humus than carbon. Here a kilogram of the top 30 cm holds ${soc} g of carbon.`,
    stops: [
      { at: 5, label: 'poor 5' },
      { at: 10, label: 'average 10' },
      { at: 20, label: 'fertile 20' },
      { at: 30, label: 'chernozem 30' },
    ],
  },
  soil: {
    title: 'Soil type',
    plus: 'What it is good for',
    minus: 'What it is bad for',
    where: 'Where it is found',
    photo: 'Photo',
    photoNote: 'The photo is a cut through the soil: the surface at the top, deeper layers below.',
    model: 'The soil type at the middle of the area by the ISRIC SoilGrids model: the plot itself may have another — a soil pit or a test tells for sure.',
    unknown: (name) => `ISRIC names the soil type "${name}", but we have no description of it.`,
  },
  fires: {
    title: 'Days the satellite saw fire',
    text: (n) => `How many days a year the satellite sees fire in this frame: ≈ ${n}. An estimate: NASA FIRMS pictures of one day a week over the last 2 years, scaled to a year.`,
    scale: '20 days a year or more: the satellite often saw fire; 5–19: sometimes; under 5: rarely. These cut-offs are a rule of thumb, not a standard.',
    link: 'Each fire is in the "Fires" section',
  },
  village: {
    title: 'The nearest settlement',
    text: (name, km) => `${name} is the nearest settlement on the OpenStreetMap map: ${km} km in a straight line from the middle of the area. By road it is usually farther.`,
    inside: (name, km) => `${name} is in the area itself: ${km} km in a straight line from the middle of the area (by the OpenStreetMap map).`,
    link: 'Settlements are marked on the picture',
  },
  water: {
    title: 'The area under water',
    text: (pct) => `Satellites saw ${pct} of the area under water at least once from 1984 to 2021. This counts both lasting water — rivers, ponds, lakes — and the places where water came at times: floods, spills, and lakes and reservoirs that rise and fall.`,
    share: (pct) => `${pct} of the area`,
    always: 'Nearly always means 75% of the time or more; at times means less.',
    link: 'Water seen at times (estimate) can be shown on the picture',
  },
  green: {
    title: 'Summer greenness (NDVI)',
    text: (v) => `NDVI tells how green the land is in a satellite picture at the height of summer: 0 and below is bare ground, sand, rock or water, near 1 is dense greenery. Here it is ${v}.`,
    stops: [
      { at: 0.1, label: 'bare 0.1' },
      { at: 0.3, label: 'steppe in summer 0.3' },
      { at: 0.5, label: 'field 0.5' },
      { at: 0.8, label: 'forest 0.8' },
    ],
  },
  sun: {
    title: 'Sun',
    text: (sun) => `How much solar energy falls on 1 m² of ground on an average day: ${sun} kWh.`,
    panels: (n, m) => `1 kW of panels tilted 35° to the south ≈ ${n} kWh a year (an estimate, scaled to PVGIS) ≈ ${m}% of what an ordinary flat uses (~2000 kWh — our own rough assumption, not from a source).`,
  },
};

export function useExplainText(): typeof uk {
  return useI18n().lang === 'uk' ? uk : en;
}
