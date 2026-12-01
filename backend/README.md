# Backend: дані сайту

Сайт статичний: сервера немає. Бекенд — це Python-скрипти, які збирають дані з відкритих джерел,
перевіряють і готують їх у файли `frontend/public/data/`, а сайт читає ці файли в браузері.
Живі дані (погода, пожежі, повітря, радіація) раз на годину збирає GitHub Actions
(`.github/workflows/pages.yml`), решту запускають вручну, коли треба оновити.

| Папка | Що там |
|---|---|
| `live/` | Живі дані щогодини: прогноз NOAA GFS, пожежі NASA FIRMS, повітря, радіація (`build_live.py`, читач GRIB2) |
| `climate/` | Клімат і атмосфера: температура GISTEMP, озонова діра, NO₂ (OMI), рослинність і нагрів MODIS |
| `fires/` | Пожежі: щоденні карти й історії великих пожеж з архівів FIRMS |
| `war/` | Війна: лінія фронту й хронологія окупації (DeepState), окуповані громади, удари Росії з повними описами, зброя і її склад (ГУР), удари по НПЗ |
| `geo/` | Мапа: кордони, назви й міста (Natural Earth), межі областей і районів; ґрунти світу для дослідження ділянки (ISRIC SoilGrids, `build_soil.py`) |
| `population/` | Населення міст світу 1975–2030 (GHSL) і народжуваність, смертність, міграція (Світовий банк) |
| `news/` | Докладні описи новин про природу: розділи статей Вікіпедії, фото, факти й переклади українською |
| `cache/` | Завантажені сирі дані (не в git): щоб другий запуск не качав усе знову |

## Як запустити

Окремо «вмикати» бекенд не треба: це не сервер. Скрипт один раз збирає дані, записує файли в
`frontend/public/data/` і завершується. Сайт потім просто читає ці файли.

**1. Один раз: Python і пакети.** Потрібен Python 3.12 або новіший (https://www.python.org/downloads/,
при встановленні поставте галочку «Add python.exe to PATH»). Далі в терміналі з кореня репозиторію:

```bash
python -m pip install -r backend/requirements.txt
```

**2. Ключі (лише для деяких скриптів).** Скопіюйте `backend/.env.example` у `backend/.env` і вставте
токени туди (цей файл не потрапляє в git). Удари, НПЗ, економіка й фото працюють і без ключів.

**3. Запуск — завжди з кореня репозиторію**, по одному скрипту:

```bash
# Удари Росії по Україні: статті Вікіпедії → повні описи → звіти Повітряних сил
python backend/war/build_war_events.py
python backend/war/build_war_details.py
python backend/war/build_air_force.py

# НПЗ: список ударів → тексти → знімки «до і після» → фото заводів і з публікацій
python backend/war/build_refineries.py
python backend/war/build_refinery_texts.py
python backend/war/build_refinery_views.py
python backend/war/build_refinery_photos.py

# Економіка Росії (після НПЗ: бере з них удари щомісяця)
python backend/war/build_russia_economy.py

# Ґрунти світу для дослідження ділянки (один раз, ~20 хв: 18 карт SoilGrids по ~10 МБ)
python backend/geo/build_soil.py

# Живі дані (погода, пожежі): на сайті їх щогодини оновлює GitHub Actions, вручну — для перевірки
python backend/live/build_live.py
```

Перший запуск довгий (від кількох хвилин до години: скрипти качають статті, знімки й звіти).
Завантажене лишається в `backend/cache/`, тож повторний запуск швидкий.

**4. Подивитися результат:** у папці `frontend` виконайте `npm ci` (один раз) і `npm run dev`, потім
відкрийте http://localhost:5173. Щоб зміни потрапили на сайт, закомітьте файли з `frontend/public/data/`
і злийте їх у `main`: GitHub Actions збере й опублікує сайт сам.

Ключі (не потрапляють у git, див. `.env.example`): `backend/.env` — токен NASA Earthdata для NO₂ і MODIS;
`backend/token.env` (рядок `FIRMS_MAP_KEY=...`) — ключ FIRMS для перевірки ударів по НПЗ після річних архівів.

---

# Backend: the site's data

The site is static, with no server. The backend is Python scripts that collect data from open sources,
check it and prepare it as files in `frontend/public/data/`, which the site reads in the browser.
Live data (weather, fires, air, radiation) is rebuilt every hour by GitHub Actions; the rest is run by
hand when it needs updating. Folders: `live/`, `climate/`, `fires/`, `war/`, `geo/`, `population/`, `news/`,
`cache/` (raw downloads, not in git). Keys stay out of git: `backend/.env` (NASA Earthdata) and
`backend/token.env` (`FIRMS_MAP_KEY=...`).

To run it: install Python 3.12+, then `python -m pip install -r backend/requirements.txt`, and run each
script from the repository root (`python backend/war/build_war_events.py` and so on, in the order given
above). Each writes its files into `frontend/public/data/` and exits; `npm run dev` in `frontend` shows
the result at http://localhost:5173, and merging into `main` publishes it.
