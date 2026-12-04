# Area report clarity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make every fact of the area report (`/area`) visible and understandable: distances from a
pin with a route and village borders, each fire with dates/duration/cause/news, four seasons with
comparisons, a flood zone and a "+N m" slider, and a "What is this?" panel with a picture under
every number.

**Architecture:** Everything stays in the browser, as the report is today: each new part is fetched on
its own and fails on its own. New data code lives in focused `src/data/*` modules with pure functions
under unit test; new UI lives in `src/components/area/*`; `pages/Area.tsx` only wires them. Static
things (soil photos, soil pros/cons, drawings) are in code.

**Tech Stack:** React 19, TypeScript, MapLibre GL 5, Vitest, Playwright; services: EFFIS WFS, NASA
FIRMS (GIBS MVT, existing), Open-Meteo Archive, AWS Terrain Tiles (terrarium), JRC GSW tiles
(existing), OSRM / Valhalla, Overpass (existing), Gemini with Google Search.

**Spec:** `docs/superpowers/specs/2026-12-04-area-report-clarity-design.md`

## Global Constraints

- All new copy in both languages: `uk` and `en` (`src/i18n/area.ts`, new `src/i18n/areaExplain.ts`).
- Every distance says it is measured "від центру ділянки" / "from the middle of the area" (or from the pin once moved).
- Nothing invented: missing data → "немає даних" / "невідомо", never a guess; causes are labelled "ймовірна".
- First screen (map, numbers, answers) must not wait for any new source.
- Photos: Wikimedia Commons, free licence, author + licence shown (`Photo` type of `src/data/photos.ts`).
- Climate seasons: Open-Meteo Archive, years 2021–2025 only; Kyiv's seasons static in code; My city cached in `localStorage`.
- Fires: EFFIS all years it has; FIRMS weekly sample stays 2 years and the risk badge says "за останні 2 роки".
- News links shown as Google gives them (domain as label) plus Google's search-suggestions block in a sandboxed `iframe`; text labelled "підсумок ШІ за новинами — перевірте за посиланнями".
- Work on branch `LuuFus/land-survey-data-clarification-901916`; commit per task; no push, merge or deploy.
- Commands run from `frontend/`: `npx vitest run <file>`, `npm test`, `npx tsc -b`, `npm run lint`.

## Review Focus

1. A source that is down or slow (EFFIS, OSRM+Valhalla, Open-Meteo, Overpass, Gemini) → only its block says "джерело зараз не відповідає"; the rest of the report works. (Tests: every parser returns `null`/`[]` on malformed input — Tasks 2, 3, 5, 6.)
2. No river near the area → the "+N m" slider is hidden with the reason; no big water → no "away from water" comparison. (Tests in Tasks 6 and 8.)
3. Southern hemisphere → winter is Jun–Aug. (Test in Task 6.)
4. A war-zone area with hundreds of EFFIS burns and many small fires → grouped by year, small ones collapsed into one line per year. (Test in Task 3.)
5. The pin dragged far from roads or into water → walk distance shown, route falls back to a straight line labelled "навпростець". (Test in Task 2.)

---

### Task 1: Distances from the pin, directions, places on the map

**Files:**
- Create: `frontend/src/data/areaPlaces.ts`, `frontend/src/data/areaPlaces.test.ts`
- Modify: `frontend/src/data/area.ts` (`Osm`, `osmAround`), `frontend/src/data/areaVerdict.ts` (house verdict uses `roadCrosses`/`powerCrosses`, adds `dir`), `frontend/src/i18n/area.ts`, `frontend/src/components/AreaMap.tsx`, `frontend/src/pages/Area.tsx`, `frontend/src/styles/ui.css`

**Interfaces:**
- Produces (`areaPlaces.ts`):
  - `type LatLon = { lat: number; lon: number }`
  - `type Compass = 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw'`
  - `bearingDeg(from: LatLon, to: LatLon): number` — 0 = north, clockwise, 0..360
  - `compass(deg: number): Compass`
  - `nearestOnLines(lines: LatLon[][], p: LatLon): { km: number; at: LatLon } | null` — distance to the segments (not only vertices)
  - `placesFrom(places: Place[], pin: LatLon): (Place & { km: number; dir: Compass })[]` — sorted by km
- Produces (`Osm` gains): `roads: LatLon[][]`, `power: LatLon[][]`, `coast: LatLon[][]`, `lakes: { name: string; km2: number; lat: number; lon: number }[]` (water=lake|reservoir ≥ 20 km² within the wide box), `roadCrosses: boolean`, `powerCrosses: boolean`; `roadKm`/`powerKm` now from the box centre.
- Produces (`AreaMap` props): `pin: LatLon`, `onPin: (p: LatLon) => void`, `places: { name: string; lat: number; lon: number; km: number }[]`

