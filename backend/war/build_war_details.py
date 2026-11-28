"""The long account of each war event, for its page on the whole screen: the article's sections in
Ukrainian and English (a Ukrainian translation where Ukrainian Wikipedia has no article), up to eight
photos with their authors and licences, the places it names on a map (what was hit), and the press
and official sources the article cites.

Sources:
  - English and Ukrainian Wikipedia (CC BY-SA 4.0): the event's article, its sections, its linked
    places (their coordinates and Ukrainian names) and its references.
  - Wikimedia Commons and Wikipedia: the photos, each with its author and licence.
  - backend/war/war_translations_uk.json: Ukrainian accounts written for events with no Ukrainian
    article, from the English article and the sources it cites (marked as translations on the site).

Output (read by the site when an event is opened): frontend/public/data/ukraine/war-details/<id>.json

Usage (from the repository root, after build_war_events.py):
    python backend/war/build_war_details.py
"""

from __future__ import annotations

import html
import json
import re
import sys
import urllib.parse
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from war.build_war_events import BOX, WEAPONS, batches, cite, get, plain, split_sentences, tidy, trail  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
EVENTS = ROOT / "frontend" / "public" / "data" / "ukraine" / "war-events.json"
OUT = ROOT / "frontend" / "public" / "data" / "ukraine" / "war-details"
TRANSLATIONS = Path(__file__).resolve().parent / "war_translations_uk.json"

# Sections that are not the story: notes, references, galleries, lists of reactions abroad.
SKIP_SECTION = re.compile(r"locations?$|coordinates|known victims|list of (?:victims|the dead)|список загиблих|see also|references|notes|external links|further reading|gallery|bibliography|sources|footnotes|international|reactions?|responses?|примітки|див\. також|посилання|джерела|література|галерея|виноски|реакці|міжнародн", re.I)
# Linked articles that are not places that were hit.
NOT_A_PLACE = re.compile(r"^(Ukraine|Russia|Kyiv Oblast|.* Oblast|.* Raion|.* Region|.* hromada|Russian invasion|Russo-Ukrainian|(Western|Eastern|Southern|Northern|Central|Left-bank|Right-bank) Ukraine|Donbas|Polesia|Podolia|Galicia|Bukovina|Zakarpattia|Sloboda Ukraine|Crimea|Dniester|Dnieper|Desna|Chernobyl exclusion zone|Government of .*|Epicentr K|Nova Poshta|Ukrposhta|Silpo|ATB|.*(Reservoir|River|Canal|People's Republic|Armed Forces|Air Force|Navy|Army|Ministry|President|Prime Minister|United Nations|European Union|NATO|Kremlin|missile|drone|war crime|occupation|annexation|Service|Agency|Committee|Council|Office|Police|Guard|Company|Corporation|Ukrenergo|Naftogaz|Energoatom|Ukrzaliznytsia|Ukrhydroenergo|DTEK|Destruction of|Battle of|Siege of|attack|strike|bombing|massacre|offensive|campaign)).*", re.I)
# The same in a Ukrainian article's links.
NOT_A_PLACE_UK = re.compile(
    r"^(Україна|Росія|Крим|Донбас|Дніпро \(річка\)|.*област|.*громада|.*(Збройні сили|Повітряні сили|Військово-|ППО|Міністерство|Міноборони|Президент|Прем'єр|Уряд|Укренерго|Нафтогаз|Енергоатом|Укрзалізниця|Укргідроенерго|ДТЕК|"
    r"обстріл|удар|атак|вторгнення|війна|бомбардування|ракет|дрон|безпілот|Шахед|Герань|Служба|Агентство|Комітет|Рада|Офіс|Поліці|Гвардія|Компанія|Корпораці|Епіцентр|Нова пошта|Укрпошта)).*",
    re.I,
)
# What Wikipedia marks as an event or a whole administrative area is not a place that was hit.
NOT_A_PLACE_TYPE = {"event", "adm1st", "adm2nd", "adm3rd", "country", "region", "state", "waterbody", "river", "isle", "mountain", "forest", "glacier", "satellite"}
COUNTRIES = ROOT / "frontend" / "public" / "data" / "geo" / "countries.json"


