"""What the Ukrainian Air Force reported about each Russian attack, joined to the war events, and
the facts the event's articles give that the map needs.

For each massive attack (kind "mass"):
  - how many missiles and drones of each model were launched and shot down, how many places were
    hit, and the reports this comes from;
  - where they were launched from (the Air Force names regions, airfields and seas); where neither
    the reports nor the articles name a place, the usual launch areas of the weapons used, marked
    as approximate;
  - the towns hit that the article names (section titles, the lead, the Air Force's main target),
    and the mark of a nationwide attack moved from the middle of Ukraine to the town hit hardest;
  - what the article says happened to the power grid, and the regions it names.
For single strikes: the usual launch areas of their weapons (approximate), and their power facts.
Also the month-by-month totals of drones and missiles launched and shot down since October 2022.

Sources:
  - Petro Ivaniuk, "Massive Missile Attacks on Ukraine" (Kaggle, CC BY-NC-SA 4.0), compiled by hand
    from the reports of the Air Force Command of the Armed Forces of Ukraine and the General Staff
    on Facebook and Telegram: https://www.kaggle.com/datasets/piterfm/massive-missile-attacks-on-ukraine
  - The war events and their accounts (Wikipedia, CC BY-SA 4.0), built by build_war_events.py and
    build_war_details.py.
  - Natural Earth populated places (public domain), as frontend/public/data/geo/cities.json.

Output:
  frontend/public/data/ukraine/war-events.json   (each event gains "af", "energy", "mainPlace")
  frontend/public/data/ukraine/war-details/*.json (targets and launches added)
  frontend/public/data/ukraine/air-force.json    (monthly totals)

Usage (from the repository root, after build_war_details.py):
    python backend/war/build_air_force.py
"""

from __future__ import annotations

import csv
import io
import json
import re
import sys
import urllib.request
import zipfile
from collections import defaultdict
from datetime import date, datetime, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from war.build_war_details import NOT_THIS_ATTACK, in_crimea, weapons_in  # noqa: E402
from war.build_war_events import UK_MONTHS, split_sentences  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "frontend" / "public" / "data"
EVENTS = DATA / "ukraine" / "war-events.json"
DETAILS = DATA / "ukraine" / "war-details"
CITIES = DATA / "geo" / "cities.json"
OUT_MONTHS = DATA / "ukraine" / "air-force.json"
CACHE = ROOT / "backend" / "cache" / "air-force"
KAGGLE = "https://www.kaggle.com/api/v1/datasets/download/piterfm/massive-missile-attacks-on-ukraine"
DATASET_PAGE = "https://www.kaggle.com/datasets/piterfm/massive-missile-attacks-on-ukraine"

# ---------- the Air Force reports ----------

# Reconnaissance drones and unnamed ones: not part of an attack's count.
NOT_COUNTED = re.compile(r"Orlan|ZALA|Supercam|Reconnaissance|Unknown UAV|Merlin|Forpost|Mohajer|Eleron|Granat|Картограф|Привет|Фенікс", re.I)

# One model as the reports spell it → the site's weapon (backend/war/build_weapons.py).
MODEL_WEAPON = {
    "Shahed-136/131": "shahed",
    "Geran-2": "shahed",
    "Geran-3": "geran3",
    "Geran-4": "geran4",
    "Geran-5": "geran5",
    "Banderol": "banderol",
    "Banderol/Dan-T": "banderol",
    "Молнія": "molniya",
    "Lancet": "lancet",
    "Orion": "orion",
    "X-101/X-555": "kh101",
    "Kalibr": "kalibr",
    "Iskander-M": "iskander",
    "Iskander-M/KN-23": "iskander",
    "KN-23": "kn23",
    "Iskander-K": "iskanderk",
    "X-47 Kinzhal": "kinzhal",
    "X-22": "kh22",
    "X-32": "kh22",
    "X-59": "kh59",
    "X-69": "kh59",
    "X-59/X-69": "kh59",
    "X-59MK2": "kh59",
    "C-300": "s300",
    "C-400": "s300",
    "C-300/C-400": "s300",
    "3M22 Zircon": "zircon",
    "3M22 Zircon/P-800 Oniks": "zircon",
    "P-800 Oniks": "oniks",
    "Aerial Bomb": "bomb",
}
# Models the site has no page for: their own names.
MODEL_NAME = {
    "X-31": {"uk": "Х-31", "en": "Kh-31"},
    "X-31P": {"uk": "Х-31П", "en": "Kh-31P"},
    "X-31PD": {"uk": "Х-31ПД", "en": "Kh-31PD"},
    "X-35": {"uk": "Х-35", "en": "Kh-35"},
    "X-35Y": {"uk": "Х-35У", "en": "Kh-35U"},
    "Ballistic Missile": {"uk": "балістичні ракети", "en": "ballistic missiles"},
    "Intercontinental Ballistic Missile": {"uk": "міжконтинентальна балістична ракета", "en": "intercontinental ballistic missile"},
    "Unknown Missile": {"uk": "ракети невідомого типу", "en": "missiles of unknown type"},
    "GBU": {"uk": "керовані бомби", "en": "guided bombs"},
    "Kub": {"uk": "Куб", "en": "Kub"},
}
DRONE = re.compile(r"Shahed|Geran|Lancet|Orion|Молнія|UAV|Kub\b|Gerbera", re.I)