- [ ] **Step 1: Write failing tests** in `areaPlaces.test.ts`:
  - `bearingDeg({lat:50,lon:30},{lat:51,lon:30})` ≈ 0; to `{lat:50,lon:31}` ≈ 90 (±1); `compass(44)` = `'ne'`, `compass(350)` = `'n'`, `compass(225)` = `'sw'`.
  - `nearestOnLines([[{lat:50,lon:30},{lat:50,lon:31}]], {lat:50.01,lon:30.5}).km` ≈ 1.11 (±0.02) — the middle of a segment, not its ends.
  - `nearestOnLines([], p)` = `null`.
  - `placesFrom` of two places returns the nearer first with `dir` set.
- [ ] **Step 2: Run** `npx vitest run src/data/areaPlaces.test.ts` — expect FAIL (module missing).
- [ ] **Step 3: Implement `areaPlaces.ts`** (local equirectangular projection around `p`, point-to-segment distance).
- [ ] **Step 4: Run** the test — expect PASS.
- [ ] **Step 5: Extend `osmAround`**: keep road/power/river geometry points (already fetched with `out geom`) as `roads`/`power`; add `way["natural"="coastline"]` to the lines query and `nwr["water"~"^(lake|reservoir)$"]` (≥ 20 km² by bounds) to the around query; compute `roadKm`/`powerKm` from the centre with `nearestOnLines`, `roadCrosses`/`powerCrosses` when a line point lies in the box. Update the Photon fallback object with the new empty fields. Update `areaVerdict.test.ts` fixtures if the type change breaks them; `npx vitest run src/data/areaVerdict.test.ts` PASS.
- [ ] **Step 6: Copy.** `villageNear`/`villageAt`/`remote`/`road`/`power` say "від центру ділянки" and the direction word (uk: `пн`, `пн.-сх.`, `сх.`, `пд.-сх.`, `пд`, `пд.-зх.`, `зх.`, `пн.-зх.`; en: `N`…`NW`); `road`/`power` with crosses: "Через ділянку проходить дорога; від центру — X км". Stat label: `до населеного пункту X (від центру)`.
- [ ] **Step 7: Map.** `AreaMap`: a draggable `maplibregl.Marker` at `pin` (`dragend` → `onPin`), a "Повернути в центр" chip when moved; place labels as a GeoJSON symbol layer `"{name} · {km} км"`.
- [ ] **Step 8: Page.** `Area.tsx` holds `pin` state (reset to the centre on a new box); the People section lists `placesFrom(f.osm.places, pin).slice(0, 8)` as "Назва — 3,2 км на пн.-сх.", plus road and power lines recomputed from the pin with `nearestOnLines`; a note "Відстані — від шпильки на знімку; перетягніть її на свою точку".
- [ ] **Step 9: Verify** `npx tsc -b` and `npm test` pass.
- [ ] **Step 10: Commit** `git commit -m "Area: distances from a pin, directions, places on the map"`.

### Task 2: Route by road and the settlement's borders

**Files:**
- Modify: `frontend/src/data/areaPlaces.ts`, `frontend/src/data/areaPlaces.test.ts`, `frontend/src/components/AreaMap.tsx`, `frontend/src/pages/Area.tsx`, `frontend/src/i18n/area.ts`

**Interfaces:**
- Consumes: `LatLon`, `placesFrom` (Task 1).
- Produces:
  - `type Route = { km: number; minutes: number; walkKm: number; line: LatLon[]; source: 'osrm' | 'valhalla' | 'straight' }`
  - `parseOsrm(json: unknown, from: LatLon): Route | null` — `routes[0].distance/duration`, `geometry.coordinates` (geojson), `walkKm` = `waypoints[0].distance / 1000`
  - `decodePolyline(s: string, precision: 5 | 6): LatLon[]`, `parseValhalla(json: unknown, from: LatLon): Route | null` — `trip.summary.length` (km), `.time` (s), `legs[0].shape` (precision 6)
  - `straightRoute(from: LatLon, to: LatLon): Route`
  - `routeTo(from: LatLon, to: LatLon): Promise<Route>` — OSRM `https://router.project-osrm.org/route/v1/driving/{lon},{lat};{lon},{lat}?overview=full&geometries=geojson`, then Valhalla `https://valhalla1.openstreetmap.de/route?json=…` (`costing: 'auto'`), 12 s each, else `straightRoute`
  - `ringsFromWays(ways: LatLon[][]): LatLon[][]` — joins outer member ways end to end into closed rings
  - `settlementOutline(pin: LatLon, place: (Place & { km: number }) | null): Promise<{ name: string; rings: LatLon[][]; kind: 'admin' | 'residential' } | null>` — Overpass `is_in(pin)` → admin areas level 8–10 or `place`-tagged areas → `rel(pivot)` `out geom`; else `way["landuse"="residential"](around:1500, place)` `out geom`