def in_crimea(lat: float, lon: float) -> bool:
    """Roughly the peninsula and the Arabat spit, south of the Perekop isthmus."""
    return lat < 46.2 and 32.4 < lon < 36.7 and not (lat > 45.98 and lon < 33.55)


def ukraine_rings() -> list[list[float]]:
    """Ukraine's outline (Natural Earth, Ukraine's view: Crimea included), as flat lon/lat rings."""
    data = json.loads(COUNTRIES.read_text(encoding="utf-8"))
    return next(c["rings"] for c in data["countries"] if c["code"] == "UA")


UA_RINGS: list[list[float]] = []


def in_ukraine(lat: float, lon: float) -> bool:
    """Inside Ukraine's borders (even-odd over all rings), not only its box: Krasnodar is in the box."""
    if not UA_RINGS:
        UA_RINGS.extend(ukraine_rings())
    inside = False
    for r in UA_RINGS:
        n = len(r) // 2
        j = n - 1
        for i in range(n):
            xi, yi, xj, yj = r[2 * i], r[2 * i + 1], r[2 * j], r[2 * j + 1]
            if (yi > lat) != (yj > lat) and lon < (xj - xi) * (lat - yi) / (yj - yi) + xi:
                inside = not inside
            j = i
    return inside
PHOTO_EXT = re.compile(r"\.(jpe?g|png|webp)$", re.I)
NOT_A_PHOTO = re.compile(r"map|location|locator|flag|coat[_ ]of|logo|emblem|icon|symbol|seal|signature|adm|oblast|raion|ribbon|medal|insignia|commons|wiki|pog|diagram|chart|graph|scheme|plan\b", re.I)


def article_title(url: str) -> str:
    return urllib.parse.unquote(url.rsplit("/wiki/", 1)[-1]).replace("_", " ") if "/wiki/" in url else ""


# Weapons only Russia strikes Ukraine with, so a sentence anywhere in the story that names one
# names what was used. Of those both sides have, FPV drones, bombs and cluster munitions count only
# in a sentence that says they were Russian; S-300, Tochka and artillery only from the infobox and the lead.
BOTH_SIDES = {"fpv", "bomb", "cluster"}
STRIKE_WEAPONS = [k for k in WEAPONS if k not in {"s300", "tochka", "artillery"}]
RUSSIAN = re.compile(r"Russia|росі|окупант|ворож|ворог", re.I)
# Sentences about other attacks or about claims are not evidence of what this one used.
NOT_THIS_ATTACK = re.compile(
    r"\bclaim|\bdenied|\ballege|misidentif|initially|other reports|according to (?:the )?Russia|Russian (?:Ministry|MoD|Defence Ministry)|previous|earlier|last (?:year|month|week)|in (?:19|20)\d\d,|"
    r"заяв|нібито|помилково|спочатку|за іншими даними|за даними (?:рос|мін)|Міноборони Р|попередн|раніше|минул\w* (?:рок|місяц|тижн)",
    re.I,
)
# Sections that tell of other things than the attack itself.
NOT_THE_ATTACK = re.compile(r"background|передісторія|передумови|analysis|аналіз|aftermath|наслідки", re.I)


def weapons_in(text: str) -> list[str]:
    """The strike weapons a story names, sentence by sentence, in the order it names them."""
    found: list[str] = []
    for sentence in (s for para in text.split("\n") for s in split_sentences(para)):
        if NOT_THIS_ATTACK.search(sentence):
            continue
        for k in STRIKE_WEAPONS:
            if k not in found and re.search(WEAPONS[k], sentence, re.I) and (k not in BOTH_SIDES or RUSSIAN.search(sentence)):
                found.append(k)
    return found


