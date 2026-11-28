"""Lines between regions (oblasts, states, provinces) for the whole world, and between the raions of
Ukraine: drawn when the globe or the map comes close, thinner and dashed so they never look like
country borders.

Only the lines between two units are kept: a unit's edge on the country border or the coast is
already drawn as a border or a coastline, and drawing it again would merge the two. For the same
reason a raion line that is also an oblast line is left to the oblast layer.

Sources:
  - Natural Earth, Admin 1 states and provinces lines, 1:10m (public domain): every country but
    Ukraine.
  - OCHA, Ukraine subnational administrative boundaries (COD-AB, CC BY-IGO), via the Humanitarian
    Data Exchange: Ukraine's oblasts (ADM1) and its 136 raions since the 2020 reform (ADM2).

Output (read by the site):
  frontend/public/data/geo/admin1.json   {"lines": [[lon, lat, lon, lat, ...], ...]}
  frontend/public/data/geo/raions-ua.json

Usage (from the repository root):
    python backend/geo/build_districts.py
"""

from __future__ import annotations

import json
import sys
import urllib.request
import zipfile
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from geo.build_geo import simplify  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / "backend" / "cache" / "districts"
OUT = ROOT / "frontend" / "public" / "data" / "geo"
AGENT = "EarthSystemDetective/1.0 (open data pipeline)"
NE_LINES = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_1_states_provinces_lines.geojson"
HDX_PACKAGE = "https://data.humdata.org/api/3/action/package_show?id=cod-ab-ukr"


def download(url: str, path: Path) -> Path:
    if path.exists() and path.stat().st_size > 0:
        return path
    path.parent.mkdir(parents=True, exist_ok=True)
    print(f"  downloading {path.name}", flush=True)
    tmp = path.with_suffix(path.suffix + ".part")
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": AGENT}), timeout=600) as r, open(tmp, "wb") as f:
        while chunk := r.read(1 << 20):
            f.write(chunk)
    tmp.replace(path)
    return path


def hdx_zip() -> Path:
    with urllib.request.urlopen(urllib.request.Request(HDX_PACKAGE, headers={"User-Agent": AGENT}), timeout=60) as r:
        pkg = json.load(r)["result"]
    res = next(x for x in pkg["resources"] if x["name"].endswith(".geojson.zip"))
    return download(res["url"], CACHE / res["name"])


def rings(geometry: dict) -> list:
    if geometry["type"] == "Polygon":
        return geometry["coordinates"]
    if geometry["type"] == "MultiPolygon":
        return [r for poly in geometry["coordinates"] for r in poly]
    return []


def edges(features: list) -> dict[tuple, int]:
    """Every edge of every ring (rounded to ~1 m), with how many units share it."""
    out: dict[tuple, int] = defaultdict(int)
    for f in features:
        for ring in rings(f["geometry"]):
            pts = [(round(p[0], 5), round(p[1], 5)) for p in ring]
            for a, b in zip(pts, pts[1:]):
                if a != b:
                    out[(a, b) if a < b else (b, a)] += 1
    return out


def chain(segments: list[tuple]) -> list[list]:
    """Join edges into polylines."""
    nbr: dict[tuple, list] = defaultdict(list)
    for a, b in segments:
        nbr[a].append(b)
        nbr[b].append(a)
    used: set = set()
    lines = []

    def walk(start, nxt):
        line = [start, nxt]
        used.add((start, nxt) if start < nxt else (nxt, start))
        prev, cur = start, nxt
        while len(nbr[cur]) == 2:
            n2 = nbr[cur][0] if nbr[cur][1] == prev else nbr[cur][1]
            key = (cur, n2) if cur < n2 else (n2, cur)
            if key in used:
                break
            used.add(key)
            line.append(n2)
            prev, cur = cur, n2
        return line

    # Start at ends and junctions first, then the closed loops that are left.
    for p in list(nbr):
        if len(nbr[p]) != 2:
            for q in nbr[p]:
                if ((p, q) if p < q else (q, p)) not in used:
                    lines.append(walk(p, q))
    for p in list(nbr):
        for q in nbr[p]:
            if ((p, q) if p < q else (q, p)) not in used:
                lines.append(walk(p, q))
    return lines