- `AreaMap` props gain `route: Route | null`, `outline: LatLon[][] | null`.

- [ ] **Step 1: Failing tests:** `parseOsrm` on a fixture `{ routes:[{distance:5300,duration:420,geometry:{coordinates:[[30,50],[30.1,50.1]]}}], waypoints:[{distance:250}] }` → `{ km: 5.3, minutes: 7, walkKm: 0.25, source: 'osrm' }`; `parseOsrm({code:'NoRoute'})` = `null`; ``decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@', 5)`` = 3 points `38.5,-120.2 / 40.7,-120.95 / 43.252,-126.453` (Google's documented example); `straightRoute` has `source 'straight'` and 2-point line; `ringsFromWays` joins `[[a,b],[c,b],[c,a]]` (reversed middle way) into one closed ring of 4 points.
- [ ] **Step 2: Run** `npx vitest run src/data/areaPlaces.test.ts` — FAIL.
- [ ] **Step 3: Implement** the functions above.
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Wire:** after `osm` loads and whenever the pin settles (debounce 600 ms), if the nearest place is not around the pin (`km > 0.5`) call `routeTo(pin, nearest)`; call `settlementOutline(pin, nearest)`. Map: route line (`#ffd23f` dashed when `straight`), outline line (white, 2 px) with a translucent fill. Text in People: "Дорогою до X — 6,4 км, ~9 хв автом (від шпильки до дороги 250 м пішки)", or "навпростець 4,1 км — маршрут не знайдено"; "Ділянка в межах: X" / "Шпилька за межами населених пунктів". Sources line: "Маршрути — OSRM / Valhalla (дані OpenStreetMap)".
- [ ] **Step 6: Verify** `npx tsc -b`, `npm test`.
- [ ] **Step 7: Commit** `"Area: route by road to the nearest settlement and its borders"`.

### Task 3: Fire events — EFFIS, FIRMS, merging, durations

**Files:**
- Create: `frontend/src/data/areaFires.ts`, `frontend/src/data/areaFires.test.ts`
- Modify: `frontend/src/data/area.ts` (`firesIn` keeps the days), `AreaFacts`/`readArea` (new part `effis`)

**Interfaces:**
- Consumes: `LatLon` (Task 1), `detectionsNear`, `FireLayer` (`components/globe/mvt.ts`), `variableById.fires.imagery.satellites`.
- Produces:
  - `type FireDay = { date: string; pts: { lat: number; lon: number; frp: number; night: boolean }[] }`
  - `FireHistory` gains `days: FireDay[]` (only days with fire in the box)
  - `type FireLand = { forest: number; grass: number; crop: number; other: number }` — shares 0..1; EFFIS: forest = BROADLEA+CONIFER+MIXED+TRANSIT+SCLEROPH, grass = OTHERNATLC, crop = AGRIAREAS, other = ARTIFSURF+OTHERLC, each /100
  - `type AreaFire = { id: string; source: 'effis' | 'firms'; start: string; end: string; ha: number | null; land: FireLand | null; lat: number; lon: number; outline: LatLon[][] | null; firmsDays: string[]; detections: number; span?: { first: string; last: string; length: number } | null }`
  - `parseEffis(json: unknown, box: Box): AreaFire[]` — dates sliced to `YYYY-MM-DD`; Polygon and MultiPolygon; centroid; only features whose bounds touch the box; de-duplicated by `id`
  - `effisFires(box: Box): Promise<AreaFire[] | null>` — WFS 1.1.0 `typename=ms:modis.ba.poly` and `ms:effis.nrt.ba.poly`, `bbox={s},{w},{n},{e},EPSG:4326`, `outputformat=geojson`, `maxfeatures=500`; null when both fail
  - `firmsEvents(days: FireDay[], gapDays = 8, km = 5): AreaFire[]`
  - `mergeFires(effis: AreaFire[], firms: AreaFire[]): AreaFire[]` — a FIRMS event with a point inside an EFFIS outline and a date in [start − 3 d, end + 7 d] is folded into it (`firmsDays`, `detections`); result newest first
  - `isSmall(f: AreaFire): boolean` — `source === 'firms' && detections <= 3`
  - `byYear(fires: AreaFire[]): { year: number; big: AreaFire[]; small: { days: number; months: number[] } }[]` — years descending; big sorted by `ha` desc then date
  - `spanFromHits(dates: string[], hits: boolean[]): { first: string; last: string; length: number } | null` — length = last − first + 1 calendar days
  - `burnSpan(f: AreaFire): Promise<{ first: string; last: string; length: number } | null>` — daily FIRMS (all VIIRS layers on that date, from 2012) over EFFIS [start − 2, end + 5] or FIRMS [first sample − 6, last sample + 6], at most 40 days, hits inside the outline (or within 1 km of the event point)
  - `causeFromLand(land: FireLand | null): 'forest' | 'grass' | 'agri' | 'unknown'` — the share ≥ 0.5 wins
