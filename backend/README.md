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
| `geo/` | Мапа: кордони, назви й міста (Natural Earth), межі областей і районів |
| `population/` | Населення міст світу 1975–2030 (GHSL) і народжуваність, смертність, міграція (Світовий банк) |
| `news/` | Докладні описи новин про природу: розділи статей Вікіпедії, фото, факти й переклади українською |
| `cache/` | Завантажені сирі дані (не в git): щоб другий запуск не качав усе знову |

Запуск з кореня репозиторію, наприклад:

```bash
python backend/live/build_live.py
python backend/war/build_war_events.py
```

Порядок для ударів і НПЗ: `build_war_events.py` → `build_war_details.py` (доповнює зброю й місця в
`war-events.json`); `build_refineries.py` → `build_refinery_texts.py` і `build_refinery_views.py`
(дописують тексти та знімки «до і після» в `refineries.json`).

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
