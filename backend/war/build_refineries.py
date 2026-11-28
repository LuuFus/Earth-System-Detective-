"""Russian oil refineries hit by Ukrainian strikes, each strike with its sources, and whether the
satellites saw the refinery burn on those days.

Why not the satellites alone: a refinery strike is often missed from space. Clouds hide it, the
fire is put out within hours, and VIIRS passes over only a few times a day, so a list built from
the fire data would leave out most strikes and say "no fire" where there was one. The strikes come
from the table "List of oil industry facilities in Russia hit by Ukrainian strikes" of the English
Wikipedia article "Deep strike campaign", where every date carries its own sources (Reuters, Kyiv
Independent, The Moscow Times and others); the satellites only add what they saw.

Sources:
  - Wikipedia, "Deep strike campaign" (CC BY-SA 4.0): the table of refineries and strike dates,
    with the references given for each date. https://en.wikipedia.org/wiki/Deep_strike_campaign
  - Wikipedia articles of the refineries: their coordinates. Where the table links a town, not the
    plant, the place below is used, moved onto the plant's flares (FIRMS static heat).
  - NASA FIRMS yearly country archives, VIIRS 375 m on Suomi NPP and NOAA-20, 2022-2025 (public):
    a strike counts as seen when, within 3 km of the plant and a day either side of the date, at
    least 2 burning pixels showed with more fire power than the plant's usual day.
  - Strikes after the archives (2026 on): the FIRMS area API, the same two satellites (standard
    processing where it exists, near real time after it). It needs a free MAP_KEY: the
    FIRMS_MAP_KEY variable, or a line FIRMS_MAP_KEY=... (or Fire_token=...) in backend/token.env
    or backend/.env, or the file named by FIRMS_KEY_FILE. Without a key those strikes stay
    "not checked".

Output (read by the site): frontend/public/data/ukraine/refineries.json

Usage (from the repository root):
    python backend/war/build_refineries.py
"""

from __future__ import annotations

import csv
import datetime as dt
import io
import json
import math
import os
import re
import statistics
import sys
import time
import urllib.parse
import urllib.request
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from fires.build_fire_stories import AGENT, archive  # noqa: E402  (same cache and download)

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / "backend" / "cache" / "refineries"
OUT = ROOT / "frontend" / "public" / "data" / "ukraine" / "refineries.json"
ARTICLE = "Deep_strike_campaign"
WIKI = "https://en.wikipedia.org/w/api.php"
FIRMS_YEARS = [2022, 2023, 2024, 2025]
SATELLITES = ["viirs-snpp", "viirs-jpss1"]
PLANT_KM = 3.0
# Days from the day before a strike to look for fire over the plant.
FIRE_DAYS = 10
SNAP_KM = 10.0