- `AreaFacts` gains `effis?: AreaFire[] | null` (`AreaPart` includes `'effis'`).

- [ ] **Step 1: Failing tests:** `parseEffis` on the Chornobyl fixture (`FIREDATE '2020-04-08 00:00:00'`, `FINALDATE '2020-04-30 00:00:00'`, `AREA_HA '11075'`, CONIFER 52.2, MIXED 22.9, BROADLEA 0.57, OTHERNATLC 19.8, AGRIAREAS 4.33) → `start '2020-04-08'`, `end '2020-04-30'`, `ha 11075`, `land.forest` ≈ 0.757, `causeFromLand(land)` = `'forest'`; `parseEffis({})` and `parseEffis('x')` = `[]`; `firmsEvents` merges days 7 days apart at 2 km into one event and keeps a day 40 days later apart; `mergeFires` folds a FIRMS event inside the outline and keeps one outside; `byYear` with 1 EFFIS burn and 5 single-detection FIRMS events in 2024 (Apr, Aug) → `{ year: 2024, big: [1 item], small: { days: 5, months: [4, 8] } }`; `spanFromHits(['2020-04-06'…'2020-04-10'], [f,t,t,f,t])` → `{ first '2020-04-07', last '2020-04-10', length 4 }`, all false → `null`.
- [ ] **Step 2: Run** `npx vitest run src/data/areaFires.test.ts` — FAIL.
- [ ] **Step 3: Implement** `areaFires.ts`; change `firesIn` to collect `days` (points inside the box, not `low`).
- [ ] **Step 4: Run** — PASS; `npx vitest run src/data/areaVerdict.test.ts` PASS (fixtures get `days: []`).
- [ ] **Step 5: Wire** `readArea`: `run('effis', effisFires(b))`.
- [ ] **Step 6: Commit** `"Area: fire events from EFFIS and FIRMS with their dates"`.

### Task 4: The fires section

**Files:**
- Create: `frontend/src/components/area/FireList.tsx`
- Modify: `frontend/src/pages/Area.tsx`, `frontend/src/components/AreaMap.tsx` (burn outlines), `frontend/src/i18n/area.ts`, `frontend/src/styles/ui.css`

**Interfaces:**
- Consumes: `AreaFire`, `mergeFires`, `firmsEvents`, `byYear`, `burnSpan`, `causeFromLand` (Task 3); `fireReport` (`data/fireFacts.ts`, `{ kind: 'archive', date, lat, lon }`); `useFireCauseText` (`i18n/fireCause.ts`) for cause names and evidence sentences; `placesFrom` (Task 1) to name the nearest settlement.
- Produces: `FireList({ fires: AreaFire[]; places; onShow(id: string): void })`; `AreaMap` prop `burns: { id: string; year: number; rings: LatLon[][] }[]` and a legend toggle "Згарища".

- [ ] **Step 1: UI.** Badge stays, its note becomes "за останні 2 роки (NASA FIRMS, раз на тиждень)". Below: per year a heading, then each big fire as a card: "14–17 квітня 2020 · 395 га · степ і луки 96%"; "Горіло: N днів (бачив супутник VIIRS)" once `span` is known (auto for the 3 largest, otherwise a "Скільки тривала?" button); "Ймовірна причина: …" from `fireReport` on the first FIRMS day (or the start date) at the fire point, else from `causeFromLand`, else "невідома"; source line `EFFIS (Copernicus)` or `NASA FIRMS`; "Показати на знімку" → `onShow`. Small fires: one line per year "Малі пожежі: 5 днів (квітень, серпень) — площа невелика, точно невідома". More than 6 big fires in a year → "ще N пожеж" collapse.
- [ ] **Step 2: Map:** EFFIS outlines as a line layer (orange `#ff7a2f`), with the year label; `onShow` fits the map to that outline.
- [ ] **Step 3: Verify** in the browser on `/area?b=51.25,29.6,51.45,30.2` (Chornobyl zone): the April 2020 fire is listed with its dates and area; `npx tsc -b`.
- [ ] **Step 4: Commit** `"Area: every fire with its dates, size, what burned and the likely cause"`.