def inner_lines(features: list, skip: set | None = None, tolerance: float = 0.003) -> tuple[list, set]:
    shared = {e for e, n in edges(features).items() if n >= 2}
    keep = [e for e in shared if not skip or e not in skip]
    out = []
    for line in chain(keep):
        pts = simplify(line, tolerance)
        if len(pts) >= 2:
            out.append(flat(pts))
    return out, shared


def join_pieces(pieces: list[list[tuple]]) -> list[list[tuple]]:
    """Lines that meet end to end become one line (greedy, both directions)."""
    pieces = [p for p in pieces if len(p) >= 2]
    ends: dict[tuple, list[int]] = {}
    for i, p in enumerate(pieces):
        ends.setdefault(p[0], []).append(i)
        ends.setdefault(p[-1], []).append(i)
    used = [False] * len(pieces)

    def take(at: tuple) -> list[tuple] | None:
        for j in ends.get(at, []):
            if not used[j]:
                used[j] = True
                q = pieces[j]
                return q if q[0] == at else q[::-1]
        return None

    out = []
    for i, p in enumerate(pieces):
        if used[i]:
            continue
        used[i] = True
        line = list(p)
        while (nxt := take(line[-1])) is not None:
            line.extend(nxt[1:])
        while (prev := take(line[0])) is not None:
            line[:0] = prev[::-1][:-1]
        out.append(line)
    return out


def flat(points: list, digits: int = 3) -> list:
    """[[lon, lat], ...] -> [lon, lat, lon, lat, ...]: 0.001 degree (about 100 m) for raions."""
    out: list = []
    for lon, lat, *_ in points:
        out += [round(lon, digits), round(lat, digits)]
    return out


def write(name: str, data: dict) -> None:
    path = OUT / name
    path.write_text(json.dumps(data, separators=(",", ":")), encoding="utf-8")
    print(f"  wrote {path} ({path.stat().st_size // 1024} KB)")


def main() -> None:
    print("Ukraine: oblasts and raions (OCHA COD-AB)")
    z = zipfile.ZipFile(hdx_zip())
    names = z.namelist()
    adm1_name = next(n for n in names if n.lower().endswith(("admin1.geojson", "adm1.geojson")))
    adm2_name = next(n for n in names if n.lower().endswith(("admin2.geojson", "adm2.geojson")))
    print(f"  {adm1_name}, {adm2_name}")
    adm1 = json.loads(z.read(adm1_name))["features"]
    adm2 = json.loads(z.read(adm2_name))["features"]
    print(f"  {len(adm1)} oblasts, {len(adm2)} raions")
    oblast_lines, oblast_edges = inner_lines(adm1, tolerance=0.004)
    raion_lines, _ = inner_lines(adm2, skip=oblast_edges, tolerance=0.003)

    print("World: admin-1 lines (Natural Earth 10m)")
    ne = json.loads(download(NE_LINES, CACHE / "ne_10m_admin_1_states_provinces_lines.geojson").read_text(encoding="utf-8"))
    world = []
    pieces: list[list[tuple]] = []
    for f in ne["features"]:
        props = {k.lower(): v for k, v in f["properties"].items()}
        if props.get("adm0_a3") == "UKR" or props.get("adm0_name") == "Ukraine":
            continue
        g = f["geometry"]
        if not g:
            continue
        parts = [g["coordinates"]] if g["type"] == "LineString" else g["coordinates"]
        pieces.extend([(round(q[0], 3), round(q[1], 3)) for q in part] for part in parts)
    # Natural Earth cuts the lines into many short pieces (most of them two points): joined end to
    # end first, then simplified, they make a file a third of the size with the same borders.
    for line in join_pieces(pieces):
        pts = simplify(line, 0.012)
        if len(set(pts)) >= 2:
            world.append(flat(pts, 2))
    write("admin1.json", {"source": "Natural Earth admin-1 lines 1:10m (public domain); Ukraine: OCHA COD-AB oblasts (CC BY-IGO)", "lines": world + oblast_lines})
    write("raions-ua.json", {"source": "OCHA COD-AB, Ukraine ADM2 raions (CC BY-IGO), via the Humanitarian Data Exchange", "lines": raion_lines})


if __name__ == "__main__":
    main()
