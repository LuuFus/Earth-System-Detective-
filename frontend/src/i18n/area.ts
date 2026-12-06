// Words for the area report (pages/Area.tsx): its parts, the answers and every fact behind them.

import type { CropId, Level, Risk, Why } from '../data/areaVerdict';
import type { Compass } from '../data/areaPlaces';
import type { SeasonId } from '../data/seasons';
import type { LandClass } from '../data/fireCause';
import { useI18n } from './I18n';

type N = (n: number, digits?: number) => string;

const ukDirs: Record<Compass, string> = { n: 'пн', ne: 'пн.-сх.', e: 'сх.', se: 'пд.-сх.', s: 'пд', sw: 'пд.-зх.', w: 'зх.', nw: 'пн.-зх.' };
const enDirs: Record<Compass, string> = { n: 'N', ne: 'NE', e: 'E', se: 'SE', s: 'S', sw: 'SW', w: 'W', nw: 'NW' };

const ukKinds: Record<string, string> = { city: 'місто', town: 'місто', village: 'село', hamlet: 'хутір' };
const ukKind = (k: unknown) => ukKinds[String(k)] ?? 'населений пункт';
const enKinds: Record<string, string> = { city: 'the city', town: 'the town', village: 'the village', hamlet: 'the hamlet' };
const enKind = (k: unknown) => enKinds[String(k)] ?? 'the settlement';

const ukWhy = (w: Why, nf: N): string => {
  const v = w.v ?? {};
  const n = (k: string, d = 0) => nf(Number(v[k]), d);
  switch (w.k) {
    case 'wrb':
      return `Тип ґрунту за ISRIC — ${wrbName(String(v.name), 'uk')}: ${wrbNote(String(v.name), 'uk')}`;
    case 'humusHigh':
      return `Багато гумусу: ${n('soc')} г органічного вуглецю на кг у верхніх 30 см — темний, поживний ґрунт.`;
    case 'humusMid':
      return `Гумусу помірно: ${n('soc')} г вуглецю на кг. Урожаї будуть, але добрива знадобляться.`;
    case 'humusLow':
      return `Гумусу мало: ${n('soc')} г вуглецю на кг — бідний ґрунт, потрібні органічні добрива.`;
    case 'peat':
      return `Дуже багато органіки (${n('soc')} г/кг): це торф — він мокрий і кислий, для більшості культур його треба осушувати.`;
    case 'phGood':
      return `Кислотність pH ${n('ph', 1)} — якраз така, яку люблять більшість культур (6–7,5).`;
    case 'phSlightAcid':
      return `pH ${n('ph', 1)}: ґрунт трохи кислий; для пшениці й буряка варто вапнувати, картоплі й житу добре й так.`;
    case 'phSlightAlkaline':
      return `pH ${n('ph', 1)}: ґрунт трохи лужний — більшості культур це не заважає.`;
    case 'phAcid':
      return `pH ${n('ph', 1)}: кислий ґрунт — без вапнування більшість культур родитиме погано.`;
    case 'phAlkaline':
      return `pH ${n('ph', 1)}: сильно лужний ґрунт, можливе засолення — росте мало що.`;
    case 'cecHigh':
      return `Ґрунт добре тримає поживні речовини (ємність обміну ${n('cec')} смоль/кг): добрива не вимиваються.`;
    case 'cecMid':
      return `Поживні речовини тримає посередньо (${n('cec')} смоль/кг).`;
    case 'cecLow':
      return `Погано тримає поживні речовини (${n('cec')} смоль/кг): добрива швидко вимиваються дощем.`;
    case 'tex_loam':
      return `Суглинок (глини ${n('clay')}%, піску ${n('sand')}%) — найкращий склад: і воду тримає, і дихає.`;
    case 'tex_clayLoam':
      return `Глинистий суглинок (глини ${n('clay')}%): родючий, але важкий в обробітку й навесні довго мокрий.`;
    case 'tex_sandyLoam':
      return `Супісок (піску ${n('sand')}%): легкий, швидко прогрівається, але швидше пересихає.`;
    case 'tex_sand':
      return `Пісок (${n('sand')}%): вода й добрива в ньому не затримуються.`;
    case 'tex_clay':
      return `Важка глина (${n('clay')}%): після дощів стоїть вода, у посуху тріскається.`;
    case 'nHigh':
      return `Азоту достатньо (${n('n', 1)} г/кг).`;
    case 'mostlyWater':
      return `${n('pct')}% ділянки — постійна вода (річка, озеро, водосховище); решта оцінена за висотою над нею.`;
    case 'belowSea':
      return `Частина ділянки лежить нижче рівня моря (до ${n('min')} м): її тримають сухою дамби й насоси — якщо вони не впораються, вона затопиться.`;
    case 'floodsOften':
      return `${n('pct')}% ділянки з 1984 до 2021 року бувало під водою частину часу — схоже на заплаву, яку може затоплювати. Сюди входять і озера та водосховища, рівень яких то росте, то спадає (оцінка за супутниками).`;
    case 'floodsSometimes':
      return `${n('pct')}% ділянки інколи бувало під водою (1984–2021): можливо, у великі повені вода сюди доходить (це можуть бути й озера чи водосховища, що змінюють рівень).`;
    case 'neverWater':
      return 'За 1984–2021 роки супутники жодного разу не бачили тут води.';
    case 'someWater':
      return `${n('pct', 1)}% ділянки — постійна вода (річка, ставок, озеро).`;
    case 'floodsRare':
      return `Лише ${n('pct', 1)}% ділянки зрідка бувало під водою (1984–2021) — вузькі смуги вздовж води.`;
    case 'riverThrough':
      return `${v.name !== '—' ? `Річка ${v.name}` : 'Річка'} тече через ділянку.`;
    case 'riverAt':
      return `Найближча річка${v.name !== '—' ? ` (${v.name})` : ''} — за ${n('km', 1)} км від ділянки.`;
    case 'lowBand':
      return `${n('pct')}% ділянки лежить менш ніж на 3 м вище за річку${v.name !== '—' ? ` ${v.name}` : ''} — ці місця, імовірно, затоплює у великі повені (оцінка за висотами сітки).`;
    case 'lowPart':
      return `${n('pct')}% ділянки (біля річки${v.name !== '—' ? ` ${v.name}` : ''}) лежить менш ніж на 3 м вище за воду — ці частини може затоплювати; вища частина в безпеці.`;
    case 'midBand':
      return `Ще ${n('pct')}% — на 3–8 м вище за річку: туди вода доходить лише в рідкісні дуже великі повені.`;
    case 'highAbove':
      return `У цій вибірці (точки сітки через ${n('km', 1)} км) жодна точка не лежить низько над річкою${v.name !== '—' ? ` ${v.name}` : ''}: найнижча на ${n('m')} м вище. Вузькі днища долин на такій сітці не видно, тож це не гарантія.`;
    case 'damAbove':
      return `За ${n('km')} км ${v.name !== '—' ? `водосховище чи гребля «${v.name}»` : 'велике водосховище чи гребля'}: вода там стоїть на ${n('dh')} м вище за річку біля ділянки, а частина ділянки лежить низько. Якщо греблю прорве і вона вище за течією, вода може дійти сюди (груба оцінка за висотами, не модель повені).`;
    case 'damNear':
      return `За ${n('km')} км ${v.name !== '—' ? `«${v.name}»` : 'є велике водосховище чи гребля'}, але ділянка лежить високо — прорив, найімовірніше, її не затопить.`;
    case 'fireStatic':
      return `Тепло видно майже щотижня в одній і тій самій точці (${n('days')} з ${n('sampled')} перевірених днів) — схоже на факел чи завод, а не на пожежі.`;
    case 'fireWeekly':
      return `Вогонь видно майже щотижня (${n('days')} з ${n('sampled')} перевірених днів). Це можуть бути факели чи заводи, або багато пожеж; місце не перевірено, тому рамку не віднесено до «рідко».`;
    case 'noFires':
      return `За два роки (${n('sampled')} перевірених днів, раз на тиждень) супутник не бачив тут жодної пожежі.`;
    case 'fireDays':
      return `Пожежі були в ${n('days')} з ${n('sampled')} перевірених днів — приблизно ${n('perYear')} днів з вогнем на рік.`;
    case 'fuel':
      return `${n('pct')}% ділянки — ліс, степ чи чагарник: тут є чому горіти.`;
    case 'dryHot':
      return `Сухо (${n('rain')} мм дощу на рік) і спекотно (до ${n('hot')} °C) — вогонь легко поширюється.`;
    case 'slope_flat':
      return `Рівна місцевість: типовий схил ${n('median', 1)}% (усереднено між точками сітки через ${n('km', 1)} км), висоти ${n('min')}–${n('maxH')} м із ${n('points')} точок.`;
    case 'slope_gentle':
      return `Пологі схили (типово ${n('median', 1)}%, усереднено між точками сітки через ${n('km', 1)} км), висоти ${n('min')}–${n('maxH')} м із ${n('points')} точок.`;
    case 'slope_moderate':
      return `Горбиста місцевість: схили типово ${n('median', 1)}%, до ${n('max')}% (усереднено між точками сітки через ${n('km', 1)} км), висоти ${n('min')}–${n('maxH')} м із ${n('points')} точок, перепад ${n('range')} м: будувати й орати складніше.`;
    case 'slope_steep':
      return `Круті або гірські схили (типово ${n('median', 1)}%, до ${n('max')}%, усереднено між точками сітки через ${n('km', 1)} км), висоти ${n('min')}–${n('maxH')} м із ${n('points')} точок, перепад ${n('range')} м: можливі зсуви, техніка не пройде.`;
    case 'occupiedNow':
      return Number(v.share) >= 95 ? 'Окупована територія (DeepState).' : `Частина ділянки (близько ${n('share')}%) — окупована територія (DeepState).`;
    case 'frontNear':
      return `Від середини ділянки до лінії фронту ${n('km')} км — тут небезпечно.`;
    case 'mines':
      return 'Ділянка була під окупацією — тут можуть бути міни й нерозірвані снаряди. Будувати лише після перевірки саперами (ДСНС).';
    case 'minesField':
      return 'Земля була під окупацією: перед обробітком її мають перевірити сапери — на полях можуть бути міни.';
    case 'borderNear':
      return `Від середини ділянки до кордону з Росією ${n('km')} км — прикордоння обстрілюють.`;
    case 'protected':
      return `Охоронна територія «${v.name}»: будувати тут заборонено або дуже обмежено.`;
    case 'protectedPart':
      return `Межі охоронної території «${v.name}» зачіпають ділянку: перевірте в кадастрі, чи ваша земля не в них — там будувати заборонено.`;
    case 'protectedFarm':
      return 'Частина ділянки — охоронна територія: господарювати там обмежено.';
    case 'floodHigh':
      return 'Високий ризик затоплення (див. «Вода»).';
    case 'floodHighPart':
      return 'Частину ділянки часто затоплює (див. «Вода»): будувати лише на вищих місцях, не в заплаві.';
    case 'floodMedium':
      return 'Можливе затоплення у великі повені (див. «Вода»).';
    case 'floodLow':
      return 'Ознак затоплення в даних не знайдено (оцінка за супутниками й висотами, не офіційна карта).';
    case 'steep':
      return 'Круті схили: фундамент дорожчий, можливі зсуви.';
    case 'flatGround':
      return 'Рівна земля — будувати просто.';
    case 'wildfire':
      return `Часті пожежі в лісі чи степу поруч (~${n('perYear')} днів на рік).`;
    case 'villageNear':
      return `Поруч ${ukKind(v.kind)} ${v.name} — ${n('km', 1)} км по прямій на ${ukDirs[v.dir as Compass]} від центру ділянки: у місті зазвичай є магазини, школа, світло.`;
    case 'settlementNear':
      return `Поруч ${ukKind(v.kind)} ${v.name} — ${n('km', 1)} км по прямій на ${ukDirs[v.dir as Compass]} від центру ділянки.`;
    case 'villageAt':
      return `Найближчий населений пункт — ${ukKind(v.kind)} ${v.name}, ${n('km')} км по прямій на ${ukDirs[v.dir as Compass]} від центру ділянки.`;
    case 'remote':
      return `Далеко від людей: найближчий населений пункт ${v.name} за ${n('km')} км по прямій на ${ukDirs[v.dir as Compass]} від центру ділянки — світло, воду й дорогу доведеться тягнути самому.`;
    case 'noRoad':
      return 'Немає великої дороги ближче 5 км від центру ділянки.';
    case 'road':
      return Number(v.crosses) ? `Через ділянку проходить дорога; від центру — ${n('km', 1)} км.` : `Дорога за ${n('km', 1)} км від центру ділянки.`;
    case 'power':
      return Number(v.crosses) ? `Через ділянку проходить лінія електропередачі; від центру — ${n('km', 1)} км.` : `Лінія електропередачі за ${n('km', 1)} км від центру ділянки.`;
    case 'permafrost':
      return `Середня температура року ${n('t')} °C — мерзлота, будинок потребує особливого фундаменту.`;
    case 'harshWinter':
      return `Щозими ночі до ${n('t')} °C: потрібні товсті стіни й постійне опалення.`;
    case 'extremeHeat':
      return `Щоліта спека до ${n('t')} °C: без кондиціонера жити важко.`;
    case 'noWater':
      return `Майже немає дощу (${n('rain')} мм на рік): воду доведеться завозити чи бурити глибоку свердловину.`;
    case 'onWater':
      return 'Більша частина ділянки — вода.';
    case 'protectedUnknown':
      return 'Не вдалося перевірити заказники й нацпарки (сервери OpenStreetMap зараз не відповідають) — уточніть у кадастрі.';
    case 'riversUnknown':
      return 'Річки й висоту над ними не перевірено (сервери OpenStreetMap зараз не відповідають) — оцінка лише за історією води.';
    case 'soilGood':
      return 'Родючий ґрунт (див. «Земля»).';
    case 'soilFair':
      return 'Ґрунт посередній — потрібні добрива.';
    case 'soilPoor':
      return 'Бідний ґрунт — урожаї будуть малі без великих вкладень.';
    case 'rainDesert':
      return `Пустеля: ${n('rain')} мм дощу на рік — без зрошення нічого не виросте.`;
    case 'rainDry':
      return `Посушливо: ${n('rain')} мм на рік — потрібне зрошення або посухостійкі культури.`;
    case 'rainOk':
      return `Опадів достатньо: ${n('rain')} мм на рік.`;
    case 'rainOkDroughty':
      return `Опадів у середньому достатньо (${n('rain')} мм на рік), але літо спекотне (до ${n('hot')} °C): посухи часті.`;
    case 'shortSeason':
      return `Лише ${n('months')} теплі місяці на рік — більшість культур не встигне визріти.`;
    case 'coolSeason':
      return `Короткий теплий сезон (${n('months')} міс.) — підійдуть лише холодостійкі культури.`;
    case 'season':
      return `${n('months')} місяців на рік достатньо тепло для рослин.`;
    case 'steepFarm':
      return 'Схили круті для техніки — краще сади, виноградники чи пасовища.';
    case 'floodFarm':
      return 'Заплава: поля можуть затоплювати навесні.';
    case 'floodFarmPart':
      return 'Частину ділянки біля річки може затоплювати — там краще луки й сіно.';
    case 'alreadyFields':
      return `${n('pct')}% ділянки вже займають поля — тут уже успішно вирощують.`;
    case 'sun':
      return `Сонця ${n('sun', 1)} кВт·год на м² на день: 1 кВт панелей під нахилом 35° на південь дасть близько ${n('kwh')} кВт·год на рік (оцінка, зведена до даних PVGIS ЄС). Для порівняння: Німеччина — близько 1000, Іспанія — близько 1500 кВт·год на кВт на рік (PVGIS).`;
    default:
      return w.k;
  }
};

