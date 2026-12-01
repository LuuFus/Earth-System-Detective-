"""The topsoil of the whole world for the area report: how much humus (organic carbon), how acid,
how much clay and sand, nitrogen and the capacity to hold nutrients, in tiles the site reads one at a
time for the place asked about.

Source: ISRIC SoilGrids 2.0 (CC BY 4.0), the maps aggregated to 5 km
(https://files.isric.org/soilgrids/latest/data_aggregated/5000m/). Each property is the mean of the
three topsoil layers 0-5, 5-15 and 15-30 cm, weighted by their thickness (the layer a plough turns and
most roots use).

SoilGrids is drawn in the Interrupted Goode Homolosine projection. Every cell of the output grid
(0.05 degree, about 5 km) is projected forward with the formulas PROJ uses for "+proj=igh" and read
from the nearest source pixel, so no GIS library is needed: Pillow reads the GeoTIFFs.

Output (read by the site, frontend/src/data/soil.ts):
  frontend/public/data/soil/index.json      {"deg": 10, "cells": 200, "props": [...], "tiles": ["50_30", ...]}
  frontend/public/data/soil/<lat0>_<lon0>.bin
      one tile of 10 x 10 degrees whose south-west corner is (lat0, lon0): for each property in turn
      200 x 200 cells, rows north to south, one byte each, 255 for no data (water, ice, rock);
      deflate-compressed (zlib). Tiles with no soil are left out.

Bytes (plain units; silt is what clay and sand leave): soc g/kg (254 = 254 or more), ph x 10,
clay %, sand %, nitrogen g/kg x 10 (254 = 25.4 or more), cec cmol(+)/kg (254 = 254 or more).

Usage (from the repository root):
    python backend/geo/build_soil.py
"""

from __future__ import annotations

import json
import math
import sys
import time
import urllib.request
import zlib
from pathlib import Path

import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / "backend" / "cache" / "soil"
OUT = ROOT / "frontend" / "public" / "data" / "soil"
AGENT = "EarthSystemDetective/1.0 (open data pipeline)"
BASE = "https://files.isric.org/soilgrids/latest/data_aggregated/5000m"
PROPS = ["soc", "phh2o", "clay", "sand", "nitrogen", "cec"]
# SoilGrids units to the stored byte: soc dg/kg to g/kg, pH x 10 as is, g/kg to %, cg/kg to g/kg x 10,
# mmol(c)/kg to cmol(+)/kg.
TO_BYTE = {"soc": 0.1, "phh2o": 1, "clay": 0.1, "sand": 0.1, "nitrogen": 0.1, "cec": 0.1}
DEPTHS = [("0-5cm", 5), ("5-15cm", 10), ("15-30cm", 15)]
NODATA = -32768
DEG = 10  # tile size, degrees
STEP = 0.05  # cell size, degrees
CELLS = round(DEG / STEP)

# ---------- Interrupted Goode Homolosine, as PROJ's "igh" ----------

R = 6378137.0
D = math.pi / 180
PHI_B = (40 + 44 / 60 + 11.8 / 3600) * D  # where the sinusoidal and Mollweide parts meet


def mollweide_theta(phi: np.ndarray) -> np.ndarray:
    """Solves 2t + sin 2t = pi sin phi by Newton's method (as PROJ does)."""
    k = math.pi * np.sin(phi)
    t = phi.copy()
    for _ in range(12):
        f = 2 * t + np.sin(2 * t) - k
        d = 2 + 2 * np.cos(2 * t)
        step = np.where(np.abs(d) > 1e-12, f / np.where(np.abs(d) > 1e-12, d, 1), 0)
        t = t - step
    return t


_tb = mollweide_theta(np.array([PHI_B]))[0]
DY0 = PHI_B - math.sqrt(2) * math.sin(_tb)  # Mollweide lobes are moved to meet the sinusoidal ones


