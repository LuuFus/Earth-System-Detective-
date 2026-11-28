"""Russian strikes on Ukraine and the crimes of the occupation, each from its own Wikipedia article:
when, where, how many were killed and injured, what it was hit with, a photo and a short account
in Ukrainian and English.

Why Wikipedia: each of these articles gathers the reports of the State Emergency Service, the
regional administrations, the prosecutors and the press, and cites them; its infobox gives the
date, the place, the dead and injured and the weapons in a form a script can read. The site links
every event to its article, where those sources are.

Sources:
  - English Wikipedia (CC BY-SA 4.0): the articles in "Russian airstrikes during the Russian
    invasion of Ukraine" (with its subcategories) and "Russian war crimes in Ukraine"; their
    infoboxes, coordinates, lead images and first paragraphs.
  - Ukrainian Wikipedia (CC BY-SA 4.0): the first paragraphs and titles of the same articles in
    Ukrainian, where they exist.
  - The lead image of each article from Wikimedia Commons or Wikipedia, with its author and licence.

Kinds:
  - mass: a massive combined attack across Ukraine (the title says so, or the account gives at
    least 100 missiles and drones);
  - strike: a strike on one place;
  - crime: a killing of civilians under occupation (a massacre, executions, torture).

Output (read by the site): frontend/public/data/ukraine/war-events.json

Usage (from the repository root):
    python backend/war/build_war_events.py
"""

from __future__ import annotations

import datetime as dt
import hashlib
import html
import json
import re
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / "backend" / "cache" / "war-events"
OUT = ROOT / "frontend" / "public" / "data" / "ukraine" / "war-events.json"
# No generic link in it: Wikimedia throttles such agents (HTTP 429) as shared by many scripts.
AGENT = "EarthSystemDetective/1.0 (open data pipeline) python-urllib"
API = {"en": "https://en.wikipedia.org/w/api.php", "uk": "https://uk.wikipedia.org/w/api.php"}

# Categories and how deep to follow their subcategories.
ROOTS = [
    ("Category:Russian airstrikes during the Russian invasion of Ukraine", 2),
    ("Category:Russian war crimes in Ukraine", 1),
    ("Category:Massacres in Ukraine", 0),
    ("Category:Mass graves in Ukraine", 0),
]
# Subcategories that are not events (people, buildings, overviews).
SKIP_CATS = re.compile(r"Deaths by|Genocide|Religious buildings|Wagner|people|Prisoners|Children|Deportation|Filtration", re.I)
# Articles that are overviews or not in Ukraine.
SKIP_TITLES = re.compile(r"\(\d{4}[–-](?:present|\d{4})\)|^\w+ (?:strikes|attacks)$|^(List of|Russian strikes (on|against)|Russian attacks on|Attacks on|War crimes|Allegations|Art theft|Russian war crimes|Use of|Torture of|Sexual violence|Child abductions|Strikes on|Bombardment of|Bombing of|Shelling of|Siege of|Kyiv strikes|Odesa strikes|Kharkiv strikes|Battle of|Aerial warfare|Azerbaijan Airlines)|counteroffensive|front of the", re.I)

# Left out by name: an account that tells the crime in the occupiers' terms (a case under the
# Russian criminal code, "detained by the Russian authorities").
EXCLUDE = {"Volnovakha massacre", "Volnovakha family murders"}

# Events whose article has no infobox to read: what the article says, set here. Oleshky: occupied
# since the first days, cut off between the Dnipro floodplain and the Russian lines since the Russian
# retreat from the right bank in November 2022; no drinking water since the Kakhovka dam was blown up.
EXTRA: dict[str, dict] = {
    "Blockade of Oleshky": {
        "date": "2022-11", "month": True, "lat": 46.6236, "lon": 32.7186, "kind": "crime", "place": "Oleshky, Kherson Oblast, Ukraine",
        # The evacuation route announced in October 2026, redrawn from Radio Svoboda's map (approximate,
        # as that map says): by bus through occupied Crimea to Anapa, by plane to Gomel in Belarus,
        # then across the border into the Chernihiv region.
        "route": {
            "sources": [
                {"title": "Радість і сльози. Зустріч вивезених із Олешків на Чернігівщині", "url": "https://www.radiosvoboda.org/a/vyvezeni-z-okupovanykh-oleshkiv-v-ukrayinu-shcho-vidomo/33887629.html", "work": "Радіо Свобода"},
                {"title": "До Білорусі прибули літаки з жителями окупованих Олешків, які захотіли виїхати до України", "url": "https://www.radiosvoboda.org/a/news-oleshky-bilorus-litaky-arakhamiya/33887891.html", "work": "Радіо Свобода"},
            ],
            "stops": [
                {"name": {"uk": "Олешки", "en": "Oleshky"}, "lat": 46.62, "lon": 32.72},
                {"name": {"uk": "Крим", "en": "Crimea"}, "lat": 45.35, "lon": 34.05},
                {"name": {"uk": "Анапа", "en": "Anapa"}, "lat": 44.89, "lon": 37.32},
                {"name": {"uk": "Гомель", "en": "Gomel"}, "lat": 52.44, "lon": 30.99},
                {"name": {"uk": "Чернігівщина", "en": "Chernihiv region"}, "lat": 51.75, "lon": 31.25},
            ],
            "legs": ["bus", "bus", "plane", "bus"],
            # The flight cannot cross Ukraine's sky: drawn over Russia, east of the border (Krasnodar,
            # Rostov, Voronezh, Oryol, Bryansk regions), as a schematic way, not a flight track.
            "via": [None, None, [[45.4, 38.9], [47.4, 40.7], [49.5, 41.3], [51.3, 40.1], [52.7, 36.2], [53.25, 33.7]], None],
        },
    },
}
# Ukraine with a margin; points in Russia (an accidental bombing of Belgorod) are left out by the text.
BOX = (44.2, 52.5, 22.0, 40.4)
UKRAINE_MIDDLE = (48.75, 31.3)

UK_MONTHS = ["січня", "лютого", "березня", "квітня", "травня", "червня", "липня", "серпня", "вересня", "жовтня", "листопада", "грудня"]
MONTHS = {m: i for i, m in enumerate(["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"], 1)}

