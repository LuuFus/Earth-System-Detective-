"""Pictures for every refinery card: the plant itself, the strikes as the press photographed them,
and on each day of a fire the clearest view from space.

  - The plant: the lead photo of its Wikipedia article (Wikimedia Commons, with author and licence),
    or, where the article has none, the site draws the plant from a cloud-free Sentinel-2 mosaic
    (EOX, s2cloudless). Either way every plant has a picture.
  - The strikes: the lead photo of each news report the strike cites (its og:image), credited to the
    outlet and linked to the report. The site's owner has the outlets' permission; every outlet whose
    photos are shown is listed in the Sources dialog.
  - The fire days: NASA's five daily imagers (VIIRS on NOAA-20, NOAA-21 and Suomi NPP, MODIS on Terra
    and Aqua) each pass at a different hour; for every fire day (and the day before the strike) the
    one with the fewest clouds over the plant is kept, judged on a small snapshot: bright, colourless
    pixels around the plant are cloud.

Output: frontend/public/data/ukraine/refineries.json and refineries-ua.json gain `photo` (the plant),
`photos` on each strike, `sat` and `cloud` on each fire day and `satBefore` on each strike, and
`photoCredits` (the outlets) at the top.

Usage (from the repository root, after build_refineries.py and build_ua_refineries.py):
    python backend/war/build_refinery_photos.py
"""

from __future__ import annotations

import hashlib
import html
import io
import json
import re
import sys
import time
import urllib.parse
import urllib.request
from datetime import date, timedelta
from pathlib import Path

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from war.build_war_details import article_title, photos  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
FILES = [ROOT / "frontend" / "public" / "data" / "ukraine" / f for f in ("refineries.json", "refineries-ua.json")]
CACHE = ROOT / "backend" / "cache" / "refinery-photos"
AGENT = "Mozilla/5.0 (compatible; EarthSystemDetective/1.0; open-source educational site)"

# NASA's daily imagers, true colour: the GIBS layer of each.
SATS = {
    "NOAA20": "VIIRS_NOAA20_CorrectedReflectance_TrueColor",
    "NOAA21": "VIIRS_NOAA21_CorrectedReflectance_TrueColor",
    "SNPP": "VIIRS_SNPP_CorrectedReflectance_TrueColor",
    "Terra": "MODIS_Terra_CorrectedReflectance_TrueColor",
    "Aqua": "MODIS_Aqua_CorrectedReflectance_TrueColor",
}
BOX = (0.30, 0.45)  # degrees of latitude and longitude around the plant


def fetch(url: str, binary: bool = False, timeout: int = 40) -> bytes | str | None:
    """A page or an image, kept on disk so a second run asks nobody again."""
    path = CACHE / (hashlib.sha1(url.encode()).hexdigest() + (".bin" if binary else ".html"))
    if path.exists():
        data = path.read_bytes()
        return data if binary else data.decode("utf-8", "replace")
    try:
        req = urllib.request.Request(url, headers={"User-Agent": AGENT, "Accept-Language": "uk,en;q=0.8"})
        with urllib.request.urlopen(req, timeout=timeout) as r:
            if binary and not (r.headers.get("Content-Type") or "").startswith("image/"):
                return None
            data = r.read(6_000_000)
    except Exception as e:  # noqa: BLE001  (a report that cannot be read is skipped)
        print(f"    skip {url[:80]}: {type(e).__name__}", flush=True)
        return None
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    time.sleep(0.2)
    return data if binary else data.decode("utf-8", "replace")