def igh_forward(lat: np.ndarray, lon: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Metres in Interrupted Goode Homolosine for degrees of latitude and longitude."""
    phi = lat * D
    lam = lon * D
    north = phi >= 0
    # Central meridian of each lobe: two in the north (split at 40 W), four in the south.
    lam0 = np.where(
        north,
        np.where(lon <= -40, -100, 30),
        np.where(lon <= -100, -160, np.where(lon <= -20, -60, np.where(lon <= 80, 20, 140))),
    ) * D
    dl = lam - lam0
    sinu = np.abs(phi) < PHI_B
    x = np.empty_like(phi)
    y = np.empty_like(phi)
    x[sinu] = dl[sinu] * np.cos(phi[sinu])
    y[sinu] = phi[sinu]
    m = ~sinu
    t = mollweide_theta(phi[m])
    x[m] = 2 * math.sqrt(2) / math.pi * dl[m] * np.cos(t)
    # PROJ moves the northern Mollweide lobes by DY0 and the southern ones by -DY0.
    y[m] = math.sqrt(2) * np.sin(t) + np.sign(phi[m]) * DY0
    return R * (x + lam0), R * y


# ---------- reading ----------


def download(url: str, path: Path) -> Path:
    if path.exists() and path.stat().st_size > 0:
        return path
    path.parent.mkdir(parents=True, exist_ok=True)
    print(f"  downloading {path.name}", flush=True)
    tmp = path.with_suffix(path.suffix + ".part")
    # ISRIC's file server drops connections now and then: try again a few times.
    for attempt in range(5):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": AGENT}), timeout=600) as r, open(tmp, "wb") as f:
                while chunk := r.read(1 << 20):
                    f.write(chunk)
            break
        except OSError as e:
            if attempt == 4:
                raise
            print(f"    {e}; again", flush=True)
            time.sleep(5 * (attempt + 1))
    tmp.replace(path)
    return path


def read_tif(path: Path) -> tuple[np.ndarray, float, float, float]:
    """The raster as int16, with the x and y of its top-left corner and the pixel size (metres)."""
    im = Image.open(path)
    tags = im.tag_v2
    tie = tags[33922]  # ModelTiepointTag: i, j, k, x, y, z
    scale = tags[33550]  # ModelPixelScaleTag
    a = np.array(im, dtype=np.int16)
    return a, float(tie[3]), float(tie[4]), float(scale[0])


_grid: tuple[np.ndarray, np.ndarray, tuple[int, int]] | None = None


def grid_xy() -> tuple[np.ndarray, np.ndarray, tuple[int, int]]:
    """The output cells' centres in Homolosine metres (worked out once: 26 million cells)."""
    global _grid
    if _grid is None:
        lat = (90 - STEP / 2 - np.arange(round(180 / STEP)) * STEP).astype(np.float32)
        lon = (-180 + STEP / 2 + np.arange(round(360 / STEP)) * STEP).astype(np.float32)
        lon2, lat2 = np.meshgrid(lon, lat)
        x, y = igh_forward(lat2.ravel().astype(np.float64), lon2.ravel().astype(np.float64))
        _grid = (x.astype(np.float32), y.astype(np.float32), lat2.shape)
    return _grid


def layer(prop: str) -> np.ndarray:
    """A property on the output grid (rows north to south over the whole world): the topsoil mean."""
    x, y, shape = grid_xy()
    size = shape[0] * shape[1]
    total = np.zeros(size, dtype=np.float32)
    weight = np.zeros(size, dtype=np.float32)
    for depth, thick in DEPTHS:
        name = f"{prop}_{depth}_mean_5000.tif"
        a, x0, y0, px = read_tif(download(f"{BASE}/{prop}/{name}", CACHE / name))
        col = np.floor((x - x0) / px).astype(np.int64)
        row = np.floor((y0 - y) / px).astype(np.int64)
        ok = (col >= 0) & (col < a.shape[1]) & (row >= 0) & (row < a.shape[0])
        v = np.full(size, NODATA, dtype=np.int32)
        v[ok] = a[row[ok], col[ok]]
        good = v != NODATA
        total[good] += v[good] * thick
        weight[good] += thick
    out = np.full(size, NODATA, dtype=np.int16)
    has = weight > 0
    out[has] = np.round(total[has] / weight[has]).astype(np.int16)
    return out.reshape(shape)


def to_byte(a: np.ndarray, k: float) -> np.ndarray:
    out = np.clip(np.round(a.astype(np.float32) * k), 0, 254).astype(np.uint8)
    out[a == NODATA] = 255
    return out


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    grids = {}
    for p in PROPS:
        print(f"{p}…", flush=True)
        grids[p] = layer(p)
    tiles = []
    rows_total = round(180 / STEP)
    for lat0 in range(-90, 90, DEG):
        for lon0 in range(-180, 180, DEG):
            r0 = rows_total - round((lat0 + DEG + 90) / STEP)
            c0 = round((lon0 + 180) / STEP)
            parts = [grids[p][r0 : r0 + CELLS, c0 : c0 + CELLS] for p in PROPS]
            if all((x == NODATA).all() for x in parts):
                continue
            raw = b"".join(to_byte(x, TO_BYTE[p]).tobytes() for x, p in zip(parts, PROPS))
            (OUT / f"{lat0}_{lon0}.bin").write_bytes(zlib.compress(raw, 9))
            tiles.append(f"{lat0}_{lon0}")
    index = {
        "source": "ISRIC SoilGrids 2.0, 5 km aggregates (CC BY 4.0)",
        "url": "https://soilgrids.org",
        "depth": "0-30 cm, thickness-weighted mean of 0-5, 5-15, 15-30 cm",
        "deg": DEG,
        "cells": CELLS,
        "props": PROPS,
        "nodata": 255,
        "units": {"soc": "g/kg", "phh2o": "pH x 10", "clay": "%", "sand": "%", "nitrogen": "g/kg x 10", "cec": "cmol(+)/kg"},
        "tiles": tiles,
    }
    (OUT / "index.json").write_text(json.dumps(index, separators=(",", ":")))
    size = sum(f.stat().st_size for f in OUT.glob("*.bin"))
    print(f"{len(tiles)} tiles, {size / 1e6:.1f} MB")


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "--check":
        # A quick look at one property: a small world picture to check the projection by eye.
        a, x0, y0, px = read_tif(download(f"{BASE}/soc/soc_0-5cm_mean_5000.tif", CACHE / "soc_0-5cm_mean_5000.tif"))
        lat = 90 - 0.5 - np.arange(180)
        lon = -180 + 0.5 + np.arange(360)
        lon2, lat2 = np.meshgrid(lon, lat)
        x, y = igh_forward(lat2.ravel(), lon2.ravel())
        col = np.clip(np.floor((x - x0) / px).astype(int), 0, a.shape[1] - 1)
        row = np.clip(np.floor((y0 - y) / px).astype(int), 0, a.shape[0] - 1)
        v = a[row, col].reshape(lat2.shape).astype(float)
        img = np.where(v == NODATA, 0, np.clip(v / 6, 1, 255)).astype(np.uint8)
        Image.fromarray(img).resize((1080, 540), Image.NEAREST).save(sys.argv[2])
        for name, la, lo in [("Poltava", 49.6, 34.5), ("Sahara", 23.0, 12.0), ("Amazon", -3.5, -62.0), ("Iowa", 42.0, -93.5), ("Siberia", 62.0, 100.0)]:
            xx, yy = igh_forward(np.array([la]), np.array([lo]))
            print(name, a[int((y0 - yy[0]) // px), int((xx[0] - x0) // px)])
    else:
        main()