# Where Russia launches from, as the accounts name them: an airfield, a region's middle or a sea
# (approximate, as the map says). Matched only after "з/із/from" in a sentence about launching.
LAUNCH_SITES: list[tuple[str, dict, float, float]] = [
    (r"Курськ|Курщин|Kursk", {"uk": "Курська обл.", "en": "Kursk Oblast"}, 51.73, 36.19),
    (r"Брянськ|Брянщин|Bryansk", {"uk": "Брянська обл.", "en": "Bryansk Oblast"}, 53.25, 34.37),
    (r"Бєлгород|Белгород|Belgorod", {"uk": "Бєлгородська обл.", "en": "Belgorod Oblast"}, 50.6, 36.59),
    (r"Орел\b|Орла\b|Орловськ|Oryol|Orel\b", {"uk": "Орловська обл.", "en": "Oryol Oblast"}, 52.97, 36.07),
    (r"Воронеж|Voronezh|Лиск|Liski", {"uk": "Воронезька обл.", "en": "Voronezh Oblast"}, 51.67, 39.18),
    (r"Ліпецьк|Липецьк|Lipetsk", {"uk": "Ліпецька обл.", "en": "Lipetsk Oblast"}, 52.6, 39.57),
    (r"Ростов|Rostov|Міллерово|Millerovo|Таганрог|Taganrog", {"uk": "Ростовська обл.", "en": "Rostov Oblast"}, 47.9, 40.1),
    (r"Приморсько-Ахтарськ|Primorsko-Akhtarsk|Єйськ|Yeysk|Краснодар|Krasnodar|Кубан|Kuban", {"uk": "Краснодарський край", "en": "Krasnodar Krai"}, 46.05, 38.17),
    (r"Новоросійськ|Novorossiysk", {"uk": "Новоросійськ", "en": "Novorossiysk"}, 44.72, 37.77),
    (r"Чорного моря|Чорне море|Чорному морі|Black Sea", {"uk": "Чорне море", "en": "Black Sea"}, 44.0, 35.2),
    (r"Азовськ\w* мор|Sea of Azov|Azov Sea", {"uk": "Азовське море", "en": "Sea of Azov"}, 46.0, 36.8),
    (r"Каспі|Caspian", {"uk": "Каспійське море", "en": "Caspian Sea"}, 42.5, 49.5),
    (r"Джанкой|Dzhankoi|Гвардійськ|Hvardiiske|Gvardeyskoye|Чауд|Chauda|Крим|Crimea", {"uk": "окупований Крим", "en": "occupied Crimea"}, 45.4, 34.6),
    (r"окупован\w* (?:території )?Донеч|окупован\w* Донецьк|occupied Donetsk", {"uk": "окупована Донеччина", "en": "occupied Donetsk Oblast"}, 48.0, 37.8),
    (r"окупован[^.;]{0,30}Запорізьк|occupied (?:parts of )?Zaporizhzhia", {"uk": "окупована Запорізька обл.", "en": "occupied Zaporizhzhia Oblast"}, 46.85, 35.37),
    (r"окупован[^.;]{0,30}Херсонськ|occupied (?:parts of )?Kherson", {"uk": "окупована Херсонщина", "en": "occupied Kherson Oblast"}, 46.45, 33.75),
    (r"Рязан|Ryazan|Дягілев|Dyagilevo", {"uk": "Рязань (Дягілево)", "en": "Ryazan (Dyagilevo)"}, 54.63, 39.57),
    (r"Енгельс|Engels|Саратов|Saratov", {"uk": "Енгельс (Саратовська обл.)", "en": "Engels (Saratov Oblast)"}, 51.48, 46.2),
    (r"Оленья|Оленегорськ|Olenya|Olenegorsk|Мурманськ|Murmansk", {"uk": "Оленья (Мурманська обл.)", "en": "Olenya (Murmansk Oblast)"}, 68.15, 33.46),
    (r"Шайковк|Shaykovka|Калуг|Kaluga", {"uk": "Шайковка (Калузька обл.)", "en": "Shaykovka (Kaluga Oblast)"}, 54.23, 34.37),
    (r"Шаталово|Shatalovo|Смоленськ|Smolensk", {"uk": "Шаталово (Смоленська обл.)", "en": "Shatalovo (Smolensk Oblast)"}, 54.34, 32.47),
    (r"Саваслейк|Savasleyka|Нижньогородськ|Nizhny Novgorod", {"uk": "Саваслейка (Нижньогородська обл.)", "en": "Savasleyka (Nizhny Novgorod Oblast)"}, 55.44, 42.31),
    (r"Тамбов|Tambov", {"uk": "Тамбовська обл.", "en": "Tambov Oblast"}, 52.73, 41.44),
    (r"Астрахан|Astrakhan", {"uk": "Астраханська обл.", "en": "Astrakhan Oblast"}, 46.35, 48.04),
    (r"Вологод|Vologda", {"uk": "Вологодська обл.", "en": "Vologda Oblast"}, 59.22, 39.89),
    (r"Моздок|Mozdok", {"uk": "Моздок", "en": "Mozdok"}, 43.75, 44.65),
    (r"Навл|Navlya", {"uk": "Навля (Брянська обл.)", "en": "Navlya (Bryansk Oblast)"}, 52.83, 34.5),
    (r"Білорус|Belarus", {"uk": "Білорусь", "en": "Belarus"}, 52.1, 29.0),
]
LAUNCH_VERB = re.compile(
    r"launch|fired|took off|from the (?:direction|area|territory|waters)|запущ|випущ|запуск|пуск|злет|зліт|атакува|застосува|напрямк|район|з акваторії|з території|повітряного простору",
    re.I,
)