# The Wikipedia title as in the table, the plant's Ukrainian name, and a rough place of the plant:
# used where the table links a town (its centre is not the plant) or an article with no place.
# A rough place is moved onto the plant's flares.
PLANTS: dict[str, tuple[str, float | None, float | None]] = {
    "Omsk refinery": ("Омський НПЗ", None, None),
    "Kirishi refinery": ("Кірішський НПЗ (КІНЕФ)", None, None),
    "Ryazan refinery": ("Рязанський НПЗ", None, None),
    "Kstovo refinery": ("Кстовський НПЗ (НОРСІ)", None, None),
    "Yaroslavl refinery": ("Ярославський НПЗ (ЯНОС)", 57.555, 39.805),
    "Volgograd refinery": ("Волгоградський НПЗ", None, None),
    "Novoshakhtinsk refinery": ("Новошахтинський НПЗ", 47.8, 39.95),
    "Perm refinery": ("Пермський НПЗ", 57.917, 56.128),
    "Moscow refinery": ("Московський НПЗ (Капотня)", None, None),
    "Tuapse refinery": ("Туапсинський НПЗ", None, None),
    "Syzran": ("Сизранський НПЗ", 53.165, 48.43),
    "Nizhnekamsk": ("Нижньокамські НПЗ (ТАНЕКО, ТАІФ-НК)", 55.66, 51.99),
    "Sibur-RT": ("Сибур-РТ (Тобольськ)", None, None),
    "Antipinsky refinery": ("Антипінський НПЗ (Тюмень)", None, None),
    "Novokuibyshevsk refinery": ("Новокуйбишевський НПЗ", 53.09, 49.93),
    "Ufimsky refinery plant": ("Уфимський НПЗ", None, None),
    "Saratov oil refinery": ("Саратовський НПЗ", 51.451, 45.944),
    "Gazprom Neftekhim Salavat": ("Салаватський НПЗ (Газпром нафтохім Салават)", 53.402, 55.895),
    "Ilsky": ("Ільський НПЗ", 44.84, 38.56),
    "Afipsky refinery": ("Афіпський НПЗ", 44.882, 38.822),
    "Kuibyshev refinery": ("Куйбишевський НПЗ (Самара)", 53.27, 50.22),
    "Slavyansk-on-Kuban": ("Слов'янський НПЗ (Слов'янськ-на-Кубані)", 45.255, 38.13),
    "Bashneft – Novoil": ("Новоуфимський НПЗ (Башнефть-Новойл)", None, None),
    "Krasnodar": ("Краснодарський НПЗ", 45.03, 39.06),
    "Ukhta refinery": ("Ухтинський НПЗ", 63.57, 53.75),
    "Volzhsky District, Samara Oblast": ("Нафтопереробка у Волзькому районі Самарської області", None, None),
}

# Table links that go to a town or a district, not to the plant.
TOWNS = {"Syzran", "Nizhnekamsk", "Ilsky", "Slavyansk-on-Kuban", "Krasnodar", "Volzhsky District, Samara Oblast"}

MONTHS = {m: i for i, m in enumerate(["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"], 1)}


def get_json(params: dict) -> dict:
    url = f"{WIKI}?{urllib.parse.urlencode({**params, 'format': 'json'})}"
    req = urllib.request.Request(url, headers={"User-Agent": AGENT})
    return json.loads(urllib.request.urlopen(req, timeout=120).read())


def wikitext() -> str:
    CACHE.mkdir(parents=True, exist_ok=True)
    path = CACHE / f"{ARTICLE}.wiki"
    if not path.exists():
        d = get_json({"action": "parse", "page": ARTICLE, "prop": "wikitext|revid"})
        path.write_text(d["parse"]["wikitext"]["*"], encoding="utf-8")
        (CACHE / f"{ARTICLE}.revid").write_text(str(d["parse"]["revid"]))
    return path.read_text(encoding="utf-8")


def cite(body: str) -> dict | None:
    """Title, URL and publication of a {{cite ...}} template."""
    def param(name: str) -> str | None:
        m = re.search(rf"\|\s*{name}\s*=\s*([^|}}]+)", body)
        return m.group(1).strip() if m and m.group(1).strip() else None
    url = param("url")
    if not url:
        return None
    work = param("work") or param("website") or param("publisher") or param("newspaper") or ""
    work = re.sub(r"\[\[(?:[^|\]]*\|)?([^\]]*)\]\]", r"\1", work).strip("'")
    title = re.sub(r"\[\[(?:[^|\]]*\|)?([^\]]*)\]\]", r"\1", param("title") or url)
    return {"title": title, "url": url, "work": work}


def references(text: str) -> dict[str, dict]:
    """Named references defined anywhere in the article."""
    out: dict[str, dict] = {}
    for m in re.finditer(r'<ref\s+name\s*=\s*"?([^">/]+?)"?\s*>(.*?)</ref>', text, re.S):
        c = cite(m.group(2))
        if c:
            out[m.group(1).strip()] = c
    return out


DATE = re.compile(
    r"\{\{dts\|(\d{4})-(\d{2})-(\d{2})[^}]*\}\}"
    r"|\{\{dts\|(\d{4})\|(\d{1,2})\|(\d{1,2})[^}]*\}\}"
    r"|(\d{1,2}) (" + "|".join(MONTHS) + r") (\d{4})"
    r"|(" + "|".join(MONTHS) + r") (\d{4})"
)