# What the strike was made with: the name used on the site and what the articles call it.
WEAPONS = {
    # Shahed-136 / Geran-2, not the jet Geran-3 or the newer Geran-4 and -5.
    "shahed": r"Shahed(?![- ]?(?:238|107))|Geran(?:-2)?(?![- ]?[345])|Герань(?:-2)?(?![- ]?[345])|Шахед",
    "geran3": r"Geran-3|Герань-3|Shahed[- ]238|jet[- ]powered (?:Shahed|Geran)",
    "geran4": r"Geran-4|Geran-3/4|Герань-4|Герань-3/4",
    "geran5": r"Geran-5|Герань-5",
    "gerbera": r"Gerbera|Гербер",
    "banderol": r"Banderol|Бандерол|S8000",
    "lancet": r"Lancet|Ланцет",
    "molniya": r"Molniya|Молні[яї]|Молния",
    "zircon": r"Zircon|Tsirkon|Циркон|3M22",
    "iskanderk": r"Iskander-K|9M728|9M729|Іскандер-К|R-500",
    "umpb": r"UMPB|УМПБ|D-30SN",
    "kh101": r"Kh-101|Kh-555|Х-101|Х-555",
    "kalibr": r"Kalibr|3M-?54|3M-?14|«Калібр|Калібр»|ракет\w*\s+(?:типу\s+)?Калібр|Калібр(?:и|ами|ів)\b",
    "iskander": r"Iskander(?!-K)|9M723|Іскандер(?!-К)|9М723",
    "kn23": r"KN-23|Hwasong-11|Хвасон",
    "kinzhal": r"Kinzhal|Kh-47|Кинджал|Х-47",
    "kh22": r"Kh-22|Kh-32|Х-22|Х-32",
    "s300": r"S-300|S-400|48N6|5V55|С-300|С-400",
    "kh59": r"Kh-59|Kh-69|Х-59|Х-69",
    "oniks": r"Oniks|P-800|Онікс|П-800",
    "kab": r"glide bomb|(?<!un)guided bomb|\bKAB\b|UMPK|\bКАБ|УМПК|(?<!не)керован\w* авіа\w*бомб",
    # Bombs dropped from aircraft, unguided (the Mariupol theatre).
    "bomb": r"unguided bomb|aerial bomb|FAB-\d+|ФАБ-\d+|бомбов\w* (?:авіаційн|удар)|авіабомб|авіаційн\w* бомб",
    "tochka": r"Tochka|Точка",
    "cluster": r"cluster munition|cluster bomb|Uragan|Smerch|Tornado-S|касетн",
    "oreshnik": r"Oreshnik|Орєшнік|Орешник",
    "fpv": r"\bFPV\b",
    # Not "shelling": the articles use it for missile strikes too.
    "artillery": r"artillery|howitzer|\bMLRS\b|Grad\b|артилер|РСЗВ",
}


API_CACHE_HOURS = 20


def get(lang: str, params: dict) -> dict:
    """
    A Wikipedia API answer. Answers are kept for a day on disk, so running the scripts again (or
    one after another) does not ask Wikipedia for the same pages and run into its rate limit.
    """
    params = {**params, "format": "json", "formatversion": "2"}
    url = API[lang] + "?" + urllib.parse.urlencode(params)
    path = CACHE / "api" / (hashlib.sha1(url.encode()).hexdigest() + ".json")
    if path.exists() and time.time() - path.stat().st_mtime < API_CACHE_HOURS * 3600:
        return json.loads(path.read_text(encoding="utf-8"))
    for attempt in range(6):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": AGENT}), timeout=60) as r:
                data = json.load(r)
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(json.dumps(data), encoding="utf-8")
            time.sleep(0.3)
            return data
        except Exception as e:  # noqa: BLE001  (rate limits: wait and try again)
            if attempt == 5:
                raise
            wait = int(getattr(e, "headers", {}).get("Retry-After", 0) or 0) if hasattr(e, "headers") and e.headers else 0
            print(f"  retry after {type(e).__name__}", flush=True)
            time.sleep(max(wait, 30 * (attempt + 1)))
    return {}


def members(cat: str) -> tuple[list[str], list[str]]:
    pages: list[str] = []
    subs: list[str] = []
    cont: dict = {}
    while True:
        r = get("en", {"action": "query", "list": "categorymembers", "cmtitle": cat, "cmlimit": "max", **cont})
        for m in r["query"]["categorymembers"]:
            if m["ns"] == 0:
                pages.append(m["title"])
            elif m["ns"] == 14:
                subs.append(m["title"])
        if "continue" not in r:
            return pages, subs
        cont = r["continue"]


def crawl() -> list[str]:
    seen_cats: set[str] = set()
    titles: dict[str, None] = {}
    queue = [(c, d) for c, d in ROOTS]
    while queue:
        cat, depth = queue.pop(0)
        if cat in seen_cats or SKIP_CATS.search(cat):
            continue
        seen_cats.add(cat)
        pages, subs = members(cat)
        for t in pages:
            titles.setdefault(t)
        if depth > 0:
            queue += [(s, depth - 1) for s in subs]
    return [t for t in titles if not SKIP_TITLES.search(t)]


def batches(items: list, n: int):
    for i in range(0, len(items), n):
        yield items[i : i + n]


def infobox(text: str) -> dict[str, str]:
    """The first infobox's parameters (top-level | only)."""
    i = text.find("{{Infobox")
    if i < 0:
        return {}
    depth = 0
    j = i
    while j < len(text) - 1:
        two = text[j : j + 2]
        if two in ("{{", "[["):
            depth += 1
            j += 2
            continue
        if two in ("}}", "]]"):
            depth -= 1
            j += 2
            if depth == 0:
                break
            continue
        j += 1
    body = text[i + 2 : j - 2]
    out: dict[str, str] = {}
    depth = 0
    part = []
    parts = []
    k = 0
    while k < len(body):
        two = body[k : k + 2]
        if two in ("{{", "[["):
            depth += 1
            part.append(two)
            k += 2
            continue
        if two in ("}}", "]]"):
            depth -= 1
            part.append(two)
            k += 2
            continue
        if body[k] == "|" and depth == 0:
            parts.append("".join(part))
            part = []
        else:
            part.append(body[k])
        k += 1
    parts.append("".join(part))
    for p in parts[1:]:
        key, eq, value = p.partition("=")
        if eq:
            out[key.strip().lower().replace(" ", "_")] = value.strip()
    return out