const enWhy = (w: Why, nf: N): string => {
  const v = w.v ?? {};
  const n = (k: string, d = 0) => nf(Number(v[k]), d);
  switch (w.k) {
    case 'wrb':
      return `Soil type by ISRIC: ${wrbName(String(v.name), 'en')}: ${wrbNote(String(v.name), 'en')}`;
    case 'humusHigh':
      return `Rich in humus: ${n('soc')} g of organic carbon per kg in the top 30 cm — a dark, nourishing soil.`;
    case 'humusMid':
      return `Some humus: ${n('soc')} g of carbon per kg. Crops will grow, but fertiliser will be needed.`;
    case 'humusLow':
      return `Little humus: ${n('soc')} g of carbon per kg — a poor soil that needs manure or compost.`;
    case 'peat':
      return `Very much organic matter (${n('soc')} g/kg): this is peat — wet and acid, most crops need it drained.`;
    case 'phGood':
      return `pH ${n('ph', 1)} — what most crops like (6–7.5).`;
    case 'phSlightAcid':
      return `pH ${n('ph', 1)}: slightly acid; wheat and beet want lime, potatoes and rye are fine.`;
    case 'phSlightAlkaline':
      return `pH ${n('ph', 1)}: slightly alkaline — most crops do not mind.`;
    case 'phAcid':
      return `pH ${n('ph', 1)}: an acid soil — most crops do poorly without lime.`;
    case 'phAlkaline':
      return `pH ${n('ph', 1)}: strongly alkaline, maybe salty — little grows.`;
    case 'cecHigh':
      return `The soil holds nutrients well (exchange capacity ${n('cec')} cmol/kg): fertiliser is not washed out.`;
    case 'cecMid':
      return `It holds nutrients moderately (${n('cec')} cmol/kg).`;
    case 'cecLow':
      return `It holds nutrients poorly (${n('cec')} cmol/kg): rain washes fertiliser out fast.`;
    case 'tex_loam':
      return `Loam (clay ${n('clay')}%, sand ${n('sand')}%) — the best mix: holds water and breathes.`;
    case 'tex_clayLoam':
      return `Clay loam (clay ${n('clay')}%): fertile, but heavy to work and wet long into spring.`;
    case 'tex_sandyLoam':
      return `Sandy loam (sand ${n('sand')}%): light and warm, but dries out sooner.`;
    case 'tex_sand':
      return `Sand (${n('sand')}%): water and fertiliser do not stay.`;
    case 'tex_clay':
      return `Heavy clay (${n('clay')}%): water stands after rain, it cracks in drought.`;
    case 'nHigh':
      return `Enough nitrogen (${n('n', 1)} g/kg).`;
    case 'mostlyWater':
      return `${n('pct')}% of the area is open water (a river, a lake, a reservoir); the rest is judged by its height over it.`;
    case 'belowSea':
      return `Part of the area lies below sea level (down to ${n('min')} m): dikes and pumps keep it dry — if they failed, it would flood.`;
    case 'floodsOften':
      return `${n('pct')}% of the area was under water part of the time from 1984 to 2021 — it looks like a floodplain that can flood. This class also holds lakes and reservoirs whose level rises and falls (an estimate from satellites).`;
    case 'floodsSometimes':
      return `${n('pct')}% of the area was sometimes under water (1984–2021): big floods may reach it (it can also be lakes or reservoirs that rise and fall).`;
    case 'neverWater':
      return 'In 1984–2021 satellites never saw water here.';
    case 'someWater':
      return `${n('pct', 1)}% of the area is open water (a river, a pond, a lake).`;
    case 'floodsRare':
      return `Only ${n('pct', 1)}% of the area was rarely under water (1984–2021) — narrow strips along the water.`;
    case 'riverThrough':
      return `${v.name !== '—' ? `The ${v.name} river` : 'A river'} flows through the area.`;
    case 'riverAt':
      return `The nearest river${v.name !== '—' ? ` (${v.name})` : ''} is ${n('km', 1)} km from the area.`;
    case 'lowBand':
      return `${n('pct')}% of the area lies less than 3 m above the river${v.name !== '—' ? ` ${v.name}` : ''} — big floods probably cover these places (an estimate from the grid's heights).`;
    case 'lowPart':
      return `${n('pct')}% of the area (by the river${v.name !== '—' ? ` ${v.name}` : ''}) lies less than 3 m above the water — those parts can flood; the higher part is safe.`;
    case 'midBand':
      return `Another ${n('pct')}% lies 3–8 m above the river: water reaches it only in rare very big floods.`;
    case 'highAbove':
      return `In this sample (points ${n('km', 1)} km apart) none lies low over the river${v.name !== '—' ? ` ${v.name}` : ''}: the lowest is ${n('m')} m above it. Narrow valley floors are not resolved on such a grid, so this is no guarantee.`;
    case 'damAbove':
      return `${n('km')} km away is ${v.name !== '—' ? `the "${v.name}" reservoir or dam` : 'a large reservoir or dam'}: its water stands ${n('dh')} m above the river by the area, and part of the area lies low. If the dam broke and it is upstream, the water could reach here (a rough estimate from heights, not a flood model).`;
    case 'damNear':
      return `${n('km')} km away is ${v.name !== '—' ? `"${v.name}"` : 'a large reservoir or dam'}, but the area lies high — a dam break would most likely not flood it.`;
    case 'fireStatic':
      return `Heat shows at the same point almost every week (${n('days')} of ${n('sampled')} checked days) — it looks like a flare or a plant, not wildfires.`;
    case 'fireWeekly':
      return `Fire was seen most weeks (${n('days')} of ${n('sampled')} checked days). It may be flares or plants, or many fires; the place was not checked, so the frame is not rated "rare".`;
    case 'noFires':
      return `In two years (${n('sampled')} days checked, one a week) the satellite saw no fire here.`;
    case 'fireDays':
      return `Fire on ${n('days')} of ${n('sampled')} checked days — about ${n('perYear')} days with fire a year.`;
    case 'fuel':
      return `${n('pct')}% of the area is forest, steppe or shrubs: there is plenty to burn.`;
    case 'dryHot':
      return `Dry (${n('rain')} mm of rain a year) and hot (up to ${n('hot')} °C) — fire spreads easily.`;
    case 'slope_flat':
      return `Flat ground: a typical slope of ${n('median', 1)}% (averaged between grid points ${n('km', 1)} km apart), heights ${n('min')}–${n('maxH')} m from ${n('points')} sample points.`;
    case 'slope_gentle':
      return `Gentle slopes (typically ${n('median', 1)}%, averaged between grid points ${n('km', 1)} km apart), heights ${n('min')}–${n('maxH')} m from ${n('points')} sample points.`;
    case 'slope_moderate':
      return `Hilly ground: slopes typically ${n('median', 1)}%, up to ${n('max')}% (averaged between grid points ${n('km', 1)} km apart), heights ${n('min')}–${n('maxH')} m from ${n('points')} sample points, a range of ${n('range')} m: harder to build on and plough.`;
    case 'slope_steep':
      return `Steep or mountainous ground (slopes typically ${n('median', 1)}%, up to ${n('max')}%, averaged between grid points ${n('km', 1)} km apart), heights ${n('min')}–${n('maxH')} m from ${n('points')} sample points, a range of ${n('range')} m: landslides are possible, machines cannot work.`;
    case 'occupiedNow':
      return Number(v.share) >= 95 ? 'Occupied territory (DeepState).' : `Part of the area (about ${n('share')}%) is occupied territory (DeepState).`;
    case 'frontNear':
      return `The front line is ${n('km')} km from the middle of the area — it is dangerous here.`;
    case 'mines':
      return 'The area was occupied — there may be mines and unexploded shells. Build only after deminers (the State Emergency Service) have checked it.';
    case 'minesField':
      return 'The land was occupied: deminers must check it before it is worked — fields may be mined.';
    case 'borderNear':
      return `The border with Russia is ${n('km')} km from the middle of the area — the border area is shelled.`;
    case 'protected':
      return `Protected area "${v.name}": building is banned or strictly limited.`;
    case 'protectedPart':
      return `The bounds of the protected area "${v.name}" touch the area: check in the land register that your plot is outside it — building inside is banned.`;
    case 'protectedFarm':
      return 'Part of the area is protected: farming there is limited.';
    case 'floodHigh':
      return 'A high risk of flooding (see "Water").';
    case 'floodHighPart':
      return 'Part of the area floods often (see "Water"): build only on the higher ground, not in the floodplain.';
    case 'floodMedium':
      return 'Big floods may reach it (see "Water").';
    case 'floodLow':
      return 'No sign of flooding in the data (an estimate from satellites and heights, not an official map).';
    case 'steep':
      return 'Steep slopes: foundations cost more, landslides are possible.';
    case 'flatGround':
      return 'Flat land — easy to build on.';
    case 'wildfire':
      return `Frequent forest or steppe fires around (~${n('perYear')} days a year).`;
    case 'villageNear':
      return `${enKind(v.kind)} ${v.name} is near — ${n('km', 1)} km in a straight line ${enDirs[v.dir as Compass]} from the middle of the area: a town usually has shops, a school, power.`.replace(/^./, (c) => c.toUpperCase());
    case 'settlementNear':
      return `${enKind(v.kind)} ${v.name} is near — ${n('km', 1)} km in a straight line ${enDirs[v.dir as Compass]} from the middle of the area.`.replace(/^./, (c) => c.toUpperCase());
    case 'villageAt':
      return `The nearest settlement is ${enKind(v.kind)} ${v.name}, ${n('km')} km in a straight line ${enDirs[v.dir as Compass]} from the middle of the area.`;
    case 'remote':
      return `Far from people: the nearest settlement, ${v.name}, is ${n('km')} km in a straight line ${enDirs[v.dir as Compass]} from the middle of the area — power, water and a road would have to be brought in.`;
    case 'noRoad':
      return 'No main road within 5 km of the middle of the area.';
    case 'road':
      return Number(v.crosses) ? `A road runs through the area; ${n('km', 1)} km from the middle.` : `A road ${n('km', 1)} km from the middle of the area.`;
    case 'power':
      return Number(v.crosses) ? `A power line runs through the area; ${n('km', 1)} km from the middle.` : `A power line ${n('km', 1)} km from the middle of the area.`;
    case 'permafrost':
      return `A yearly mean of ${n('t')} °C — frozen ground; a house needs a special foundation.`;
    case 'harshWinter':
      return `Every winter nights down to ${n('t')} °C: thick walls and constant heating.`;
    case 'extremeHeat':
      return `Every summer heat up to ${n('t')} °C: hard to live without air conditioning.`;
    case 'noWater':
      return `Almost no rain (${n('rain')} mm a year): water must be brought in or drawn from a deep well.`;
    case 'onWater':
      return 'Most of the area is water.';
    case 'protectedUnknown':
      return 'Protected areas could not be checked (the OpenStreetMap servers are not answering) — check the land register.';
    case 'riversUnknown':
      return 'Rivers and the height over them were not checked (the OpenStreetMap servers are not answering) — judged by the water history only.';
    case 'soilGood':
      return 'Fertile soil (see "Land").';
    case 'soilFair':
      return 'An average soil — fertiliser is needed.';
    case 'soilPoor':
      return 'A poor soil — small harvests without large investment.';
    case 'rainDesert':
      return `Desert: ${n('rain')} mm of rain a year — nothing grows without irrigation.`;
    case 'rainDry':
      return `Dry: ${n('rain')} mm a year — irrigation or drought-hardy crops are needed.`;
    case 'rainOk':
      return `Enough rain: ${n('rain')} mm a year.`;
    case 'rainOkDroughty':
      return `Enough rain on average (${n('rain')} mm a year), but the summers are hot (up to ${n('hot')} °C): droughts are common.`;
    case 'shortSeason':
      return `Only ${n('months')} warm months a year — most crops cannot ripen.`;
    case 'coolSeason':
      return `A short warm season (${n('months')} months) — only cold-hardy crops.`;
    case 'season':
      return `${n('months')} months a year are warm enough for plants.`;
    case 'steepFarm':
      return 'Slopes too steep for machines — better orchards, vineyards or pasture.';
    case 'floodFarm':
      return 'A floodplain: fields may flood in spring.';
    case 'floodFarmPart':
      return 'Part of the area by the river can flood — meadows and hay suit it better.';
    case 'alreadyFields':
      return `${n('pct')}% of the area is already fields — crops grow here.`;
    case 'sun':
      return `${n('sun', 1)} kWh of sun per m² a day: 1 kW of panels tilted 35° to the south gives about ${n('kwh')} kWh a year (an estimate, scaled to the EU's PVGIS). For comparison: Germany is about 1,000 and Spain about 1,500 kWh per kW a year (PVGIS).`;
    default:
      return w.k;
  }
};

