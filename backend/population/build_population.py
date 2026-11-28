"""How many people live in each city of the world, every five years from 1975 to 2030, and what moved
the numbers in its country: births, deaths and migration.

Sources:
  - European Commission, Joint Research Centre: GHS Urban Centre Database 2025 (GHS-UCDB R2024A,
    V1.2, theme "GHSL"), 11,422 urban centres with their population for 1975-2030 (2030 is a
    projection) and their centre point. Free to use with attribution.
  - World Bank, World Development Indicators (CC BY 4.0): crude birth rate (SP.DYN.CBRT.IN), crude
    death rate (SP.DYN.CDRT.IN), net migration (SM.POP.NETM) and population (SP.POP.TOTL) of every
    country, 1975-2024, averaged over the same five-year steps.

Output (read by the site):
  frontend/public/data/geo/ghsl-cities.json    [lat, lon, name, ISO3, thousands 1975 ... 2030]
  frontend/public/data/geo/country-change.json  {ISO3: {births, deaths, migration} per 1000 a year, by step}

Usage (from the repository root):
    python backend/population/build_population.py
"""

from __future__ import annotations

import csv
import datetime as dt
import io
import json
import math
import sqlite3
import urllib.request
import zipfile
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / "backend" / "cache" / "ghsl"
OUT = ROOT / "frontend" / "public" / "data" / "geo"
AGENT = "EarthSystemDetective/1.0 (open data pipeline)"
GHSL_URL = "https://jeodpp.jrc.ec.europa.eu/ftp/jrc-opendata/GHSL/GHS_UCDB_GLOBE_R2024A/GHS_UCDB_THEME_GLOBE_R2024A/GHS_UCDB_THEME_GHSL_GLOBE_R2024A/V1-2/GHS_UCDB_THEME_GHSL_GLOBE_R2024A_V1_2.zip"
YEARS = list(range(1975, 2031, 5))
WB = "https://api.worldbank.org/v2"
INDICATORS = {"births": "SP.DYN.CBRT.IN", "deaths": "SP.DYN.CDRT.IN", "netm": "SM.POP.NETM", "pop": "SP.POP.TOTL"}

# GHSL country names the World Bank writes differently.
ALIASES = {
    "russia": "RUS", "iran": "IRN", "egypt": "EGY", "venezuela": "VEN", "syria": "SYR", "yemen": "YEM",
    "north korea": "PRK", "south korea": "KOR", "democratic republic of the congo": "COD", "republic of the congo": "COG",
    "congo": "COG", "laos": "LAO", "vietnam": "VNM", "turkey": "TUR", "türkiye": "TUR", "czech republic": "CZE",
    "slovakia": "SVK", "kyrgyzstan": "KGZ", "gambia": "GMB", "the gambia": "GMB", "bahamas": "BHS", "micronesia": "FSM",
    "côte d'ivoire": "CIV", "ivory coast": "CIV", "hong kong": "HKG", "macao": "MAC", "macau": "MAC", "palestine": "PSE",
    "tanzania": "TZA", "bolivia": "BOL", "moldova": "MDA", "brunei": "BRN", "cape verde": "CPV", "swaziland": "SWZ",
    "eswatini": "SWZ", "burma": "MMR", "myanmar": "MMR", "macedonia": "MKD", "north macedonia": "MKD", "somaliland": "SOM",
    "western sahara": "MAR", "kosovo": "XKX", "saint lucia": "LCA", "east timor": "TLS", "timor-leste": "TLS",
    "méxico": "MEX", "mexico": "MEX", "somalia": "SOM", "réunion": "FRA", "martinique": "FRA", "french guiana": "FRA",
    "mayotte": "FRA", "guadeloupe": "FRA", "jersey": "CHI", "guernsey": "CHI", "northern cyprus": "", "curacao": "CUW",
    "united states of america": "USA", "united states": "USA", "united kingdom": "GBR", "curaçao": "CUW",
    "são tomé and príncipe": "STP", "sao tome and principe": "STP", "puerto rico": "PRI", "taiwan": "",
}


def mollweide_to_lonlat(x: float, y: float, r: float = 6378137.0) -> tuple[float, float]:
    """The centre points are in World Mollweide (ESRI:54009) metres: back to degrees."""
    theta = math.asin(max(-1.0, min(1.0, y / (r * math.sqrt(2)))))
    lat = math.asin(max(-1.0, min(1.0, (2 * theta + math.sin(2 * theta)) / math.pi)))
    lon = math.pi * x / (2 * r * math.sqrt(2) * math.cos(theta)) if math.cos(theta) > 1e-9 else 0.0
    return math.degrees(lon), math.degrees(lat)


def ghsl_zip() -> zipfile.ZipFile:
    path = CACHE / GHSL_URL.rsplit("/", 1)[1]
    if not path.exists():
        CACHE.mkdir(parents=True, exist_ok=True)
        print(f"  downloading {path.name}", flush=True)
        with urllib.request.urlopen(urllib.request.Request(GHSL_URL, headers={"User-Agent": AGENT}), timeout=900) as r:
            path.write_bytes(r.read())
    return zipfile.ZipFile(path)


