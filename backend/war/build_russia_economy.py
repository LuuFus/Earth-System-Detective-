"""
Russia's economy under sanctions and strikes on its refineries, from open data:
- World Bank WDI (CC BY 4.0): GDP growth and consumer price inflation, a value a year;
- the Bank of Russia's key rate, each change (its own site; left out if the site does not answer);
- Wikipedia's account of the fuel crisis the refinery strikes caused and of the sanctions, in
  Ukrainian from the Ukrainian articles and in English from the English ones (their leads), and the
  fuel crisis article's photos (Wikimedia Commons, with author and licence);
- the rouble: the Bank of Russia's official dollar rate, a monthly average;
- oil: the Brent price (U.S. Energy Information Administration, via FRED, public domain), a monthly average;
- the World Bank's Global Economic Prospects: its forecast of GDP growth for the next years (the IMF's
  server turns away automated requests, so its forecasts are not used);
- the strikes on Russian refineries each month, from the site's own refineries.json.

Writes frontend/public/data/ukraine/russia-economy.json
Run:  python backend/war/build_russia_economy.py
"""

from __future__ import annotations

import datetime as dt
import json
import re
import sys
import time
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from war.build_war_events import AGENT, get, tidy  # noqa: E402
from war.build_war_details import photos  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "frontend" / "public" / "data" / "ukraine" / "russia-economy.json"
FIRST_YEAR = 2014
WDI = [
    ("gdp", "NY.GDP.MKTP.KD.ZG", {"uk": "Зростання ВВП Росії, % за рік", "en": "Russia's GDP growth, % a year"}, "signed"),
    ("cpi", "FP.CPI.TOTL.ZG", {"uk": "Інфляція в Росії (споживчі ціни), % за рік", "en": "Inflation in Russia (consumer prices), % a year"}, "bars"),
]
# The articles told, in each language: the fuel crisis first, then the sanctions.
ARTICLES = [
    {"en": "2025–2026 Russian fuel crisis", "uk": "Паливна криза в Росії (з 2025)", "sentences": 4},
    {"en": "International sanctions during the Russo-Ukrainian war", "uk": "Міжнародні санкції щодо Росії (з 2014)", "sentences": 3},
]


def fetch(url: str, timeout: int = 90) -> bytes:
    for attempt in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": AGENT}), timeout=timeout) as r:
                return r.read()
        except Exception as e:  # noqa: BLE001
            if attempt == 3:
                raise
            print(f"  retry {url[:60]}… ({type(e).__name__})", flush=True)
            time.sleep(10 * (attempt + 1))
    return b""


def wdi(code: str) -> list[list]:
    d = json.loads(fetch(f"https://api.worldbank.org/v2/country/RUS/indicator/{code}?format=json&date={FIRST_YEAR}:{dt.date.today().year}&per_page=60"))
    return sorted([int(x["date"]), round(x["value"], 2)] for x in (d[1] or []) if x["value"] is not None)


def key_rate() -> list[list] | None:
    """Each change of the Bank of Russia's key rate since 2021: [date, rate]."""
    to = dt.date.today().strftime("%d.%m.%Y")
    try:
        page = fetch(f"https://www.cbr.ru/eng/hd_base/KeyRate/?UniDbQuery.Posted=True&UniDbQuery.From=01.01.2021&UniDbQuery.To={to}", timeout=40).decode("utf-8", "ignore")
    except Exception as e:  # noqa: BLE001
        print(f"  (the Bank of Russia's site did not answer: {type(e).__name__}; the key rate is left out)")
        return None
    rows = sorted((dt.datetime.strptime(d, "%d.%m.%Y").date().isoformat(), float(v.replace(",", "."))) for d, v in re.findall(r"<td>(\d\d\.\d\d\.\d{4})</td>\s*<td>([\d.,]+)</td>", page))
    steps: list[list] = []
    for d, v in rows:
        if not steps or steps[-1][1] != v:
            steps.append([d, v])
    return steps or None


def rouble() -> list[list] | None:
    """The Bank of Russia's official dollar rate, averaged over each month since 2021: [YYYY-MM, roubles]."""
    to = dt.date.today().strftime("%d/%m/%Y")
    try:
        xml = fetch(f"https://www.cbr.ru/scripts/XML_dynamic.asp?date_req1=01/01/2021&date_req2={to}&VAL_NM_RQ=R01235", timeout=60).decode("windows-1251", "ignore")
    except Exception as e:  # noqa: BLE001
        print(f"  (the Bank of Russia did not answer: {type(e).__name__}; the rouble is left out)")
        return None
    by: dict[str, list[float]] = {}
    # <Record Date="DD.MM.YYYY" ...> ... <Value>81,2345</Value>
    for month, year, value in re.findall(r'<Record Date="\d\d\.(\d\d)\.(\d{4})"[^>]*>.*?<Value>([\d,]+)</Value>', xml, re.S):
        by.setdefault(f"{year}-{month}", []).append(float(value.replace(",", ".")))
    return [[m, round(sum(v) / len(v), 2)] for m, v in sorted(by.items())] or None


def brent() -> list[list] | None:
    """Brent crude, dollars a barrel, averaged over each month since 2021: [YYYY-MM, dollars]."""
    try:
        csv = fetch("https://fred.stlouisfed.org/graph/fredgraph.csv?id=DCOILBRENTEU&cosd=2021-01-01", timeout=60).decode("utf-8", "ignore")
    except Exception as e:  # noqa: BLE001
        print(f"  (FRED did not answer: {type(e).__name__}; oil is left out)")
        return None
    by: dict[str, list[float]] = {}
    for line in csv.splitlines()[1:]:
        d, _, v = line.partition(",")
        try:
            by.setdefault(d[:7], []).append(float(v))
        except ValueError:
            continue
    return [[m, round(sum(v) / len(v), 2)] for m, v in sorted(by.items())] or None


