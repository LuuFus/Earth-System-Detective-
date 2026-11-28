"""The weapons of the strikes, Russian and Ukrainian: what each one is, its range, warhead and speed
as its Wikipedia article gives them, a short account in Ukrainian and English, and a 3D model to
turn around (shown from Sketchfab, with its author and licence).

Sources:
  - English and Ukrainian Wikipedia (CC BY-SA 4.0): the article of each weapon, its infobox
    (range, warhead, speed) and first sentences.
  - Sketchfab: the 3D models, embedded with Sketchfab's own viewer; each with its author and
    licence as Sketchfab gives them.
  - Defence Intelligence of Ukraine (GUR), War&Sanctions: what each weapon is made of (its modules,
    how many foreign components, from which countries and firms), from build_gur_parts.py, with a
    link to the weapon's page there and its 3D model.

Output (read by the site): frontend/public/data/ukraine/weapons.json

Usage (from the repository root):
    python backend/war/build_weapons.py
"""

from __future__ import annotations

import datetime as dt
import json
import re
import sys
import urllib.parse
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from war.build_war_events import AGENT, batches, get, infobox, plain, tidy, trail  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "frontend" / "public" / "data" / "ukraine" / "weapons.json"
PARTS = ROOT / "backend" / "cache" / "gur" / "parts.json"


def gur_parts() -> dict:
    """What each weapon is made of (build_gur_parts.py), kept short for the card."""
    if not PARTS.exists():
        print("  no GUR parts yet: run backend/war/build_gur_parts.py first")
        return {}
    out = {}
    for wid, p in json.loads(PARTS.read_text(encoding="utf-8"))["parts"].items():
        out[wid] = {"url": p["url"], **{lang: {"title": p[lang]["title"], "modules": p[lang]["modules"][:10], "total": p[lang]["total"], "countries": p[lang]["countries"][:6], "makers": p[lang]["makers"][:8]} for lang in ("uk", "en")}}
    return out