### Task 5: "Find in the news" (Gemini with Google Search)

**Files:**
- Modify: `frontend/src/data/gemini.ts`, create `frontend/src/data/gemini.test.ts` (or extend an existing one), `frontend/src/components/area/FireList.tsx`, `frontend/src/i18n/area.ts`

**Interfaces:**
- Produces:
  - `type NewsAnswer = { text: string; model: string; links: { uri: string; domain: string }[]; suggestions: string | null }`
  - `parseGrounded(json: unknown, model: string): NewsAnswer | null` — text from `candidates[0].content.parts`, links from `candidates[0].groundingMetadata.groundingChunks[].web.{uri,title}` (title as domain, unique by uri), `suggestions` from `groundingMetadata.searchEntryPoint.renderedContent`
  - `findFireNews(key: string, q: { place: string; country: string | null; start: string; end: string; ha: number | null }, lang: 'uk' | 'en'): Promise<NewsAnswer>` — same `call`/`model` as `askGemini`, body with `tools: [{ google_search: {} }]`; the prompt asks for news about a fire near `place` in those dates, the cause only as the news state it, and "нічого не знайдено" when none
- [ ] **Step 1: Failing test:** `parseGrounded` on a fixture with 2 chunks (one duplicate uri) → 2 → 1 link `{ uri, domain: 'suspilne.media' }`, `suggestions` = the rendered HTML; on `{}` → `null`.
- [ ] **Step 2: Run** `npx vitest run src/data/gemini.test.ts` — FAIL. **Step 3: Implement.** **Step 4: Run** — PASS.
- [ ] **Step 5: UI:** on each big fire card "Знайти в новинах" (no key → link to `#area-ask`); the answer under the card: label "Підсумок ШІ за новинами — перевірте за посиланнями", the text, links as `domain ↗` (`target=_blank rel=noreferrer`), suggestions in `<iframe sandbox="allow-popups allow-popups-to-escape-sandbox" srcDoc={suggestions}>`; errors reuse `t.errors`.
- [ ] **Step 6: Verify** `npx tsc -b`, `npm test`. **Step 7: Commit** `"Area: find news about a fire with Gemini and Google Search"`.

### Task 6: Seasons data and comparisons

**Files:**
- Create: `frontend/src/data/seasons.ts`, `frontend/src/data/seasons.test.ts`

**Interfaces:**
- Consumes: `LatLon` (Task 1), `Osm` (`coast`, `lakes`, Task 1), `countryAt` (`data/geo.ts`).
- Produces:
  - `const SEASON_FROM = '2021-01-01'`, `const SEASON_TO = '2025-12-31'`
  - `type Daily = { time: string[]; tmax: number[]; tmin: number[]; precip: number[]; snow: number[] }`
  - `parseDaily(json: unknown): Daily | null`; `dailyAt(p: LatLon): Promise<Daily | null>` — `https://archive-api.open-meteo.com/v1/archive?latitude=…&longitude=…&start_date=SEASON_FROM&end_date=SEASON_TO&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,snowfall_sum&timezone=auto`
  - `type SeasonId = 'winter' | 'spring' | 'summer' | 'autumn'`
  - `type SeasonStats = { day: number; night: number; rain: number; rainyDays: number; snowDays: number; dryRun: number }` — means of tmax/tmin; rain and rainy days (≥ 1 mm) and snow days (snowfall ≥ 1 cm) per season per year; `dryRun` = median over years of the longest run of days < 1 mm in that season
  - `type ClimateYear = { seasons: Record<SeasonId, SeasonStats>; months: { rain: number; rainyDays: number; day: number; night: number }[]; wettest: number; driest: number; lastFrost: string | null; firstFrost: string | null; years: number }` — months per year; frost = tmin < 0, `MM-DD` medians (spring frost before Jul 1, autumn after; southern hemisphere mirrored)
  - `climateYear(d: Daily, southern: boolean): ClimateYear` — winter = Dec–Feb (Jun–Aug when `southern`)
  - `fromPower(c: Climate): ClimateYear` — fallback from NASA POWER months (`rainyDays`, `snowDays`, `dryRun` = NaN)
  - `seasonDiff(a: ClimateYear, b: ClimateYear): Record<SeasonId, { day: number; night: number; rain: number }>` — a − b
  - `bigWaterNear(osm: Osm, c: LatLon): { name: string; at: LatLon; kind: 'sea' | 'lake' } | null` — coast within 10 km (`nearestOnLines`), or a lake/reservoir ≥ 20 km² whose centre is within 10 km + its radius
  - `awayFromWater(c: LatLon, water: LatLon, km = 50): LatLon[]` — the point `km` from `c` straight away from `water`, then ±30°, ±60°
  - `farPoint(c: LatLon, water: LatLon): Promise<LatLon | null>` — the first candidate on land (`countryAt` non-null)
  - `const KYIV_CLIMATE: ClimateYear` — computed once with `climateYear(await dailyAt({lat:50.45,lon:30.52}), false)` and pasted, comment says how
  - `climateCached(p: LatLon): Promise<ClimateYear | null>` — `localStorage` key `esd-climate:{lat.toFixed(2)},{lon.toFixed(2)}:{SEASON_TO}`