def launch_sites(texts: list[str]) -> list[dict]:
    """The places the accounts say the missiles and drones were launched from, with what was launched there."""
    found: dict[str, dict] = {}
    for text in texts:
        for sentence in (x for para in text.split("\n") for x in split_sentences(para)):
            if not LAUNCH_VERB.search(sentence) or NOT_THIS_ATTACK.search(sentence):
                continue
            for rx, name, lat, lon in LAUNCH_SITES:
                if not re.search(r"(?:\b[зЗ]|\bіз|\bfrom)\b[^.;]{0,100}?(?:" + rx + ")", sentence, re.I):
                    continue
                site = found.setdefault(name["en"], {"name": name, "lat": lat, "lon": lon, "weapons": []})
                for k in STRIKE_WEAPONS:
                    if k not in site["weapons"] and re.search(WEAPONS[k], sentence, re.I) and k not in BOTH_SIDES:
                        site["weapons"].append(k)
    return list(found.values())


def story_text(lang: str, title: str) -> str:
    """The whole story, every section but those of SKIP_SECTION and NOT_THE_ATTACK, uncut (the answer is cached)."""
    if not title:
        return ""
    r = get(lang, {"action": "query", "prop": "extracts", "explaintext": 1, "exsectionformat": "wiki", "redirects": 1, "titles": title})
    text = (r["query"]["pages"][0].get("extract") or "") if r["query"]["pages"] else ""
    parts = re.split(r"\n(={2,3})\s*(.+?)\s*\1\n", "\n" + text)
    out = [parts[0]]
    skipping = False
    for i in range(1, len(parts) - 2, 3):
        if parts[i] == "==":
            skipping = bool(SKIP_SECTION.search(parts[i + 1]) or NOT_THE_ATTACK.search(parts[i + 1]))
        if not skipping:
            out.append(parts[i + 2])
    return "\n".join(out)


def sections(lang: str, title: str) -> list[dict]:
    """The lead and the story's sections, each cut at a sentence to a readable length."""
    if not title:
        return []
    r = get(lang, {"action": "query", "prop": "extracts", "explaintext": 1, "exsectionformat": "wiki", "redirects": 1, "titles": title})
    text = (r["query"]["pages"][0].get("extract") or "") if r["query"]["pages"] else ""
    parts = re.split(r"\n(={2,3})\s*(.+?)\s*\1\n", "\n" + text)
    out = [{"title": "", "text": tidy(parts[0], 6)}] if parts[0].strip() else []
    skipping = False
    for i in range(1, len(parts) - 2, 3):
        level, heading, body = parts[i], parts[i + 1], parts[i + 2]
        if level == "==":
            skipping = bool(SKIP_SECTION.search(heading))
        if skipping or not body.strip():
            continue
        # Lower headings (==== x ====) that the split left in the text.
        body = re.sub(r"^\s*=+[^=\n]*=+\s*$", "", body, flags=re.M)
        t = tidy(body, 7)
        if len(t) > 80:
            out.append({"title": heading, "text": t})
        if len(out) >= 7:
            break
    return [s for s in out if s["text"]]