def plain(s: str) -> str:
    """Wiki markup to plain text."""
    s = re.sub(r"<ref[^>]*/>", "", s)
    s = re.sub(r"<ref[^>]*>.*?</ref>", "", s, flags=re.S)
    s = re.sub(r"<!--.*?-->", "", s, flags=re.S)
    # Pictures and their captions are not part of the text.
    s = re.sub(r"\[\[(?:File|Image):(?:[^\[\]]|\[\[[^\[\]]*\]\])*\]\]", "", s, flags=re.I)
    s = re.sub(r"\{\{(?:efn|refn|sfn|ref label|cn|citation needed)[^{}]*\}\}", "", s, flags=re.I)
    s = re.sub(r"<br\s*/?>", ", ", s)
    s = re.sub(r"<[^>]+>", "", s)
    for _ in range(4):
        s = re.sub(r"\{\{(?:nowrap|small|nobr|lang\|[a-z-]+)\|([^{}]*)\}\}", r"\1", s, flags=re.I)
        s = re.sub(r"\{\{flag(?:icon|country)?\|([^{}|]*)[^{}]*\}\}", lambda m: "" if "icon" in m.group(0)[:9].lower() else m.group(1), s, flags=re.I)
        s = re.sub(r"\{\{[^{}]*\}\}", "", s)
    s = re.sub(r"\[\[(?:[^|\]]*\|)?([^\]]*)\]\]", r"\1", s)
    s = re.sub(r"\[https?://\S+ ([^\]]*)\]", r"\1", s)
    s = s.replace("'''", "").replace("''", "")
    return html.unescape(re.sub(r"\s+", " ", s)).strip(" ,;")


def parse_date(raw: str) -> tuple[str | None, bool]:
    """(YYYY-MM-DD or YYYY-MM, month only?) from an infobox date."""
    m = re.search(r"\{\{\s*(?:start[ _]date(?:[ _]and[ _]age)?|dts|date)\s*\|([^{}]*)\}\}", raw, re.I)
    if m:
        nums = [p.strip() for p in m.group(1).split("|") if re.fullmatch(r"\s*\d{1,4}\s*", p)]
        if len(nums) >= 3 and len(nums[0]) == 4:
            return f"{int(nums[0]):04d}-{int(nums[1]):02d}-{int(nums[2]):02d}", False
        if len(nums) == 2 and len(nums[0]) == 4:
            return f"{int(nums[0]):04d}-{int(nums[1]):02d}", True
    text = plain(raw).lower()
    m = re.search(r"(\d{1,2})(?:\s*[–-]\s*\d{1,2})?\s+(" + "|".join(MONTHS) + r")\s+(\d{4})", text)
    if m:
        return f"{int(m.group(3)):04d}-{MONTHS[m.group(2)]:02d}-{int(m.group(1)):02d}", False
    m = re.search(r"(" + "|".join(MONTHS) + r")\s+(\d{1,2}),?\s+(\d{4})", text)
    if m:
        return f"{int(m.group(3)):04d}-{MONTHS[m.group(1)]:02d}-{int(m.group(2)):02d}", False
    m = re.search(r"(" + "|".join(MONTHS) + r")\s+(\d{4})", text)
    if m:
        return f"{int(m.group(2)):04d}-{MONTHS[m.group(1)]:02d}", True
    return None, False


def count(raw: str | None) -> tuple[int | None, bool]:
    """The first number of a deaths or injuries field, and whether it is a lower bound."""
    if not raw:
        return None, False
    text = plain(raw)
    m = re.search(r"(\d[\d,]*)\s*(\+)?", text)
    if not m:
        return None, False
    n = int(m.group(1).replace(",", ""))
    at_least = bool(m.group(2)) or bool(re.search(r"at least|over|more than|\bc\.|about|approximately|several", text[: m.start() + 1], re.I))
    return (n, at_least) if n < 100000 else (None, False)


def launched(text: str) -> tuple[int | None, int | None]:
    """Missiles and drones launched, as the account gives them (largest number of each)."""
    missiles = drones = None
    # A number on its own: not "Kh-101 missiles" or "S-300 missiles".
    # Words between the number and "missiles" are not numbers: "54 of 69 missiles" gives 69.
    for m in re.finditer(r"(?<![\w.-])(\d[\d,]{0,5})\s+(?:(?!\d)[\w-]+\s+){0,3}?(missiles|drones|UAVs|Shaheds)\b", text):
        n = int(m.group(1).replace(",", ""))
        if n > 2000:
            continue
        if m.group(2) == "missiles":
            missiles = max(missiles or 0, n)
        else:
            drones = max(drones or 0, n)
    return missiles, drones


WAVES_ARTICLE = "Russian strikes against Ukrainian infrastructure"

# Strikes told only in Ukrainian Wikipedia (no English article yet), with their English title; their
# English account is a translation of the Ukrainian lead (war_translations_en.json). "near": the town
# of a strike on one town, when the article has no coordinates; "at": that town's place, for when its
# article gives none to the API either (a strike on one town must never fall in Ukraine's middle).
UK_ONLY = {
    "Ракетний удар по Харкову 7 березня 2026": {"kind": "strike", "en": "Missile strike on Kharkiv, 7 March 2026", "near": "Харків", "at": (49.993, 36.231)},
    "Масований обстріл України 24 березня 2026": {"kind": "mass", "wide": True, "en": "Russian strikes on Ukraine, 24 March 2026"},
    "Масований обстріл Дніпра 25 квітня 2026": {"kind": "mass", "en": "Massive attack on Dnipro, 25 April 2026", "near": "Дніпро", "at": (48.465, 35.046)},
    "Масований обстріл України 2 червня 2026": {"kind": "mass", "wide": True, "en": "Russian strikes on Ukraine, 2 June 2026"},
    "Масований обстріл України 15 червня 2026": {"kind": "mass", "wide": True, "en": "Russian strikes on Ukraine, 15 June 2026"},
    "Удар по торговельному центру в Кривому Розі 21 серпня 2026": {"kind": "strike", "en": "Strike on a shopping centre in Kryvyi Rih, 21 August 2026", "near": "Кривий Ріг", "at": (47.910, 33.392)},
}


