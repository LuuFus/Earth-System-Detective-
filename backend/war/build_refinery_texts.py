"""
What happened at each refinery Ukraine struck, in words: the plant in two sentences (its article's
lead) and, for each strike, the sentences of Wikipedia that tell of that day — from the plant's own
article (English and, where there is one, Ukrainian) and from the "Deep strike campaign" article
when the sentence names the plant. The Ukrainian text is the Ukrainian article's; where it has none
for a strike, the English sentences stand and the page says they are in English.

Edits frontend/public/data/ukraine/refineries.json in place:
  refinery "about": {"en", "uk"?}; strike "text": {"en"?, "uk"?}
Run after build_refineries.py:  python backend/war/build_refinery_texts.py
"""

from __future__ import annotations

import datetime as dt
import json
import re
import sys
import urllib.parse
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from war.build_war_events import batches, get, split_sentences, tidy, trail  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "frontend" / "public" / "data" / "ukraine" / "refineries.json"
CAMPAIGN = "Deep strike campaign"
EN_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
UK_MONTHS = ["січня", "лютого", "березня", "квітня", "травня", "червня", "липня", "серпня", "вересня", "жовтня", "листопада", "грудня"]
# Sentences about claims or about other days are not the account of this strike.
NOT_THIS = re.compile(r"\bclaimed\b|\bdenied\b|заяв\w+ ро|нібито", re.I)


def title_of(url: str) -> str:
    return urllib.parse.unquote(url.rsplit("/wiki/", 1)[-1]).replace("_", " ") if "/wiki/" in url else ""


def extracts(lang: str, titles: list[str], intro: bool) -> dict[str, str]:
    """Plain text of articles (whole or the lead), by the title asked for."""
    out: dict[str, str] = {}
    for chunk in batches(titles, 20 if intro else 1):
        r = get(lang, {"action": "query", "prop": "extracts", "explaintext": 1, **({"exintro": 1, "exlimit": "max"} if intro else {}), "redirects": 1, "titles": "|".join(chunk)})
        back = trail(r)
        for p in r["query"]["pages"]:
            if p.get("extract"):
                out[back.get(p["title"], p["title"])] = p["extract"]
    return out


def day_patterns(date: str) -> tuple[re.Pattern, re.Pattern]:
    d = dt.date.fromisoformat(date)
    en = re.compile(rf"\b{d.day} {EN_MONTHS[d.month - 1]}\b(?:,? {d.year})?|\b{EN_MONTHS[d.month - 1]} {d.day}\b(?:, {d.year})?")
    uk = re.compile(rf"\b{d.day} {UK_MONTHS[d.month - 1]}\b")
    return en, uk


def told(text: str, date: str, lang: str, names: list[str] | None) -> str:
    """The sentences of a text that tell of the day (and name the plant, when names are given)."""
    en, uk = day_patterns(date)
    year = date[:4]
    rx = en if lang == "en" else uk
    out = []
    for para in text.split("\n"):
        # A day without its year counts only in a paragraph of that year.
        if not rx.search(para) or year not in para:
            continue
        for s in split_sentences(para):
            if rx.search(s) and not NOT_THIS.search(s) and (not names or any(n.lower() in s.lower() for n in names)):
                out.append(s.strip())
    return tidy(" ".join(dict.fromkeys(out)), 4) if out else ""


def main() -> None:
    data = json.loads(DATA.read_text(encoding="utf-8"))
    plants = [r for r in data["refineries"] if r.get("wiki")]
    en_titles = sorted({title_of(r["wiki"]) for r in plants} - {""})
    # The Ukrainian articles of the plants.
    uk_of: dict[str, str] = {}
    for chunk in batches(en_titles, 40):
        r = get("en", {"action": "query", "prop": "langlinks", "lllang": "uk", "lllimit": "max", "redirects": 1, "titles": "|".join(chunk)})
        back = trail(r)
        for p in r["query"]["pages"]:
            ll = (p.get("langlinks") or [{}])[0].get("title")
            if ll:
                uk_of[back.get(p["title"], p["title"])] = ll
    en_full = extracts("en", en_titles, intro=False)
    en_lead = extracts("en", en_titles, intro=True)
    uk_titles = sorted(set(uk_of.values()))
    uk_full = extracts("uk", uk_titles, intro=False)
    uk_lead = extracts("uk", uk_titles, intro=True)
    campaign = extracts("en", [CAMPAIGN], intro=False).get(CAMPAIGN, "")

    with_text = 0
    for r in plants:
        t = title_of(r["wiki"])
        ut = uk_of.get(t, "")
        about = {"en": tidy(en_lead.get(t, ""), 2)}
        if uk_lead.get(ut):
            about["uk"] = tidy(uk_lead[ut], 2)
            r["wikiUk"] = r.get("wikiUk") or f"https://uk.wikipedia.org/wiki/{urllib.parse.quote(ut.replace(' ', '_'))}"
        if about["en"]:
            r["about"] = about
        # The plant's names as the campaign article writes them: its article's title and its town.
        names = [t, re.sub(r"\s*(refinery|oil refinery|Refinery)\b.*$", "", t, flags=re.I)]
        names += [n for n in [r.get("name", {}).get("en", "")] if n]
        for s in r.get("strikes", []):
            if s.get("month"):
                continue
            en = told(en_full.get(t, ""), s["date"], "en", None) or told(campaign, s["date"], "en", [n for n in names if len(n) > 3])
            uk = told(uk_full.get(ut, ""), s["date"], "uk", None) if ut else ""
            text = {**({"en": en} if en else {}), **({"uk": uk} if uk else {})}
            if text:
                s["text"] = text
                with_text += 1
            else:
                s.pop("text", None)
    DATA.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    total = sum(1 for r in plants for s in r.get("strikes", []) if not s.get("month"))
    print(f"  {len(plants)} plants, {sum(1 for r in plants if r.get('about'))} described; {with_text} of {total} dated strikes told; wrote {DATA}")


if __name__ == "__main__":
    main()
