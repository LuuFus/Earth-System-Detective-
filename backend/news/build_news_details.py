"""The long account of each news item on the globe (fires, floods, droughts, eruptions...), for its
page on the whole screen: the Wikipedia article's sections in Ukrainian and English (a Ukrainian
translation where there is no Ukrainian article), up to eight photos with their authors and
licences, and the key facts from the article's infobox (area, depth, deaths, damage...).

Sources:
  - English and Ukrainian Wikipedia (CC BY-SA 4.0): the article of each news item.
  - Wikimedia Commons and Wikipedia: the photos, each with its author and licence.
  - backend/news/news_translations_uk.json: Ukrainian accounts written for items with no Ukrainian
    article (marked as translations on the site).

Output (read by the site when a news item is opened): frontend/public/data/news-details/<id>.json

Usage (from the repository root):
    python backend/news/build_news_details.py
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from war.build_war_details import photos, sections  # noqa: E402
from war.build_war_events import get, infobox, plain  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "frontend" / "public" / "data" / "news-details"
TRANSLATIONS = Path(__file__).resolve().parent / "news_translations_uk.json"

# The site's news item: its English Wikipedia article.
ARTICLES = {
    "chornobyl-fires": "2020 Chernobyl exclusion zone wildfires",
    "field-burning": "Stubble burning",
    "luhansk-2020": "2020 in Ukraine",
    "front-fires-2022": "Environmental impact of the Russo-Ukrainian war",
    "kakhovka": "Destruction of the Kakhovka Dam",
    "kyiv-blackout": "Russian strikes against Ukrainian infrastructure",
    "la-2025": "January 2025 Southern California wildfires",
    "maui-2023": "2023 Hawaii wildfires",
    "canada-2023": "2023 Canadian wildfires",
    "evia-2021": "2021 Greece wildfires",
    "amazon-2019": "2019 Amazon rainforest wildfires",
    "valencia-2024": "2024 Spanish floods",
    "derna-2023": "Derna dam collapses",
    "pakistan-2022": "2022 Pakistan floods",
    "europe-drought-2022": "2022 European drought",
    "aral": "Aral Sea",
    "lake-chad": "Lake Chad",
    "sahel": "Sahel",
    "hunga-tonga-2022": "2022 Hunga Tonga–Hunga Haʻapai eruption and tsunami",
    "pinatubo": "1991 eruption of Mount Pinatubo",
    "lockdown-no2": "Impact of the COVID-19 pandemic on the environment",
    "florida-2023": "2023–2025 global coral bleaching event",
    "arctic-ice": "Arctic sea ice decline",
    "columbia-glacier": "Columbia Glacier (Alaska)",
    "ozone-hole": "Ozone depletion",
}
# Items whose article covers much more than the item (a whole year, a whole war): its account is
# the site's own, the article gives photos and facts only.
NO_SECTIONS = {"luhansk-2020"}

# Infobox fields worth showing, with their names.
FACTS = {
    "area": ("Площа", "Area"), "surface_area": ("Площа поверхні", "Surface area"), "max-depth": ("Найбільша глибина", "Max depth"),
    "max_depth": ("Найбільша глибина", "Max depth"), "volume": ("Об’єм", "Volume"), "basin_countries": ("Країни басейну", "Basin countries"),
    "length": ("Довжина", "Length"), "elevation": ("Висота над морем", "Elevation"), "date": ("Дата", "Date"),
    "dates": ("Дати", "Dates"), "duration": ("Тривалість", "Duration"), "location": ("Де", "Where"),
    "deaths": ("Загинули", "Deaths"), "fatalities": ("Загинули", "Deaths"), "injuries": ("Поранені", "Injuries"),
    "missing": ("Зниклі безвісти", "Missing"), "burned_area": ("Площа згарища", "Burned area"), "area_burned": ("Площа згарища", "Burned area"),
    "buildings_destroyed": ("Знищено будівель", "Buildings destroyed"), "structures": ("Знищено споруд", "Structures destroyed"),
    "damages": ("Збитки", "Damage"), "damage": ("Збитки", "Damage"), "cause": ("Причина", "Cause"), "causes": ("Причини", "Causes"),
    "vei": ("Сила вибуху (VEI)", "Explosivity (VEI)"), "type": ("Тип", "Type"), "evacuated": ("Евакуйовано", "Evacuated"),
    "outflow": ("Витік", "Outflow"), "inflow": ("Приплив", "Inflow"), "catchment": ("Площа водозбору", "Catchment"),
}


def facts(wikitext: str) -> list[dict]:
    box = infobox(wikitext)
    out = []
    for key, (uk, en) in FACTS.items():
        raw = box.get(key)
        if not raw:
            continue
        raw = re.sub(r"\{\{\s*(?:convert|cvt)\s*\|\s*([\d.,]+)\s*\|\s*([^|}]+)[^{}]*\}\}", r"\1 \2", raw, flags=re.I)
        v = re.sub(r"\s*\([^)]*\)\s*$", "", plain(raw))[:120].strip(" ,;")
        if v and v not in {o["value"] for o in out}:
            out.append({"label": {"uk": uk, "en": en}, "value": v})
        if len(out) >= 8:
            break
    return out


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    translations = json.loads(TRANSLATIONS.read_text(encoding="utf-8")) if TRANSLATIONS.exists() else {}
    missing_uk = []
    for nid, title in ARTICLES.items():
        r = get("en", {"action": "query", "prop": "revisions|langlinks|pageimages|info", "rvprop": "content", "rvslots": "main", "lllang": "uk", "lllimit": "max", "piprop": "name", "inprop": "url", "redirects": 1, "titles": title})
        p = r["query"]["pages"][0]
        if p.get("missing"):
            print(f"  {nid}: no article {title}")
            continue
        wikitext = p["revisions"][0]["slots"]["main"]["content"]
        uk_title = (p.get("langlinks") or [{}])[0].get("title")
        en_sections = [] if nid in NO_SECTIONS else sections("en", p["title"])
        uk_sections = [] if nid in NO_SECTIONS or not uk_title else sections("uk", uk_title)
        translated = False
        if not uk_sections and nid in translations:
            uk_sections, translated = translations[nid]["sections"], True
        if not uk_sections and nid not in NO_SECTIONS:
            missing_uk.append(nid)
        detail = {
            "id": nid,
            "sections": {"uk": uk_sections, "en": en_sections},
            **({"translated": True} if translated else {}),
            "photos": photos([("en", p["title"]), ("uk", uk_title or "")], p.get("pageimage")),
            "facts": facts(wikitext),
            "wiki": {"en": p["fullurl"], **({"uk": "https://uk.wikipedia.org/wiki/" + uk_title.replace(" ", "_")} if uk_title else {})},
        }
        (OUT / f"{nid}.json").write_text(json.dumps(detail, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        print(f"  {nid}: uk {len(uk_sections)}{' (translation)' if translated else ''}, en {len(en_sections)}, photos {len(detail['photos'])}, facts {len(detail['facts'])}", flush=True)
    print(f"  no Ukrainian account yet: {missing_uk}")


if __name__ == "__main__":
    main()