def photos(lang_titles: list[tuple[str, str]], lead: str | None) -> list[dict]:
    files: list[str] = []
    for lang, title in lang_titles:
        if not title:
            continue
        r = get(lang, {"action": "query", "prop": "images", "imlimit": "max", "redirects": 1, "titles": title})
        for p in r["query"]["pages"]:
            for im in p.get("images", []):
                name = im["title"].split(":", 1)[1]
                if PHOTO_EXT.search(name) and not NOT_A_PHOTO.search(name) and name not in files:
                    files.append(name)
    if lead:
        lead_name = lead.replace("_", " ")
        files = [lead_name] + [f for f in files if f != lead_name]
    out = []
    for chunk in batches(files[:30], 30):
        r = get("en", {"action": "query", "prop": "imageinfo", "iiprop": "url|size|extmetadata", "iiurlwidth": 1280, "titles": "|".join("File:" + f for f in chunk)})
        info = {p["title"].split(":", 1)[1]: (p.get("imageinfo") or [None])[0] for p in r["query"]["pages"]}
        for f in chunk:
            ii = info.get(f)
            if not ii or ii.get("width", 0) < 500:
                continue
            meta = ii.get("extmetadata", {})
            strip = lambda v: re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", html.unescape(v or ""))).strip()  # noqa: E731
            out.append({
                "src": ii.get("thumburl") or ii["url"],
                "page": ii["descriptionurl"],
                "author": strip(meta.get("Artist", {}).get("value"))[:120],
                "license": strip(meta.get("LicenseShortName", {}).get("value")),
                "caption": strip(meta.get("ImageDescription", {}).get("value"))[:220],
            })
            if len(out) >= 8:
                return out
    return out


def targets(wikitext: str, event: dict, lang: str = "en") -> list[dict]:
    """The places the story links to, inside Ukraine, most named first, with names in both languages."""
    body = re.split(r"\n==\s*(See also|References|Notes|External links|Примітки|Див\. також|Посилання|Джерела)", wikitext)[0]
    body = re.sub(r"\{\{[^{}]*\}\}", "", body)
    counts = Counter(m.group(1).strip() for m in re.finditer(r"\[\[([^|\]#:]+)(?:\|[^\]]*)?\]\]", body))
    names = [t for t, _ in counts.most_common(60) if not NOT_A_PLACE.match(t) and not NOT_A_PLACE_UK.match(t)]
    other = "uk" if lang == "en" else "en"
    found = []
    for chunk in batches(names, 40):
        r = get(lang, {"action": "query", "prop": "coordinates|langlinks", "colimit": "max", "coprop": "type", "lllang": other, "lllimit": "max", "redirects": 1, "titles": "|".join(chunk)})
        back = trail(r)
        for p in r["query"]["pages"]:
            c = (p.get("coordinates") or [None])[0]
            own = p["title"]
            told = (p.get("langlinks") or [{}])[0].get("title") or own
            en, uk = (own, told) if lang == "en" else (told, own)
            if not c or c.get("type") in NOT_A_PLACE_TYPE or NOT_A_PLACE.match(en) or NOT_A_PLACE_UK.match(uk):
                continue
            if not (BOX[0] <= c["lat"] <= BOX[1] and BOX[2] <= c["lon"] <= BOX[3]) or not in_ukraine(c["lat"], c["lon"]):
                continue
            if event["kind"] in ("mass", "strike") and in_crimea(c["lat"], c["lon"]):
                continue
            found.append({"name": {"en": re.sub(r",.*$", "", en), "uk": re.sub(r"\s*\(.*\)$", "", re.sub(r",.*$", "", uk))}, "lat": round(c["lat"], 4), "lon": round(c["lon"], 4), "n": counts[back.get(own, own)]})
    found.sort(key=lambda x: -x["n"])
    return [{k: v for k, v in t.items() if k != "n"} for t in found[:15]]


def sources(wikitext: str) -> list[dict]:
    named = {m.group(1): m.group(2) for m in re.finditer(r"<ref name=\"?([^\">/]+)\"?\s*>(.*?)</ref>", wikitext, re.S)}
    out, seen_urls = [], set()
    for m in re.finditer(r"<ref(?: name=\"?([^\">/]+)\"?)?\s*(/>|>(.*?)</ref>)", wikitext, re.S):
        body = m.group(3) if m.group(3) is not None else named.get(m.group(1) or "", "")
        c = cite(body or "")
        if c and c["url"] not in seen_urls:
            seen_urls.add(c["url"])
            out.append(c)
    # Many outlets rather than one outlet many times.
    per_site: Counter = Counter()
    picked = []
    for c in out:
        site = urllib.parse.urlparse(c["url"]).netloc.removeprefix("www.")
        if per_site[site] < 2:
            per_site[site] += 1
            picked.append(c)
        if len(picked) >= 12:
            break
    return picked