# The places the reports name, with the point the map draws (an oblast at its centre, an airfield
# or a sea at the usual launch area): approximate, as the map says.
AF_PLACE: dict[str, tuple[str, str, float, float]] = {
    "Kursk oblast": ("Курська обл.", "Kursk Oblast", 51.73, 36.19),
    "Primorsko-Akhtarsk": ("Приморсько-Ахтарськ", "Primorsko-Akhtarsk", 46.05, 38.17),
    "Oryol oblast": ("Орловська обл.", "Oryol Oblast", 52.97, 36.07),
    "Millerovo": ("Міллерово", "Millerovo", 48.92, 40.39),
    "Bryansk oblast": ("Брянська обл.", "Bryansk Oblast", 53.25, 34.37),
    "Bryansk oblast, Seshcha": ("Сещa (Брянська обл.)", "Seshcha (Bryansk Oblast)", 53.72, 33.34),
    "Chauda, Crimea": ("мис Чауда (Крим)", "Cape Chauda (Crimea)", 45.0, 35.83),
    "Hvardiiske, Crimea": ("Гвардійське (Крим)", "Hvardiiske (Crimea)", 45.11, 33.98),
    "Hvardiiske": ("Гвардійське (Крим)", "Hvardiiske (Crimea)", 45.11, 33.98),
    "Crimea": ("окупований Крим", "occupied Crimea", 45.3, 34.4),
    "Dzhankoi, Crimea": ("Джанкой (Крим)", "Dzhankoi (Crimea)", 45.71, 34.39),
    "Balaklava, Crimea": ("Балаклава (Крим)", "Balaklava (Crimea)", 44.5, 33.6),
    "Kacha, Crimea": ("Кача (Крим)", "Kacha (Crimea)", 44.78, 33.55),
    "Sevastopol, Crimea": ("Севастополь", "Sevastopol", 44.6, 33.52),
    "Belbek, Crimea": ("Бельбек (Крим)", "Belbek (Crimea)", 44.69, 33.57),
    "Cape Tarkhankut, Crimea": ("мис Тарханкут (Крим)", "Cape Tarkhankut (Crimea)", 45.35, 32.5),
    "Donetsk oblast": ("окупована Донеччина", "occupied Donetsk Oblast", 48.0, 37.8),
    "Luhansk oblast": ("окупована Луганщина", "occupied Luhansk Oblast", 48.57, 39.31),
    "Zaporizhzhia oblast": ("окупована Запорізька обл.", "occupied Zaporizhzhia Oblast", 46.85, 35.37),
    "Zaporizhzhia oblast, Prymorsk": ("Приморськ (Запорізька обл.)", "Prymorsk (Zaporizhzhia Oblast)", 46.73, 36.35),
    "Kherson oblast": ("окупована Херсонщина", "occupied Kherson Oblast", 46.45, 33.75),
    "Berdiansk": ("Бердянськ", "Berdiansk", 46.76, 36.79),
    "Tokmak": ("Токмак", "Tokmak", 47.25, 35.7),
    "Melitopol": ("Мелітополь", "Melitopol", 46.84, 35.37),
    "Black Sea": ("Чорне море", "Black Sea", 44.1, 36.2),
    "Bleak Sea": ("Чорне море", "Black Sea", 44.1, 36.2),
    "Black Sea, Novorossiysk": ("Чорне море біля Новоросійська", "Black Sea off Novorossiysk", 44.6, 37.6),
    "Black Sea, Anapa": ("Чорне море біля Анапи", "Black Sea off Anapa", 44.85, 37.1),
    "Black Sea, Feodosia": ("Чорне море біля Феодосії", "Black Sea off Feodosia", 44.95, 35.5),
    "Black Sea, Yalta": ("Чорне море біля Ялти", "Black Sea off Yalta", 44.35, 34.2),
    "Sea of Azov": ("Азовське море", "Sea of Azov", 46.0, 36.8),
    "eastern coast of Sea of Azov": ("східне узбережжя Азовського моря", "eastern coast of the Sea of Azov", 46.3, 38.0),
    "Yeysk": ("Єйськ", "Yeysk", 46.71, 38.27),
    "Taganrog": ("Таганрог", "Taganrog", 47.21, 38.9),
    "Krasnodar Krai": ("Краснодарський край", "Krasnodar Krai", 45.04, 38.98),
    "Rostov oblast": ("Ростовська обл.", "Rostov Oblast", 47.9, 40.1),
    "Morozovsk": ("Морозовськ", "Morozovsk", 48.35, 41.83),
    "Volgodonsk": ("Волгодонськ", "Volgodonsk", 47.51, 42.16),
    "Belgorod oblast": ("Бєлгородська обл.", "Belgorod Oblast", 50.6, 36.59),
    "Belgorod": ("Бєлгородська обл.", "Belgorod Oblast", 50.6, 36.59),
    "Voronezh oblast": ("Воронезька обл.", "Voronezh Oblast", 51.67, 39.18),
    "Lipetsk oblast": ("Ліпецька обл.", "Lipetsk Oblast", 52.6, 39.57),
    "Tambov oblast": ("Тамбовська обл.", "Tambov Oblast", 52.73, 41.44),
    "Ryazan oblast": ("Рязанська обл. (Дягілево)", "Ryazan Oblast (Dyagilevo)", 54.63, 39.57),
    "Tula oblast": ("Тульська обл.", "Tula Oblast", 54.19, 37.62),
    "Shatalovo": ("Шаталово (Смоленська обл.)", "Shatalovo (Smolensk Oblast)", 54.34, 32.47),
    "Smolensk oblast": ("Смоленська обл.", "Smolensk Oblast", 54.78, 32.05),
    "Shaykovka": ("Шайковка (Калузька обл.)", "Shaykovka (Kaluga Oblast)", 54.23, 34.37),
    "Savasleyka": ("Саваслейка (Нижньогородська обл.)", "Savasleyka (Nizhny Novgorod Oblast)", 55.44, 42.31),
    "Nizhny Novgorod oblast": ("Нижньогородська обл. (Саваслейка)", "Nizhny Novgorod Oblast (Savasleyka)", 55.44, 42.31),
    "Saratov oblast": ("Саратовська обл. (Енгельс)", "Saratov Oblast (Engels)", 51.48, 46.2),
    "Engels-2": ("Енгельс-2 (Саратовська обл.)", "Engels-2 (Saratov Oblast)", 51.48, 46.2),
    "Caspian Sea, Engels-2": ("Каспійське море", "Caspian Sea", 44.6, 48.8),
    "Caspian Sea, Saratov oblast": ("Каспійське море", "Caspian Sea", 44.6, 48.8),
    "Caspian Sea": ("Каспійське море", "Caspian Sea", 44.6, 48.8),
    "Volgograd oblast": ("Волгоградська обл.", "Volgograd Oblast", 48.7, 44.5),
    "Astrakhan oblast": ("Астраханська обл.", "Astrakhan Oblast", 46.35, 48.04),
    "Astrakhan oblast, Kapustin Yar": ("Капустин Яр (Астраханська обл.)", "Kapustin Yar (Astrakhan Oblast)", 48.57, 45.73),
    "Samara oblast": ("Самарська обл.", "Samara Oblast", 53.2, 50.15),
    "Orenburg oblast": ("Оренбурзька обл.", "Orenburg Oblast", 51.77, 55.1),
    "Vologda oblast": ("Вологодська обл.", "Vologda Oblast", 59.22, 39.89),
    "Soltsy-2": ("Сольці-2 (Новгородська обл.)", "Soltsy-2 (Novgorod Oblast)", 58.14, 30.33),
    "Olenya": ("Оленья (Мурманська обл.)", "Olenya (Murmansk Oblast)", 68.15, 33.46),
    "Olenegorsk": ("Оленья (Мурманська обл.)", "Olenya (Murmansk Oblast)", 68.15, 33.46),
    "Belarus": ("Білорусь", "Belarus", 52.1, 29.0),
}
# Directions ("from the north") are not places.
DIRECTION = re.compile(r"^(north|south|east|west|north-east|north-west|south-east|south-west|center|centre)$", re.I)

