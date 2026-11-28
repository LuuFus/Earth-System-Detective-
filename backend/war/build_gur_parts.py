"""What Russian weapons are made of, from the "War&Sanctions" portal of Ukraine's Defence Intelligence
(GUR): the modules of each weapon, how many components were found in it, and the countries and firms
that made them. The site shows these facts with a link to the weapon's page on the portal, where its
3D model is (the portal's models are not copied: they are the portal's own).

Source:
  - Defence Intelligence of Ukraine (ГУР МО України), War&Sanctions, "Components in weapons":
    https://war-sanctions.gur.gov.ua/components/weapon (Ukrainian and English pages).

Output (read by the site, through build_weapons.py): backend/cache/gur/parts.json

Usage (from the repository root):
    python backend/war/build_gur_parts.py
"""

from __future__ import annotations

import html
import json
import re
import time
import urllib.request
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / "backend" / "cache" / "gur"
OUT = CACHE / "parts.json"
BASE = "https://war-sanctions.gur.gov.ua"
AGENT = "Mozilla/5.0 (EarthSystemDetective open data pipeline)"

# The site's weapon id: the portal's page.
PAGES = {
    "shahed": "page-shahed-136",
    "geran3": "page-geran-3",
    "geran4": "page-geran-4-2",
    "geran5": "page-geran-5-k5k",
    "gerbera": "page-gerbera-2",
    "kh101": "page-kh-101",
    "kh59": "page-kh-59",
    "kinzhal": "ballistics/kinzhal",
    "iskander": "ballistics/iskander",
    "iskanderk": "page-iskander-k",
    "kab": "page-umpk-pd",
    "umpb": "page-umpb",
    "banderol": "page-s8000-banderol",
    "lancet": "page-lancet",
    "molniya": "page-molniya",
    "orion": "page-orion",
}


def fetch(path: str) -> str:
    cache = CACHE / "pages" / (re.sub(r"[^a-z0-9]+", "_", path.lower()).strip("_") + ".html")
    if cache.exists() and time.time() - cache.stat().st_mtime < 7 * 86400:
        return cache.read_text(encoding="utf-8")
    for attempt in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(BASE + "/" + path, headers={"User-Agent": AGENT}), timeout=60) as r:
                text = r.read().decode("utf-8")
            cache.parent.mkdir(parents=True, exist_ok=True)
            cache.write_text(text, encoding="utf-8")
            time.sleep(1.0)
            return text
        except Exception as e:  # noqa: BLE001  (a busy server: wait and try again)
            if attempt == 3:
                raise
            print(f"  retry {path} after {type(e).__name__}", flush=True)
            time.sleep(10 * (attempt + 1))
    return ""


def clean(s: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s))).strip()


def parse(page: str) -> dict:
    title = clean((re.search(r"<title>(.*?)</title>", page, re.S) or [None, ""])[1])
    # The 3D view's labelled parts: the weapon's main modules.
    modules = []
    for m in re.finditer(r'<a class="info-div[^"]*js-data[^"]*"[^>]*>(.*?)</a>', page, re.S):
        name = re.search(r'<div class="mb-1">(.*?)</div>', m.group(1), re.S)
        if name and clean(name.group(1)) not in modules:
            modules.append(clean(name.group(1)))
    total = re.search(r'class="summary"[^>]*>\s*[^<\d]*(\d+)', page)
    cards = []
    for c in re.findall(r'class="component-link".*?btn-bottom-alt', page, re.S):
        fields = {}
        for label, value in re.findall(r'<div class="text-white">\s*([^<]+?)\s*</div>\s*<div class="yellow[^"]*">(.*?)</div>', c, re.S):
            fields[clean(label)] = clean(value)
        cards.append(fields)
    return {"title": title, "modules": modules, "total": int(total.group(1)) if total else None, "cards": cards}


def collect(path: str) -> dict:
    """All component cards of a weapon (the portal shows them a page at a time)."""
    first = parse(fetch(path))
    cards = list(first["cards"])
    if first["total"] and len(cards) < first["total"]:
        sep = "&" if "?" in path else "?"
        page = parse(fetch(f"{path}{sep}page=1&per-page=200"))
        if len(page["cards"]) > len(cards):
            cards = page["cards"]
        n = 2
        while len(cards) < first["total"] and n < 40:
            more = parse(fetch(f"{path}{sep}page={n}&per-page=12"))["cards"]
            if not more:
                break
            cards += more
            n += 1
    first["cards"] = cards
    return first


def summary(info: dict) -> dict:
    countries = Counter(c.get("Країна виробника") or c.get("Manufacturer's headquarters country") or c.get("Country") for c in info["cards"])
    makers = Counter(c.get("Виробник") or c.get("Manufacturer") for c in info["cards"])
    unknown = {None, "", "Не ідентифіковано", "Not identified", "Unidentified"}
    return {
        "title": info["title"],
        "modules": info["modules"][:12],
        "total": info["total"] or len(info["cards"]),
        "countries": [[k, n] for k, n in countries.most_common() if k not in unknown][:10],
        "makers": [k for k, _ in makers.most_common() if k not in unknown][:12],
    }


def main() -> None:
    print("GUR War&Sanctions: components in weapons")
    out = {}
    for wid, path in PAGES.items():
        try:
            uk = summary(collect(path))
            en = summary(collect("en/" + path))
        except Exception as e:  # noqa: BLE001  (a page taken down: that weapon shows without parts)
            print(f"  {wid}: {type(e).__name__}")
            continue
        out[wid] = {"url": {"uk": f"{BASE}/{path}", "en": f"{BASE}/en/{path}"}, "uk": uk, "en": en}
        print(f"  {wid}: {uk['total']} components, {len(uk['modules'])} modules, countries {uk['countries'][:4]}")
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({"source": "Defence Intelligence of Ukraine (GUR), War&Sanctions: components in weapons", "url": f"{BASE}/components/weapon", "parts": out}, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"  wrote {OUT}")


if __name__ == "__main__":
    main()
