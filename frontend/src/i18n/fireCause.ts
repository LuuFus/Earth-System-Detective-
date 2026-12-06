// Words for "why does it burn" (data/fireCause.ts): the cause, how sure, and each fact behind it.

import type { CauseId, Confidence, Evidence, Explanation, LandClass, SeasonId } from '../data/fireCause';
import { useI18n } from './I18n';

type Words = {
  title: string;
  loading: string;
  failed: string;
  confidence: Record<Confidence, string>;
  /** How strong the signs behind the "probably burned" line are (never "confident": signs are not a cause). */
  strength: Record<Confidence, string>;
  cause: Record<CauseId, { head: string; text: string }>;
  because: string;
  unknown: string;
  land: Record<LandClass, string>;
  season: Record<SeasonId, string>;
  evidence: (e: Evidence, nf: (n: number) => string, date: (iso: string) => string) => string;
  unknowns: Record<Explanation['unknowns'][number], string>;
  sources: string;
  satellite: string;
};

const uk: Words = {
  title: 'Чому горить',
  loading: 'Перевіряю тип земель, попередні дні, фронт і заводи поруч…',
  failed: 'Не вдалося прочитати дані про цю пожежу. Спробуйте ще раз пізніше.',
  confidence: { high: 'Впевнено', medium: 'Ймовірно', low: 'Можливо', none: 'Мало даних' },
  strength: { high: 'ознаки сильні', medium: 'ознаки помірні', low: 'ознаки слабкі', none: 'ознак майже немає' },
  cause: {
    volcano: { head: 'Вулкан', text: 'Це не пожежа: супутник бачить жар розпеченої лави або кратера.' },
    flare: { head: 'Газовий факел або завод', text: 'Тепло в цьому самому місці видно день у день — так світять факели нафтогазових родовищ, металургійні й хімічні заводи, а не пожежа, що згорає за кілька днів.' },
    refinery: { head: 'Факел нафтопереробного заводу', text: 'Точка на території НПЗ. Факели заводу горять постійно, тому супутник бачить їх майже щодня — це не обов’язково пожежа.' },
    strike: { head: 'Пожежа після удару', text: 'Поруч і в ці самі дні зафіксовано удар: вогонь, найімовірніше, від нього.' },
    war: { head: 'Обстріли й бої', text: 'Поруч фронт або кордон з Росією: від вибухів снарядів, мін і дронів щодня загоряються поля, степ і ліси, а гасити їх під обстрілами неможливо.' },
    agri: { head: 'Спалювання стерні й рештків урожаю', text: 'Вогонь на полях. Так виглядає спалювання соломи, стерні й бур’янів після жнив або перед сівбою: багато невеликих вогнищ удень.' },
    forest: { head: 'Лісова пожежа', text: 'Горить ліс. Здебільшого лісові пожежі починаються через людей (багаття, підпали трави поруч, що перекидаються на ліс), рідше від блискавки; у спеку, вітер і без дощу вогонь поширюється швидко.' },
    grass: { head: 'Пожежа трави чи степу', text: 'Горять луки чи степ. Суху траву часто підпалюють люди — щоб «очистити» пасовища й поля, — і вогонь швидко біжить за вітром.' },
    savanna: { head: 'Пожежа в савані', text: 'Горить савана. У сухий сезон її випалюють щороку: для пасовищ, полювання й полів, а також від блискавок.' },
    shrub: { head: 'Пожежа чагарників', text: 'Горять чагарники: у суху й спекотну пору вони спалахують легко.' },
    wetland: { head: 'Пожежа на болоті', text: 'Горять очерет і торф на болоті. Торф може тліти тижнями під землею.' },
    urban: { head: 'Пожежа в місті чи на підприємстві', text: 'Вогонь у забудові: це може бути завод, склад, звалище, будинок — або наслідок удару.' },
    unknown: { head: 'Причину визначити не можна', text: 'Даних замало для точного пояснення: тип земель, попередні дні та місця поруч не вказують на жодну причину.' },
  },
  because: 'Що на це вказує',
  unknown: 'Чого не видно з космосу',
  land: {
    forest: 'ліс',
    shrub: 'чагарники',
    savanna: 'савана',
    grass: 'луки чи степ',
    wetland: 'болото',
    crop: 'поля',
    cropmix: 'поля впереміш із природою',
    urban: 'міська забудова',
    snow: 'сніг і лід',
    barren: 'голий ґрунт чи пустеля',
    water: 'вода',
  },
  season: {
    riceStubble: 'жовтень–листопад на рівнинах Пенджабу й Гангу: після збору рису солому масово спалюють, щоб швидше сіяти пшеницю (через це Делі щоосені в смозі)',
    wheatStubble: 'квітень–травень на рівнинах Пенджабу й Гангу: спалюють стерню після збору пшениці',
    seAsia: 'лютий–квітень у М’янмі, Таїланді, Лаосі, Камбоджі: перед дощами поля й ліс розчищають вогнем',
    sahel: 'листопад–березень в Африці на північ від екватора: сухий сезон, коли савани й поля випалюють щороку',
    southAfrica: 'травень–жовтень в Африці на південь від екватора: сухий сезон випалювання саван і полів',
    ukraineStubble: 'липень–вересень: після жнив стерню й солому палять (в Україні це заборонено, але трапляється часто)',
    springGrass: 'березень–травень: весняні підпали сухої трави й очерету',
    amazon: 'липень–жовтень в Амазонії й Серраду: у сухий сезон вогнем розчищають ліс під пасовища й поля',
    indonesia: 'серпень–жовтень на Суматрі й Калімантані: землю розчищають вогнем, і загоряється торф',
    northAustralia: 'сухий сезон на півночі Австралії: савану навмисно випалюють рано, щоб не було великих пожеж пізніше',
    boreal: 'літо в північних лісах (Сибір, Канада, Аляска): тут багато пожеж від блискавок',
    westNorthAmerica: 'червень–жовтень — сезон лісових пожеж на заході США й Канади',
    mesoamerica: 'березень–травень у Мексиці й Центральній Америці: перед дощами поля й пасовища випалюють',
  },
  evidence: (e, nf, date) => {
    switch (e.k) {
      case 'volcano':
        return `За ${nf(e.km)} км від пожежі — вулкан, лава якого постійно світиться для супутників.`;
      case 'persist':
        return `У цьому самому квадратному кілометрі тепло було в ${e.hot} з ${e.sampled} перевірених днів за останні два місяці.`;
      case 'notPersist':
        return `У попередні дні (перевірено ${e.sampled}) тут вогню не було: це не постійне джерело тепла на кшталт факела.`;
      case 'refinery':
        return `${e.name}: точка за ${nf(e.km)} км від заводу.`;
      case 'refineryStruck':
        return `${e.name} атаковано ${date(e.date)} (дані про удари по НПЗ).`;
      case 'strike':
        return `${date(e.date)} за ${nf(e.km)} км від пожежі — ${e.title}.`;
      case 'front':
        return `Від пожежі до окупованої території того тижня ${nf(e.km)} км (DeepState).`;
      case 'border':
        return `Від пожежі до кордону з Росією ${nf(e.km)} км: від 2022 року прикордоння обстрілюють майже щодня.`;
      case 'occupied':
        return 'Точка на окупованій території (DeepState).';
      case 'land':
        return e.land === 'barren'
          ? `Земля тут — ${uk.land[e.land]} (${nf(Math.round(e.share * 100))}% довкола, карта MODIS): рослинності, яка могла б горіти, немає.`
          : `Земля тут — ${uk.land[e.land]} (${nf(Math.round(e.share * 100))}% довкола, карта MODIS).`;
      case 'scattered':
        return `За дві доби в радіусі ${e.km} км ${e.n} окремих невеликих вогнищ (типова потужність ${nf(e.medianFrp)} МВт): так палять поля, а не одна велика пожежа.`;
      case 'cluster':
        return `Поруч ${e.n} точок вогню, разом ${nf(e.totalFrp)} МВт.`;
      case 'dayNight':
        return `Горить і вдень (${e.day}), і вночі (${e.night}): вогонь не згасає між прольотами супутників.`;
      case 'dayOnly':
        return `Усі ${e.n} вогнищ поруч — денні: їх розпалюють люди й гасять до ночі.`;
      case 'power':
        return `Потужність вогню ${nf(e.frp)} МВт.`;
      case 'single':
        return 'Поруч немає інших точок: одне вогнище — замало, щоб упевнено судити.';
      case 'season':
        return `Пора й місце: ${uk.season[e.season]}.`;
      case 'town':
        return `У межах міста ${e.name}.`;
      case 'dry':
        return `Погода: ${nf(e.temp)} °C, вітер ${nf(e.wind)} м/с, без дощу — вогонь легко поширюється.`;
      case 'lowConfidence':
        return 'Супутник позначив цю точку як ненадійну: це може бути й хибний сигнал (нагріта поверхня, відблиск).';
    }
  },
  unknowns: {
    ignition: 'Хто чи що підпалило (людина, недопалок, блискавка, удар), супутник не бачить — лише жар.',
    oneDay: 'Це одна доба архіву: 4–8 прольотів супутників; коротких пожеж між ними видно не буде.',
    clouds: 'Хмари й дим ховають частину вогню, тому сусідніх пожеж може бути більше.',
    occupied: 'На окупованій території перевірити причину на місці неможливо.',
    smallFires: 'Пожежу окремого будинку супутник бачить, лише якщо вона велика й гаряча.',
  },
  sources: 'Дані: NASA FIRMS (VIIRS, MODIS), карта земель MODIS MCD12Q1, DeepState, Natural Earth.',
  satellite: 'Супутник',
};