# Strikes with the newer weapons (Geran-3, -4, -5, Banderol) that Ukrainian Wikipedia tells in a
# paragraph of an article about a town or a station, not in an article of their own: the paragraph is
# the account, its references the sources. Dead and injured as the paragraph gives them (in words).
# "at": the town's place where its article gives none to the API.
PARAGRAPHS = [
    {"article": "Лозова (станція)", "find": "6 серпня 2026", "date": "2026-08-06", "near": "Лозова", "at": (48.889, 36.317), "weapons": ["geran3"], "deaths": 2, "injured": 11,
     "title": {"uk": "Удар «Герань-3» по станції Лозова", "en": "Geran-3 strike on Lozova station"}},
    {"article": "Обстріли Білої Церкви", "find": "Герань-4", "date": "2026-09-08", "near": "Біла Церква", "weapons": ["geran4"],
     "replace": [("Увечері цього ж дня", "Увечері 8 вересня 2026 року")],
     "title": {"uk": "Удар «Герань-4» по заводу в Білій Церкві", "en": "Geran-4 strike on a food plant in Bila Tserkva"}},
    {"article": "Обстріли Рівного", "find": "21 жовтня", "date": "2026-10-21", "near": "Рівне", "at": (50.620, 26.252), "weapons": ["geran5"],
     "replace": [("21 жовтня,", "21 жовтня 2026 року,")],
     "title": {"uk": "Удар «Герань-5» по Рівному", "en": "Geran-5 strike on Rivne"}},
    {"article": "Обстріли Білої Церкви", "find": "Бандерол", "date": "2026-11-08", "near": "Біла Церква", "weapons": ["banderol"],
     "title": {"uk": "Удар «Бандероллю» по Білій Церкві", "en": "Banderol strike on Bila Tserkva"}},
    {"article": "Кролевець (станція)", "find": "21 листопада 2026", "date": "2026-11-21", "near": "Кролевець", "at": (51.548, 33.385), "weapons": ["geran5"], "injured": 4,
     "title": {"uk": "Удар «Герань-5» по станції Кролевець", "en": "Geran-5 strike on Krolevets station"}},
    {"article": "Люботин (станція)", "find": "23 листопада 2026", "date": "2026-11-23", "near": "Люботин", "weapons": ["geran5"],
     "replace": [("рокуросійські", "року російські")],
     "title": {"uk": "Удар «Герань-5» по станції Люботин", "en": "Geran-5 strike on Liubotyn station"}},
]


def paragraph_events() -> list[dict]:
    """The PARAGRAPHS strikes, shaped like the other events (their texts set here, no photo)."""
    articles = sorted({x["article"] for x in PARAGRAPHS})
    r = get("uk", {"action": "query", "prop": "revisions|info|coordinates", "inprop": "url", "colimit": "max", "rvprop": "content", "rvslots": "main", "redirects": 1, "titles": "|".join(articles)})
    back = trail(r)
    pages = {back.get(p["title"], p["title"]): p for p in r["query"]["pages"] if not p.get("missing")}
    towns = sorted({x["near"] for x in PARAGRAPHS})
    t = get("uk", {"action": "query", "prop": "coordinates", "colimit": "max", "redirects": 1, "titles": "|".join(towns)})
    tback = trail(t)
    town_at = {tback.get(p["title"], p["title"]): (p["coordinates"][0]["lat"], p["coordinates"][0]["lon"]) for p in t["query"]["pages"] if p.get("coordinates")}
    out = []
    for x in PARAGRAPHS:
        p = pages.get(x["article"])
        if not p:
            print(f"  (not found: {x['article']})")
            continue
        text = p.get("revisions", [{}])[0].get("slots", {}).get("main", {}).get("content", "")
        line = next((ln for ln in text.split("\n") if x["find"] in ln), "")
        if not line:
            print(f"  (no paragraph with {x['find']!r} in {x['article']})")
            continue
        told = plain(re.sub(r"<ref[^>]*/>|<ref[^>]*>.*?</ref>", "", line, flags=re.S)).strip()
        # A paragraph that ends by introducing a quotation ("…підтвердив голова ОДА:") ends before it.
        told = re.sub(r"\s*[^.!?]*:\s*$", "", told)
        # A paragraph that leans on the one before ("that same evening") gets its day written in.
        for old, new in x.get("replace", []):
            told = told.replace(old, new)
        sources = [c for c in (cite(m.group(1)) for m in re.finditer(r"<ref[^>/]*>(.*?)</ref>", line, re.S)) if c]
        # A station's article has the station's place; a town's shelling article, the town's.
        c = (p.get("coordinates") or [None])[0]
        at = (c["lat"], c["lon"]) if c and "станція" in x["article"] else town_at.get(x["near"]) or x.get("at")
        if not at:
            print(f"  (no place for {x['near']})")
            continue
        lat, lon = at
        out.append({
            "id": re.sub(r"[^a-z0-9]+", "-", x["title"]["en"].lower()).strip("-"),
            "kind": "strike",
            "date": x["date"],
            "lat": round(lat, 4),
            "lon": round(lon, 4),
            "place": f"{x['near']}, Ukraine",
            "title": x["title"],
            **({"deaths": x["deaths"]} if "deaths" in x else {}),
            **({"injured": x["injured"]} if "injured" in x else {}),
            "weapons": x["weapons"],
            "_boxed": x["weapons"],
            "text": {"uk": told},
            "sources": sources or [{"title": p["title"], "url": p["fullurl"], "work": "Вікіпедія"}],
            "wiki": {"en": p["fullurl"], "uk": p["fullurl"]},
            "ukOnly": True,
            # The account is one paragraph of a longer article: the full page tells only it.
            "paragraphOf": p["title"],
            "_title": "",
            "_image": None,
        })
    return out


def uk_count(raw: str | None) -> tuple[int | None, bool]:
    """The first number of a Ukrainian infobox field, and whether it is a lower bound."""
    if not raw:
        return None, False
    text = plain(raw)
    m = re.search(r"(\d[\d\s]*)\s*(\+)?", text)
    if not m:
        return None, False
    n = int(re.sub(r"\D", "", m.group(1)))
    at_least = bool(m.group(2)) or bool(re.search(r"щонайменше|понад|більше|близько|не менше", text[: m.start() + 1], re.I))
    return (n, at_least) if n < 100000 else (None, False)


def uk_launched(text: str) -> tuple[int | None, int | None]:
    """Missiles and drones launched, as a Ukrainian account gives them (largest number of each)."""
    missiles = drones = None
    for m in re.finditer(r"(?<![\w.-])(\d{1,4})\s+(?:(?!\d)[\w«»/-]+\s+){0,3}?(ракет\w*|БпЛА|безпілотник\w*|дрон\w*|шахед\w*)", text, re.I):
        n = int(m.group(1))
        if m.group(2).lower().startswith("ракет"):
            missiles = max(missiles or 0, n)
        else:
            drones = max(drones or 0, n)
    return missiles, drones