# Where each weapon is usually launched from (the Air Force's reports of 2023–2026), for an event no
# report or article places: the map draws these dashed and says they are approximate.
TYPICAL: dict[str, list[str]] = {
    "shahed": ["Kursk oblast", "Bryansk oblast", "Oryol oblast", "Primorsko-Akhtarsk", "Millerovo", "Chauda, Crimea", "Hvardiiske, Crimea"],
    "geran3": ["Kursk oblast", "Bryansk oblast", "Oryol oblast", "Primorsko-Akhtarsk", "Chauda, Crimea"],
    "geran4": ["Kursk oblast", "Bryansk oblast", "Primorsko-Akhtarsk", "Chauda, Crimea"],
    "geran5": ["Kursk oblast", "Bryansk oblast", "Primorsko-Akhtarsk", "Chauda, Crimea"],
    "gerbera": ["Kursk oblast", "Bryansk oblast", "Primorsko-Akhtarsk", "Chauda, Crimea"],
    "kh101": ["Caspian Sea", "Saratov oblast", "Volgodonsk"],
    "kalibr": ["Black Sea", "Caspian Sea"],
    "kh22": ["Kursk oblast", "Shaykovka", "Black Sea"],
    "kinzhal": ["Lipetsk oblast", "Tambov oblast", "Savasleyka"],
    "iskander": ["Belgorod oblast", "Kursk oblast", "Bryansk oblast", "Voronezh oblast", "Rostov oblast", "Crimea"],
    "kn23": ["Belgorod oblast", "Kursk oblast", "Bryansk oblast", "Voronezh oblast", "Crimea"],
    "iskanderk": ["Belgorod oblast", "Kursk oblast", "Bryansk oblast", "Crimea"],
    "kh59": ["Belgorod oblast", "Kursk oblast", "Zaporizhzhia oblast", "Donetsk oblast"],
    "s300": ["Belgorod oblast", "Kursk oblast", "Zaporizhzhia oblast", "Donetsk oblast"],
    "zircon": ["Crimea"],
    "oniks": ["Crimea"],
    "tochka": ["Luhansk oblast", "Donetsk oblast", "Belgorod oblast"],
    "kab": ["Belgorod oblast", "Kursk oblast", "Donetsk oblast", "Zaporizhzhia oblast", "Kherson oblast"],
    "umpb": ["Belgorod oblast", "Kursk oblast", "Donetsk oblast", "Zaporizhzhia oblast"],
}
# Cruise missiles are launched where their carriers fly, whatever the target: the usual places in
# order. The rest come from the places nearest to the target.
BY_ORDER = {"kh101", "kalibr", "kinzhal", "kh22", "zircon", "oniks"}
DRONE_WEAPONS = {"shahed", "geran3", "geran4", "geran5", "gerbera"}