META = re.compile(r"<meta\s+[^>]*?(?:property|name)=[\"']([^\"']+)[\"'][^>]*?content=[\"']([^\"']*)[\"']|<meta\s+[^>]*?content=[\"']([^\"']*)[\"'][^>]*?(?:property|name)=[\"']([^\"']+)[\"']", re.I)
# Logos and placeholders that outlets put in og:image when an article has no photo of its own.
NOT_A_NEWS_PHOTO = re.compile(r"logo|default|placeholder|share[-_]?(?:image|card)|og[-_]?image[-_]?default|favicon|sprite|avatar|brand", re.I)
# Agency photos belong to the agency, not to the outlet that ran them: the outlet's permission does not cover them.
AGENCY_PHOTO = re.compile(r"getty|gettyimages|afp|/ap[-_]|reuters|epa[-_]|shutterstock", re.I)


def news_photo(src: dict) -> dict | None:
    """The lead photo of a news report: its og:image, if it is a real photo that loads."""
    page = fetch(src["url"])
    if not isinstance(page, str):
        return None
    tags: dict[str, str] = {}
    for m in META.finditer(page[:400_000]):
        k, v = (m.group(1), m.group(2)) if m.group(1) else (m.group(4), m.group(3))
        tags.setdefault(k.lower(), html.unescape(v))
    img = tags.get("og:image") or tags.get("twitter:image") or tags.get("og:image:url")
    if not img or NOT_A_NEWS_PHOTO.search(img) or AGENCY_PHOTO.search(img):
        return None
    img = urllib.parse.urljoin(src["url"], img)
    data = fetch(img, binary=True)
    if not isinstance(data, bytes):
        return None
    try:
        im = Image.open(io.BytesIO(data))
        w, h = im.size
    except Exception:  # noqa: BLE001
        return None
    if w < 480 or h < 260:
        return None
    work = src.get("work") or tags.get("og:site_name") or urllib.parse.urlparse(src["url"]).netloc.removeprefix("www.")
    return {"src": img, "page": src["url"], "work": work, "title": (tags.get("og:title") or src.get("title") or "")[:200]}


PLANT_WORDS = re.compile(
    r"refiner|oil plant|petrochem|cracking|flare|tank farm|НПЗ|АНПЗ|нефтепер|нафтопер|нефтезавод|нафтозавод|нефтехим|нафтохім|факел|резервуар|"
    r"Lukoil|Лукойл|Rosneft|Роснефт|Gazprom|Газпром|Tatneft|Татнефт|Kinef|Кинеф|PNOS|ПНОС|GNHS|NORSI|НОРСИ|Укртатнафт|Ukrtatnafta|Нафтохімік",
    re.I,
)
NOT_THE_PLANT = re.compile(r"NASA[_ ]FIRMS|FIRMS|map|карт|locator|tram|трамва|вокзал|station|fountain|фонтан|church|церк|храм|monument|памятник|пам.ятник|Medvedev|Медведев|Putin|Путин", re.I)


def is_plant_photo(p: dict, r: dict) -> bool:
    name = urllib.parse.unquote(p["page"].rsplit("File:", 1)[-1])
    text = f"{name} {p.get('caption', '')}"
    return bool(PLANT_WORDS.search(text)) and not NOT_THE_PLANT.search(name)


def snapshot(layer: str, day: str, lat: float, lon: float) -> Image.Image | None:
    bbox = f"{lat - BOX[0]:.3f},{lon - BOX[1]:.3f},{lat + BOX[0]:.3f},{lon + BOX[1]:.3f}"
    url = f"https://wvs.earthdata.nasa.gov/api/v1/snapshot?REQUEST=GetSnapshot&TIME={day}&BBOX={bbox}&CRS=EPSG:4326&LAYERS={layer}&FORMAT=image/jpeg&WIDTH=180&HEIGHT=124"
    data = fetch(url, binary=True, timeout=60)
    if not isinstance(data, bytes):
        return None
    try:
        return Image.open(io.BytesIO(data)).convert("RGB")
    except Exception:  # noqa: BLE001
        return None