def uk_only_events() -> list[dict]:
    """Events from the Ukrainian articles of UK_ONLY, shaped like the others (before their texts and photos)."""
    titles = list(UK_ONLY)
    r = get("uk", {"action": "query", "prop": "coordinates|pageimages|revisions|info", "inprop": "url", "rvprop": "content", "rvslots": "main", "piprop": "name", "redirects": 1, "titles": "|".join(titles)})
    back = trail(r)
    pages = {back.get(p["title"], p["title"]): p for p in r["query"]["pages"] if not p.get("missing")}
    towns = sorted({x["near"] for x in UK_ONLY.values() if x.get("near")})
    t = get("uk", {"action": "query", "prop": "coordinates", "colimit": "max", "redirects": 1, "titles": "|".join(towns)}) if towns else {"query": {"pages": []}}
    tback = trail(t)
    town_at = {tback.get(p["title"], p["title"]): (p["coordinates"][0]["lat"], p["coordinates"][0]["lon"]) for p in t["query"]["pages"] if p.get("coordinates")}
    out = []
    for title, extra in UK_ONLY.items():
        p = pages.get(title)
        if not p:
            print(f"  (no Ukrainian article: {title})")
            continue
        dm = re.search(r"(\d{1,2})\s+(" + "|".join(UK_MONTHS) + r")\s+(\d{4})", title)
        date = f"{dm.group(3)}-{UK_MONTHS.index(dm.group(2)) + 1:02d}-{int(dm.group(1)):02d}"
        text = p.get("revisions", [{}])[0].get("slots", {}).get("main", {}).get("content", "")
        field = lambda *names: next((m.group(1) for n in names if (m := re.search(r"\|\s*" + n + r"\s*=\s*([^\n]+)", text, re.I))), None)  # noqa: E731
        deaths, deaths_min = uk_count(field(r"загибл\w*", r"вбит\w*", r"загинул\w*"))
        injured, injured_min = uk_count(field(r"поранен\w*", r"постраждал\w*"))
        c = (p.get("coordinates") or [None])[0]
        if extra.get("wide"):
            lat, lon = UKRAINE_MIDDLE
        elif c:
            lat, lon = c["lat"], c["lon"]
        else:
            at = town_at.get(extra.get("near", "")) or extra.get("at")
            if not at:
                print(f"  (no place for {title}: left out)")
                continue
            lat, lon = at
        lead = plain(re.split(r"\n==", text)[0])
        missiles, drones = uk_launched(lead)
        # No infobox: the dead and injured as the lead gives them ("Загинули 10 людей…",
        # "загинули щонайменше 16…, понад 130 були поранені").
        if deaths is None:
            m = re.search(r"[Зз]агину\w*\s+(щонайменше\s+|понад\s+)?(\d+)|(щонайменше\s+|понад\s+)?(\d+)\s+(?:\w+\s+){0,2}загину", lead)
            if m:
                deaths, deaths_min = int(m.group(2) or m.group(4)), bool(m.group(1) or m.group(3))
        if injured is None:
            m = re.search(r"(щонайменше\s+|понад\s+)?(\d+)\s+(?:\w+\s+){0,2}(?:отримал\w+ поранен|\w*\s*поранен)", lead)
            if m:
                injured, injured_min = int(m.group(2)), bool(m.group(1))
        out.append({
            "id": re.sub(r"[^a-z0-9]+", "-", extra["en"].lower()).strip("-")[:80],
            "kind": extra["kind"],
            "date": date,
            "lat": round(lat, 4),
            "lon": round(lon, 4),
            **({"wide": True} if extra.get("wide") else {}),
            "place": "Ukraine" if extra.get("wide") else f"{extra.get('near', '')}, Ukraine",
            "title": {"en": extra["en"], "uk": title},
            **({"deaths": deaths} if deaths is not None else {}),
            **({"deathsMin": True} if deaths_min else {}),
            **({"injured": injured} if injured is not None else {}),
            **({"injuredMin": True} if injured_min else {}),
            **({"missiles": missiles} if missiles and extra["kind"] == "mass" else {}),
            **({"drones": drones} if drones and extra["kind"] == "mass" else {}),
            "weapons": [k for k, rx in WEAPONS.items() if re.search(rx, lead, re.I)],
            "_boxed": [],
            # No English article: the English link is the Ukrainian one too.
            "wiki": {"en": p["fullurl"], "uk": p["fullurl"]},
            "ukOnly": True,
            "_title": "",
            "_image": p.get("pageimage"),
        })
    return out


def cite(body: str) -> dict | None:
    """A source from a cite template: its title, address and publisher."""
    def param(name: str) -> str:
        # A value may hold [[links|with a bar]]: those do not end it.
        m = re.search(r"\|\s*" + name + r"\s*=\s*((?:\[\[[^\]]*\]\]|[^|}])*)", body, re.I)
        return plain(m.group(1)) if m else ""
    url = param("url")
    if not url.startswith("http"):
        return None
    work = param("website") or param("work") or param("newspaper") or param("publisher") or param("agency")
    return {"title": param("title")[:160], "url": url, "work": work[:60]}


def waves(text: str) -> list[dict]:
    """
    The big waves of missiles and drones from the Timeline of "Russian strikes against Ukrainian
    infrastructure": a sentence that says Russia launched or fired missiles or drones, with its
    day, the numbers it gives, the dead it gives, and the sources of its paragraph.
    """
    start = text.find("== Timeline")
    end = text.find("== Spillover")
    if start < 0:
        return []
    body = text[start : end if end > 0 else None]
    named = {m.group(1): m.group(2) for m in re.finditer(r"<ref name=\"?([^\">/]+)\"?\s*>(.*?)</ref>", text, re.S)}
    year = month = None
    day_head = None
    out: list[dict] = []
    for block in re.split(r"\n\s*\n|\n(?==)", body):
        h = re.match(r"\s*(=+)\s*(.+?)\s*\1", block)
        if h:
            title = plain(h.group(2)).lower()
            ym = re.search(r"(" + "|".join(MONTHS) + r")\s+(\d{4})", title)
            if ym:
                month, year, day_head = MONTHS[ym.group(1)], int(ym.group(2)), None
            dm = re.match(r"(\d{1,2})(?:[–-]\d{1,2})?\s+(" + "|".join(MONTHS) + r")$", title)
            if dm:
                day_head, month = int(dm.group(1)), MONTHS[dm.group(2)]
            block = block[h.end() :]
        if not year:
            continue
        sources = []
        for m in re.finditer(r"<ref(?: name=\"?([^\">/]+)\"?)?\s*(/>|>(.*?)</ref>)", block, re.S):
            body_ = m.group(3) if m.group(3) is not None else named.get(m.group(1) or "", "")
            c = cite(body_ or "")
            if c and c["url"] not in {x["url"] for x in sources}:
                sources.append(c)
        para = plain(block)
        for sent in re.split(r"(?<=[.!?])\s+(?=[A-Z])", para):
            if not re.search(r"\b(launched|fired|attacked|struck|targeted|used|carried out|sent|detected|shot down|intercepted)\b", sent):
                continue
            missiles, drones = launched(sent)
            if (missiles or 0) + (drones or 0) < 50:
                continue
            dm = re.search(r"(\d{1,2})(?:[–-]\d{1,2})?\s+(" + "|".join(MONTHS) + r")", sent.lower())
            if dm:
                d, mo = int(dm.group(1)), MONTHS[dm.group(2)]
            elif day_head:
                d, mo = day_head, month
            else:
                continue
            killed = re.search(r"kill(?:ed|ing)\s+(at least\s+)?(\d+)", para[para.find(sent) :][:600])
            out.append({
                "date": f"{year:04d}-{mo:02d}-{d:02d}",
                "missiles": missiles,
                "drones": drones,
                "deaths": int(killed.group(2)) if killed else None,
                "deathsMin": bool(killed and killed.group(1)),
                "text": sent[:500],
                "sources": sources[:4],
            })
    # One wave a day: the sentence with the biggest numbers.
    best: dict[str, dict] = {}
    for w in out:
        k = w["date"]
        if k not in best or (w["missiles"] or 0) + (w["drones"] or 0) > (best[k]["missiles"] or 0) + (best[k]["drones"] or 0):
            best[k] = w
    return sorted(best.values(), key=lambda w: w["date"])