def fetch_reports() -> tuple[list[dict], dict[str, str]]:
    """The reports (one row per model per attack) and each model's category, downloaded once a day."""
    CACHE.mkdir(parents=True, exist_ok=True)
    zipped = CACHE / "massive-missile-attacks-on-ukraine.zip"
    fresh = zipped.exists() and datetime.now().timestamp() - zipped.stat().st_mtime < 20 * 3600
    if not fresh:
        req = urllib.request.Request(KAGGLE, headers={"User-Agent": "Earth-System-Detective data build"})
        with urllib.request.urlopen(req, timeout=120) as r:
            zipped.write_bytes(r.read())
    with zipfile.ZipFile(zipped) as z:
        rows = list(csv.DictReader(io.TextIOWrapper(z.open("missile_attacks_daily.csv"), encoding="utf-8")))
        kinds = {m["model"]: m["category"] for m in csv.DictReader(io.TextIOWrapper(z.open("missiles_and_uavs.csv"), encoding="utf-8"))}
    return rows, kinds


def when(s: str) -> tuple[datetime, bool]:
    """A report's time, and whether it has an hour (the early reports give only the day)."""
    s = s.strip()
    if len(s) <= 10:
        return datetime.strptime(s, "%Y-%m-%d"), False
    return datetime.strptime(s[:16], "%Y-%m-%d %H:%M"), True


def number(s: str) -> int:
    try:
        return int(float(s))
    except ValueError:
        return 0


def source_url(s: str) -> str:
    s = s.strip()
    if s.startswith("http"):
        return s
    if s.startswith("watch"):
        return "https://www.youtube.com/" + s
    if "." in s.split("/")[0] and not s.startswith(("GeneralStaff.ua",)):
        return "https://" + s
    return "https://www.facebook.com/" + s


def models_of(model: str) -> list[str]:
    return [m.strip() for m in model.split(" and ")]


def weapons_of(model: str) -> list[str]:
    out: list[str] = []
    for m in models_of(model):
        w = MODEL_WEAPON.get(m)
        if w and w not in out:
            out.append(w)
    return out


def is_drone(model: str, kinds: dict[str, str]) -> bool:
    return kinds.get(model, "").upper() == "UAV" or bool(DRONE.search(model))


def places_of(launch_place: str) -> list[str]:
    out = []
    for p in launch_place.replace("К", "K").split(" and "):
        p = p.strip()
        if p and not DIRECTION.match(p) and p in AF_PLACE:
            out.append(p)
    return out


def groups_for(rows: list[dict], day: date) -> tuple[list[dict], list[dict], list[dict]]:
    """The reports of the night that ends on the day, of the day itself, and of the night after it."""
    night, daytime, after = [], [], []
    for r in rows:
        ts, timed = when(r["time_start"])
        te, _ = when(r["time_end"])
        if not timed:
            if ts.date() == day:
                night.append(r)
        elif ts.date() == day and ts.hour >= 17:
            after.append(r)
        elif ts.date() == day and ts.hour >= 7 and te.date() == day:
            daytime.append(r)
        elif te.date() == day and ts.date() >= day - timedelta(days=1):
            night.append(r)
    return night, daytime, after


def totals(rows: list[dict], kinds: dict[str, str]) -> dict:
    """Launched, shot down, and lost on the way (jammed by electronic warfare) of drones and missiles."""
    t = {"drones": [0, 0, 0], "missiles": [0, 0, 0]}
    for r in rows:
        k = "drones" if is_drone(r["model"], kinds) else "missiles"
        t[k][0] += number(r["launched"])
        t[k][1] += number(r["destroyed"])
        t[k][2] += number(r["not_reach_goal"])
    return t


NIGHT_UK = re.compile(r"в ніч(?: з \d{1,2})? на (\d{1,2}) (" + "|".join(UK_MONTHS) + ")")
NIGHT_EN = re.compile(r"night of (\d{1,2})(?:[–-](\d{1,2}))? (January|February|March|April|May|June|July|August|September|October|November|December)", re.I)
DAYTIME = re.compile(r"(?:від|з|о|from|at|since)\s+(?:0?[7-9]|1[0-6])[:.]\d\d\b|\bвдень\b|\bудень\b|денн\w+ (?:атак|удар|обстріл)|in the (?:morning|afternoon)|daytime|during the day", re.I)
EN_MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"]