/** Reference soil groups: their names and what they mean for a farmer. */
const WRB_WORDS: Record<string, { uk: string; en: string; noteUk: string; noteEn: string }> = {
  Chernozems: { uk: 'чорнозем', en: 'chernozem', noteUk: 'один із найродючіших ґрунтів світу, товстий чорний шар гумусу.', noteEn: 'one of the most fertile soils on Earth, with a thick black layer of humus.' },
  Phaeozems: { uk: 'феозем (лучно-чорноземний)', en: 'phaeozem', noteUk: 'темний родючий ґрунт, як чорнозем, але вологіший.', noteEn: 'a dark fertile soil like chernozem, but wetter.' },
  Kastanozems: { uk: 'каштановий ґрунт', en: 'kastanozem', noteUk: 'родючий ґрунт сухих степів; часто бракує води.', noteEn: 'a fertile soil of dry steppes; water is often short.' },
  Luvisols: { uk: 'лювісоль (сірий лісовий)', en: 'luvisol', noteUk: 'добрий для полів ґрунт із глинистим підґрунтям.', noteEn: 'a good field soil with a clayey subsoil.' },
  Fluvisols: { uk: 'алювіальний (річковий) ґрунт', en: 'fluvisol', noteUk: 'родючі річкові наноси, але такі місця затоплюють повені.', noteEn: 'fertile river deposits, but such places flood.' },
  Andosols: { uk: 'вулканічний ґрунт', en: 'andosol', noteUk: 'дуже родючий ґрунт на вулканічному попелі.', noteEn: 'a very fertile soil on volcanic ash.' },
  Vertisols: { uk: 'вертисоль (злитий)', en: 'vertisol', noteUk: 'родюча, але дуже важка глина, що тріскається в посуху.', noteEn: 'a fertile but very heavy clay that cracks in drought.' },
  Cambisols: { uk: 'камбісоль (буроземний)', en: 'cambisol', noteUk: 'молодий ґрунт середньої родючості.', noteEn: 'a young soil of average fertility.' },
  Retisols: { uk: 'дерново-підзолистий', en: 'retisol', noteUk: 'кислуватий ґрунт лісів, середньої родючості.', noteEn: 'a slightly acid forest soil of average fertility.' },
  Albeluvisols: { uk: 'дерново-підзолистий', en: 'albeluvisol', noteUk: 'кислуватий ґрунт лісів, середньої родючості.', noteEn: 'a slightly acid forest soil of average fertility.' },
  Umbrisols: { uk: 'умбрісоль', en: 'umbrisol', noteUk: 'темний, але кислий ґрунт; потребує вапнування.', noteEn: 'a dark but acid soil; needs lime.' },
  Nitisols: { uk: 'нітісоль', en: 'nitisol', noteUk: 'глибокий тропічний ґрунт, досить родючий.', noteEn: 'a deep tropical soil, fairly fertile.' },
  Planosols: { uk: 'планосоль', en: 'planosol', noteUk: 'ґрунт, у якому навесні застоюється вода.', noteEn: 'a soil where water stands in spring.' },
  Stagnosols: { uk: 'стагносоль (оглеєний)', en: 'stagnosol', noteUk: 'ґрунт, у якому застоюється вода.', noteEn: 'a soil where water stands.' },
  Lixisols: { uk: 'ліксисоль', en: 'lixisol', noteUk: 'тропічний ґрунт середньої родючості.', noteEn: 'a tropical soil of average fertility.' },
  Calcisols: { uk: 'кальцисоль', en: 'calcisol', noteUk: 'вапнистий ґрунт посушливих місць; родить із зрошенням.', noteEn: 'a limey soil of dry places; yields with irrigation.' },
  Gleysols: { uk: 'глейовий (болотний)', en: 'gleysol', noteUk: 'перезволожений ґрунт, вода стоїть близько.', noteEn: 'a waterlogged soil, the water table is high.' },
  Histosols: { uk: 'торф', en: 'peat (histosol)', noteUk: 'торфовий ґрунт боліт; без осушення не родить.', noteEn: 'a peat soil of bogs; does not yield without drainage.' },
  Podzols: { uk: 'підзол', en: 'podzol', noteUk: 'кислий, бідний ґрунт хвойних лісів.', noteEn: 'an acid, poor soil of conifer forests.' },
  Arenosols: { uk: 'піщаний ґрунт', en: 'arenosol', noteUk: 'пісок: не тримає ні воду, ні поживні речовини.', noteEn: 'sand: holds neither water nor nutrients.' },
  Leptosols: { uk: 'кам’янистий тонкий ґрунт', en: 'leptosol', noteUk: 'тонкий шар ґрунту на камені.', noteEn: 'a thin soil over rock.' },
  Regosols: { uk: 'реґосоль', en: 'regosol', noteUk: 'слаборозвинений ґрунт, бідний.', noteEn: 'a weakly developed, poor soil.' },
  Solonetz: { uk: 'солонець', en: 'solonetz', noteUk: 'засолений ґрунт, щільний і бідний.', noteEn: 'a salty, dense and poor soil.' },
  Solonchaks: { uk: 'солончак', en: 'solonchak', noteUk: 'дуже засолений ґрунт — росте мало що.', noteEn: 'a very salty soil — little grows.' },
  Gypsisols: { uk: 'гіпсовий ґрунт пустель', en: 'gypsisol', noteUk: 'ґрунт пустель із гіпсом.', noteEn: 'a desert soil with gypsum.' },
  Durisols: { uk: 'дурисоль', en: 'durisol', noteUk: 'ґрунт посушливих місць із твердим шаром.', noteEn: 'a dryland soil with a hard layer.' },
  Ferralsols: { uk: 'фералітний (червоний тропічний)', en: 'ferralsol', noteUk: 'старий вилужений ґрунт тропіків, бідний на поживні речовини.', noteEn: 'an old leached tropical soil, poor in nutrients.' },
  Acrisols: { uk: 'акрисоль', en: 'acrisol', noteUk: 'кислий вилужений ґрунт тропіків.', noteEn: 'an acid leached tropical soil.' },
  Alisols: { uk: 'алісоль', en: 'alisol', noteUk: 'кислий ґрунт, бідний на поживні речовини.', noteEn: 'an acid soil, poor in nutrients.' },
  Plinthosols: { uk: 'плінтосоль', en: 'plinthosol', noteUk: 'тропічний ґрунт, що твердне як цегла.', noteEn: 'a tropical soil that hardens like brick.' },
  Cryosols: { uk: 'мерзлотний ґрунт', en: 'cryosol', noteUk: 'ґрунт на вічній мерзлоті.', noteEn: 'a soil on permafrost.' },
  Technosols: { uk: 'техногенний ґрунт', en: 'technosol', noteUk: 'насипний ґрунт міст і промзон.', noteEn: 'made ground of towns and industry.' },
};