# Words that end in a full stop inside a sentence: "англ.", "рос.", "ст.", "e.g.".
ABBREVIATIONS = {
    "англ", "рос", "укр", "нім", "фр", "лат", "перс", "араб", "ім", "ст", "р", "рр", "тис", "млн", "млрд", "км", "вул",
    "просп", "пл", "м", "с", "смт", "обл", "р-н", "ін", "напр", "див", "тощо", "т", "д", "е", "н", "мол", "ген", "акад",
    "проф", "св", "e.g", "i.e", "etc", "vs", "approx", "no", "st", "mr", "mrs", "dr", "gen", "lt", "col", "u.s", "u.k", "jan",
    "feb", "aug", "sept", "oct", "nov", "dec", "inc", "co", "ltd", "jr", "sr",
}


def split_sentences(text: str) -> list[str]:
    """Sentences: a full stop, ! or ? before a capital letter ends one, unless it closes an abbreviation or an initial."""
    out: list[str] = []
    start = 0
    for m in re.finditer(r"[.!?](?=\s+[A-ZА-ЯІЇЄҐ«\"])", text):
        word = re.search(r"([\w.-]+)$", text[start : m.start()])
        w = word.group(1).lower() if word else ""
        initial = bool(word) and len(word.group(1)) == 1 and word.group(1).isupper()
        if m.group(0) == "." and (w in ABBREVIATIONS or initial or w.replace(".", "") in ABBREVIATIONS):
            continue
        out.append(text[start : m.end()].strip())
        start = m.end()
    if text[start:].strip():
        out.append(text[start:].strip())
    return out


def tidy(extract: str, sentences: int = 3) -> str:
    """
    The first sentences of an article, without stress marks and without the bracket of
    pronunciations and foreign spellings. Wikipedia's own cut stops at abbreviations such as
    "англ." or "рос.", so the text comes whole and is cut here, not after a short word.
    """
    text = re.sub(r"\s+", " ", extract.replace("\u0301", "")).strip()
    text = re.sub(r"\s*\((?:[^()]|\([^()]*\))*[\u0600-\u06FF\u0250-\u02AF/ˈː;](?:[^()]|\([^()]*\))*\)", "", text, count=1)
    # Editors' marks such as [citation needed] or [неавторитетне джерело].
    text = re.sub(r"\[[^\]]{1,40}\]", "", text).replace(" ,", ",")
    out: list[str] = []
    size = 0
    for sentence in split_sentences(text):
        # Whole sentences only: stop before one that would make the text too long to read.
        if out and size + len(sentence) > 1100:
            break
        out.append(sentence)
        size += len(sentence) + 1
        if len(out) >= sentences:
            break
    # The excerpt Wikipedia gives is cut by length: a last sentence with no full stop is cut too.
    if len(out) > 1 and not re.search(r"[.!?»\")]$", out[-1]):
        out.pop()
    return " ".join(out)


def trail(r: dict) -> dict[str, str]:
    """The title asked for, by the title the answer uses (after normalising and redirects)."""
    q = r["query"]
    norm = {x["to"]: x["from"] for x in q.get("normalized", [])}
    back = dict(norm)
    for x in q.get("redirects", []):
        back[x["to"]] = norm.get(x["from"], x["from"])
    return back


def links(raw: str) -> list[str]:
    return [m.group(1).strip() for m in re.finditer(r"\[\[([^|\]#]+)", raw or "")]


