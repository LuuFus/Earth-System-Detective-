"""Ukrainian oil refineries struck by Russia: each strike with its date and sources, and whether the
satellites saw the plant burn on those days.

The strikes are the dated sentences about attacks in the Ukrainian and English Wikipedia articles
of each plant (a missile or drone strike, shelling, a hit, a fire after an attack), each with the
references of its paragraph. Only what the articles say with a date is taken: a plant whose article
gives no dated strike shows with the article's account and no list.

Sources:
  - Ukrainian and English Wikipedia (CC BY-SA 4.0): the articles of the plants and their references.
  - NASA FIRMS, VIIRS 375 m: the yearly Ukraine archives, and the area API for later days (with a
    MAP_KEY, as in build_refineries.py).

Output (read by the site): frontend/public/data/ukraine/refineries-ua.json

Usage (from the repository root):
    python backend/war/build_ua_refineries.py
"""

from __future__ import annotations

import csv
import datetime as dt
import json
import re
import statistics
import sys
import urllib.parse
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from fires.build_fire_stories import archive  # noqa: E402
from war.build_refineries import FIRMS_YEARS, SATELLITES, SNAP_KM, api_points, availability, by_day, km, map_key, seen, snap  # noqa: E402
from war.build_war_events import cite, get, plain, tidy  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "frontend" / "public" / "data" / "ukraine" / "refineries-ua.json"

# id: (Ukrainian article, English article, Ukrainian name, English name, town (rough place), region uk/en, owner uk/en)
PLANTS = {
    "kremenchuk": ("Кременчуцький нафтопереробний завод", "Kremenchuk Oil Refinery", "Кременчуцький НПЗ", "Kremenchuk refinery", (49.07, 33.42), ("Полтавська область", "Poltava Oblast"), ("Укртатнафта", "Ukrtatnafta")),
    "lysychansk": ("Лисичанський нафтопереробний завод", "Lysychansk Oil Refinery", "Лисичанський НПЗ", "Lysychansk refinery", (48.85, 38.31), ("Луганська область", "Luhansk Oblast"), ("Роснефть (до 2022)", "Rosneft (until 2022)")),
    "odesa": ("Одеський нафтопереробний завод", "Odesa Refinery", "Одеський НПЗ", "Odesa refinery", (46.53, 30.72), ("Одеська область", "Odesa Oblast"), ("держава (АРМА)", "the state (ARMA)")),
    "drohobych": ("Галичина (нафтопереробний комплекс)", "Halychyna Oil Refinery Complex", "НПК «Галичина» (Дрогобич)", "Halychyna refinery (Drohobych)", (49.35, 23.52), ("Львівська область", "Lviv Oblast"), ("Приват", "Privat")),
    "nadvirna": ("Нафтохімік Прикарпаття", "Naftokhimik Prykarpattya", "«Нафтохімік Прикарпаття» (Надвірна)", "Naftokhimik Prykarpattya (Nadvirna)", (48.63, 24.58), ("Івано-Франківська область", "Ivano-Frankivsk Oblast"), ("Приват", "Privat")),
}

UK_MONTHS = {m: i for i, m in enumerate(["січня", "лютого", "березня", "квітня", "травня", "червня", "липня", "серпня", "вересня", "жовтня", "листопада", "грудня"], 1)}
EN_MONTHS = {m: i for i, m in enumerate(["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"], 1)}
STRIKE = {
    "uk": r"удар|атак|ракет|дрон|обстріл|влуч|БпЛА|бпла|знищ|бомб",
    "en": r"struck|strike|hit\b|attack|missile|drone|shell|destroy|bomb",
}
# A statement about the whole war, not one strike.
SUMMARY = {"uk": r"з початку|повідомив|заявив|загалом", "en": r"since the start|in total|said|press conference"}
# The sentence is about the plant, not the town around it.
PLANT = {"uk": r"завод|НПЗ|підприєм|нафтоперероб|резервуар", "en": r"refinery|plant|facility|tank"}


def dated_strikes(text: str, lang: str) -> list[dict]:
    """Strike sentences with a day, and the references of their paragraph."""
    named = {m.group(1): m.group(2) for m in re.finditer(r"<ref name=\"?([^\">/]+)\"?\s*>(.*?)</ref>", text, re.S)}
    months = UK_MONTHS if lang == "uk" else EN_MONTHS
    out: list[dict] = []
    year = None
    for block in re.split(r"\n\s*\n|\n(?==)", text):
        sources = []
        for m in re.finditer(r"<ref(?: name=\"?([^\">/]+)\"?)?\s*(/>|>(.*?)</ref>)", block, re.S):
            body = m.group(3) if m.group(3) is not None else named.get(m.group(1) or "", "")
            c = cite(body or "")
            if c and c["url"] not in {x["url"] for x in sources}:
                sources.append(c)
        para = re.sub(r"\.(?=\d)", ". ", plain(re.sub(r"^=+.*?=+\s*$", "", block, flags=re.M)))
        for sent in re.split(r"(?<=[.!?])\s+(?=[A-ZА-ЯІЇЄҐ0-9])", para):
            y = re.search(r"\b(20[2-3]\d)\b", sent)
            if y:
                year = int(y.group(1))
            if not re.search(STRIKE[lang], sent, re.I) or re.search(SUMMARY[lang], sent, re.I) or not re.search(PLANT[lang], sent, re.I):
                continue
            if lang == "uk":
                m = re.search(r"(?<!\d)(\d{1,2})\s+(" + "|".join(months) + r")(?:\s+(\d{4}))?", sent)
                d, mo, yy = (int(m.group(1)), months[m.group(2)], m.group(3)) if m else (None, None, None)
            else:
                m = re.search(r"(?<!\d)(\d{1,2})\s+(" + "|".join(months) + r")(?:\s+(\d{4}))?", sent.lower()) or re.search(r"(" + "|".join(months) + r")\s+(\d{1,2})(?!\d),?(?:\s+(\d{4}))?", sent.lower())
                if m and m.group(1).isdigit():
                    d, mo, yy = int(m.group(1)), months[m.group(2)], m.group(3)
                elif m:
                    d, mo, yy = int(m.group(2)), months[m.group(1)], m.group(3)
                else:
                    d = mo = yy = None
            if not m:
                continue
            yr = int(yy) if yy else year
            if not yr or yr < 2022:
                continue
            out.append({"date": f"{yr:04d}-{mo:02d}-{d:02d}", "text": sent[:400], "sources": sources[:4], "lang": lang})
    return out