def wb(path: str) -> list:
    out: list = []
    page = 1
    while True:
        url = f"{WB}/{path}{'&' if '?' in path else '?'}format=json&per_page=20000&page={page}"
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": AGENT}), timeout=120) as r:
            meta, rows = json.load(r)
        out += rows or []
        if page >= int(meta.get("pages", 1)):
            return out
        page += 1


def main() -> None:
    print("GHSL urban centres")
    z = ghsl_zip()
    gpkg = CACHE / "ucdb.gpkg"
    if not gpkg.exists():
        gpkg.write_bytes(z.read("GHS_UCDB_THEME_GHSL_GLOBE_R2024A.gpkg"))
    db = sqlite3.connect(gpkg)
    centre = {}
    for i, x, y in db.execute("select ID_UC_G0, GC_UCC_LON_2025, GC_UCC_LAT_2025 from UC_centroids"):
        lon, lat = mollweide_to_lonlat(float(x), float(y))
        centre[int(i)] = (lat, lon)
    # The GeoPackage, not the CSV: the CSV loses names in other alphabets ("??????").
    cols = ["ID_UC_G0", "GC_UCN_MAI_2025", "GC_CNT_GAD_2025", "GC_UCA_KM2_2025"] + [f"GH_POP_TOT_{y}" for y in YEARS]
    rows = [dict(zip(cols, r)) for r in db.execute(f"select {', '.join(cols)} from GHSL_UCDB_THEME_GHSL_GLOBE_R2024A")]
    print(f"  {len(rows)} centres, {len(centre)} centre points")

    print("World Bank: births, deaths, migration")
    countries = [c for c in wb("country") if c["region"]["value"] != "Aggregates"]
    by_name = {c["name"].lower(): c["id"] for c in countries}
    series: dict[str, dict[str, dict[int, float]]] = defaultdict(lambda: defaultdict(dict))
    for key, code in INDICATORS.items():
        for r in wb(f"country/all/indicator/{code}?date=1975:2024"):
            if r["value"] is not None and r["countryiso3code"]:
                series[r["countryiso3code"]][key][int(r["date"])] = float(r["value"])
    change: dict[str, dict] = {}
    for iso, s in series.items():
        steps: dict[str, dict] = {}
        for end in YEARS[1:]:
            span = range(end - 5, min(end, 2025))
            b = [s["births"][y] for y in span if y in s["births"]]
            d = [s["deaths"][y] for y in span if y in s["deaths"]]
            m = [1000 * s["netm"][y] / s["pop"][y] for y in span if y in s["netm"] and s["pop"].get(y)]
            if b and d:
                steps[str(end)] = {"births": round(sum(b) / len(b), 1), "deaths": round(sum(d) / len(d), 1), **({"migration": round(sum(m) / len(m), 1)} if m else {})}
        if steps:
            change[iso] = steps

    out = []
    unmatched: dict[str, int] = defaultdict(int)
    for r in rows:
        i = int(r["ID_UC_G0"])
        if i not in centre:
            continue
        country = (r["GC_CNT_GAD_2025"] or "").strip()
        iso = by_name.get(country.lower()) or ALIASES.get(country.lower(), None)
        if iso is None:
            unmatched[country] += 1
            iso = ""
        pops = []
        for y in YEARS:
            try:
                pops.append(round(float(r[f"GH_POP_TOT_{y}"]) / 1000, 1))
            except (KeyError, ValueError):
                pops.append(None)
        lat, lon = centre[i]
        # The area tells the site how far from the centre a place still belongs to the city.
        out.append([round(lat, 3), round(lon, 3), (r["GC_UCN_MAI_2025"] or "").strip(), iso, round(float(r["GC_UCA_KM2_2025"] or 0)), *pops])
    if unmatched:
        print("  countries with no World Bank match:", dict(sorted(unmatched.items(), key=lambda x: -x[1])[:30]))
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "ghsl-cities.json").write_text(
        json.dumps({"source": "European Commission JRC, GHS Urban Centre Database 2025 (GHS-UCDB R2024A V1.2), population 1975-2030 (2030 projected)", "years": YEARS, "built": dt.date.today().isoformat(), "rows": out}, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    (OUT / "country-change.json").write_text(
        json.dumps({"source": "World Bank WDI (CC BY 4.0): SP.DYN.CBRT.IN, SP.DYN.CDRT.IN, SM.POP.NETM, SP.POP.TOTL; five-year means per 1000 people a year, keyed by the step's last year", "countries": change}, separators=(",", ":")),
        encoding="utf-8",
    )
    for name in ("ghsl-cities.json", "country-change.json"):
        print(f"  wrote {OUT / name} ({(OUT / name).stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