def main() -> None:
    events = json.loads(EVENTS.read_text(encoding="utf-8"))["events"]
    translations = json.loads(TRANSLATIONS.read_text(encoding="utf-8")) if TRANSLATIONS.exists() else {}
    OUT.mkdir(parents=True, exist_ok=True)
    missing_uk = []
    added: dict[str, list[str]] = {}
    for e in events:
        en_title = article_title(e["wiki"]["en"]) if "en.wikipedia.org/wiki/" in e["wiki"]["en"] else ""
        uk_title = article_title(e["wiki"].get("uk", ""))
        wikitext = ""
        lead_image = None
        # The English article, or the Ukrainian one when there is no English one (the big waves).
        wiki_lang, wiki_title = ("en", en_title) if en_title else ("uk", uk_title)
        if wiki_title:
            r = get(wiki_lang, {"action": "query", "prop": "revisions|pageimages", "rvprop": "content", "rvslots": "main", "piprop": "name", "redirects": 1, "titles": wiki_title})
            p = r["query"]["pages"][0]
            wikitext = p.get("revisions", [{}])[0].get("slots", {}).get("main", {}).get("content", "")
            lead_image = p.get("pageimage")
        en_sections = sections("en", en_title)
        uk_sections = sections("uk", uk_title)
        translated = False
        # A strike told in one paragraph of a town's or a station's article: only that paragraph.
        if e.get("paragraphOf"):
            en_sections, uk_sections, wikitext, lead_image = [], [{"title": "", "text": e["text"]["uk"]}], "", None
        if not uk_sections and e["id"] in translations:
            uk_sections = translations[e["id"]]["sections"]
            translated = True
        if not uk_sections:
            missing_uk.append(e["id"])
        # What the whole story says was used, after what the infobox and the lead named, and where from.
        launches: list[dict] = []
        if e["kind"] in ("mass", "strike") and not e.get("paragraphOf"):
            stories = [story_text("uk", uk_title), story_text("en", en_title)]
            launches = launch_sites(stories + [" ".join(sec["text"] for sec in uk_sections)] if translated else stories)
            told = weapons_in(stories[0]) + weapons_in(stories[1])
            if not uk_title and translated:
                told += weapons_in(" ".join(sec["text"] for sec in uk_sections))
            more = [k for k in dict.fromkeys(told) if k not in e["weapons"]]
            if more:
                e["weapons"] = e["weapons"] + more
                added[e["id"]] = more
        detail = {
            "id": e["id"],
            "sections": {"uk": uk_sections, "en": en_sections},
            **({"translated": True} if translated else {}),
            "photos": photos([("en", en_title), ("uk", uk_title)], lead_image) if (en_title or uk_title) and not e.get("paragraphOf") else [],
            "targets": targets(wikitext, e, wiki_lang) if wikitext else [],
            **({"launches": launches} if launches else {}),
            "sources": list({s["url"]: s for s in (sources(wikitext) if wikitext else []) + e.get("sources", [])}.values())[:12],
        }
        (OUT / f"{e['id']}.json").write_text(json.dumps(detail, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        print(f"  {e['id'][:50]}: uk {len(uk_sections)}{' (translation)' if translated else ''}, en {len(en_sections)}, photos {len(detail['photos'])}, places {len(detail['targets'])}, launched from {len(launches)}, sources {len(detail['sources'])}", flush=True)
    print(f"  {len(events)} events; no Ukrainian account yet: {len(missing_uk)}")
    print(f"  weapons found further in the story: {len(added)} events")
    for k, v in added.items():
        print(f"    {k[:50]}: + {', '.join(v)}")
    # Back into the list of events, which the map and the cards read.
    data = json.loads(EVENTS.read_text(encoding="utf-8"))
    data["events"] = events
    EVENTS.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    if missing_uk:
        print("  " + ", ".join(missing_uk))


if __name__ == "__main__":
    main()