def cloudiness(im: Image.Image) -> float:
    """The share of the middle of the picture that is cloud (bright and colourless) or missing (black)."""
    w, h = im.size
    box = im.crop((int(w * 0.25), int(h * 0.2), int(w * 0.75), int(h * 0.8)))
    px = list(box.get_flattened_data() if hasattr(box, 'get_flattened_data') else box.getdata())
    bad = 0
    for r, g, b in px:
        hi, lo = max(r, g, b), min(r, g, b)
        if hi < 12:  # a gap between orbits
            bad += 1
        elif hi > 165 and (hi - lo) < 0.22 * hi:
            bad += 1
    return bad / len(px)


def clearest(day: str, lat: float, lon: float) -> tuple[str, float] | None:
    best: tuple[str, float] | None = None
    for sat, layer in SATS.items():
        im = snapshot(layer, day, lat, lon)
        if im is None:
            continue
        c = cloudiness(im)
        if best is None or c < best[1]:
            best = (sat, c)
        if c < 0.03:
            break
    return best


def main() -> None:
    for path in FILES:
        data = json.loads(path.read_text(encoding="utf-8"))
        credits: dict[str, str] = {}
        for r in data["refineries"]:
            # The plant: its article's lead photo, if it has a real one.
            titles = [("en", article_title(r.get("wiki", ""))), ("uk", article_title(r.get("wikiUk", "")))]
            r.pop("photo", None)
            try:
                # Only a photo of the plant itself: the articles of towns and companies also show
                # stations, trams and officials, and NASA FIRMS fire maps are not the plant's picture.
                pics = [p for p in photos([t for t in titles if t[1]], None) if is_plant_photo(p, r)]
            except Exception as e:  # noqa: BLE001
                print(f"  {r['id']}: no Commons photo ({type(e).__name__})")
                pics = []
            if pics:
                r["photo"] = pics[0]
            n_news = 0
            # A photo once a plant: an article that lists several strikes would show the same one on each.
            used: set[str] = set()
            for s in sorted(r["strikes"], key=lambda x: x["date"]):
                # The strike as the press showed it.
                s.pop("photos", None)
                got = []
                for src in s.get("sources", []):
                    p = news_photo(src)
                    if p and p["src"] not in used:
                        used.add(p["src"])
                        got.append(p)
                        credits.setdefault(p["work"], urllib.parse.urlparse(p["page"]).scheme + "://" + urllib.parse.urlparse(p["page"]).netloc)
                    if len(got) >= 3:
                        break
                if got:
                    s["photos"] = got
                    n_news += len(got)
                # The clearest look from space on the day before and on every fire day.
                if s.get("month") or r.get("approx") or len(s["date"]) != 10:
                    continue
                before = (date.fromisoformat(s["date"]) - timedelta(days=1)).isoformat()
                c = clearest(before, r["lat"], r["lon"])
                if c:
                    s["satBefore"] = c[0]
                days = s.get("fire") or [{"date": s["date"]}, {"date": (date.fromisoformat(s["date"]) + timedelta(days=1)).isoformat()}]
                picks = []
                for d in days:
                    c = clearest(d["date"], r["lat"], r["lon"])
                    if c:
                        picks.append({"date": d["date"], "sat": c[0], "cloud": round(c[1], 2)})
                        if "mw" in d:
                            d["sat"], d["cloud"] = c[0], round(c[1], 2)
                if not s.get("fire"):
                    s["satDays"] = picks
            print(f"  {r['id'][:40]:40} photo {'yes' if r.get('photo') else 'sat '}  news photos {n_news}", flush=True)
        # One line an outlet, however its pages name it ("The Kyiv Independent", "Kyiv Independent").
        merged: dict[str, tuple[str, str]] = {}
        for k, v in credits.items():
            key = re.sub(r"^the\s+|\s+", "", k.lower())
            if key not in merged or len(k) > len(merged[key][0]):
                merged[key] = (k, v)
        data["photoCredits"] = [{"work": k, "url": v} for k, v in sorted(merged.values())]
        path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        print(f"  {path.name}: {len(credits)} outlets credited")


if __name__ == "__main__":
    main()