- [ ] **Step 1: Failing tests** with a synthetic `Daily` of 2 years (365+365 days): winter tmax −2, summer tmax 25, rain 2 mm every 3rd day in summer and 0 in winter → `seasons.summer.day` = 25, `seasons.summer.rainyDays` ≈ 30.7 (92/3 per year), `seasons.winter.rainyDays` = 0, `seasons.winter.dryRun` = 90 (±1), `driest` is a winter month; the same series with `southern = true` → `seasons.winter.day` = 25; `parseDaily({})` = `null`; `seasonDiff` signs; `awayFromWater({lat:46,lon:33},{lat:45.9,lon:33})[0]` is north of `c` and ≈ 50 km away; `bigWaterNear` with no coast and a 5 km² lake → `null`.
- [ ] **Step 2: Run** `npx vitest run src/data/seasons.test.ts` — FAIL. **Step 3: Implement** (and paste `KYIV_CLIMATE` from a one-off run). **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `"Area: seasons from daily data, comparisons away from water and with a city"`.

### Task 7: The climate section

**Files:**
- Create: `frontend/src/components/area/Seasons.tsx`
- Modify: `frontend/src/pages/Area.tsx` (replace `ClimateChart`), `frontend/src/i18n/area.ts`, `frontend/src/styles/ui.css`

**Interfaces:**
- Consumes: Task 6 exports; `useMyCity` (`data/city.ts`); `f.osm`, `box`.
- Produces: `Seasons({ mine: ClimateYear | null; source: 'era5' | 'power'; far: { climate: ClimateYear; water: string; km: number } | null; city: { name: string; climate: ClimateYear } | null; nf })`, and `MonthChart({ months, labels, nf })` (rain bars with rainy days above, day and night lines).

- [ ] **Step 1:** Load in `Area.tsx` after the first screen: `dailyAt(centre)` → `climateYear`; if `bigWaterNear` → `farPoint` → `dailyAt` → `climateYear`; city = `useMyCity()` → `climateCached`, else `KYIV_CLIMATE` named "Київ". On failure → `fromPower(f.climate)` with a note.
- [ ] **Step 2:** Four cards (winter, spring, summer, autumn): "вдень ~X °C, вночі ~Y °C", "опадів Z мм, дощових днів N", "сніг N днів" (winter, when > 0), "найдовше без дощу ~N днів"; under each the comparisons: "біля води (Каховське вдсх.) на 1,5° тепліше вночі, ніж за 50 км від неї", "на 2° тепліше вдень, ніж у Києві". A line: "Найбільше дощів — у червні (N днів), найсухіше — у серпні; останній весняний заморозок ~12 квітня, перший осінній ~18 жовтня". The existing POWER summary paragraph stays above. Source line: "ERA5 (Open-Meteo), 2021–2025".
- [ ] **Step 3: Verify** in the browser on a coastal area `/area?b=46.45,30.65,46.55,30.8` (Odesa coast): the "away from water" comparison shows; `npx tsc -b`.
- [ ] **Step 4: Commit** `"Area: four seasons, when it rains, and how it compares"`.

### Task 8: Flood zone and the "+N m" slider

**Files:**
- Create: `frontend/src/data/floodZone.ts`, `frontend/src/data/floodZone.test.ts`
- Modify: `frontend/src/components/AreaMap.tsx`, `frontend/src/pages/Area.tsx`, `frontend/src/i18n/area.ts`, `frontend/src/styles/ui.css`

