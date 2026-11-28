"""
Before and after: for each dated strike on a refinery whose place is known, the nearest clear
satellite picture of the plant before the strike and after it, from NASA's Harmonized Landsat and
Sentinel-2 (HLS, 30 m a pixel: the tanks and units of a plant show) through NASA Worldview's
snapshot service. Most days have no picture over a place, and many are cloudy: each day is fetched
small, empty days are told by their size, and clouds are judged in the middle of the picture, where
the plant is.

Writes into frontend/public/data/ukraine/refineries.json, for each strike that has both:
  "views": {"before": {"date": "YYYY-MM-DD", "sat": "S30"|"L30"}, "after": {...}}
The page then shows the two pictures side by side with a slider, straight from Worldview.

Run after build_refineries.py:  python backend/war/build_refinery_views.py
"""

from __future__ import annotations

import datetime as dt
import io
import json
import sys
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "frontend" / "public" / "data" / "ukraine" / "refineries.json"
CACHE = ROOT / "backend" / "cache" / "refineries" / "hls"
AGENT = "EarthSystemDetective/1.0 (open data pipeline) python-urllib"
SNAPSHOT = "https://wvs.earthdata.nasa.gov/api/v1/snapshot"
# Half the size of the picture around the plant, degrees: about 10 x 10 km.
BOX = (0.045, 0.065)
DAYS = 12
LAYER = {"S30": "HLS_S30_Nadir_BRDF_Adjusted_Reflectance", "L30": "HLS_L30_Nadir_BRDF_Adjusted_Reflectance"}
EMPTY_BYTES = 2800


def snapshot_url(lat: float, lon: float, date: str, sat: str, width: int = 320, height: int = 220) -> str:
    bbox = f"{lat - BOX[0]:.4f},{lon - BOX[1]:.4f},{lat + BOX[0]:.4f},{lon + BOX[1]:.4f}"
    q = {"REQUEST": "GetSnapshot", "TIME": date, "BBOX": bbox, "CRS": "EPSG:4326", "LAYERS": LAYER[sat], "FORMAT": "image/jpeg", "WIDTH": width, "HEIGHT": height}
    return SNAPSHOT + "?" + urllib.parse.urlencode(q)


def fetch(plant: str, lat: float, lon: float, date: str, sat: str) -> bytes:
    path = CACHE / plant / f"{date}_{sat}.jpg"
    if path.exists():
        return path.read_bytes()
    for attempt in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(snapshot_url(lat, lon, date, sat), headers={"User-Agent": AGENT}), timeout=60) as r:
                data = r.read()
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
            return data
        except Exception:  # noqa: BLE001  (a busy server: wait and try again)
            time.sleep(5 * (attempt + 1))
    return b""


def clear(data: bytes) -> float | None:
    """How clear the middle of the picture is (0..1, higher is clearer), or None if it has no data there."""
    if len(data) < EMPTY_BYTES:
        return None
    img = Image.open(io.BytesIO(data)).convert("RGB").resize((80, 55))
    px = [img.getpixel((x, y)) for x in range(20, 60) for y in range(14, 41)]
    covered = [p for p in px if sum(p) > 45]
    if len(covered) < 0.9 * len(px):
        return None
    cloudy = sum(1 for p in covered if min(p) > 170 and max(p) - min(p) < 40)
    return 1 - cloudy / len(covered)


def nearest_clear(plant: str, lat: float, lon: float, day: dt.date, step: int) -> dict | None:
    """The nearest day, going back (step -1) or on (step +1), with a clear picture of the plant."""
    start = -1 if step < 0 else 0
    for k in range(DAYS):
        d = (day + dt.timedelta(days=start + step * k)).isoformat()
        best = None
        for sat in ("S30", "L30"):
            c = clear(fetch(plant, lat, lon, d, sat))
            if c is not None and c >= 0.85 and (best is None or c > best[1]):
                best = (sat, c)
        if best:
            return {"date": d, "sat": best[0]}
    return None


def main() -> None:
    data = json.loads(DATA.read_text(encoding="utf-8"))
    today = dt.date.today()
    jobs = []
    for r in data["refineries"]:
        if r.get("approx"):
            continue
        for s in r.get("strikes", []):
            if s.get("month"):
                continue
            day = dt.date.fromisoformat(s["date"])
            # HLS pictures come with a few days' delay; Sentinel-2 in HLS from 2015.
            if day.year < 2016 or (today - day).days < 5:
                continue
            jobs.append((r, s, day))
    print(f"{len(jobs)} strikes to look at")

    def look(job):
        r, s, day = job
        before = nearest_clear(r["id"], r["lat"], r["lon"], day, -1)
        after = nearest_clear(r["id"], r["lat"], r["lon"], day, +1)
        return r["id"], s["date"], before, after

    found = 0
    with ThreadPoolExecutor(max_workers=4) as pool:
        for (r, s, _), (_, date, before, after) in zip(jobs, pool.map(look, jobs)):
            s.pop("views", None)
            if before and after:
                s["views"] = {"before": before, "after": after}
                found += 1
            print(f"  {r['id'][:30]:30} {date}: before {before and before['date']}, after {after and after['date']}", flush=True)
    DATA.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"  {found} strikes with a clear picture before and after; wrote {DATA}")


if __name__ == "__main__":
    sys.exit(main())