def strikes(cell: str, refs: dict[str, dict]) -> list[dict]:
    """
    Each date of a table cell with the references that follow it. References and notes are taken
    out first: their own dates (published, accessed) are not strike dates.
    """
    cell = re.sub(r"\{\{efn\|.*?\}\}", "", cell, flags=re.S)
    found_refs: list[dict | None] = []

    def keep(m: re.Match) -> str:
        if m.group(1):
            found_refs.append(refs.get(m.group(1).strip()))
        else:
            found_refs.append(cite(m.group(3) or ""))
        return f"\x00{len(found_refs) - 1}\x00"

    text = re.sub(r'<ref\s+name\s*=\s*"?([^">/]+?)"?\s*/>|<ref(?:\s+name\s*=\s*"?([^">/]+?)"?)?\s*>(.*?)</ref>', keep, cell, flags=re.S)
    dates = list(DATE.finditer(text))
    out: dict[str, dict] = {}
    for k, m in enumerate(dates):
        g = m.groups()
        if g[0]:
            date, month_only = f"{g[0]}-{g[1]}-{g[2]}", False
        elif g[3]:
            date, month_only = f"{g[3]}-{int(g[4]):02d}-{int(g[5]):02d}", False
        elif g[6]:
            date, month_only = f"{g[8]}-{MONTHS[g[7]]:02d}-{int(g[6]):02d}", False
        else:
            date, month_only = f"{g[10]}-{MONTHS[g[9]]:02d}", True
        tail = text[m.end() : dates[k + 1].start() if k + 1 < len(dates) else len(text)]
        entry = out.setdefault(date, {"date": date, "month": month_only, "sources": []})
        for n in re.findall(r"\x00(\d+)\x00", tail):
            c = found_refs[int(n)]
            if c and c not in entry["sources"]:
                entry["sources"].append(c)
    return sorted(out.values(), key=lambda s: s["date"])


def table(text: str) -> list[dict]:
    i = text.index("=== Oil refineries")
    j = text.index("=== Oil terminals", i)
    refs = references(text)
    rows = []
    for raw in text[i:j].split("\n|-")[1:]:
        cells = [c.strip() for c in re.split(r"\n\|\s?|\|\|", raw.strip().lstrip("|").strip()) if c.strip()]
        if len(cells) < 6:
            continue
        link = re.search(r"\[\[([^\]|]+)", cells[0])
        if not link:
            continue
        title = link.group(1).strip()
        plain = lambda s: re.sub(r"<ref.*?(?:/>|</ref>)|\{\{.*?\}\}|''", "", re.sub(r"\[\[(?:[^|\]]*\|)?([^\]]*)\]\]", r"\1", s), flags=re.S).strip()
        capacity = re.match(r"[\d.]+", plain(cells[3]))
        rows.append({
            "title": title,
            "region": plain(cells[1]),
            "operator": plain(cells[2]),
            "capacity": float(capacity.group(0)) if capacity else None,
            "strikes": strikes(cells[-1], refs),
        })
    return rows


def coordinates(titles: list[str]) -> dict[str, tuple[float, float]]:
    out: dict[str, tuple[float, float]] = {}
    for k in range(0, len(titles), 40):
        d = get_json({"action": "query", "prop": "coordinates", "colimit": "max", "titles": "|".join(titles[k : k + 40]), "redirects": 1})
        back = {r["to"]: r["from"] for r in d["query"].get("redirects", [])}
        norm = {n["to"]: n["from"] for n in d["query"].get("normalized", [])}
        for page in d["query"]["pages"].values():
            c = page.get("coordinates")
            if c:
                t = page["title"]
                t = back.get(t, t)
                out[norm.get(t, t)] = (c[0]["lat"], c[0]["lon"])
    return out


def km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = math.pi / 180
    a = math.sin((lat2 - lat1) * r / 2) ** 2 + math.cos(lat1 * r) * math.cos(lat2 * r) * math.sin((lon2 - lon1) * r / 2) ** 2
    return 2 * 6371 * math.asin(min(1.0, math.sqrt(a)))