**Interfaces:**
- Consumes: `f.osm.river.points` (bed), `LatLon`.
- Produces:
  - `gswClass(alpha: number, blue: number): 'always' | 'sometimes' | 'none'` — alpha 0 → none; occurrence = blue/255·100; ≥ 75 → always; > 0 → sometimes
  - `recolorGsw(px: Uint8ClampedArray): void` — always `rgba(31,78,156,0.8)`, sometimes `rgba(94,200,242,0.7)`, none transparent
  - `terrariumHeight(r: number, g: number, b: number): number` — `r*256 + g + b/256 − 32768`
  - `tileLatLon(z: number, x: number, y: number, px: number, py: number, size = 256): LatLon`
  - `floodPaint(dem: Uint8ClampedArray, tile: { z: number; x: number; y: number }, bed: { lat: number; lon: number; h: number }[], rise: number, out: Uint8ClampedArray): void` — per pixel: nearest bed point within 10 km; blue `rgba(40,110,255,0.55)` where height < bed.h + rise; else transparent
  - `bedHeights(points: LatLon[]): Promise<{ lat: number; lon: number; h: number }[] | null>` — the bed from the same terrarium tiles (z 12)
  - `registerAreaProtocols(): void` — idempotent `maplibregl.addProtocol('gswzone', …)` (fetch the GSW occurrence tile, `recolorGsw`) and `'flood'` (`flood://{z}/{x}/{y}?k={key}&rise={m}`, bed from a module map keyed by `k`, DEM `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png`, maxzoom 14)
- `AreaMap` props: `floodBed: { lat: number; lon: number; h: number }[] | null`, plus its own `zone` and `rise` state; the button "Вода 1984–2021" is replaced by "Зона повеней" with a legend (two swatches + "1984–2021, JRC") and, when `floodBed` is set, a range input 0–10 m labelled "Вода піднялась на N м над річкою".

- [ ] **Step 1: Failing tests:** `gswClass(0,255)` = none, `(255,200)` = always, `(255,30)` = sometimes; `terrariumHeight(128,0,0)` = 0, `(128,100,128)` = 100.5; `floodPaint` on a 2×2 DEM tile `[99,101,103,120]` m with one bed point h=100 and rise 2 paints the first two pixels and not the last two; with `bed = []` paints nothing.
- [ ] **Step 2: Run** `npx vitest run src/data/floodZone.test.ts` — FAIL. **Step 3: Implement.** **Step 4: Run** — PASS.
- [ ] **Step 5: Wire:** page computes `bedHeights(f.osm.river.points)` when the river is within 10 km; else the slider is replaced by "Річки ближче 10 км немає — повзунок не потрібен". Note under the slider: "Орієнтовно: висоти з точністю кілька метрів; це не прогноз повені". Water section text `waterMapNote` updated to point at both tools.
- [ ] **Step 6: Verify** in the browser on `/area?b=46.7,32.55,46.8,32.7` (Dnipro near Kherson): the zone shows two blues with a legend, the slider paints more land as it rises. `npx tsc -b`.
- [ ] **Step 7: Commit** `"Area: flood zone with a legend and a water-rise slider"`.

### Task 9: The height picture

**Files:**
- Create: `frontend/src/components/area/HeightPicture.tsx`, `frontend/src/components/area/heightPicture.test.ts` (pure helper only — put the helper in `frontend/src/data/heightRefs.ts` so the node test environment can import it)
- Modify: `frontend/src/pages/Area.tsx` (water section), `frontend/src/i18n/area.ts`

**Interfaces:**
- Produces: `type HeightRef = 'house9' | 'motherland' | 'hoverla'`, `const REF_M: Record<HeightRef, number> = { house9: 30, motherland: 102, hoverla: 2061 }`, `pickReference(maxH: number): HeightRef` (house9 ≤ 150 m, motherland ≤ 600 m, else hoverla); `HeightPicture({ min: number; max: number; river: number | null; rise?: number })` — an SVG: sea level line at 0, the area's ground from min to max, the river line with bands +3 m / +8 m when known, the reference drawn to scale with its label ("9-поверхівка, ~30 м"); below-sea areas drawn under the line.
- [ ] **Step 1: Failing test** for `pickReference(120)` = `'house9'`, `(400)` = `'motherland'`, `(1500)` = `'hoverla'`. **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Run** — PASS.
- [ ] **Step 5:** Show it in the water section and keep it importable for Task 10. **Step 6: Commit** `"Area: a drawing of the height above sea and the river"`.

### Task 10: "What is this?" panels and soil photos

**Files:**
- Create: `frontend/src/components/area/Explain.tsx`, `frontend/src/i18n/areaExplain.ts`, `frontend/src/data/soilPhotos.ts`, `frontend/src/data/soilPhotos.test.ts`
- Modify: `frontend/src/data/areaVerdict.ts` (export `WRB_GROUPS: string[]` = the keys of `WRB`), `frontend/src/pages/Area.tsx` (stat cards), `frontend/src/styles/ui.css`