def pick_reports(e: dict, rows: list[dict], kinds: dict[str, str], text: str) -> list[dict]:
    """The reports of the attack: the ones that agree with the article's numbers, else its night."""
    day = date.fromisoformat(e["date"])
    night, daytime, b = groups_for(rows, day)
    a = night + daytime
    combos = [c for c in (a, a + b, b, daytime) if c]
    if not combos:
        return []
    want_d, want_m = e.get("drones"), e.get("missiles")
    if want_d or want_m:
        def miss(c: list[dict]) -> float:
            t = totals(c, kinds)
            s = 0.0
            if want_d:
                s += abs(t["drones"][0] - want_d) / want_d
            if want_m:
                s += abs(t["missiles"][0] - want_m) / want_m
            return s
        return min(combos, key=miss)
    # An attack by day ("from 9 a.m.", "in the afternoon"): the day's reports.
    if daytime and DAYTIME.search(text[:600]):
        return daytime
    # "The night to the 2nd" told of an attack dated the 1st: the night after.
    nxt = day + timedelta(days=1)
    m = NIGHT_UK.search(text)
    if m and int(m.group(1)) == nxt.day and UK_MONTHS.index(m.group(2)) + 1 == nxt.month and b:
        return a + b if a and e["id"].startswith(("wave-",)) else b
    m = NIGHT_EN.search(text)
    if m and int(m.group(2) or m.group(1)) == nxt.day and EN_MONTHS.index(m.group(3).lower()) + 1 == nxt.month and b:
        return b
    return a or b


def af_block(reports: list[dict], kinds: dict[str, str]) -> dict:
    merged: dict[str, dict] = {}
    for r in reports:
        m = r["model"]
        x = merged.setdefault(m, {"model": m, "w": weapons_of(m), "drone": is_drone(m, kinds), "launched": 0, "destroyed": 0, "lost": 0})
        x["launched"] += number(r["launched"])
        x["destroyed"] += number(r["destroyed"])
        x["lost"] += number(r["not_reach_goal"])
    lines = sorted(merged.values(), key=lambda x: (not x["drone"], -x["launched"]))
    for x in lines:
        unnamed = [m for m in models_of(x["model"]) if m not in MODEL_WEAPON]
        if unnamed:
            x["names"] = [MODEL_NAME.get(m, {"uk": m, "en": m}) for m in unnamed]
    t = totals(reports, kinds)
    starts = [when(r["time_start"]) for r in reports]
    ends = [when(r["time_end"]) for r in reports]
    first, last = min(starts), max(ends)
    hits = sum(number(r["num_hit_location"]) for r in reports)
    debris = sum(number(r["num_fall_fragment_location"]) for r in reports)
    sources = list(dict.fromkeys(source_url(r["source"]) for r in reports if r["source"].strip()))
    return {
        # The early reports give only the day.
        "from": first[0].strftime("%Y-%m-%d %H:%M" if first[1] else "%Y-%m-%d"),
        "to": last[0].strftime("%Y-%m-%d %H:%M" if last[1] else "%Y-%m-%d"),
        "drones": t["drones"],
        "missiles": t["missiles"],
        **({"hits": hits} if hits else {}),
        **({"debris": debris} if debris else {}),
        "lines": [{k: v for k, v in x.items() if (k not in ("drone", "lost") or v)} for x in lines],
        "sources": sources[:6],
    }


def af_launches(reports: list[dict]) -> list[dict]:
    found: dict[str, dict] = {}
    for r in reports:
        for p in places_of(r["launch_place"]):
            uk, en, lat, lon = AF_PLACE[p]
            site = found.setdefault(en, {"name": {"uk": uk, "en": en}, "lat": lat, "lon": lon, "weapons": [], "src": "af"})
            for w in weapons_of(r["model"]):
                if w not in site["weapons"]:
                    site["weapons"].append(w)
    return list(found.values())


def typical_launches(weapons: list[str], aim: tuple[float, float]) -> list[dict]:
    found: dict[str, dict] = {}
    for w in weapons:
        options = TYPICAL.get(w)
        if not options:
            continue
        # Drones come from several directions at once: the two places nearest the target. A missile
        # type: one place, its carriers' usual one, or for the rest the nearest.
        if w in BY_ORDER:
            picked = options[:1]
        else:
            picked = sorted(options, key=lambda p: (AF_PLACE[p][2] - aim[0]) ** 2 + ((AF_PLACE[p][3] - aim[1]) * 0.66) ** 2)[: 2 if w in DRONE_WEAPONS else 1]
        for p in picked:
            uk, en, lat, lon = AF_PLACE[p]
            site = found.setdefault(en, {"name": {"uk": uk, "en": en}, "lat": lat, "lon": lon, "weapons": [], "approx": True})
            if w not in site["weapons"]:
                site["weapons"].append(w)
    return list(found.values())


# ---------- towns hit, and the town hit hardest ----------