def fire_points(places: dict[str, tuple[float, float]]) -> dict[str, list]:
    """FIRMS detections within SNAP_KM of each plant: (lat, lon, date, frp, type)."""
    near: dict[str, list] = defaultdict(list)
    for sat in SATELLITES:
        for year in FIRMS_YEARS:
            path = archive("Russian_Federation", year, sat)
            print(f"  reading {path.name}", flush=True)
            with open(path, newline="", encoding="utf-8") as f:
                for row in csv.DictReader(f):
                    try:
                        lat = float(row["latitude"])
                        lon = float(row["longitude"])
                    except (KeyError, ValueError):
                        continue
                    for name, (plat, plon) in places.items():
                        if abs(lat - plat) < 0.12 and abs(lon - plon) < 0.25 and km(lat, lon, plat, plon) <= SNAP_KM:
                            near[name].append((lat, lon, row["acq_date"], float(row.get("frp") or 0), int(row.get("type") or 0)))
    return near


FIRMS_API = "https://firms.modaps.eosdis.nasa.gov/api"
# The two satellites of the archives, as the API names them: standard processing, then near real time.
API_SOURCES = [("VIIRS_SNPP_SP", "VIIRS_SNPP_NRT"), ("VIIRS_NOAA20_SP", "VIIRS_NOAA20_NRT")]


def map_key() -> str | None:
    """The FIRMS MAP_KEY from the environment or a key file; never printed or written out."""
    if os.environ.get("FIRMS_MAP_KEY"):
        return os.environ["FIRMS_MAP_KEY"].strip()
    here = Path(__file__).resolve().parents[1]
    files = [Path(os.environ["FIRMS_KEY_FILE"])] if os.environ.get("FIRMS_KEY_FILE") else [here / "token.env", here / ".env"]
    for f in files:
        if not f.exists():
            continue
        for line in f.read_text(encoding="utf-8-sig").splitlines():
            k, _, v = line.partition("=")
            if k.strip() in ("FIRMS_MAP_KEY", "Fire_token", "MAP_KEY") and re.fullmatch(r"[0-9a-fA-F]{32}", v.strip()):
                return v.strip()
    return None


def api_text(url: str) -> str:
    for attempt in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": AGENT}), timeout=90) as r:
                return r.read().decode("utf-8")
        except Exception as e:  # noqa: BLE001  (a busy server: wait and try again)
            if attempt == 3:
                raise RuntimeError(f"FIRMS API failed: {type(e).__name__}") from None
            time.sleep(20 * (attempt + 1))
    return ""


def availability(key: str) -> dict[str, tuple[str, str]]:
    """Which dates each FIRMS source covers now."""
    text = api_text(f"{FIRMS_API}/data_availability/csv/{key}/all")
    return {row["data_id"]: (row["min_date"], row["max_date"]) for row in csv.DictReader(io.StringIO(text))}


def api_points(key: str, avail: dict[str, tuple[str, str]], lat: float, lon: float, date: str, span: int = FIRE_DAYS) -> list | None:
    """
    FIRMS detections around a plant from the day before a strike for `span` days (asked for five
    days at a time), as (lat, lon, date, frp, type) like the archives. None if no source covers those days.
    """
    start = (dt.date.fromisoformat(date) - dt.timedelta(days=1)).isoformat()
    last_day = dt.date.fromisoformat(start) + dt.timedelta(days=span - 1)
    # Days the sources do not cover yet are simply not asked for.
    end = min(last_day, dt.date.today() - dt.timedelta(days=1)).isoformat()
    span = (dt.date.fromisoformat(end) - dt.date.fromisoformat(start)).days + 1
    if span < 3:
        return None
    box = f"{lon - 0.1:.3f},{lat - 0.06:.3f},{lon + 0.1:.3f},{lat + 0.06:.3f}"
    out: list = []
    covered = False
    # The API gives at most five days at once: the span is asked for in pieces, each from the
    # source that covers it (standard processing, else near real time).
    d0 = dt.date.fromisoformat(start)
    for offset in range(0, span, 5):
        w_start = (d0 + dt.timedelta(days=offset)).isoformat()
        w_len = min(5, span - offset)
        w_end = (d0 + dt.timedelta(days=offset + w_len - 1)).isoformat()
        for pair in API_SOURCES:
            source = next((s for s in pair if s in avail and avail[s][0] <= w_start and avail[s][1] >= w_end), None)
            if not source:
                continue
            if offset == 0:
                covered = True
            cache = CACHE / "firms-api" / f"{source}_{box}_{w_start}_{w_len}.csv"
            if cache.exists() and source.endswith("_SP"):
                text = cache.read_text(encoding="utf-8")
            else:
                text = api_text(f"{FIRMS_API}/area/csv/{key}/{source}/{box}/{w_len}/{w_start}")
                if text.lstrip().startswith("latitude"):
                    cache.parent.mkdir(parents=True, exist_ok=True)
                    cache.write_text(text, encoding="utf-8")
                else:
                    raise RuntimeError(f"FIRMS API answered: {text[:120]!r}")
            for row in csv.DictReader(io.StringIO(text)):
                try:
                    out.append((float(row["latitude"]), float(row["longitude"]), row["acq_date"], float(row.get("frp") or 0), int(row.get("type") or 0)))
                except (KeyError, ValueError):
                    continue
    return out if covered else None