# id: (side, English article, Sketchfab model or None, Ukrainian name, English name)
WEAPONS: dict[str, tuple[str, str, str | None, str, str]] = {
    "shahed": ("ru", "HESA Shahed 136", "af8ac3d45ade494fb280c99922513ae2", "Шахед-136 (Герань-2)", "Shahed-136 (Geran-2)"),
    "kh101": ("ru", "Kh-101", "6e67414d02f348d28fbe65fa0b6d2de2", "Х-101", "Kh-101"),
    "kalibr": ("ru", "3M-54 Kalibr", "63fc0ac8032c42e3bfd3e548192d5a9c", "Калібр", "Kalibr"),
    "iskander": ("ru", "9K720 Iskander", "1fff10b191114e638a1a261e70480fb1", "Іскандер-М", "Iskander-M"),
    "kn23": ("ru", "Hwasong-11A", "3f4ed0ff5e4a49869c63403f8b652c1c", "KN-23 (Хвасон-11А, КНДР)", "KN-23 (Hwasong-11A, North Korea)"),
    "kinzhal": ("ru", "Kh-47M2 Kinzhal", "208a5e6a4a7f4eec8e57f39d58c9dbe0", "Кинджал (Х-47М2)", "Kinzhal (Kh-47M2)"),
    "kh22": ("ru", "Kh-22", None, "Х-22", "Kh-22"),
    "s300": ("ru", "S-300 missile system", None, "Ракети С-300 по наземних цілях", "S-300 missiles at ground targets"),
    "kh59": ("ru", "Kh-59", "2ff5d1c3172b402db7838ad7d09c7982", "Х-59", "Kh-59"),
    "oniks": ("ru", "P-800 Oniks", "33f8d8c208034c6995714c4fee0aafae", "Онікс (П-800)", "Oniks (P-800)"),
    "kab": ("ru", "UMPK (bomb kit)", "e470af68698d427a9f9edd54460174f4", "Керовані авіабомби (ФАБ з УМПК)", "Glide bombs (FAB with UMPK)"),
    "bomb": ("ru", "FAB-500", None, "Авіабомби (ФАБ)", "Aerial bombs (FAB)"),
    "geran3": ("ru", "Geran (weapons family)", None, "Герань-3 (реактивний «Шахед»)", "Geran-3 (jet-powered Shahed)"),
    "geran4": ("ru", "Geran-4", None, "Герань-4", "Geran-4"),
    "geran5": ("ru", "Geran-5", None, "Герань-5 (малогабаритна крилата ракета)", "Geran-5 (small cruise missile)"),
    "gerbera": ("ru", "Gerbera (drone)", "0b619df8b433445f8d22f3c4afdf7758", "Гербера (дрон-обманка)", "Gerbera (decoy drone)"),
    "banderol": ("ru", "S8000 Banderol", "87eca09dd7d542d9b789c88b14ee8adc", "Бандероль (крилата ракета S8000)", "Banderol (S8000 cruise missile)"),
    "lancet": ("ru", "ZALA Lancet", "9820cfa9d1084d918c85c6dfb6287737", "Ланцет", "Lancet"),
    "molniya": ("ru", "Atlant Aero Molniya", None, "Молнія (ударний дрон)", "Molniya (strike drone)"),
    "zircon": ("ru", "3M22 Zircon", "6edc2c9d6bc942f6bc1e20a349a613e9", "Циркон (3М22)", "Zircon (3M22)"),
    "iskanderk": ("ru", "Novator 9M729", "c5df2cfe5eee4572a382997079817c42", "Іскандер-К (крилаті ракети 9М728 і 9М729)", "Iskander-K (9M728 and 9M729 cruise missiles)"),
    "umpb": ("ru", "UMPB D-30SN", None, "Керована бомба УМПБ Д-30СН", "UMPB D-30SN guided bomb"),
    "orion": ("ru", "Kronshtadt Orion", "8fe0b8ca71e8404d8ba3a0c65c64315b", "Оріон (ударний дрон)", "Orion (strike drone)"),
    "tochka": ("ru", "OTR-21 Tochka", "dac8aa4191f945dca44f089083a67c5c", "Точка-У", "Tochka-U"),
    "cluster": ("ru", "BM-27 Uragan", "536cf77932ae4784ad5ad1d69937eaa2", "Касетні ракети (Ураган, Смерч)", "Cluster rockets (Uragan, Smerch)"),
    "fpv": ("ru", "First-person view (radio control)", "c75dea6e3ae441ac87f292efb17f5bae", "FPV-дрони", "FPV drones"),
    "artillery": ("ru", "2S19 Msta", "64f3ecce8fb747b08dc99d24b569f02d", "Артилерія (Мста-С та інші)", "Artillery (Msta-S and others)"),
    "liutyi": ("ua", "AN-196 Liutyi", "23c7d05df9824e96b2c8f1c472c74baf", "Лютий (АН-196)", "Liutyi (AN-196)"),
    "fp1": ("ua", "Fire Point FP-1", "31c6982ed4cb43c98c3c6b065b8afeff", "FP-1", "FP-1"),
    "neptune": ("ua", "R-360 Neptune", "a64c109936da417eb7ce4346a801a276", "Нептун (Р-360)", "Neptune (R-360)"),
    "flamingo": ("ua", "FP-5 Flamingo", "d638fc564342416baa4480ed1900d407", "Фламінго (FP-5)", "Flamingo (FP-5)"),
}

# Guns, rocket launchers, bombs and small drones: the speed in their infobox is the vehicle's.
NO_SPEED = {"artillery", "cluster", "kab", "fpv"}

# A Ukrainian account where Ukrainian Wikipedia has no article (translated from the English one).
UK_TEXT = {
    "geran3": "«Герань» — серія російських одноразових ударних засобів, що походять від іранських дронів «Шахед». До неї входять гвинтові баражувальні боєприпаси «Герань-1» і «Герань-2» та реактивні крилаті ракети «Герань-3», «Герань-4» і «Герань-5».",
}

FIELDS = {
    # Firing range, not how far a launcher can drive.
    "range": ("range", "maximum_firing_range", "max_range", "effective_range", "operational_range", "maximum_range"),
    "warhead": ("warhead_weight", "warhead", "filling_weight"),
    "speed": ("speed", "maximum_speed", "max_speed"),
}


def value(raw: str) -> str:
    """An infobox value as short text: conversions kept as their first unit, notes dropped."""
    raw = re.sub(r"\{\{\s*(?:convert|cvt)\s*\|\s*([\d.,]+)\s*\|\s*(?:(?:to|-|–|and)\s*\|\s*([\d.,]+)\s*\|\s*)?([^|}]+)[^{}]*\}\}", lambda m: f"{m.group(1)}{'–' + m.group(2) if m.group(2) else ''} {m.group(3).strip()}", raw, flags=re.I)
    raw = re.sub(r"\{\{\s*(?:mach)\s*\|\s*([\d.,]+)[^{}]*\}\}", r"Mach \1", raw, flags=re.I)
    text = plain(raw)
    text = re.sub(r"\s*\([^)]*\)", "", text)
    return text[:90].strip(" ,;")