# Ukrainian towns as the stories decline them; others by their stem.
UK_FORMS = {
    "Київ": r"Київ|Києв\w*",
    "Харків": r"Харків|Харков\w*",
    "Львів": r"Львів|Львов\w*",
    "Чернігів": r"Чернігів|Чернігов\w*",
    "Миколаїв": r"Миколаїв|Миколаєв\w*",
    "Дніпро": r"(?<!берег )(?<!через )(?<!річка )(?<!річки )Дніпр(?:о|а|і)\b(?! (?:річк|ГЕС))",
    "Кривий Ріг": r"Крив\w+ Ро?[іог]\w*",
    "Біла Церква": r"Біл\w+ Церкв\w*",
    "Тернопіль": r"Тернопіл\w*|Тернопол\w*",
    "Хмельницький": r"Хмельницьк\w*(?! област)(?! обл\.)",
    "Кропивницький": r"Кропивницьк\w*",
    "Рівне": r"Рівне\b|Рівного|Рівному",
    "Суми": r"Суми\b|Сумах|Сумам|\bСум\b",
    "Бровари": r"Бровар\w*",
    "Черкаси": r"Черкас(?:и|ах|ам)\b|\bЧеркас\b",
    "Чернівці": r"Чернівц\w*",
    "Одеса": r"Одес[аиіу]\b|Одесою",
    "Запоріжжя": r"Запоріжж\w*",
    "Полтава": r"Полтав[аиіу]\b",
    "Вінниця": r"Вінниц[яіюе]\b",
    "Житомир": r"Житомир\w*(?! област)",
    "Луцьк": r"Луцьк\w*",
    "Ужгород": r"Ужгород\w*",
    "Херсон": r"Херсон\b|Херсона|Херсоні",
    "Ізмаїл": r"Ізмаїл\w*",
    "Умань": r"Умань|Умані",
    "Івано-Франківськ": r"Івано-Франківськ(?:у|а|ом)?\b",
}
# Occupied towns are never a mark of a strike on Ukraine (they are named as launch sites).
OCCUPIED = {"Донецьк", "Луганськ", "Горлівка", "Макіївка", "Севастополь", "Сімферополь", "Керч", "Євпаторія", "Ялта", "Джанкой", "Мелітополь", "Бердянськ", "Маріуполь", "Лисичанськ"}
EN_FORMS = {"Kyiv": r"Kyiv|Kiev", "Dnipro": r"Dnipro(?! River)(?!'s left)", "Kryvyi Rih": r"Kryvyi Rih|Kryvyi Rig", "Bila Tserkva": r"Bila Tserkva", "Ivano-Frankivsk": r"Ivano-Frankivsk", "Odesa": r"Odesa|Odessa", "Kharkiv": r"Kharkiv|Kharkov", "Zaporizhzhia": r"Zaporizhzhia(?! (?:Oblast|Nuclear|NPP|region|Power))"}
DEATHS = [
    re.compile(r"(\d+)\s+(?:\w+\s+){0,2}(?:загинул|загинуло|загинули|загиблих|людей загинул|осіб загинул|people (?:were )?killed|killed|dead|deaths)", re.I),
    re.compile(r"(?:загинул\w*|загинуло|killing|killed)\s+(\d+)", re.I),
]
ONE_DEATH = re.compile(r"\bзагину(?:в|ла)\b|\bone person (?:was )?killed|\ba (?:man|woman) (?:was )?killed", re.I)
INJURED = [
    re.compile(r"(\d+)\s+(?:\w+\s+){0,2}(?:поранен|постражда|травмован|injured|wounded)", re.I),
    re.compile(r"(?:поранено|постраждали|постраждало|injuring|injured)\s+(\d+)", re.I),
]


def load_towns() -> list[dict]:
    c = json.loads(CITIES.read_text(encoding="utf-8"))
    out = []
    for row in c["cities"]:
        uk, en, lat, lon, code = row[0], row[1], row[2], row[3], row[4]
        if code != "UA" or uk in OCCUPIED or in_crimea(lat, lon):
            continue
        uk_rx = UK_FORMS.get(uk, re.escape(uk))
        en_rx = EN_FORMS.get(en, re.escape(en))
        out.append({"uk": uk, "en": en, "lat": lat, "lon": lon, "rx": re.compile(r"(?<![\w-])(?:" + uk_rx + "|" + en_rx + r")(?![\w-])")})
    return out


def first_number(rxs: list[re.Pattern], text: str) -> int:
    best = 0
    for rx in rxs:
        for m in rx.finditer(text):
            try:
                best = max(best, int(m.group(1)))
            except (IndexError, ValueError):
                pass
    return best


def towns_hit(e: dict, detail: dict, towns: list[dict], reports: list[dict]) -> list[tuple[dict, float]]:
    """The towns the account says were hit, each with how hard (the dead count most)."""
    secs = [s for lang in ("uk", "en") for s in detail["sections"].get(lang, [])]
    lead = " ".join([*(e.get("text") or {}).values(), *(s["text"] for s in secs[:1])])
    score: dict[str, float] = defaultdict(float)
    for t in towns:
        # A section about the town: what it says happened there.
        for s in secs:
            if t["rx"].fullmatch(s["title"].strip()) or s["title"].strip() in (t["uk"], t["en"]):
                score[t["uk"]] += 6 + 3 * (first_number(DEATHS, s["text"]) or (1 if ONE_DEATH.search(s["text"]) else 0)) + first_number(INJURED, s["text"]) * 0.5
        n = sum(len(t["rx"].findall(s["text"])) for s in secs) + len(t["rx"].findall(lead))
        if n:
            score[t["uk"]] += min(n, 8)
    # The first town the lead names counts most among those named; with none in the lead, the
    # first the account names.
    whole = " ".join(s["text"] for s in secs if s["text"])
    for text, bonus in ((lead, 4), (whole, 3)):
        m = None
        for t in towns:
            hit = t["rx"].search(text)
            if hit and (m is None or hit.start() < m[1]):
                m = (t["uk"], hit.start())
        if m:
            score[m[0]] += bonus
            break
    # The Air Force's main target.
    main_af = " ".join(r["target_main"] for r in reports)
    for t in towns:
        if re.search(r"(?<![\w-])" + re.escape(t["en"]) + r"(?! oblast)(?![\w-])", main_af):
            score[t["uk"]] += 4
    by_uk = {t["uk"]: t for t in towns}
    return sorted(((by_uk[k], v) for k, v in score.items() if v >= 3), key=lambda x: -x[1])