const en: Words = {
  title: 'Why it burns',
  loading: 'Checking the land, the earlier days, the front and plants nearby…',
  failed: 'Could not read the data about this fire. Please try again later.',
  confidence: { high: 'Confident', medium: 'Likely', low: 'Possible', none: 'Too little data' },
  strength: { high: 'the signs are strong', medium: 'the signs are moderate', low: 'the signs are weak', none: 'almost no signs' },
  cause: {
    volcano: { head: 'A volcano', text: 'Not a fire: the satellite sees the heat of glowing lava or a crater.' },
    flare: { head: 'A gas flare or a plant', text: 'Heat at this very spot shows day after day — that is how oil and gas field flares, steel works and chemical plants look, not a fire that burns out in a few days.' },
    refinery: { head: 'An oil refinery flare', text: 'The point is on a refinery. Its flares burn all the time, so satellites see them almost every day — not necessarily a fire.' },
    strike: { head: 'A fire after a strike', text: 'A strike was recorded nearby on these days: the fire most likely comes from it.' },
    war: { head: 'Shelling and fighting', text: 'The front or the border with Russia is close: exploding shells, mines and drones set fields, steppe and forests alight every day, and they cannot be put out under fire.' },
    agri: { head: 'Stubble and crop waste burning', text: 'Fire on fields. This is how burning straw, stubble and weeds after the harvest or before sowing looks: many small fires by day.' },
    forest: { head: 'A forest fire', text: 'A forest is burning. Most forest fires are started by people (campfires, grass fires nearby that spread into the trees), fewer by lightning; in heat and wind with no rain the fire spreads fast.' },
    grass: { head: 'A grass or steppe fire', text: 'Grassland or steppe is burning. People often set dry grass alight to "clean" pastures and fields, and the fire runs fast with the wind.' },
    savanna: { head: 'A savanna fire', text: 'Savanna is burning. In the dry season it is burned every year: for pasture, hunting and fields, and by lightning.' },
    shrub: { head: 'A shrubland fire', text: 'Shrubs are burning: in the dry, hot season they catch fire easily.' },
    wetland: { head: 'A marsh fire', text: 'Reeds and peat are burning in a marsh. Peat can smoulder underground for weeks.' },
    urban: { head: 'A fire in a town or a plant', text: 'Fire among buildings: a plant, a warehouse, a landfill, a house — or the result of a strike.' },
    unknown: { head: 'The cause cannot be told', text: 'Too little data for a sure answer: the land, the earlier days and the places nearby point to no cause.' },
  },
  because: 'What points to it',
  unknown: 'What cannot be seen from space',
  land: {
    forest: 'forest',
    shrub: 'shrubland',
    savanna: 'savanna',
    grass: 'grassland or steppe',
    wetland: 'marsh',
    crop: 'fields',
    cropmix: 'fields mixed with nature',
    urban: 'built-up area',
    snow: 'snow and ice',
    barren: 'bare ground or desert',
    water: 'water',
  },
  season: {
    riceStubble: 'October–November on the plains of Punjab and the Ganges: after the rice harvest the straw is burned on a vast scale to sow wheat sooner (this is why Delhi is in smog every autumn)',
    wheatStubble: 'April–May on the plains of Punjab and the Ganges: wheat stubble is burned after the harvest',
    seAsia: 'February–April in Myanmar, Thailand, Laos and Cambodia: fields and forest are cleared by fire before the rains',
    sahel: 'November–March in Africa north of the equator: the dry season, when savannas and fields are burned every year',
    southAfrica: 'May–October in Africa south of the equator: the dry season of savanna and field burning',
    ukraineStubble: 'July–September: stubble and straw are burned after the harvest (banned in Ukraine, but common)',
    springGrass: 'March–May: dry grass and reeds are set alight in spring',
    amazon: 'July–October in the Amazon and the Cerrado: in the dry season forest is cleared by fire for pasture and fields',
    indonesia: 'August–October on Sumatra and Borneo: land is cleared by fire and the peat catches',
    northAustralia: 'the dry season in northern Australia: the savanna is burned early on purpose to prevent big fires later',
    boreal: 'summer in the northern forests (Siberia, Canada, Alaska): many fires here are lit by lightning',
    westNorthAmerica: 'June–October is wildfire season in the western US and Canada',
    mesoamerica: 'March–May in Mexico and Central America: fields and pastures are burned before the rains',
  },
  evidence: (e, nf, date) => {
    switch (e.k) {
      case 'volcano':
        return `${nf(e.km)} km from the fire is a volcano whose lava glows for the satellites all the time.`;
      case 'persist':
        return `This very square kilometre was hot on ${e.hot} of ${e.sampled} checked days of the last two months.`;
      case 'notPersist':
        return `There was no fire here on the earlier days (${e.sampled} checked): not a constant heat source like a flare.`;
      case 'refinery':
        return `${e.name}: the point is ${nf(e.km)} km from the plant.`;
      case 'refineryStruck':
        return `${e.name} was attacked on ${date(e.date)} (refinery strike data).`;
      case 'strike':
        return `${date(e.date)}, ${nf(e.km)} km from the fire: ${e.title}.`;
      case 'front':
        return `The occupied territory that week was ${nf(e.km)} km from the fire (DeepState).`;
      case 'border':
        return `The border with Russia is ${nf(e.km)} km from the fire: since 2022 the border area has been shelled almost every day.`;
      case 'occupied':
        return 'The point is in occupied territory (DeepState).';
      case 'land':
        return e.land === 'barren'
          ? `The land here is ${en.land[e.land]} (${nf(Math.round(e.share * 100))}% around it, MODIS map): there is no vegetation to burn.`
          : `The land here is ${en.land[e.land]} (${nf(Math.round(e.share * 100))}% around it, MODIS map).`;
      case 'scattered':
        return `In two days, ${e.n} separate small fires within ${e.km} km (typically ${nf(e.medianFrp)} MW): fields being burned, not one big fire.`;
      case 'cluster':
        return `${e.n} fire points nearby, ${nf(e.totalFrp)} MW together.`;
      case 'dayNight':
        return `It burns by day (${e.day}) and by night (${e.night}): the fire does not die down between satellite passes.`;
      case 'dayOnly':
        return `All ${e.n} fires nearby are daytime ones: people light them and they are out by night.`;
      case 'power':
        return `Fire power ${nf(e.frp)} MW.`;
      case 'single':
        return 'No other points nearby: one fire is too little to be sure.';
      case 'season':
        return `Time and place: ${en.season[e.season]}.`;
      case 'town':
        return `Within the town of ${e.name}.`;
      case 'dry':
        return `Weather: ${nf(e.temp)} °C, wind ${nf(e.wind)} m/s, no rain — fire spreads easily.`;
      case 'lowConfidence':
        return 'The satellite marked this point as uncertain: it may be a false signal (a hot surface, a reflection).';
    }
  },
  unknowns: {
    ignition: 'Who or what set it alight (a person, a cigarette, lightning, a strike) the satellite cannot see — only the heat.',
    oneDay: 'This is one archive day: 4–8 satellite passes; short fires between them do not show.',
    clouds: 'Clouds and smoke hide part of the fire, so there may be more fires nearby.',
    occupied: 'In occupied territory the cause cannot be checked on the ground.',
    smallFires: 'A single house fire shows from space only if it is big and hot.',
  },
  sources: 'Data: NASA FIRMS (VIIRS, MODIS), MODIS MCD12Q1 land cover, DeepState, Natural Earth.',
  satellite: 'Satellite',
};

export function useFireCauseText(): Words {
  return useI18n().lang === 'uk' ? uk : en;
}