def sketchfab(uid: str) -> dict:
    url = f"https://api.sketchfab.com/v3/models/{uid}"
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": AGENT}), timeout=60) as r:
        m = json.load(r)
    lic = m.get("license")
    return {
        "uid": uid,
        "name": m.get("name", ""),
        "author": (m.get("user") or {}).get("displayName") or (m.get("user") or {}).get("username", ""),
        "license": (lic.get("label") if isinstance(lic, dict) else lic) or "Sketchfab Standard",
        "url": m.get("viewerUrl") or f"https://sketchfab.com/3d-models/{uid}",
    }


def main() -> None:
    titles = [w[1] for w in WEAPONS.values()]
    # A few articles an answer: the API leaves out page texts that do not fit in one.
    pages: dict[str, dict] = {}
    for chunk in batches(sorted(set(titles)), 6):
        r = get("en", {"action": "query", "prop": "revisions|langlinks|info|pageimages", "rvprop": "content", "rvslots": "main", "lllang": "uk", "lllimit": "max", "inprop": "url", "piprop": "name", "redirects": 1, "titles": "|".join(chunk)})
        back = trail(r)
        pages.update({back.get(p["title"], p["title"]): p for p in r["query"]["pages"] if "revisions" in p})
    missing = [t for t in titles if t not in pages]
    if missing:
        print("  no article for:", missing)
    extracts: dict[str, dict[str, str]] = {"en": {}, "uk": {}}
    uk_titles = {t: (p.get("langlinks") or [{}])[0].get("title") for t, p in pages.items()}
    for lang, names in (("en", list(pages)), ("uk", [u for u in uk_titles.values() if u])):
        # Wikipedia gives at most 20 excerpts an answer.
        for chunk in batches(names, 20):
            rr = get(lang, {"action": "query", "prop": "extracts", "exintro": 1, "explaintext": 1, "exchars": 1200, "exlimit": "max", "redirects": 1, "titles": "|".join(chunk)})
            b = trail(rr)
            for p in rr["query"]["pages"]:
                if p.get("extract"):
                    extracts[lang][b.get(p["title"], p["title"])] = tidy(p["extract"], 2)
    parts = gur_parts()
    out = []
    for wid, (side, title, uid, uk, en) in WEAPONS.items():
        p = pages.get(title)
        facts = {}
        if p:
            box = infobox(p["revisions"][0]["slots"]["main"]["content"])
            for key, names in FIELDS.items():
                if key == "speed" and wid in NO_SPEED:
                    continue
                raw = next((box[n] for n in names if box.get(n)), "")
                v = value(raw) if raw else ""
                if v and re.search(r"\d", v):
                    facts[key] = v
        model = None
        if uid:
            try:
                model = sketchfab(uid)
            except Exception as e:  # noqa: BLE001  (a model taken down: the weapon shows without one)
                print(f"  {wid}: model {uid} not available ({type(e).__name__})")
        ukt = uk_titles.get(title)
        out.append({
            "id": wid,
            "side": side,
            "name": {"uk": uk, "en": en},
            **facts,
            "text": {k: v for k, v in (("en", extracts["en"].get(title, "")), ("uk", extracts["uk"].get(ukt or "", "") or UK_TEXT.get(wid, ""))) if v},
            "wiki": {"en": p["fullurl"] if p else f"https://en.wikipedia.org/wiki/{urllib.parse.quote(title.replace(' ', '_'))}", **({"uk": f"https://uk.wikipedia.org/wiki/{urllib.parse.quote(ukt.replace(' ', '_'))}"} if ukt else {})},
            **({"model": model} if model else {}),
            **({"parts": parts[wid]} if wid in parts else {}),
        })
        print(f"  {wid}: {facts} model={'yes' if model else 'no'} uk={'yes' if 'uk' in out[-1]['text'] else 'no'}")
    OUT.write_text(
        json.dumps(
            {
                "source": "Wikipedia (CC BY-SA 4.0): the article of each weapon; 3D models from Sketchfab, each with its author and licence; components: Defence Intelligence of Ukraine (GUR), War&Sanctions",
                "built": dt.date.today().isoformat(),
                "weapons": out,
            },
            ensure_ascii=False,
            separators=(",", ":"),
        ),
        encoding="utf-8",
    )
    print(f"  wrote {OUT} ({OUT.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