def fire_points(places: dict[str, tuple[float, float]]) -> dict[str, list]:
    near: dict[str, list] = defaultdict(list)
    for sat in SATELLITES:
        for year in FIRMS_YEARS:
            path = archive("Ukraine", year, sat)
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


def main() -> None:
    print("Ukrainian refineries struck by Russia")
    texts: dict[str, dict[str, str]] = {"uk": {}, "en": {}}
    urls: dict[str, dict[str, str]] = {"uk": {}, "en": {}}
    for lang, idx in (("uk", 0), ("en", 1)):
        r = get(lang, {"action": "query", "prop": "revisions|info", "rvprop": "content", "rvslots": "main", "inprop": "url", "redirects": 1, "titles": "|".join(p[idx] for p in PLANTS.values())})
        for p in r["query"]["pages"]:
            if "revisions" in p:
                texts[lang][p["title"]] = p["revisions"][0]["slots"]["main"]["content"]
                urls[lang][p["title"]] = p["fullurl"]
    intro: dict[str, dict[str, str]] = {"uk": {}, "en": {}}
    for lang, idx in (("uk", 0), ("en", 1)):
        r = get(lang, {"action": "query", "prop": "extracts", "exintro": 1, "explaintext": 1, "exchars": 1200, "exlimit": "max", "redirects": 1, "titles": "|".join(p[idx] for p in PLANTS.values())})
        for p in r["query"]["pages"]:
            if p.get("extract"):
                intro[lang][p["title"]] = tidy(p["extract"], 2)
    print("FIRMS archives (Ukraine)")
    points = fire_points({k: v[4] for k, v in PLANTS.items()})
    last = f"{FIRMS_YEARS[-1]}-12-31"
    key = map_key()
    avail = availability(key) if key else {}
    checked_until = last
    out = []
    for pid, (uk_t, en_t, uk, en, town, region, owner) in PLANTS.items():
        found = dated_strikes(texts["uk"].get(uk_t, ""), "uk") + dated_strikes(texts["en"].get(en_t, ""), "en")
        # One strike a day: the Ukrainian sentence first, the sources of both together.
        days: dict[str, dict] = {}
        for s in found:
            d = days.setdefault(s["date"], {"date": s["date"], "sources": [], "text": {}})
            d["text"].setdefault(s["lang"], s["text"])
            for src in s["sources"]:
                if src["url"] not in {x["url"] for x in d["sources"]}:
                    d["sources"].append(src)
        pts = points.get(pid, [])
        slat, slon, flare_days = snap(pts, *town)
        snapped = flare_days >= 30
        lat, lon = (slat, slon) if snapped else town
        plant_days = by_day(pts, lat, lon)
        usual = statistics.median([d["mw"] for d in plant_days.values()]) if plant_days else 0.0
        strikes = []
        for s in sorted(days.values(), key=lambda x: x["date"]):
            # A rough place (the town's) may be kilometres off the plant: no satellite check.
            if not snapped:
                pass
            elif s["date"] <= last:
                s["seen"] = seen(plant_days, s["date"], usual)
            elif key:
                near = api_points(key, avail, lat, lon, s["date"])
                if near is not None:
                    s["seen"] = seen(by_day(near, lat, lon), s["date"], usual)
                    checked_until = max(checked_until, s["date"])
            strikes.append(s)
        print(f"  {en}: {len(strikes)} dated strikes, seen {sum(1 for s in strikes if s.get('seen'))}; flares on {flare_days} days{' (moved onto them)' if snapped else ''}")
        out.append({
            "id": f"ua-{pid}",
            "country": "UA",
            "name": {"uk": uk, "en": en},
            "region": region[1],
            "regionUk": region[0],
            "operator": owner[1],
            "operatorUk": owner[0],
            "capacityMtpa": None,
            "lat": round(lat, 4),
            "lon": round(lon, 4),
            **({} if snapped else {"approx": True}),
            "wiki": urls["en"].get(en_t) or f"https://en.wikipedia.org/wiki/{urllib.parse.quote(en_t.replace(' ', '_'))}",
            "wikiUk": urls["uk"].get(uk_t),
            "about": {k: v for k, v in (("uk", intro["uk"].get(uk_t, "")), ("en", intro["en"].get(en_t, ""))) if v},
            "strikes": strikes,
        })
    OUT.write_text(
        json.dumps(
            {
                "source": "Ukrainian and English Wikipedia (CC BY-SA 4.0): the articles of the plants, their dated accounts of strikes and their references; NASA FIRMS VIIRS 375 m",
                "url": "https://uk.wikipedia.org/wiki/" + urllib.parse.quote(PLANTS["kremenchuk"][0].replace(" ", "_")),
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