def snap(points: list, lat: float, lon: float) -> tuple[float, float, int]:
    """
    The plant's flares: the 1 km cell where heat showed on the most days. FIRMS marks some
    refineries as static sources (type 2) and others not, so every type counts: a field fire
    does not come back to the same square kilometre on dozens of days, a flare does.
    """
    days: dict[tuple[int, int], set] = defaultdict(set)
    for plat, plon, date, _, _kind in points:
        days[(round(plat / 0.01), round(plon / 0.01))].add(date)
    if not days:
        return lat, lon, 0
    best = max(days, key=lambda k: len(days[k]))
    return best[0] * 0.01, best[1] * 0.01, len(days[best])


def by_day(points: list, lat: float, lon: float) -> dict[str, dict]:
    out: dict[str, dict] = defaultdict(lambda: {"pixels": set(), "mw": 0.0})
    for plat, plon, date, frp, _ in points:
        if km(plat, plon, lat, lon) > PLANT_KM:
            continue
        d = out[date]
        key = (round(plat / 0.0035), round(plon / 0.0035))
        if key not in d["pixels"]:
            d["pixels"].add(key)
            d["mw"] += frp
    return out


def burning(days: dict[str, dict], date: str, usual: float) -> list[dict]:
    """Every day from the day before a strike for FIRE_DAYS days with more fire than the plant's usual."""
    d0 = dt.date.fromisoformat(date) - dt.timedelta(days=1)
    out = []
    for k in range(FIRE_DAYS):
        day = (d0 + dt.timedelta(days=k)).isoformat()
        d = days.get(day)
        if d and len(d["pixels"]) >= 2 and d["mw"] > max(5.0, 2 * usual):
            out.append({"date": day, "pixels": len(d["pixels"]), "mw": round(d["mw"], 1)})
    return out


def seen(days: dict[str, dict], date: str, usual: float) -> dict | None:
    """The day around a strike with the most fire, if it is more than the plant's usual day."""
    d0 = dt.date.fromisoformat(date)
    best = None
    for k in (-1, 0, 1):
        day = (d0 + dt.timedelta(days=k)).isoformat()
        d = days.get(day)
        if d and len(d["pixels"]) >= 2 and d["mw"] > max(5.0, 2 * usual) and (not best or d["mw"] > best["mw"]):
            best = {"date": day, "pixels": len(d["pixels"]), "mw": round(d["mw"], 1)}
    return best