# ---------- the power grid ----------

ENERGY = re.compile(
    r"енерг|електропостач|електроенерг|знеструм|без світла|без електри|відключен\w* (?:світла|електр)|графік\w* відключ|ТЕС\b|ТЕЦ\b|ГЕС\b|АЕС\b|підстанц|Укренерго|ДТЕК|Центренерго|Укргідроенерго|"
    r"power (?:grid|plant|station|outage|supply|line)|electricity|blackout|outages?\b|substation|thermal power|hydroelectric|nuclear power plant|Ukrenergo|DTEK|Centrenergo|energy (?:infrastructure|facilit|system)",
    re.I,
)
OBLASTS = [
    ("Вінниц", "Вінницька", "Vinnytsia"), ("Волин", "Волинська", "Volyn"), ("Дніпропетров", "Дніпропетровська", "Dnipropetrovsk"),
    ("Донеч|Донецьк", "Донецька", "Donetsk"), ("Житомир", "Житомирська", "Zhytomyr"), ("Закарпат", "Закарпатська", "Zakarpattia"),
    ("Запоріз|Запоріжж", "Запорізька", "Zaporizhzhia"), ("Івано-Франків|Прикарпат", "Івано-Франківська", "Ivano-Frankivsk"),
    ("Київськ|Київщин", "Київська", "Kyiv"), ("Кіровоград", "Кіровоградська", "Kirovohrad"), ("Луган|Луганщ", "Луганська", "Luhansk"),
    ("Львів|Львівщин", "Львівська", "Lviv"), ("Миколаїв|Миколаївщин", "Миколаївська", "Mykolaiv"), ("Одес|Одещин", "Одеська", "Odesa"),
    ("Полтав|Полтавщин", "Полтавська", "Poltava"), ("Рівнен|Рівненщин", "Рівненська", "Rivne"), ("Сумськ|Сумщин", "Сумська", "Sumy"),
    ("Терноп|Тернопільщин", "Тернопільська", "Ternopil"), ("Харків|Харківщин", "Харківська", "Kharkiv"), ("Херсон|Херсонщин", "Херсонська", "Kherson"),
    ("Хмельниц|Хмельниччин", "Хмельницька", "Khmelnytskyi"), ("Черкас|Черкащин", "Черкаська", "Cherkasy"), ("Чернівец|Буковин", "Чернівецька", "Chernivtsi"),
    ("Чернігів|Чернігівщин", "Чернігівська", "Chernihiv"),
]
OBLAST_UK = [(re.compile(r"(?:" + stem + r")\w*\s+(?:області|область|обл\.)|(?:" + stem + r")\w*щин\w*|(?:" + stem + r")\w*чин\w*", re.I), uk, en) for stem, uk, en in OBLASTS]
OBLAST_EN = [(re.compile(re.escape(en) + r"(?: Oblast| region| Region| oblast)", re.I), uk, en) for _, uk, en in OBLASTS]


def energy_facts(e: dict, detail: dict) -> dict | None:
    out: dict = {}
    regions: dict[str, dict] = {}
    for lang in ("uk", "en"):
        texts = [s["text"] for s in detail["sections"].get(lang, [])] or [(e.get("text") or {}).get(lang, "")]
        picked: list[str] = []
        for para in texts:
            for sentence in split_sentences(para):
                if not ENERGY.search(sentence) or NOT_THIS_ATTACK.search(sentence) or len(sentence) > 420:
                    continue
                if sentence not in picked:
                    picked.append(sentence.strip())
                for rx, uk, en in OBLAST_UK if lang == "uk" else OBLAST_EN:
                    if rx.search(sentence):
                        regions.setdefault(en, {"uk": uk, "en": en})
        if picked:
            out[lang] = picked[:4]
    if not out:
        return None
    if regions:
        out["regions"] = list(regions.values())
    return out


# ---------- the months ----------


def monthly(rows: list[dict], kinds: dict[str, str]) -> list[list]:
    by: dict[str, list[int]] = defaultdict(lambda: [0, 0, 0, 0])
    for r in rows:
        if NOT_COUNTED.search(r["model"]):
            continue
        m = when(r["time_end"])[0].strftime("%Y-%m")
        t = by[m]
        if is_drone(r["model"], kinds):
            t[0] += number(r["launched"])
            t[1] += number(r["destroyed"])
        else:
            t[2] += number(r["launched"])
            t[3] += number(r["destroyed"])
    return [[m, *by[m]] for m in sorted(by) if m >= "2022-10"]