export const wrbName = (name: string, lang: 'uk' | 'en') => WRB_WORDS[name]?.[lang] ?? name;
const wrbNote = (name: string, lang: 'uk' | 'en') => (lang === 'uk' ? WRB_WORDS[name]?.noteUk : WRB_WORDS[name]?.noteEn) ?? '';

/** Words of the four-seasons block of the climate section (components/area/Seasons.tsx). Every number arrives unformatted and may be NaN: such a part gives null and is left out. */
type SeasonsText = {
  names: Record<SeasonId, string>;
  /** "Day ~14 °C, night ~5 °C"; either half alone when the other is unknown. */
  temp: (day: number, night: number, nf: N) => string | null;
  rain: (mm: number, days: number, nf: N) => string | null;
  snow: (days: number, nf: N) => string | null;
  dry: (days: number, nf: N) => string | null;
  /** The place near big water, named by its kind when the water has no name. */
  waterName: (kind: 'sea' | 'lake', name: string) => string;
  /** One part of a comparison: temperature in `when`, or rain; null when it cannot be told. */
  tempPart: (when: 'day' | 'night', diff: number, nf: N) => string | null;
  rainPart: (percent: number, nf: N) => string | null;
  /** The parts (already joined with commas) as one sentence; `km` is from the middle of the area, `height` the height note or null. */
  vsWater: (water: string, km: string, parts: string, height: string | null) => string;
  /** The far place is `diff` m higher (minus: lower) than the area: part of the difference comes from that. */
  heightPart: (diff: number, nf: N) => string;
  vsCity: (city: string, parts: string) => string;
  /** The wettest and driest month, as "Most rain in June (11 days), driest in August". */
  extremes: (wet: { month: number; days: number; mm: number } | null, dry: { month: number } | null, nf: N) => string | null;
  frost: (last: { month: number; day: number } | null, first: { month: number; day: number } | null, nf: N) => string | null;
  noFrost: string;
  /** The city to compare with when none is chosen. */
  kyiv: string;
  fallbackNote: string;
  /** The caution under the near-water and city comparisons, with the 10 km rule. */
  compareNote: string;
  chart: string;
  chartHint: string;
  legend: { rain: string; days: string; day: string; night: string };
  /** The chart's spoken description of one month. */
  chartMonth: (name: string, rain: string, days: string, day: string, night: string) => string;
  source: string;
};

const ukMonthsOf = ['січні', 'лютому', 'березні', 'квітні', 'травні', 'червні', 'липні', 'серпні', 'вересні', 'жовтні', 'листопаді', 'грудні'];
const ukMonthsOn = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];
const enMonthsFull = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const ukDays = (n: number) => {
  const k = Math.round(n);
  const last = k % 10;
  return k % 100 >= 11 && k % 100 <= 14 ? 'днів' : last === 1 ? 'день' : last >= 2 && last <= 4 ? 'дні' : 'днів';
};
const enDays = (n: number) => (Math.round(n) === 1 ? 'day' : 'days');

export const ukSeasons: SeasonsText = {
  names: { winter: 'Зима', spring: 'Весна', summer: 'Літо', autumn: 'Осінь' },
  temp: (day, night, nf) => {
    const parts = [Number.isFinite(day) ? `вдень ~${nf(day)} °C` : '', Number.isFinite(night) ? `вночі ~${nf(night)} °C` : ''].filter(Boolean);
    return parts.length ? parts.join(', ').replace(/^./, (c) => c.toUpperCase()) : null;
  },
  rain: (mm, days, nf) =>
    Number.isFinite(mm) ? `Опадів ${nf(mm)} мм${Number.isFinite(days) ? `, дощових днів ${nf(days)}` : ''}` : Number.isFinite(days) ? `Дощових днів ${nf(days)}` : null,
  snow: (days, nf) => (Number.isFinite(days) && days >= 1 ? `Сніг іде ~${nf(days)} ${ukDays(days)}` : null),
  dry: (days, nf) => (Number.isFinite(days) ? `Найдовше без дощу ~${nf(days)} ${ukDays(days)}` : null),
  waterName: (kind, name) => (kind === 'sea' ? 'море' : name || 'водойма'),
  tempPart: (when, diff, nf) => {
    if (!Number.isFinite(diff)) return null;
    const w = when === 'day' ? 'вдень' : 'вночі';
    if (Math.abs(diff) < 0.5) return `${w} так само`;
    return `${w} на ${nf(Math.round(Math.abs(diff) * 2) / 2, 1)}° ${diff > 0 ? 'тепліше' : 'холодніше'}`;
  },
  rainPart: (percent, nf) => {
    if (!Number.isFinite(percent)) return null;
    if (Math.abs(percent) < 10) return 'опадів так само';
    return `на ${nf(Math.round(Math.abs(percent) / 5) * 5)}% ${percent > 0 ? 'більше' : 'менше'} опадів`;
  },
  vsWater: (water, km, parts, height) => `Біля води (${water}) порівняно з місцем за ${km} км від середини ділянки, далі від води: ${parts}${height ? `; ${height}` : ''}`,
  heightPart: (diff, nf) => `та точка на ${nf(Math.abs(diff))} м ${diff > 0 ? 'вище' : 'нижче'} — частина різниці від висоти`,
  vsCity: (city, parts) => `Порівняно з містом ${city}: ${parts}`,
  extremes: (wet, dry, nf) => {
    const a = wet ? `Найбільше дощів — у ${ukMonthsOf[wet.month]} (${Number.isFinite(wet.days) ? `${nf(wet.days)} ${ukDays(wet.days)}` : `${nf(wet.mm)} мм`})` : '';
    const b = dry ? `${wet ? 'найсухіше' : 'Найсухіше'} — у ${ukMonthsOf[dry.month]}` : '';
    return a || b ? [a, b].filter(Boolean).join(', ') : null;
  },
  frost: (last, first, nf) => {
    const a = last ? `останній весняний заморозок ~${nf(last.day)} ${ukMonthsOn[last.month]}` : '';
    const b = first ? `перший осінній ~${nf(first.day)} ${ukMonthsOn[first.month]}` : '';
    const s = [a, b].filter(Boolean).join(', ');
    return s || null;
  },
  kyiv: 'Київ',
  noFrost: 'заморозків тут майже не буває',
  fallbackNote: 'Немає щоденних даних — показано лише опади за місячними середніми NASA POWER; середня температура року — у тексті вище. Денних максимумів і нічних мінімумів NASA POWER не дає, тож їх не показано; дощових днів і сухих періодів теж не видно',
  compareNote: 'Біля води — не далі ніж 10 км від моря чи великого озера (від 20 км²). Це по одній точці й за 5 років реаналізу: різниці менші за ~1 °C чи 15% опадів можуть бути випадковими.',
  chart: 'Опади, дощові дні та температура по місяцях',
  chartHint: 'Стовпчики — опади за місяць, число над ними — дощових днів.',
  legend: { rain: 'опади', days: 'дощових днів', day: 'вдень', night: 'вночі' },
  chartMonth: (name, rain, days, day, night) => `${name}: опадів ${rain} мм${days ? `, дощових днів ${days}` : ''}, вдень ${day} °C, вночі ${night} °C`,
  source: 'ERA5 (Open-Meteo), 2021–2025',
};

export const enSeasons: SeasonsText = {
  names: { winter: 'Winter', spring: 'Spring', summer: 'Summer', autumn: 'Autumn' },
  temp: (day, night, nf) => {
    const parts = [Number.isFinite(day) ? `day ~${nf(day)} °C` : '', Number.isFinite(night) ? `night ~${nf(night)} °C` : ''].filter(Boolean);
    return parts.length ? parts.join(', ').replace(/^./, (c) => c.toUpperCase()) : null;
  },
  rain: (mm, days, nf) =>
    Number.isFinite(mm) ? `${nf(mm)} mm of rain${Number.isFinite(days) ? `, ${nf(days)} rainy days` : ''}` : Number.isFinite(days) ? `${nf(days)} rainy days` : null,
  snow: (days, nf) => (Number.isFinite(days) && days >= 1 ? `Snow on ~${nf(days)} ${enDays(days)}` : null),
  dry: (days, nf) => (Number.isFinite(days) ? `Longest spell without rain ~${nf(days)} ${enDays(days)}` : null),
  waterName: (kind, name) => (kind === 'sea' ? 'the sea' : name || 'the reservoir'),
  tempPart: (when, diff, nf) => {
    if (!Number.isFinite(diff)) return null;
    if (Math.abs(diff) < 0.5) return `about the same by ${when}`;
    return `${nf(Math.round(Math.abs(diff) * 2) / 2, 1)}° ${diff > 0 ? 'warmer' : 'colder'} by ${when}`;
  },
  rainPart: (percent, nf) => {
    if (!Number.isFinite(percent)) return null;
    if (Math.abs(percent) < 10) return 'about the same rain';
    return `${nf(Math.round(Math.abs(percent) / 5) * 5)}% ${percent > 0 ? 'more' : 'less'} rain`;
  },
  vsWater: (water, km, parts, height) => `Near ${water}, compared with a place ${km} km from the middle of the area, away from the water: ${parts}${height ? `; ${height}` : ''}`,
  heightPart: (diff, nf) => `that point is ${nf(Math.abs(diff))} m ${diff > 0 ? 'higher' : 'lower'} — part of the difference comes from height`,
  vsCity: (city, parts) => `Compared with ${city}: ${parts}`,
  extremes: (wet, dry, nf) => {
    const a = wet ? `Most rain in ${enMonthsFull[wet.month]} (${Number.isFinite(wet.days) ? `${nf(wet.days)} ${enDays(wet.days)}` : `${nf(wet.mm)} mm`})` : '';
    const b = dry ? `${wet ? 'driest' : 'Driest'} in ${enMonthsFull[dry.month]}` : '';
    return a || b ? [a, b].filter(Boolean).join(', ') : null;
  },
  frost: (last, first, nf) => {
    const a = last ? `last spring frost ~${enMonthsFull[last.month]} ${nf(last.day)}` : '';
    const b = first ? `first autumn frost ~${enMonthsFull[first.month]} ${nf(first.day)}` : '';
    const s = [a, b].filter(Boolean).join(', ');
    return s || null;
  },
  kyiv: 'Kyiv',
  noFrost: 'it hardly ever freezes here',
  fallbackNote: 'No daily data — only the rain from NASA POWER monthly means is shown; the mean yearly temperature is in the text above. NASA POWER gives no usual daily highs and nightly lows, so they are not shown; rainy days and dry spells cannot be shown either',
  compareNote: 'Near water means within 10 km of the sea or of a big lake (20 km² and more). Each is one point over 5 years of reanalysis: differences under about 1 °C or 15% of rain may be chance.',
  chart: 'Rain, rainy days and temperature by month',
  chartHint: 'Bars show the rain of a month, the number above each is its rainy days.',
  legend: { rain: 'rain', days: 'rainy days', day: 'day', night: 'night' },
  chartMonth: (name, rain, days, day, night) => `${name}: ${rain} mm of rain${days ? `, ${days} rainy days` : ''}, day ${day} °C, night ${night} °C`,
  source: 'ERA5 (Open-Meteo), 2021–2025',
};