def main() -> None:
    print("Refineries hit by strikes: Wikipedia table")
    text = wikitext()
    rows = table(text)
    found = coordinates([r["title"] for r in rows])
    places: dict[str, tuple[float, float]] = {}
    precise: dict[str, bool] = {}
    for r in rows:
        uk, rlat, rlon = PLANTS.get(r["title"], (r["title"], None, None))
        town = r["title"] in TOWNS
        if r["title"] in found and not town:
            places[r["title"]], precise[r["title"]] = found[r["title"]], True
        elif rlat is not None:
            places[r["title"]], precise[r["title"]] = (rlat, rlon), False
        else:
            print(f"  no place for {r['title']}: left out")
    print("FIRMS archives")
    points = fire_points(places)
    last_firms = f"{FIRMS_YEARS[-1]}-12-31"
    key = map_key()
    avail = availability(key) if key else {}
    if key:
        print("FIRMS API for strikes after the archives: " + ", ".join(f"{k} to {v[1]}" for k, v in sorted(avail.items()) if k in {s for p in API_SOURCES for s in p}))
    else:
        print("  no FIRMS MAP_KEY: strikes after the archives stay unchecked")
    checked_until = last_firms
    out = []
    for r in rows:
        if r["title"] not in places:
            continue
        lat, lon = places[r["title"]]
        pts = points.get(r["title"], [])
        # A town's centre is not the plant: move onto its flares. A plant's own article is trusted
        # unless its flares are a little way off (articles sometimes mark the town gate).
        slat, slon, flare_days = snap(pts, lat, lon)
        moved = km(lat, lon, slat, slon)
        snapped = flare_days >= 30 and (not precise[r["title"]] or moved <= 4)
        if snapped:
            lat, lon = slat, slon
        days = by_day(pts, lat, lon)
        usual = statistics.median([d["mw"] for d in days.values()]) if days else 0.0
        # Where the plant's place is only the town's, 3 km around it may miss the plant: no check.
        rough = not precise[r["title"]] and not snapped
        hits = []
        for s in r["strikes"]:
            entry = {"date": s["date"], "sources": s["sources"]}
            if s["month"]:
                entry["month"] = True
            elif rough:
                pass
            elif s["date"] <= last_firms:
                entry["seen"] = seen(days, s["date"], usual)
                # How long it burned: the days with fire over the plant after the strike.
                if entry["seen"]:
                    entry["fire"] = burning(days, s["date"], usual)
            elif key:
                near = api_points(key, avail, lat, lon, s["date"])
                if near is not None:
                    near_days = by_day(near, lat, lon)
                    entry["seen"] = seen(near_days, s["date"], usual)
                    if entry["seen"]:
                        entry["fire"] = burning(near_days, s["date"], usual)
                    checked_until = max(checked_until, s["date"])
            hits.append(entry)
        uk = PLANTS.get(r["title"], (r["title"],))[0]
        print(f"  {r['title']}: {len(hits)} strikes, seen {sum(1 for h in hits if h.get('seen'))} of {sum(1 for h in hits if 'seen' in h)} checked; moved {moved:.1f} km, flares on {flare_days} days")
        out.append({
            "id": re.sub(r"[^a-z0-9]+", "-", r["title"].lower()).strip("-"),
            "country": "RU",
            "name": {"uk": uk, "en": r["title"]},
            "region": r["region"],
            "operator": r["operator"],
            "capacityMtpa": r["capacity"],
            "lat": round(lat, 4),
            "lon": round(lon, 4),
            # A rough place that no flares confirmed: the site says the place is approximate.
            **({"approx": True} if not precise[r["title"]] and not snapped else {}),
            "wiki": f"https://en.wikipedia.org/wiki/{urllib.parse.quote(r['title'].replace(' ', '_'))}",
            "strikes": hits,
        })
    revid = (CACHE / f"{ARTICLE}.revid").read_text().strip() if (CACHE / f"{ARTICLE}.revid").exists() else ""
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(
        json.dumps(
            {
                "source": "Wikipedia, Deep strike campaign: List of oil industry facilities in Russia hit by Ukrainian strikes (CC BY-SA 4.0), with the references of each date; NASA FIRMS VIIRS 375 m archives 2022-2025 and the FIRMS API after them",
                "url": f"https://en.wikipedia.org/w/index.php?title={ARTICLE}&oldid={revid}",
                # The last strike date the satellites could be checked for.
                "firmsUntil": checked_until,
                "built": dt.date.today().isoformat(),
                "refineries": out,
            },
            ensure_ascii=False,
            separators=(",", ":"),
        ),
        encoding="utf-8",
    )
    print(f"  wrote {OUT} ({OUT.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