**Interfaces:**
- Consumes: `Photo`, `photoUrl`, `photoPage` (`data/photos.ts`); `HeightPicture` (Task 9); `wrbName` (`i18n/area.ts`).
- Produces: `soilPhotos: Partial<Record<string, Photo>>`; `SOIL_TRAITS: Record<string, { plus: Text[]; minus: Text[]; where: Text }>` in `areaExplain.ts` with every key of `WRB_GROUPS`; `ScaleBar({ value: number; min: number; max: number; stops: { at: number; label: string }[] })`; `Explain({ id: StatId; facts; wrb; nf })` with `type StatId = 'height' | 'rain' | 'temp' | 'humus' | 'soilType' | 'fires' | 'village' | 'water' | 'green' | 'sun'`.
- [ ] **Step 1: Failing tests:** every `WRB_GROUPS` key has `SOIL_TRAITS` with ≥ 1 plus and ≥ 1 minus in both languages; every `soilPhotos` entry has non-empty `file`, `author`, `license` and its licence matches `/CC|Public domain|PD/i`.
- [ ] **Step 2: Run** `npx vitest run src/data/soilPhotos.test.ts` — FAIL.
- [ ] **Step 3: Content.** Find one soil-profile photo per group on Commons (prefer "ISRIC monolith" and profile photos; check each file page for author and licence; skip groups without a free photo). Write pros/cons for all 32 groups (for a garden/field and for building: e.g. kastanozem — plus: fertile, holds nutrients, easy to work; minus: little rain, needs irrigation, can be salty deeper down; where: dry steppes of southern Ukraine, Kazakhstan, Mongolia).
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: UI.** Each stat card gets a "Що це?" button (`aria-expanded`); one panel open at a time, full-width under the card row: height → `HeightPicture`; rain → `ScaleBar` 0–1500 mm (пустеля 250, степ 450, Київ ~620, вологий ліс 1500); temp → text against Kyiv's mean; humus → `ScaleBar` 0–40 g/kg (бідний 5, середній 10, родючий 20, чорнозем 30); soil type → photo + plus/minus + where + credit; fires → text + link `#area-fire`; village → text + link `#area-map`; water → zone legend + text; green → `ScaleBar` 0–1 (голо 0.1, степ улітку 0.3, поле 0.5, ліс 0.8); sun → "1 кВт панелей ≈ N кВт·год на рік ≈ M% того, що споживає звичайна квартира (~2000 кВт·год)". The `wrb` answer sentence links to the soil panel.
- [ ] **Step 6: Verify** `npx tsc -b`, `npm test`; browser: open several panels.
- [ ] **Step 7: Commit** `"Area: what each number means, with pictures and soil photos"`.

### Task 11: Sources, Gemini facts, end-to-end check

**Files:**
- Modify: `frontend/src/components/Sources.tsx`, `frontend/src/pages/Area.tsx` (`factsText`, `method` copy), `frontend/src/i18n/area.ts`, `frontend/e2e/site.spec.ts`, `README.md`, `README.en.md` (the area section)

- [ ] **Step 1:** `Sources.tsx` (maps group, area items): EFFIS (`https://forest-fire.emergency.copernicus.eu/`), Open-Meteo Historical (ERA5, `https://open-meteo.com/en/docs/historical-weather-api`), AWS Terrain Tiles (`https://registry.opendata.aws/terrain-tiles/`), OSRM (`https://project-osrm.org/`) and Valhalla (`https://valhalla.github.io/valhalla/`), soil profile photos (ISRIC on Wikimedia Commons, `https://www.isric.org/`), Gemini + Google Search (extend the Gemini item).
- [ ] **Step 2:** `factsText` adds: seasons (day/night, rain, rainy days), fires with dates and areas (first 10), the route, the settlement outline name. `method` copy mentions EFFIS, ERA5 2021–2025, terrain tiles, OSRM.
- [ ] **Step 3:** e2e `an area…` test: also expect `.area-seasons` cards (4), the "Зона повеней" button, a "Що це?" button that opens a panel. Run `npx playwright test -g "an area"`.
- [ ] **Step 4:** Full check: `npx tsc -b`, `npm run lint`, `npm test`, the e2e area tests; browser pass over the five areas of the spec's check list (Kherson/Dnipro, Chornobyl, Odesa coast, an area outside Europe e.g. `/area?b=-15.6,-56.2,-15.4,-56.0`, a remote place).
- [ ] **Step 5: Commit** `"Area: new sources listed, Gemini knows the new facts, tests"`.