const uk = {
  select: {
    button: 'Виділити ділянку (S)',
    hint: 'Протягніть мишею рамку навколо ділянки, яку хочете дослідити. Esc — скасувати.',
    chosen: (size: string) => `Ділянка ${size}`,
    open: 'Дослідити ділянку',
    again: 'Інша ділянка',
    missed: 'Рамка не зачепила Землю — спробуйте ще раз.',
    live: (size: string) => `${size} км`,
    liveOver: (size: string, max: number) => `${size} км — більше ${max} км. Зменшіть рамку до ${max} × ${max} км або менше`,
    liveNone: 'Рамка ще не на Землі',
  },
  kicker: 'Дослідження ділянки',
  title: (place: string | null, km?: number) => (place ? (km !== undefined && km > 15 ? `Ділянка за ${Math.round(km)} км від: ${place}` : `Ділянка біля: ${place}`) : 'Виділена ділянка'),
  lead: (size: string, country: string | null) => `${size}${country ? `, ${country}` : ''}. Усі висновки зроблено з відкритих даних супутників і карт; біля кожного числа — джерело. Це орієнтир, а не експертиза: перед купівлею землі чи будівництвом перевірте на місці.`,
  size: (w: string, h: string, a: string) => `${w} × ${h} км (${a} км²)`,
  tooBig: (km: string, max: number) => `Ділянка завелика (${km} км): виділіть не більше ${max} км, інакше числа усереднять цілий регіон.`,
  noBox: 'Ділянку не вибрано. На 3D-глобусі натисніть «Виділити ділянку» або клавішу S і протягніть мишею рамку.',
  toGlobe: 'Виділити на глобусі',
  loading: 'Завантажую…',
  failed: 'Джерело зараз не відповідає',
  noData: 'Немає даних',
  nav: { answers: 'Висновки', map: 'Знімок', land: 'Земля й ґрунт', water: 'Вода', climate: 'Клімат', fire: 'Пожежі', people: 'Люди й дороги', war: 'Безпека', ask: 'Спитати' },
  tallyTitle: 'Ділянка в числах',
  tallyNote: 'Числа з різних джерел і різної детальності (від 30 м до 50 км): біля кожного — звідки воно.',
  stats: {
    height: 'висота над морем (найнижча–найвища з 81 точки сітки)',
    rain: 'опадів на рік',
    temp: 'середня температура року',
    humus: 'органічного вуглецю в ґрунті (0–30 см)',
    soilType: 'тип ґрунту',
    fires: 'днів на рік, коли супутник бачив вогонь у рамці (оцінка)',
    village: (name: string) => `до населеного пункту ${name} (від центру)`,
    water: (permanent: string, sometimes: string) => `ділянки бувало під водою (1984–2021): постійно ${permanent}, у певні періоди ${sometimes}`,
    green: 'зелень улітку (NDVI, 0–1)',
    density: 'людей на км² (2020)',
    sun: 'сонця на м² за день',
  },
  units: { m: 'м', mm: 'мм', km: 'км', perKm: 'осіб/км²', gkg: 'г/кг', days: 'дн.', kwh: 'кВт·год' },
  sources: {
    relief: 'Copernicus DEM 90 м (Open-Meteo)',
    climate: 'NASA POWER, 2001–2025',
    soil: 'ISRIC SoilGrids 2.0, 5 км',
    soilType: 'ISRIC SoilGrids (WRB)',
    fires: 'за останні 2 роки (NASA FIRMS, раз на тиждень)',
    osm: 'OpenStreetMap',
    routes: 'Маршрути — OSRM / Valhalla (дані OpenStreetMap)',
    water: 'JRC Global Surface Water, 30 м',
    green: 'NASA MODIS',
    density: 'NASA SEDAC GPW, 2020',
    land: 'NASA MODIS MCD12Q1, 500 м',
  },
  /** Land cover with the year of the map. */
  landAt: (year: string) => `NASA MODIS MCD12Q1, 500 м, ${year}`,
  /** Greenness with the date of the picture. */
  greenAt: (date: string) => `NASA MODIS, ${date}`,
  floodEstimate: 'Це оцінка за супутниковою історією води й висотами, а не офіційна карта повеней.',
  waterSource: 'Джерела: історія води — JRC Global Surface Water (1984–2021, 30 м); річки, дамби й водосховища — OpenStreetMap; висоти — Copernicus DEM 90 м (Open-Meteo).',
  terrainSource: (km: string) => `Джерело: Copernicus DEM 90 м (Open-Meteo), сітка 9 × 9 точок через ${km} км: схили усереднено між точками, а найнижча й найвища висоти — лише з цих точок.`,
  climateSource: 'Джерела: клімат — NASA POWER (2001–2025) у точці посередині ділянки; пори року — ERA5 (Open-Meteo), 2021–2025.',
  /** The height correction of the temperatures: `dt` is the shift in °C (with its sign), `here` and `cell` the heights in m. */
  heightFix: (dt: string, here: string, cell: string) =>
    `Температури скориговано на висоту: ${dt} °C (−6,5 °C на км; середня висота ділянки ${here} м, клітинки NASA — ${cell} м). Число морозних днів перераховано грубо (≈ 9 днів на градус — наше правило без джерела, груба оцінка).`,
  soilRule: 'Межі родючості (гумус, кислотність, ємність обміну) — приблизні правила, а не стандарт.',
  answersTitle: 'Висновки простою мовою',
  answersNote: 'Що випливає з даних про цю ділянку. Біля кожної відповіді — факти, на яких вона ґрунтується.',
  house: 'Чи можна тут будувати хату й жити?',
  farm: 'Чи підходить ділянка для ферми й городу?',
  crops: 'Що тут можна вирощувати',
  solar: 'Чи варто ставити сонячні панелі?',
  levels: {
    house: { good: 'Так, підходить', fair: 'Можна, але з умовами', poor: 'Не варто', unknown: 'Мало даних' } as Record<Level, string>,
    farm: { good: 'Так, добре підходить', fair: 'Можна, з вкладеннями', poor: 'Погано підходить', unknown: 'Мало даних' } as Record<Level, string>,
    solar: { good: 'Так, вигідно', fair: 'Помірно', poor: 'Сонця менше', unknown: 'Мало даних' } as Record<Level, string>,
  },
  cropsNote: 'Правило грубого підрахунку (пороги не з джерела): за довжиною теплого сезону, теплом, опадами й кислотністю ґрунту; показано головні варіанти, не повний перелік. Краще поспілкуватися з місцевими агрономами.',
  noCrops: 'За кліматом тут не вирощують звичних культур (холодно, сухо або замало даних).',
  water: '(зі зрошенням)',
  cropNames: {
    wheat: 'пшениця',
    barley: 'ячмінь',
    rye: 'жито',
    corn: 'кукурудза',
    sunflower: 'соняшник',
    soy: 'соя',
    rapeseed: 'ріпак',
    potato: 'картопля',
    buckwheat: 'гречка',
    vegetables: 'овочі (томати, перець, огірки)',
    grapes: 'виноград',
    orchard: 'сади (яблука, груші, сливи)',
    rice: 'рис',
    sorghum: 'сорго й просо',
    cotton: 'бавовна',
    tropical: 'тропічні культури (банани, какао, кава)',
    pasture: 'пасовища й сіно для худоби',
  } as Record<CropId, string>,
  landTitle: 'Земля й ґрунт',
  landCover: 'Що вкриває землю',
  soilTitle: 'Ґрунт',
  fertility: { good: 'Родючий ґрунт', fair: 'Ґрунт середньої родючості', poor: 'Бідний ґрунт', unknown: 'Родючість невідома' } as Record<Level, string>,
  soilTypeWait: 'Тип ґрунту питаю в ISRIC — їхній сервіс відповідає повільно…',
  soilTypeNone: 'ISRIC відповів, що тут немає ґрунту (вода чи забудова), тому тип не названо; родючість оцінено за властивостями ґрунту.',
  soilTypeDown: 'Служба ISRIC не відповіла, тому тип ґрунту не названо; родючість оцінено за властивостями ґрунту.',
  /** The soil type with ISRIC's probability; under 50% it is only the most likely one. */
  soilTypeValue: (name: string, pct: string, likely: boolean) => (likely ? `найімовірніше ${name} (${pct}%)` : `${name} (${pct}%)`),
  soilTypeNext: (list: string) => `Далі за ймовірністю: ${list}. Це тип у середині ділянки; на самій ділянці він може бути іншим.`,
  terrainTitle: 'Рельєф',
  waterTitle: 'Вода, повені й дамби',
  flood: { high: 'Високий ризик затоплення (оцінка)', medium: 'Можливе затоплення (оцінка)', low: 'Малий ризик затоплення (оцінка)', none: 'Ознак затоплення в даних не знайдено (оцінка)', unknown: 'Ризик затоплення невідомий' } as Record<Risk, string>,
  waterMapNote: (km: string) =>
    `Де саме бувала вода, видно на знімку вгорі: кнопка «Вода бувала (оцінка)» фарбує місця, які супутники бачили під водою з 1984 по 2021 рік (там і озера, водосховища та розливи, не лише повені), а повзунок під знімком (коли поруч є річка) показує, що залило б, якби вода в ній піднялася на кілька метрів. Висоти — з точок сітки через ${km} км: вузьких долин вона не розрізняє.`,
  climateTitle: 'Клімат',
  climateText: (rain: string, temp: string, months: number, frost: string, hot: string, cold: string, recHot: string, recCold: string) =>
    `За рік випадає ${rain} мм опадів. Середня температура ${temp} °C; ${months} міс. на рік середня температура 5 °C і вище — тоді ростуть рослини. Морозних днів — ${frost} на рік. Звичайного року найспекотніший день сягає ${hot} °C, а найхолодніша ніч — ${cold} °C (рекорди 2001–2025: ${recHot} і ${recCold} °C).`,
  seasons: ukSeasons,
  months: ['Січ', 'Лют', 'Бер', 'Кві', 'Тра', 'Чер', 'Лип', 'Сер', 'Вер', 'Жов', 'Лис', 'Гру'],
  fireTitle: 'Пожежі',
  /** How often a satellite saw fire inside this frame of `km2` km² (not a wildfire danger rating). */
  fire: {
    high: (km2: string) => `Супутник часто бачив вогонь у цій рамці (${km2} км²)`,
    medium: (km2: string) => `Супутник іноді бачив вогонь у цій рамці (${km2} км²)`,
    low: (km2: string) => `Супутник рідко бачив вогонь у цій рамці (${km2} км²)`,
    none: (km2: string) => `Пожеж не помічено в цій рамці (${km2} км²)`,
    unknown: () => 'Невідомо',
  } as Record<Risk, (km2: string) => string>,
  fireNote: 'Більша рамка ловить більше пожеж, тож порівнювати можна лише рамки однакового розміру. Межі 5 і 20 днів на рік — орієнтир (правило грубого підрахунку), а не стандарт; це не оцінка небезпеки лісових пожеж: в Україні багато виявлень — це спалювання стерні та війна.',
  fires: {
    title: 'Пожежі, які бачив супутник',
    effisDown: 'EFFIS зараз не відповідає — показано лише пожежі з NASA FIRMS.',
    firmsDown: 'NASA FIRMS зараз не відповідає, тому малі пожежі не перевірено — показано лише великі згарища EFFIS.',
    bothDown: 'Пожежі перевірити не вдалося: ні EFFIS, ні NASA FIRMS зараз не відповідають.',
    effisMissing: 'Частину даних EFFIS (свіжі/архівні) не вдалося завантажити — список може бути неповним.',
    effisTruncated: 'Показано не всі згарища EFFIS (забагато для однієї ділянки) — виділіть меншу ділянку.',
    none: 'У доступних даних пожеж на цій ділянці не знайдено. EFFIS охоплює лише Європу, Північну Африку та Близький Схід: в інших регіонах його даних немає.',
    nonePartial: 'У даних, які вдалося отримати, пожеж на цій ділянці немає, але частину джерел перевірити не вдалося (див. вище). EFFIS охоплює лише Європу, Північну Африку та Близький Схід.',
    note: 'Великі згарища — EFFIS (Copernicus, за знімками MODIS; охоплює Європу, Північну Африку та Близький Схід). Пожежі без контуру — NASA FIRMS (VIIRS, раз на тиждень), тому їхні дати приблизні, а пожежі між днями перевірки чи під хмарами тут відсутні.',
    detected: (d: string) => `Виявлено ${d}`,
    mapped: (d: string) => `нанесено на карту ${d}`,
    seen: (range: string) => `Супутник бачив вогонь: ${range}`,
    areaUnknown: 'площа невідома',
    ha: (n: string) => `${n} га`,
    landOther: 'інші землі',
    near: (name: string, km: string, dir: string) => `Поруч: ${name} — ${km} км на ${dir} від пожежі`,
    lasted: (days: string, range: string) => `Горіло: ${days}, ${range} (бачив супутник VIIRS)`,
    atLeast: (s: string) => `щонайменше ${s}`,
    unread: (s: string) => `(${s} не вдалося перевірити)`,
    noSpan: 'Супутник вогню в ці дні не бачив або не вдалося перевірити.',
    cause: (name: string, strength: string) => `Що, імовірно, горіло і що на це вказує: ${name} (${strength})`,
    effisLand: (land: string) => `За даними EFFIS горіло: ${land}`,
    causeFromLand: 'Причину вгадано лише за типом землі.',
    causeUnknown: 'Причина невідома.',
    ask: 'Скільки тривала і чому?',
    checking: 'Перевіряю…',
    news: {
      find: 'Знайти в новинах',
      needKey: 'Знайти в новинах: потрібен ключ Gemini',
      searching: 'Шукаю в новинах…',
      label: 'Підсумок ШІ за новинами — перевірте за посиланнями',
      sources: 'Сторінки, які знайшов Google:',
      noLinks: 'Gemini не знайшов новин із посиланнями, тому підсумку за новинами немає.',
      suggestions: 'Пошук Google за темою',
      by: (model: string) => `Відповів ${model} з пошуком Google`,
    },
    show: 'Показати на знімку',
    sourceEffis: 'Джерело: EFFIS (Copernicus)',
    sourceFirms: 'Джерело: NASA FIRMS',
    small: (days: string, months: string) => `Малі пожежі: ${days} (${months}) — площа невелика, точно невідома`,
    more: (n: number) => `Ще пожеж: ${n}`,
    fewer: 'Згорнути',
    dayWord: { zero: 'днів', one: 'день', two: 'дні', few: 'дні', many: 'днів', other: 'днів' } as Record<Intl.LDMLPluralRule, string>,
  },
  peopleTitle: 'Люди, дороги, світло',
  places: 'Населені пункти поруч (відстань по прямій)',
  inside: 'на ділянці',
  dirs: ukDirs,
  fromPin: (name: string, km: string, dir: string) => `${name} — ${km} км на ${dir}`,
  fromPinInside: (name: string, km: string, dir: string) => `${name} — на ділянці, ${km} км на ${dir}`,
  pinNote: 'Відстані — від шпильки на знімку; перетягніть її на свою точку.',
  pinNoteMoved: 'Відстані — від шпильки, яку ви перетягнули.',
  roadFromPin: (km: string) => `Найближча велика дорога — ${km} км від шпильки.`,
  noRoadFromPin: (km: string) => `Великої дороги в межах ${km} км від шпильки на карті OpenStreetMap немає (далі не перевіряли).`,
  noPowerFromPin: (km: string) => `Лінії електропередачі в межах ${km} км від шпильки на карті OpenStreetMap немає (далі не перевіряли).`,
  linesNotChecked: 'Дороги й лінії електропередачі в цьому місці не перевіряли: шпилька за межами завантажених даних.',
  placesNoteMoved: 'Серед населених пунктів, знайдених навколо ділянки (до 35 км від її країв), по прямій.',
  powerFromPin: (km: string) => `Найближча лінія електропередачі — ${km} км від шпильки.`,
  routeLoading: 'Шукаємо дорогу до найближчого населеного пункту…',
  /** `walk`: the way on foot from the point to the road, with its unit; null when it is too short to say. */
  routeBy: (from: string, name: string, km: string, minutes: number, walk: string | null) => `${from} дорогою до ${name} — ${km} км, ${minutes < 1 ? '<1' : `~${minutes}`} хв автомобілем${walk ? ` (від точки до дороги ${walk} пішки)` : ''}.`,
  /** `why`: a routing service answered that there is no road route, or none of them answered. */
  routeStraight: (from: string, name: string, km: string, why: 'noRoute' | 'noAnswer') =>
    `${from} до ${name} навпростець ${km} км — ${why === 'noRoute' ? 'маршрут дорогою не знайдено' : 'сервіси маршрутів (OSRM, Valhalla) не відповіли, тому дорогу перевірити не вдалося'}.`,
  fromWho: (moved: boolean): string => (moved ? 'Від шпильки' : 'Від середини ділянки'),
  atPin: (moved: boolean): string => (moved ? 'Шпилька' : 'Середина ділянки'),
  /** The same point after "навколо", "від". */
  ofPin: (moved: boolean): string => (moved ? 'шпильки' : 'середини ділянки'),
  outlineLoading: 'Перевіряємо межі населеного пункту…',
  outlineIn: (who: string, name: string) => `${who} в межах: ${name}.`,
  outlineNearby: (of: string, name: string, km: string, dir: string) =>
    `Меж населеного пункту навколо ${of} на карті OpenStreetMap не знайдено; найближчий населений пункт — ${name}, ${km} км на ${dir} від ${of} (обведено на знімку).`,
  outlineNone: (of: string) => `Меж населеного пункту навколо ${of} на карті OpenStreetMap не знайдено.`,
  outlineFailed: 'Межі населених пунктів перевірити не вдалося.',
  pinLabel: 'Шпилька: перетягніть її на свою точку',
  pinReset: 'Повернути в центр',
  placeLabel: (name: string, km: string) => `${name} · ${km} км`,
  noPlaces: 'У межах 35 км від ділянки на карті OpenStreetMap немає населених пунктів.',
  warTitle: 'Безпека (війна)',
  warNone: 'На мапах DeepState (щотижня з 3 квітня 2022 року) ця ділянка не була під окупацією.',
  warGap:
    'На мапах DeepState (щотижня з 3 квітня 2022 року) ця ділянка не окупована. Але в лютому–березні 2022 року російські війська тримали частину Київщини, Чернігівщини, Сумщини й Житомирщини, а ці тижні в даних не покрито: чи була окупація саме тут, перевірте в місцевої влади. Якщо була, перед будівництвом чи обробітком землю мають перевірити сапери (ДСНС).',
  frontKm: (km: number) => `Від середини ділянки до окупованої території ${km} км.`,
  borderKm: (km: number) => `Від середини ділянки до кордону з Росією ${km} км.`,
  mapTitle: 'Знімок ділянки',
  mapNote: 'Безхмарний знімок Sentinel-2 (10 м); при сильному наближенні — детальний знімок Esri (до ~0,5 м: видно будинки й дерева). Знімки зроблено в різні роки.',
  mapZone: {
    button: 'Вода бувала, 1984–2021 (оцінка)',
    always: 'Вода майже завжди',
    sometimes: 'Вода бувала (повені, розливи, озера; оцінка)',
    source: '1984–2021, JRC',
    failed: 'Частина даних про воду не завантажилась — зону показано не всю',
  },
  heightPic: {
    sea: 'Рівень моря, 0 м',
    ground: (range: string) => `Ділянка: ${range} м`,
    river: (m: string) => `Річка, ${m} м`,
    riverUnknown: 'Рівень річки невідомий, тому її на малюнку немає.',
    noRiver: (km: string) => `Річок ближче ${km} км від меж ділянки немає, тому річки на малюнку немає.`,
    riverPending: 'Рівень річки ще завантажується.',
    range: (a: string, b: string, below: boolean) => (below ? `від ${a} до ${b}` : `${a}–${b}`),
    band: (m: string) => `+${m} м`,
    rise: (m: string) => `Вода +${m} м`,
    refs: { house9: '9-поверхівка, ~30 м', motherland: 'Батьківщина-мати, 102 м', hoverla: 'Говерла, 2061 м' },
    aria: (range: string, river: string | null, ref: string) => `Ділянка: ${range} м над морем; ${river ? `річка на ${river} м` : 'рівень річки невідомий'}; для порівняння ${ref}`,
  },
  rise: {
    label: (m: string) => `Вода піднялась на ${m} м над річкою`,
    note: 'Орієнтовно: висоти з точністю кілька метрів; це не прогноз повені',
    noRiver: (km: string) => `Річок ближче ${km} км від меж ділянки немає — повзунок не потрібен`,
    unchecked: 'Річки не перевірено — сервери OpenStreetMap не відповіли',
    wait: 'Шукаю річку поруч і її рівень…',
    failed: 'Рівень річки прочитати не вдалося, тому повзунка немає',
    tilesFailed: 'Частина висот не завантажилась — залите водою показано не все',
  },
  mapFit: 'Уся ділянка',
  mapBurns: 'Згарища',
  attribution:
    'Sentinel-2 cloudless 2023 © EOX (CC BY-NC-SA 4.0), Copernicus Sentinel; World Imagery © Esri, Maxar, Earthstar Geographics; Global Surface Water © EC JRC/Google; Terrain Tiles: Mapzen, AWS Open Data (SRTM, GMTED2010, ETOPO1 and others)',
  factsSeason: (name: string, day: string | null, night: string | null, rain: string | null, rainy: string | null) =>
    `${name} (ERA5, 2021–2025): ${[day && `удень ${day} °C`, night && `вночі ${night} °C`, rain && `дощу ${rain} мм`, rainy && `дощових днів ${rainy}`].filter(Boolean).join(', ')}.`,
  factsFire: (start: string, end: string, ha: string | null) => `${start === end ? start : `${start} — ${end}`}${ha ? `, ${ha} га` : ', площа невідома'}`,
  factsFires: 'Пожежі ділянки (дати й площі; причину не вказано)',
  factsEstimates: 'Оцінки ризику затоплення й пожеж — грубі: затоплення виведено із супутникової історії води та висот сітки (не офіційна карта), а «пожежі» — це як часто супутник бачив вогонь у цій рамці.',
  factsRoute: (from: string, km: string, minutes: number, name: string) => `${from} дорогою до ${name}: ${km} км, ${minutes < 1 ? '<1' : `~${minutes}`} хв автомобілем.`,
  /** `who`: the middle of the area or the pin (atPin). */
  factsOutline: (who: string, name: string, inside: boolean) =>
    inside ? `${who} в межах населеного пункту ${name} (межа з OpenStreetMap).` : `${who} не в межах жодного населеного пункту, знайденого на карті OpenStreetMap; на знімку обведено найближчий: ${name}.`,
  method:
    'Як це зроблено: висоти — сітка 9 × 9 точок, вони й рівень річки на картинці висоти — Copernicus DEM (через Open-Meteo), а повзунок води — плитки рельєфу AWS Terrain Tiles; ґрунт — середнє клітинок по 5 км; клімат — точка в центрі ділянки, а пори року — щоденна погода ERA5 за 2021–2025 роки (Open-Meteo); пожежі — вигорілі площі EFFIS (Copernicus) і один день на тиждень за два роки (супутник NOAA-20); населені пункти, річки, дамби й дороги — OpenStreetMap у межах 35 км, дорога до населеного пункту — OSRM або Valhalla; ризик прориву дамби — грубе порівняння висот, не гідрологічна модель.',
  askTitle: 'Спитати про ділянку (ШІ)',
  askNote: 'Поставте будь-яке запитання — відповість Google Gemini, спираючись лише на дані цього звіту. ШІ може помилятися: важливе перевіряйте.',
  keyLabel: 'Ваш ключ Gemini API',
  keyNote: 'Зберігається лише в цьому браузері й надсилається тільки до Google. Безкоштовний ключ — в Google AI Studio. На безкоштовному рівні Google може використовувати запити для покращення своїх моделей; є обмеження кількості запитів.',
  keyGet: 'Отримати ключ',
  keySave: 'Зберегти ключ',
  keyForget: 'Забути ключ',
  question: 'Ваше запитання',
  placeholder: 'Наприклад: чи вийде тут вирощувати полуницю? чи буде в погребі вода навесні?',
  ask: 'Спитати',
  asking: 'Gemini думає…',
  answerBy: (model: string) => `Відповідь ${model} на основі даних звіту`,
  errors: { key: 'Ключ не підходить: перевірте його в Google AI Studio.', quota: 'Вичерпано безкоштовний ліміт запитів — спробуйте за хвилину або завтра.', other: 'Gemini не відповів', wait: 'Дочекайтеся, поки завантажаться дані ділянки.' },
};