def main() -> None:
    CACHE.mkdir(parents=True, exist_ok=True)
    print("Wikipedia categories")
    titles = [t for t in crawl() if t not in EXCLUDE] + [t for t in EXTRA]
    print(f"  {len(titles)} articles")
    pages: dict[str, dict] = {}
    for chunk in batches(titles, 10):
        # A big answer comes in parts: follow "continue" and put the parts of each page together.
        cont: dict = {}
        while True:
            r = get("en", {"action": "query", "prop": "revisions|coordinates|pageimages|langlinks|info", "rvprop": "content|ids", "rvslots": "main", "piprop": "name", "pilimit": "max", "lllang": "uk", "lllimit": "max", "colimit": "max", "inprop": "url", "redirects": 1, "titles": "|".join(chunk), **cont})
            for p in r["query"]["pages"]:
                have = pages.setdefault(p["title"], {})
                for k, v in p.items():
                    if k not in have or not have[k]:
                        have[k] = v
            if "continue" not in r:
                break
            cont = r["continue"]
    pages = {t: p for t, p in pages.items() if "revisions" in p}
    print(f"  {len(pages)} read")

    # Places given only as a linked town: their coordinates.
    towns: dict[str, tuple[float, float]] = {}
    wanted = set()
    boxes: dict[str, dict] = {}
    for title, p in pages.items():
        box = infobox(p["revisions"][0]["slots"]["main"]["content"])
        boxes[title] = box
        if not p.get("coordinates"):
            wanted.update(links(box.get("location", "")))
    for chunk in batches(sorted(wanted), 50):
        r = get("en", {"action": "query", "prop": "coordinates", "colimit": "max", "redirects": 1, "titles": "|".join(chunk)})
        back = trail(r)
        for p in r["query"]["pages"]:
            c = (p.get("coordinates") or [None])[0]
            if c:
                towns[back.get(p["title"], p["title"])] = (c["lat"], c["lon"])

    events = []
    for title, p in pages.items():
        box = boxes[title]
        text = p["revisions"][0]["slots"]["main"]["content"]
        extra = EXTRA.get(title, {})
        date, month = (extra["date"], extra.get("month", False)) if extra else parse_date(box.get("date", ""))
        if not date or date < "2022-02-24":
            continue
        location = extra.get("place") or plain(box.get("location", ""))
        if re.search(r"\bRussia\b|Belgorod|Kursk|Bryansk", location) and "Ukraine" not in location:
            continue
        c = {"lat": extra["lat"], "lon": extra["lon"]} if extra else (p.get("coordinates") or [None])[0]
        wide = False
        if c:
            lat, lon = c["lat"], c["lon"]
        else:
            # The first linked place with coordinates (a plant, a village, a town), else all of Ukraine.
            link = next((x for x in links(box.get("location", "")) if x in towns and x != "Ukraine"), None)
            if link:
                lat, lon = towns[link]
            elif re.search(r"across|regions|multiple|various|several|^\W*Ukraine\W*$", location, re.I):
                lat, lon = UKRAINE_MIDDLE
                wide = True
            else:
                continue
        if not (BOX[0] <= lat <= BOX[1] and BOX[2] <= lon <= BOX[3]):
            continue
        deaths, deaths_min = count(box.get("deaths") or box.get("fatalities") or box.get("killed") or box.get("casualties"))
        injured, injured_min = count(box.get("injuries") or box.get("injured") or box.get("wounded") or box.get("non-fatal_injuries"))
        # The lead: everything before the first section heading (the infobox drops out as a template).
        lead = plain(re.split(r"\n==", text, maxsplit=1)[0])[:6000]
        # The weapon and the numbers launched are in the infobox, the lead, or the section on the
        # attack itself (not the background, which talks of other attacks).
        parts = re.split(r"\n(==[^=].*?==)\s*\n", text)
        attack = next((plain(parts[i + 1])[:4000] for i in range(1, len(parts) - 1, 2) if re.search(r"attack|strike|bomb|shell|event|incident|missile|explosion|course", parts[i], re.I)), "")
        missiles, drones = launched(f"{lead} {attack}")
        # Numbers that do not add up to a mass attack are usually those of a part of it, or of
        # another attack mentioned alongside: kept only when they make the night's total.
        if (missiles or 0) + (drones or 0) < 100:
            missiles = drones = None
        weapon_text = " ".join([box.get("weapons", ""), box.get("weapon", ""), box.get("type", ""), lead, attack])
        named = lambda text: [k for k, rx in WEAPONS.items() if re.search(rx, text, re.I)]  # noqa: E731
        boxed = named(" ".join([box.get("weapons", ""), box.get("weapon", "")]))
        weapons = named(weapon_text)
        kind_text = f"{title} {plain(box.get('type', ''))}"
        uk_title = (p.get("langlinks") or [{}])[0].get("title")
        if extra.get("kind"):
            kind = extra["kind"]
        elif re.search(r"massacre|killings|execution|torture|mass grave|murder of", kind_text, re.I) and not re.search(r"strike|airstrike|missile|bomb", title, re.I):
            kind = "crime"
        # Ukrainian Wikipedia names the big waves "Масований обстріл України <day>".
        elif wide or re.search(r"strikes on Ukraine|attacks? on Ukraine|across Ukraine", title, re.I) or re.search(r"масован", uk_title or "", re.I) or missiles or drones:
            kind = "mass"
        else:
            kind = "strike"
        events.append({
            "id": re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")[:80],
            "kind": kind,
            "date": date,
            **({"month": True} if month else {}),
            "lat": round(lat, 4),
            "lon": round(lon, 4),
            **({"wide": True} if wide else {}),
            "place": location[:120],
            "title": {"en": plain(box.get("name", "")) or title, "uk": uk_title or ""},
            **({"deaths": deaths} if deaths is not None else {}),
            **({"deathsMin": True} if deaths_min else {}),
            **({"injured": injured} if injured is not None else {}),
            **({"injuredMin": True} if injured_min else {}),
            # Numbers launched only for mass attacks: in a single strike's article they are often
            # those of another attack mentioned alongside.
            **({"missiles": missiles} if missiles and kind == "mass" else {}),
            **({"drones": drones} if drones and kind == "mass" else {}),
            "weapons": weapons,
            "_boxed": boxed,
            "wiki": {"en": p["fullurl"], **({"uk": f"https://uk.wikipedia.org/wiki/{urllib.parse.quote(uk_title.replace(' ', '_'))}"} if uk_title else {})},
            **({"route": extra["route"]} if extra.get("route") else {}),
            "_title": title,
            "_image": p.get("pageimage"),
        })
    print(f"  {len(events)} events with a date and a place")
    known_uk = {e["title"]["uk"] for e in events}
    more = [e for e in uk_only_events() if e["title"]["uk"] not in known_uk]
    events += more
    print(f"  {len(more)} more from Ukrainian articles only")
    told = paragraph_events()
    events += told
    print(f"  {len(told)} more from paragraphs of Ukrainian articles (Geran-3, -4, -5, Banderol)")

    # Short accounts: the articles' first sentences, in English and, where it exists, Ukrainian.
    for lang in ("en", "uk"):
        key = "_title" if lang == "en" else None
        names = [e["_title"] if lang == "en" else e["title"]["uk"] for e in events if not e.get("paragraphOf")]
        names = [n for n in names if n]
        got: dict[str, str] = {}
        for chunk in batches(names, 20):
            r = get(lang, {"action": "query", "prop": "extracts", "exintro": 1, "explaintext": 1, "exchars": 1200, "exlimit": "max", "redirects": 1, "titles": "|".join(chunk)})
            back = trail(r)
            for p in r["query"]["pages"]:
                if p.get("extract"):
                    got[back.get(p["title"], p["title"])] = tidy(p["extract"])
        for e in events:
            if e.get("paragraphOf"):
                continue
            name = e[key] if key else e["title"]["uk"]
            e.setdefault("text", {})
            if name and name in got:
                e["text"][lang] = got[name]

    # The Ukrainian account often names the weapon the English lead leaves out (Tochka-U at
    # Kramatorsk): add what it names.
    for e in events:
        # The infobox first, then the Ukrainian lead (short, and it names the weapon actually used),
        # and only then the English lead and the account of the attack, which also mention the
        # weapons of other attacks and of the other side.
        in_uk = [k for k, rx in WEAPONS.items() if re.search(rx, e["text"].get("uk", ""), re.I)]
        boxed = e.pop("_boxed")
        e["weapons"] = boxed or in_uk or e["weapons"]

    # Photos: the lead image, with its author and licence.
    files = sorted({e["_image"] for e in events if e["_image"]})
    info: dict[str, dict] = {}
    for chunk in batches(files, 40):
        r = get("en", {"action": "query", "prop": "imageinfo", "iiprop": "url|extmetadata", "iiurlwidth": 960, "titles": "|".join("File:" + f for f in chunk)})
        for p in r["query"]["pages"]:
            ii = (p.get("imageinfo") or [None])[0]
            if not ii:
                continue
            meta = ii.get("extmetadata", {})
            artist = re.sub(r"<[^>]+>", "", html.unescape(meta.get("Artist", {}).get("value", ""))).strip()
            info[p["title"].removeprefix("File:").replace(" ", "_")] = {
                "src": ii.get("thumburl") or ii["url"],
                "page": ii["descriptionurl"],
                "author": re.sub(r"\s+", " ", artist)[:120],
                "license": meta.get("LicenseShortName", {}).get("value", ""),
            }
    for e in events:
        img = e.pop("_image")
        e.pop("_title")
        if img and img.replace(" ", "_") in info:
            e["photo"] = info[img.replace(" ", "_")]
    # The big waves with no article of their own, from the timeline of the infrastructure strikes.
    r = get("en", {"action": "parse", "page": WAVES_ARTICLE, "prop": "wikitext|revid", "redirects": 1})
    wave_url = f"https://en.wikipedia.org/w/index.php?oldid={r['parse']['revid']}"
    by_date = {e["date"]: e for e in events}
    added = 0
    for w in waves(r["parse"]["wikitext"]):
        if not ("2022-02-24" <= w["date"] <= dt.date.today().isoformat()):
            continue
        e = by_date.get(w["date"])
        if e:
            # The day has an article: it keeps its place and adds the wave's numbers.
            e.setdefault("missiles", w["missiles"]) if w["missiles"] else None
            e.setdefault("drones", w["drones"]) if w["drones"] else None
            if (e.get("missiles") or 0) + (e.get("drones") or 0) >= 100:
                e["kind"] = "mass" if e["kind"] != "crime" else e["kind"]
            continue
        added += 1
        events.append({
            "id": f"wave-{w['date']}",
            "kind": "mass",
            "date": w["date"],
            "lat": UKRAINE_MIDDLE[0],
            "lon": UKRAINE_MIDDLE[1],
            "wide": True,
            "place": "Ukraine",
            "title": {"en": "", "uk": ""},
            **({"deaths": w["deaths"]} if w["deaths"] is not None else {}),
            **({"deathsMin": True} if w["deathsMin"] else {}),
            **({"missiles": w["missiles"]} if w["missiles"] else {}),
            **({"drones": w["drones"]} if w["drones"] else {}),
            "weapons": [k for k, rx in WEAPONS.items() if re.search(rx, w["text"], re.I)] or (["shahed"] if w["drones"] else []),
            "text": {"en": w["text"]},
            "sources": w["sources"],
            "wiki": {"en": wave_url},
        })
    print(f"  {added} more waves from the timeline of {WAVES_ARTICLE}")
    events.sort(key=lambda e: e["date"], reverse=True)

    # Most big waves have their own article in Ukrainian Wikipedia ("Масований обстріл України
    # 7 вересня 2025"), which tells them in full and names the missiles: linked, so the full page
    # of the wave is told from there.
    candidates: dict[str, dict] = {}
    for e in events:
        if not e["id"].startswith("wave-"):
            continue
        y, m, d = e["date"][:10].split("-")
        day = f"{int(d)} {UK_MONTHS[int(m) - 1]} {y}"
        for t in (
            f"Масований обстріл України {day}",
            f"Масований ракетний обстріл України {day}",
            f"Масований ракетний обстріл України {day} року",
            f"Масований ракетний удар по Україні {day}",
            f"Масована атака на Україну {day}",
        ):
            candidates[t] = e
    linked = 0
    for chunk in batches(list(candidates), 12):
        r = get("uk", {"action": "query", "redirects": 1, "titles": "|".join(chunk)})
        norm = {x["from"]: x["to"] for x in r["query"].get("normalized", [])}
        moved = {x["from"]: x["to"] for x in r["query"].get("redirects", [])}
        exist = {p["title"] for p in r["query"]["pages"] if not p.get("missing")}
        for t in chunk:
            found = moved.get(norm.get(t, t), norm.get(t, t))
            e = candidates[t]
            if found in exist and "uk" not in e["wiki"]:
                e["wiki"]["uk"] = f"https://uk.wikipedia.org/wiki/{urllib.parse.quote(found.replace(' ', '_'))}"
                linked += 1
    print(f"  {linked} waves with their own Ukrainian article")

    # Events with no Ukrainian article: the Ukrainian title and account written for them
    # (war_translations_uk.json), marked as translations.
    # And the other way: the English account of events told only in Ukrainian.
    en_path = Path(__file__).resolve().parent / "war_translations_en.json"
    to_en = json.loads(en_path.read_text(encoding="utf-8")) if en_path.exists() else {}
    for e in events:
        if e.get("ukOnly") and e["id"] in to_en:
            e["text"]["en"] = to_en[e["id"]]["text"]
    tr_path = Path(__file__).resolve().parent / "war_translations_uk.json"
    translations = json.loads(tr_path.read_text(encoding="utf-8")) if tr_path.exists() else {}
    for e in events:
        tr = translations.get(e["id"])
        if not tr or e["text"].get("uk"):
            continue
        e["text"]["uk"] = tr["text"]
        e["translated"] = True
        if tr.get("title") and not e["title"]["uk"]:
            e["title"]["uk"] = tr["title"]

    # Several attacks "across Ukraine" share a point: spread them a little around it.
    wide = [e for e in events if e.get("wide")]
    for i, e in enumerate(wide):
        a = i * 2.39996
        r = 0.9 + 0.4 * (i // 8)
        e["lat"] = round(UKRAINE_MIDDLE[0] + r * __import__("math").sin(a), 4)
        e["lon"] = round(UKRAINE_MIDDLE[1] + r * 1.5 * __import__("math").cos(a), 4)

    kinds = {k: sum(1 for e in events if e["kind"] == k) for k in ("mass", "strike", "crime")}
    print(f"  kinds {kinds}; with photo {sum(1 for e in events if 'photo' in e)}; Ukrainian text {sum(1 for e in events if 'uk' in e['text'])}")
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(
        json.dumps(
            {
                "source": "Wikipedia (CC BY-SA 4.0): articles in Russian airstrikes during the Russian invasion of Ukraine and Russian war crimes in Ukraine, with their sources, and the timeline of Russian strikes against Ukrainian infrastructure; photos from Wikimedia Commons and Wikipedia with their authors and licences",
                "built": dt.date.today().isoformat(),
                "events": events,
            },
            ensure_ascii=False,
            separators=(",", ":"),
        ),
        encoding="utf-8",
    )
    print(f"  wrote {OUT} ({OUT.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