def main() -> None:
    rows, kinds = fetch_reports()
    counted = [r for r in rows if not NOT_COUNTED.search(r["model"])]
    towns = load_towns()
    data = json.loads(EVENTS.read_text(encoding="utf-8"))
    events = data["events"]
    print(f"  {len(rows)} reports, {len(counted)} of attacks; {len(events)} events", flush=True)
    for e in events:
        path = DETAILS / f"{e['id']}.json"
        detail = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {"sections": {"uk": [], "en": []}, "targets": []}
        text = " ".join([*(e.get("text") or {}).values(), *(s["text"] for lang in ("uk", "en") for s in detail["sections"].get(lang, []))])
        for k in ("af", "energy", "mainPlace"):
            e.pop(k, None)
        # Counts this step took from the reports are not the article's: they are worked out again.
        for k in e.pop("countsAf", []):
            e.pop(k, None)
        reports: list[dict] = []
        if e["kind"] == "mass":
            reports = pick_reports(e, counted, kinds, text)
            if reports:
                e["af"] = af_block(reports, kinds)
                # What was used, as the reports name it, after what the articles named.
                for w in (w for r in reports for w in weapons_of(r["model"])):
                    if w not in e["weapons"]:
                        e["weapons"].append(w)
                for k in ("missiles", "drones"):
                    if not e.get(k) and e["af"][k][0]:
                        e[k] = e["af"][k][0]
                        e.setdefault("countsAf", []).append(k)
        elif e["kind"] == "strike" and not e["weapons"]:
            e["weapons"] = [w for w in weapons_in(text) if w in TYPICAL or w in ("gerbera", "molniya", "lancet")]
        # The towns hit, and the mark of an attack on the whole country on the town hit hardest.
        if e["kind"] == "mass":
            hit = towns_hit(e, detail, towns, reports)
            have = detail.get("targets", [])
            for t, _ in hit:
                if not any(abs(p["lat"] - t["lat"]) < 0.15 and abs(p["lon"] - t["lon"]) < 0.22 for p in have):
                    have.append({"name": {"uk": t["uk"], "en": t["en"]}, "lat": t["lat"], "lon": t["lon"]})
            detail["targets"] = have[:18]
            if e.get("wide") and hit:
                top = hit[0][0]
                e["lat"], e["lon"] = top["lat"], top["lon"]
                e["mainPlace"] = {"uk": top["uk"], "en": top["en"]}
            elif e.get("wide") and have:
                top = have[0]
                e["lat"], e["lon"] = top["lat"], top["lon"]
                e["mainPlace"] = dict(top["name"])
        # Where they were launched from: the reports, the articles, else the usual places.
        if e["kind"] in ("mass", "strike"):
            launches = [l for l in detail.get("launches", []) if not l.get("approx") and l.get("src") != "af"]
            for site in af_launches(reports):
                # The same place named twice (an airfield and its region): within half a degree or so.
                same = next((l for l in launches if abs(l["lat"] - site["lat"]) < 0.6 and abs(l["lon"] - site["lon"]) < 0.9), None)
                if same:
                    same["weapons"] = list(dict.fromkeys(same["weapons"] + site["weapons"]))
                else:
                    launches.append(site)
            # Weapons no report or article places: their usual launch areas, marked approximate.
            placed = {w for l in launches for w in l["weapons"]}
            for site in typical_launches([w for w in e["weapons"] if w not in placed], (e["lat"], e["lon"])):
                # A place the sources name already stands on the map: it is not told it launched more.
                same = next((l for l in launches if l["name"]["en"] == site["name"]["en"]), None)
                if same is None:
                    launches.append(site)
                elif same.get("approx"):
                    same["weapons"] = list(dict.fromkeys(same["weapons"] + site["weapons"]))
            if launches:
                detail["launches"] = launches
            else:
                detail.pop("launches", None)
        energy = energy_facts(e, detail)
        if energy:
            e["energy"] = energy
        if path.exists():
            path.write_text(json.dumps(detail, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        if e["kind"] == "mass":
            af = e.get("af")
            print(
                f"  {e['date']} {e['id'][:42]:42} "
                + (f"{af['from'][5:]}–{af['to'][5:]} drones {af['drones'][0]:>4}/{af['drones'][1]:<4} missiles {af['missiles'][0]:>3}/{af['missiles'][1]:<3} " if af else "no reports                         ")
                + f"launch {len(detail.get('launches', []))}{'~' if any(l.get('approx') for l in detail.get('launches', [])) else ' '} "
                + f"towns {len(detail.get('targets', []))} "
                + (f"mark → {e['mainPlace']['uk']} " if e.get("mainPlace") else "")
                + ("energy" if energy else ""),
                flush=True,
            )
    data["afSource"] = {
        "title": "Massive Missile Attacks on Ukraine",
        "author": "Petro Ivaniuk",
        "url": DATASET_PAGE,
        "license": "CC BY-NC-SA 4.0",
        "from": "Air Force Command of the Armed Forces of Ukraine, General Staff",
    }
    EVENTS.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    months = monthly(rows, kinds)
    OUT_MONTHS.write_text(
        json.dumps(
            {
                "source": data["afSource"],
                "built": datetime.now().strftime("%Y-%m-%d"),
                "last": max(when(r["time_end"])[0] for r in rows).strftime("%Y-%m-%d"),
                "fields": ["month", "dronesLaunched", "dronesDown", "missilesLaunched", "missilesDown"],
                "months": months,
            },
            ensure_ascii=False,
            separators=(",", ":"),
        ),
        encoding="utf-8",
    )
    print(f"  {len(months)} months → {OUT_MONTHS.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