type Words = typeof uk & { why: (w: Why, nf: N) => string; land: Record<LandClass, string> };

const ukWords: Words = {
  ...uk,
  why: ukWhy,
  land: { forest: 'ліс', shrub: 'чагарники', savanna: 'савана', grass: 'луки й степ', wetland: 'болото', crop: 'поля', cropmix: 'поля впереміш із природою', urban: 'забудова', snow: 'сніг і лід', barren: 'голий ґрунт', water: 'вода' },
};

const enWords: Words = {
  ...uk,
  select: {
    button: 'Select an area (S)',
    hint: 'Drag a frame around the area you want to study. Esc cancels.',
    chosen: (size) => `Area ${size}`,
    open: 'Study the area',
    again: 'Another area',
    missed: 'The frame missed the Earth — try again.',
    live: (size) => `${size} km`,
    liveOver: (size, max) => `${size} km — over ${max} km. Shrink the frame to ${max} × ${max} km or less`,
    liveNone: 'The frame is not on the Earth yet',
  },
  kicker: 'Area report',
  title: (place, km) => (place ? (km !== undefined && km > 15 ? `The area ${Math.round(km)} km from ${place}` : `The area near ${place}`) : 'The chosen area'),
  lead: (size, country) => `${size}${country ? `, ${country}` : ''}. Every conclusion comes from open satellite and map data; next to each number is its source. A guide, not a survey: check on the ground before buying land or building.`,
  size: (w, h, a) => `${w} × ${h} km (${a} km²)`,
  tooBig: (km, max) => `The area is too big (${km} km): choose at most ${max} km, or the numbers would average a whole region.`,
  noBox: 'No area chosen. On the 3D globe press "Select an area" or the S key and drag a frame with the mouse.',
  toGlobe: 'Select on the globe',
  loading: 'Loading…',
  failed: 'The source is not answering',
  noData: 'No data',
  nav: { answers: 'Answers', map: 'Picture', land: 'Land and soil', water: 'Water', climate: 'Climate', fire: 'Fires', people: 'People and roads', war: 'Safety', ask: 'Ask' },
  tallyTitle: 'The area in numbers',
  tallyNote: 'Numbers from different sources and of different detail (30 m to 50 km): each says where it comes from.',
  stats: {
    height: 'height above sea level (lowest–highest of 81 grid points)',
    rain: 'rain a year',
    temp: 'mean yearly temperature',
    humus: 'organic carbon in the soil (0–30 cm)',
    soilType: 'soil type',
    fires: 'days a year the satellite saw fire in the frame (estimate)',
    village: (name) => `to ${name} (from the middle)`,
    water: (permanent, sometimes) => `of the area was under water (1984–2021): permanently ${permanent}, at times ${sometimes}`,
    green: 'summer greenness (NDVI, 0–1)',
    density: 'people per km² (2020)',
    sun: 'of sun per m² a day',
  },
  units: { m: 'm', mm: 'mm', km: 'km', perKm: 'per km²', gkg: 'g/kg', days: 'days', kwh: 'kWh' },
  landAt: (year) => `NASA MODIS MCD12Q1, 500 m, ${year}`,
  floodEstimate: 'This is an estimate from the satellite history of water and from heights, not an official flood map.',
  waterSource: 'Sources: water history — JRC Global Surface Water (1984–2021, 30 m); rivers, dams and reservoirs — OpenStreetMap; heights — Copernicus DEM 90 m (Open-Meteo).',
  terrainSource: (km) => `Source: Copernicus DEM 90 m (Open-Meteo), a 9 × 9 grid with points ${km} km apart: slopes are averaged between the points, and the lowest and highest heights come only from these points.`,
  climateSource: 'Sources: climate — NASA POWER (2001–2025) at a point in the middle of the area; the seasons — ERA5 (Open-Meteo), 2021–2025.',
  heightFix: (dt, here, cell) =>
    `Temperatures corrected for height: ${dt} °C (−6.5 °C per km; the area's mean height is ${here} m, NASA's cell ${cell} m). The number of frosty days was recalculated roughly (about 9 days per degree is our own unsourced rule, a rough estimate).`,
  soilRule: 'The fertility limits (humus, acidity, exchange capacity) are rules of thumb, not a standard.',
  sources: { ...uk.sources, density: 'NASA SEDAC GPW, 2020', land: 'NASA MODIS MCD12Q1, 500 m', routes: 'Routes — OSRM / Valhalla (OpenStreetMap data)', climate: 'NASA POWER, 2001–2025', soil: 'ISRIC SoilGrids 2.0, 5 km', fires: 'over the last 2 years (NASA FIRMS, once a week)' },
  answersTitle: 'Answers in plain words',
  answersNote: 'What the data says about this area. Each answer lists the facts it rests on.',
  house: 'Can I build a house and live here?',
  farm: 'Is it good for a farm or a garden?',
  crops: 'What can grow here',
  solar: 'Are solar panels worth it?',
  levels: {
    house: { good: 'Yes, it suits', fair: 'Possible, with conditions', poor: 'Better not', unknown: 'Too little data' },
    farm: { good: 'Yes, it suits well', fair: 'Possible, with investment', poor: 'Poorly suited', unknown: 'Too little data' },
    solar: { good: 'Yes, worth it', fair: 'Moderately', poor: 'Less sun', unknown: 'Too little data' },
  },
  cropsNote: 'A rule of thumb (the cut-offs have no source): from the length of the warm season, the warmth, the rain and the soil pH; the main options, not a full list. Local agronomists know best.',
  noCrops: 'By its climate the usual crops do not grow here (too cold, too dry, or too little data).',
  water: '(with irrigation)',
  cropNames: {
    wheat: 'wheat',
    barley: 'barley',
    rye: 'rye',
    corn: 'maize',
    sunflower: 'sunflower',
    soy: 'soybeans',
    rapeseed: 'rapeseed',
    potato: 'potatoes',
    buckwheat: 'buckwheat',
    vegetables: 'vegetables (tomatoes, peppers, cucumbers)',
    grapes: 'grapes',
    orchard: 'orchards (apples, pears, plums)',
    rice: 'rice',
    sorghum: 'sorghum and millet',
    cotton: 'cotton',
    tropical: 'tropical crops (bananas, cocoa, coffee)',
    pasture: 'pasture and hay for livestock',
  },
  landTitle: 'Land and soil',
  landCover: 'What covers the land',
  soilTitle: 'Soil',
  fertility: { good: 'A fertile soil', fair: 'An average soil', poor: 'A poor soil', unknown: 'Fertility unknown' },
  soilTypeWait: 'Asking ISRIC for the soil type — its service is slow…',
  soilTypeNone: 'ISRIC answered that there is no soil here (water or built-up land), so no type is named; fertility comes from the soil properties.',
  soilTypeDown: 'ISRIC did not answer, so the soil type is not named; fertility comes from the soil properties.',
  soilTypeValue: (name, pct, likely) => (likely ? `most likely ${name} (${pct}%)` : `${name} (${pct}%)`),
  soilTypeNext: (list) => `Next by probability: ${list}. This is the type at the middle of the area; the plot itself may have another.`,
  terrainTitle: 'Relief',
  waterTitle: 'Water, floods and dams',
  flood: { high: 'A high risk of flooding (estimate)', medium: 'Flooding is possible (estimate)', low: 'A small risk of flooding (estimate)', none: 'No sign of flooding in the data (estimate)', unknown: 'Flood risk unknown' },
  waterMapNote: (km) =>
    `To see where water was: on the picture above, the "Water seen at times (estimate)" button paints the places satellites saw under water from 1984 to 2021 (this includes lakes, reservoirs and spills, not only floods), and the slider under the picture (when a river is near) shows what would flood if its water rose a few metres. The heights come from grid points ${km} km apart: narrow valleys are not resolved.`,
  climateTitle: 'Climate',
  climateText: (rain, temp, months, frost, hot, cold, recHot, recCold) =>
    `${rain} mm of rain and snow a year. A mean temperature of ${temp} °C; for ${months} months a year the mean is 5 °C or more — when plants grow. ${frost} frosty days a year. In a usual year the hottest day reaches ${hot} °C and the coldest night ${cold} °C (records of 2001–2025: ${recHot} and ${recCold} °C).`,
  seasons: enSeasons,
  months: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  fireTitle: 'Fires',
  fire: {
    high: (km2) => `A satellite often saw fire in this frame (${km2} km²)`,
    medium: (km2) => `A satellite sometimes saw fire in this frame (${km2} km²)`,
    low: (km2) => `A satellite rarely saw fire in this frame (${km2} km²)`,
    none: (km2) => `No fires seen in this frame (${km2} km²)`,
    unknown: () => 'Unknown',
  },
  fireNote: 'A bigger frame catches more fires, so only frames of the same size can be compared. The cut-offs of 5 and 20 days a year are a rule of thumb, not a standard; this is not a wildfire danger rating: in Ukraine many detections are stubble burning and the war.',
  fires: {
    title: 'Fires the satellite saw',
    effisDown: 'EFFIS is not answering now — only the fires from NASA FIRMS are shown.',
    firmsDown: 'NASA FIRMS is not answering now, so small fires were not checked — only the big EFFIS burnt areas are shown.',
    bothDown: 'Fires could not be checked: neither EFFIS nor NASA FIRMS is answering now.',
    effisMissing: 'Part of the EFFIS data (recent or archive) could not be loaded — the list may be incomplete.',
    effisTruncated: 'Not all EFFIS burnt areas are shown (too many for one area) — select a smaller area.',
    none: 'No fires were found in the available data for this area. EFFIS covers only Europe, North Africa and the Middle East: elsewhere it has no data.',
    nonePartial: 'No fires in the data that could be read for this area, but part of the sources could not be checked (see above). EFFIS covers only Europe, North Africa and the Middle East.',
    note: 'Big burnt areas come from EFFIS (Copernicus, from MODIS images; it covers Europe, North Africa and the Middle East). Fires without an outline come from NASA FIRMS (VIIRS, one day a week), so their dates are approximate, and fires between the checked days or under clouds are missing.',
    detected: (d) => `Detected ${d}`,
    mapped: (d) => `mapped ${d}`,
    seen: (range) => `The satellite saw fire: ${range}`,
    areaUnknown: 'area unknown',
    ha: (n) => `${n} ha`,
    landOther: 'other land',
    near: (name, km, dir) => `Nearby: ${name} — ${km} km ${dir} from the fire`,
    lasted: (days, range) => `Burned for ${days}, ${range} (seen by the VIIRS satellite)`,
    atLeast: (s) => `at least ${s}`,
    unread: (s) => `(${s} could not be checked)`,
    noSpan: 'The satellite did not see fire on these days, or they could not be checked.',
    cause: (name, strength) => `What probably burned and what points to it: ${name} (${strength})`,
    effisLand: (land) => `EFFIS mapped what burned: ${land}`,
    causeFromLand: 'The cause is a guess from the land type alone.',
    causeUnknown: 'The cause is unknown.',
    ask: 'How long and why?',
    checking: 'Checking…',
    news: {
      find: 'Find in the news',
      needKey: 'Find in the news: a Gemini key is needed',
      searching: 'Searching the news…',
      label: 'AI summary of the news — check the links',
      sources: 'Pages Google found:',
      noLinks: 'Gemini found no news with links, so there is no news summary.',
      suggestions: 'Google search on the topic',
      by: (model) => `Answered by ${model} with Google Search`,
    },
    show: 'Show on the picture',
    sourceEffis: 'Source: EFFIS (Copernicus)',
    sourceFirms: 'Source: NASA FIRMS',
    small: (days, months) => `Small fires: ${days} (${months}) — a small area, exact size unknown`,
    more: (n) => `${n} more fires`,
    fewer: 'Show fewer',
    dayWord: { zero: 'days', one: 'day', two: 'days', few: 'days', many: 'days', other: 'days' },
  },
  peopleTitle: 'People, roads, power',
  places: 'Settlements nearby (straight-line distance)',
  inside: 'in the area',
  dirs: enDirs,
  fromPin: (name, km, dir) => `${name} — ${km} km ${dir}`,
  fromPinInside: (name, km, dir) => `${name} — in the area, ${km} km ${dir}`,
  pinNote: 'Distances are from the pin on the picture; drag it to your own spot.',
  pinNoteMoved: 'Distances are from the pin you dragged.',
  roadFromPin: (km) => `The nearest main road is ${km} km from the pin.`,
  noRoadFromPin: (km) => `No main road within ${km} km of the pin on the OpenStreetMap map (not checked farther).`,
  noPowerFromPin: (km) => `No power line within ${km} km of the pin on the OpenStreetMap map (not checked farther).`,
  linesNotChecked: 'Roads and power lines were not checked here: the pin is outside the loaded data.',
  placesNoteMoved: 'Among the settlements found around the area (up to 35 km from its edges), in a straight line.',
  powerFromPin: (km) => `The nearest power line is ${km} km from the pin.`,
  routeLoading: 'Looking for the road to the nearest settlement…',
  routeBy: (from, name, km, minutes, walk) => `${from} by road to ${name} is ${km} km, ${minutes < 1 ? 'under 1' : `about ${minutes}`} min by car${walk ? ` (${walk} on foot from the point to the road)` : ''}.`,
  routeStraight: (from, name, km, why) =>
    `${from} to ${name} in a straight line is ${km} km: ${why === 'noRoute' ? 'no road route was found' : 'the routing services (OSRM, Valhalla) did not answer, so the road could not be checked'}.`,
  fromWho: (moved) => (moved ? 'From the pin' : 'From the middle of the area'),
  atPin: (moved) => (moved ? 'The pin' : 'The middle of the area'),
  ofPin: (moved) => (moved ? 'the pin' : 'the middle of the area'),
  outlineLoading: 'Checking the settlement borders…',
  outlineIn: (who, name) => `${who} is within: ${name}.`,
  outlineNearby: (of, name, km, dir) => `No settlement border was found around ${of} on the OpenStreetMap map; the nearest settlement is ${name}, ${km} km ${dir} of ${of} (outlined on the picture).`,
  outlineNone: (of) => `No settlement border was found around ${of} on the OpenStreetMap map.`,
  outlineFailed: 'The settlement borders could not be checked.',
  pinLabel: 'Pin: drag it to your own spot',
  pinReset: 'Back to the middle',
  placeLabel: (name, km) => `${name} · ${km} km`,
  noPlaces: 'OpenStreetMap has no settlement within 35 km of the area.',
  warTitle: 'Safety (the war)',
  warNone: 'The DeepState maps (weekly since 3 April 2022) show no occupation of this area.',
  warGap:
    'The DeepState maps (weekly since 3 April 2022) show no occupation here. But in February and March 2022 Russian forces held parts of the Kyiv, Chernihiv, Sumy and Zhytomyr regions, and those weeks are not in the data: ask the local authorities whether this place was occupied. If it was, deminers (the State Emergency Service) must check the land before building or farming.',
  frontKm: (km) => `The occupied territory is ${km} km from the middle of the area.`,
  borderKm: (km) => `The border with Russia is ${km} km from the middle of the area.`,
  mapTitle: 'The area from space',
  mapNote: 'A cloud-free Sentinel-2 picture (10 m); close up, a detailed Esri picture (to ~0.5 m: houses and trees show). The pictures are from different years.',
  mapZone: {
    button: 'Water seen at times, 1984–2021 (estimate)',
    always: 'Water nearly always',
    sometimes: 'Water at times (floods, spills, lakes; estimate)',
    source: '1984–2021, JRC',
    failed: 'Some of the water data did not load — the zone is not shown in full',
  },
  heightPic: {
    sea: 'Sea level, 0 m',
    ground: (range) => `The area: ${range} m`,
    river: (m) => `River, ${m} m`,
    riverUnknown: 'The river’s level is unknown, so it is not drawn.',
    noRiver: (km) => `No river within ${km} km of the area's edges, so none is drawn.`,
    riverPending: 'The river level is still loading.',
    range: (a, b, below) => (below ? `from ${a} to ${b}` : `${a}–${b}`),
    band: (m) => `+${m} m`,
    rise: (m) => `Water +${m} m`,
    refs: { house9: '9-storey block, ~30 m', motherland: 'Motherland Monument, 102 m', hoverla: 'Hoverla, 2061 m' },
    aria: (range, river, ref) => `The area: ${range} m above the sea; ${river ? `the river at ${river} m` : 'the river’s level is unknown'}; for comparison ${ref}`,
  },
  rise: {
    label: (m) => `Water risen ${m} m above the river`,
    note: 'Rough: the heights are accurate to a few metres; this is not a flood forecast',
    noRiver: (km) => `No river within ${km} km of the area's edges — the slider is not needed`,
    unchecked: 'Rivers not checked — the OpenStreetMap servers did not answer',
    wait: 'Looking for a river nearby and its level…',
    failed: 'The river’s level could not be read, so there is no slider',
    tilesFailed: 'Some of the heights did not load — not all the flooded land is shown',
  },
  mapFit: 'Whole area',
  mapBurns: 'Burnt areas',
  factsSeason: (name, day, night, rain, rainy) =>
    `${name} (ERA5, 2021–2025): ${[day && `day ${day} °C`, night && `night ${night} °C`, rain && `rain ${rain} mm`, rainy && `rainy days ${rainy}`].filter(Boolean).join(', ')}.`,
  factsFire: (start, end, ha) => `${start === end ? start : `${start} to ${end}`}${ha ? `, ${ha} ha` : ', area unknown'}`,
  factsFires: 'Fires of the area (dates and areas; no cause given)',
  factsEstimates: 'The flood and fire ratings are rough estimates: flooding is inferred from the satellite history of water and from grid heights (not an official map), and "fires" is how often a satellite saw fire in this frame.',
  factsRoute: (from, km, minutes, name) => `${from} by road to ${name}: ${km} km, ${minutes < 1 ? 'under 1' : `about ${minutes}`} min by car.`,
  factsOutline: (who, name, inside) =>
    inside ? `${who} is within the settlement ${name} (its border from OpenStreetMap).` : `${who} is not within any settlement border found on the OpenStreetMap map; the nearest, ${name}, is outlined on the picture.`,
  method:
    'How it is done: heights on a 9 × 9 grid, and with the river’s level the height picture, from Copernicus DEM (through Open-Meteo), and the water slider from AWS Terrain Tiles; soil as the mean of 5 km cells; climate at the middle of the area, and the seasons from ERA5 daily weather for 2021–2025 (Open-Meteo); fires from EFFIS burnt areas (Copernicus) and one day a week for two years (the NOAA-20 satellite); settlements, rivers, dams and roads from OpenStreetMap within 35 km, the road to a settlement from OSRM or Valhalla; the dam-break risk is a rough comparison of heights, not a hydrological model.',
  askTitle: 'Ask about the area (AI)',
  askNote: 'Ask anything — Google Gemini answers from this report’s data only. AI can be wrong: check what matters.',
  keyLabel: 'Your Gemini API key',
  keyNote: 'Kept in this browser only and sent only to Google. A free key comes from Google AI Studio. On the free tier Google may use requests to improve its models, and the number of requests is limited.',
  keyGet: 'Get a key',
  keySave: 'Save the key',
  keyForget: 'Forget the key',
  question: 'Your question',
  placeholder: 'For example: will strawberries grow here? will the cellar flood in spring?',
  ask: 'Ask',
  asking: 'Gemini is thinking…',
  answerBy: (model) => `${model}'s answer from the report's data`,
  errors: { key: 'The key does not work: check it in Google AI Studio.', quota: 'The free request limit is used up — try again in a minute or tomorrow.', other: 'Gemini did not answer', wait: 'Wait until the area’s data has loaded.' },
  why: enWhy,
  land: { forest: 'forest', shrub: 'shrubs', savanna: 'savanna', grass: 'grassland and steppe', wetland: 'marsh', crop: 'fields', cropmix: 'fields mixed with nature', urban: 'built-up', snow: 'snow and ice', barren: 'bare ground', water: 'water' },
};

export function useAreaText(): Words {
  return useI18n().lang === 'uk' ? ukWords : enWords;
}