def forecast_gdp() -> tuple[list[list], str]:
    """The World Bank's Global Economic Prospects for Russia's GDP growth, past years and forecasts: [year, %], and when it was published."""
    d = json.loads(fetch("https://api.worldbank.org/v2/sources/27/country/RUS/series/NYGDPMKTPKDZ/time/all?format=json&per_page=100", timeout=60))
    pts = []
    for x in d["source"]["data"]:
        year = next(v["id"] for v in x["variable"] if v["concept"] == "Time")
        if x["value"] is not None:
            pts.append([int(year), round(x["value"], 2)])
    return sorted(pts), d.get("lastupdated", "")


def strikes_by_month() -> list[list]:
    """Ukraine's strikes on Russian refineries each month, from the site's own list: [YYYY-MM, strikes]."""
    data = json.loads((ROOT / "frontend" / "public" / "data" / "ukraine" / "refineries.json").read_text(encoding="utf-8"))
    by: dict[str, int] = {}
    for r in data["refineries"]:
        for st in r["strikes"]:
            by[st["date"][:7]] = by.get(st["date"][:7], 0) + 1
    return [[m, n] for m, n in sorted(by.items())]


def leads() -> dict[str, list[dict]]:
    out: dict[str, list[dict]] = {"uk": [], "en": []}
    for lang in ("uk", "en"):
        titles = [a[lang] for a in ARTICLES]
        r = get(lang, {"action": "query", "prop": "extracts|info", "inprop": "url", "exintro": 1, "explaintext": 1, "exlimit": "max", "redirects": 1, "titles": "|".join(titles)})
        norm = {x["from"]: x["to"] for x in r["query"].get("normalized", [])} | {x["from"]: x["to"] for x in r["query"].get("redirects", [])}
        pages = {p["title"]: p for p in r["query"]["pages"] if not p.get("missing")}
        for a in ARTICLES:
            p = pages.get(norm.get(a[lang], a[lang]))
            if p and p.get("extract"):
                out[lang].append({"title": p["title"], "url": p["fullurl"], "text": tidy(p["extract"], a["sentences"])})
    return out


def main() -> None:
    series = []
    for sid, code, title, kind in WDI:
        pts = wdi(code)
        print(f"  {sid}: {pts[0][0]}–{pts[-1][0]}")
        series.append({"id": sid, "title": title, "unit": "%", "kind": kind, "points": pts,
                       "source": {"title": f"World Bank, World Development Indicators ({code}), CC BY 4.0", "url": f"https://data.worldbank.org/indicator/{code}?locations=RU"}})
    rate = key_rate()
    if rate:
        print(f"  key rate: {len(rate)} changes, {rate[0][0]}–{rate[-1][0]}")
        series.append({"id": "rate", "title": {"uk": "Ключова ставка Банку Росії, %", "en": "Bank of Russia key rate, %"}, "unit": "%", "kind": "step", "points": rate,
                       "source": {"title": "Bank of Russia, key rate", "url": "https://www.cbr.ru/eng/hd_base/KeyRate/"}})
    monthly = []
    rub = rouble()
    if rub:
        print(f"  rouble: {rub[0][0]}–{rub[-1][0]}")
        monthly.append({"id": "rub", "title": {"uk": "Скільки рублів коштує долар (офіційний курс, середній за місяць)", "en": "Roubles to the dollar (official rate, monthly average)"}, "unit": "₽", "points": rub,
                        "source": {"title": "Bank of Russia, official exchange rates", "url": "https://www.cbr.ru/eng/currency_base/dynamics/"}})
    oil = brent()
    if oil:
        print(f"  brent: {oil[0][0]}–{oil[-1][0]}")
        monthly.append({"id": "brent", "title": {"uk": "Ціна нафти Brent, доларів за барель (середня за місяць)", "en": "Brent oil price, dollars a barrel (monthly average)"}, "unit": "$", "points": oil,
                        "source": {"title": "U.S. EIA, Brent spot price, via FRED (public domain)", "url": "https://fred.stlouisfed.org/series/DCOILBRENTEU"}})
    forecast: dict = {}
    try:
        gdp, published = forecast_gdp()
        actual = series[0]["points"][-1][0]
        forecast = {"gdp": [p for p in gdp if p[0] > actual], "published": published,
                    "source": {"title": "World Bank, Global Economic Prospects", "url": "https://www.worldbank.org/en/publication/global-economic-prospects"}}
        print(f"  forecast: {forecast['gdp']} (published {published})")
    except Exception as e:  # noqa: BLE001
        print(f"  (the World Bank's forecast did not answer: {type(e).__name__})")
    pics = photos([("en", ARTICLES[0]["en"]), ("uk", ARTICLES[0]["uk"])], None)
    print(f"  photos: {len(pics)}")
    OUT.write_text(
        json.dumps(
            {
                "built": dt.date.today().isoformat(),
                "series": series,
                "monthly": monthly,
                "strikes": strikes_by_month(),
                "forecast": forecast,
                "photos": pics[:6],
                "text": leads(),
            },
            ensure_ascii=False,
            separators=(",", ":"),
        ),
        encoding="utf-8",
    )
    print(f"  wrote {OUT}")


if __name__ == "__main__":
    main()
