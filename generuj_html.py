#!/usr/bin/env python3
"""Zapisuje treść z panelu do HTML-a, żeby była widoczna bez JavaScriptu."""

from __future__ import annotations

import html
import json
import re
import ssl
import urllib.error
import urllib.request
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "dane" / "tresc.json"
# dane/tresc.json trafia do publicznego repozytorium i na GitHub Pages, więc zawiera
# tylko publiczne projekty. Prywatne leżą w osobnym pliku, pomijanym przez git.
PRIVATE_DATA = ROOT / "dane" / "projekty-prywatne.json"
PAGES = ROOT / "prace"
SITE = "https://kacperkiecana.github.io"
MARK_START = "<!-- tresc:{name} -->"
MARK_END = "<!-- /tresc:{name} -->"
ICON_LINKS = """    <link rel="icon" href="favicon.ico" sizes="any" />
    <link rel="icon" href="favicon-48.png" type="image/png" sizes="48x48" />
    <link rel="icon" href="favicon-192.png" type="image/png" sizes="192x192" />
    <link rel="icon" href="favicon.svg" type="image/svg+xml" />
    <link rel="apple-touch-icon" href="apple-touch-icon.png" />"""


def esc(value) -> str:
    return html.escape(str(value or ""), quote=True)


def plain(value) -> str:
    text = re.sub(r"<[^>]+>", " ", str(value or ""))
    return re.sub(r"\s+", " ", html.unescape(text)).strip()


def is_private(project) -> bool:
    return isinstance(project, dict) and bool(project.get("prywatny"))


def project_tab_ids(project) -> list[str]:
    """Zwraca zakładki projektu. Stare wpisy mają tylko pole zakladka."""
    ids: list[str] = []

    def add(value) -> None:
        tab_id = str(value or "").strip()
        if tab_id and tab_id not in ids:
            ids.append(tab_id)

    if isinstance(project, dict):
        raw = project.get("zakladki")
        if isinstance(raw, list):
            for item in raw:
                add(item)
        add(project.get("zakladka"))
        primary = str(project.get("zakladka") or "").strip()
        if primary and primary in ids and ids[0] != primary:
            return [primary, *[tab_id for tab_id in ids if tab_id != primary]]
    return ids


def read_private() -> list:
    """Zwraca listę {"pozycja": indeks na pełnej liście, "projekt": {...}}."""
    if not PRIVATE_DATA.exists():
        return []
    with PRIVATE_DATA.open(encoding="utf-8") as handle:
        stored = json.load(handle)
    rows = stored.get("projekty") if isinstance(stored, dict) else None
    # Uszkodzony plik przerywa pracę, żeby kolejny zapis nie skasował prywatnych projektów.
    if not isinstance(rows, list) or not all(
        isinstance(row, dict) and isinstance(row.get("projekt"), dict) for row in rows
    ):
        raise ValueError("Nie udało się odczytać pliku dane/projekty-prywatne.json.")
    return rows


def merge_private(data: dict) -> dict:
    """Pełna treść dla panelu: publiczne i prywatne projekty w jednej liście."""
    rows = read_private()
    if not rows:
        return data
    hidden = {row["projekt"].get("id") for row in rows}
    projects = data.get("projekty") if isinstance(data.get("projekty"), list) else []
    projects = [item for item in projects if not (isinstance(item, dict) and item.get("id") in hidden)]
    for row in sorted(rows, key=lambda row: int(row.get("pozycja") or 0)):
        project = dict(row["projekt"], prywatny=True)
        projects.insert(max(0, int(row.get("pozycja") or 0)), project)
    return dict(data, projekty=projects)


def public_data(data: dict) -> dict:
    projects = data.get("projekty")
    if not isinstance(projects, list):
        return data
    return dict(data, projekty=[item for item in projects if not is_private(item)])


def read_data() -> dict:
    with DATA.open(encoding="utf-8") as handle:
        return merge_private(json.load(handle))


def write_text(path: Path, text: str) -> None:
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(text, encoding="utf-8")
    tmp.replace(path)


def replace_mark(page: str, name: str, inner: str) -> str:
    start = MARK_START.format(name=name)
    end = MARK_END.format(name=name)
    block = f"{start}\n{inner}\n{end}"
    if start in page and end in page:
        return re.sub(
            re.escape(start) + r".*?" + re.escape(end),
            block,
            page,
            count=1,
            flags=re.S,
        )
    return page


def replace_inner(page: str, attr: str, inner: str) -> str:
    pattern = rf'(<([a-z0-9]+)([^>]*\s{re.escape(attr)}(?:="[^"]*")?[^>]*)>)(.*?)(</\2>)'
    return re.sub(pattern, rf"\1{inner}\5", page, count=1, flags=re.S)


def role_names(project: dict) -> str:
    rows = project.get("role") if isinstance(project.get("role"), list) else []
    names = [str(item.get("rola") or "").strip() for item in rows if isinstance(item, dict)]
    names = [name for name in names if name]
    if names:
        return ", ".join(names)
    return str(project.get("udzial") or "").strip()


def hidden_project_links(project: dict) -> set[str]:
    source = project.get("linkiUkryte") if isinstance(project.get("linkiUkryte"), list) else []
    return {str(item).strip() for item in source if str(item or "").strip()}


def project_links(project: dict) -> list[str]:
    hidden = hidden_project_links(project)
    source = project.get("linki") if isinstance(project.get("linki"), list) else []
    if not source and project.get("link"):
        source = [project.get("link")]
    return [str(item).strip() for item in source if str(item or "").strip() and str(item).strip() not in hidden]


def project_images(project: dict) -> list[str]:
    images = project.get("zdjecia") if isinstance(project.get("zdjecia"), list) else []
    return [str(item).strip() for item in images if str(item or "").strip()]


def photo_caption(project: dict, src: str) -> tuple[str, str]:
    captions = project.get("podpisyZdjec")
    entry = captions.get(src) if isinstance(captions, dict) else None
    if not isinstance(entry, dict):
        return "", ""
    return str(entry.get("opis") or "").strip(), str(entry.get("autor") or "").strip()


def photo_kind(project: dict, src: str) -> str:
    captions = project.get("podpisyZdjec")
    entry = captions.get(src) if isinstance(captions, dict) else None
    return str(entry.get("rodzaj") or "").strip() if isinstance(entry, dict) else ""


# Rodzaj materiału w dopełniaczu: "Autor zdjęcia: …". Ten sam słownik jest w js/i18n.js.
KIND_GENITIVE = {
    "zdjęcie": "zdjęcia",
    "grafika": "grafiki",
    "obraz": "obrazu",
    "zrzut ekranu": "zrzutu ekranu",
    "film": "filmu",
    "rysunek": "rysunku",
    "ilustracja": "ilustracji",
    "fotografia": "fotografii",
    "plakat": "plakatu",
    "animacja": "animacji",
    "okładka": "okładki",
    "szkic": "szkicu",
    "kadr": "kadru",
    "fotos": "fotosu",
    "portret": "portretu",
    "projekt": "projektu",
    "wizualizacja": "wizualizacji",
    "render": "renderu",
    "kolaż": "kolażu",
    "infografika": "infografiki",
    "komiks": "komiksu",
    "logo": "logo",
    "schemat": "schematu",
    "mapa": "mapy",
    "skan": "skanu",
    "partytura": "partytury",
    "nagranie": "nagrania",
    "wideo": "wideo",
    "teledysk": "teledysku",
    "zwiastun": "zwiastuna",
}


def credit_label(kind: str, src: str) -> str:
    if not kind:
        kind = "film" if re.search(r"\.(mp4|webm|mov)$", src, re.I) else "zdjęcie"
    key = " ".join(kind.lower().split())
    genitive = KIND_GENITIVE.get(key)
    return f"Autor {genitive}:" if genitive else f"Autor ({kind.lower()}):"


def caption_inner(project: dict, src: str) -> str:
    text, author = photo_caption(project, src)
    kind = photo_kind(project, src)
    parts = []
    if text:
        parts.append(f'<span class="caption-text">{esc(text)}</span>')
    meta = ""
    if author:
        label = esc(credit_label(kind, src))
        meta = f'<span class="caption-author"><span class="caption-label">{label}</span> {esc(author)}</span>'
    elif kind:
        meta = f'<span class="caption-kind">{esc(kind)}</span>'
    if meta:
        parts.append(f'<span class="caption-meta">{meta}</span>')
    return " ".join(parts)


def project_href(project: dict) -> str:
    return "prace/" + esc(project.get("id") or "") + ".html"


def crop_style(project: dict, cover: str) -> str:
    # kadrPodgladu = {"zdjecie": ścieżka, "x": 0–100, "y": 0–100}, czyli object-position w procentach.
    # Kadr obowiązuje tylko dla zdjęcia, dla którego go ustawiono. Te same reguły są w js/site.js.
    crop = project.get("kadrPodgladu")
    if not isinstance(crop, dict) or str(crop.get("zdjecie") or "").strip() != cover:
        return ""
    values = []
    for key in ("x", "y"):
        value = crop.get(key)
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not 0 <= value <= 100:
            return ""
        values.append(f"{value:.1f}".rstrip("0").rstrip(".") + "%")
    return f' style="object-position: {values[0]} {values[1]};"'


def preview_card(project: dict) -> str:
    title = esc(project.get("tytul") or "Projekt")
    images = project_images(project)
    if images:
        # Wybrane zdjęcie główne; bez wyboru (albo gdy go już nie ma) pierwsze z listy.
        chosen = str(project.get("zdjecieGlowne") or "").strip()
        cover = chosen if chosen in images else images[0]
        alt = esc(photo_caption(project, cover)[0]) or title
        style = crop_style(project, cover)
        if re.search(r"\.(mp4|webm|mov)$", cover, re.I):
            media = f'<video src="{esc(cover)}" muted playsinline preload="metadata" aria-label="{alt}"{style}></video>'
        else:
            media = f'<img src="{esc(cover)}" alt="{alt}"{style} />'
    else:
        media = '<img class="preview-empty" src="img/brak-zdjecia.svg?v=analog" alt="" />'
    role = role_names(project)
    date = str(project.get("data") or "").strip()
    parts = [
        f'<a class="project-preview" href="{project_href(project)}">',
        f'<span class="project-media">{media}</span>',
        f"<h2>{title}</h2>",
    ]
    if role:
        parts.append(f'<p class="project-role">{esc(role)}</p>')
    if date:
        parts.append(f'<p class="preview-date">{esc(date)}</p>')
    parts.append("</a>")
    return "\n".join(parts)


def contact_href(item: dict) -> str:
    value = str(item.get("wartosc") or "").strip()
    kind = str(item.get("typ") or "")
    if not value:
        return ""
    if kind == "email":
        return value if value.startswith("mailto:") else "mailto:" + value
    if kind == "telefon":
        return "tel:" + re.sub(r"\s+", "", value)
    if re.match(r"^https?://", value, re.I):
        return value
    handle = value.lstrip("@")
    if kind == "instagram":
        return "https://www.instagram.com/" + handle
    if kind == "soundcloud":
        return "https://soundcloud.com/" + handle
    if kind == "linkedin":
        return "https://www.linkedin.com/in/" + handle
    if kind == "youtube":
        return "https://www.youtube.com/" + handle
    if kind == "spotify":
        return "https://open.spotify.com/" + handle
    if "." in value:
        return "https://" + value.lstrip("/")
    return value


def contact_label(item: dict) -> str:
    if item.get("typ") in {"email", "telefon"}:
        return str(item.get("wartosc") or "")
    return str(item.get("etykieta") or item.get("wartosc") or "")


def contact_html(data: dict) -> str:
    kontakt = data.get("kontakt") if isinstance(data.get("kontakt"), dict) else {}
    items = kontakt.get("pozycje") if isinstance(kontakt.get("pozycje"), list) else []
    links = []
    for item in items:
        if not isinstance(item, dict) or not str(item.get("wartosc") or "").strip():
            continue
        href = contact_href(item)
        label = contact_label(item)
        extra = ' target="_blank" rel="noopener noreferrer"' if href.startswith("http") else ""
        links.append(f'<a class="contact-item" href="{esc(href)}"{extra}><span>{esc(label)}</span></a>')
    return "\n".join(links)


def gear_preview_name(item: str) -> str:
    # Skrót na stronie głównej zachowuje liczbę sztuk (" x2") i pomija tylko końcowy przecinek.
    return re.sub(r"[\s,;]+$", "", item) or item


def gear_more_label(count: int) -> str:
    # Ta sama odmiana jest w js/site.js (gearMoreLabel).
    if count == 1:
        return "i 1 kolejna"
    if 2 <= count % 10 <= 4 and not 12 <= count % 100 <= 14:
        return f"i {count} kolejne"
    return f"i {count} kolejnych"


def gear_preview_html(data: dict) -> str:
    groups = data.get("sprzet") if isinstance(data.get("sprzet"), list) else []
    groups = [group for group in groups if isinstance(group, dict)]
    # Grupa "Inne" zawsze na końcu skrótu; kolejność w danych zostaje bez zmian.
    groups.sort(key=lambda group: str(group.get("grupa") or "").strip().lower() == "inne")
    blocks = []
    for group in groups:
        items = [str(item).strip() for item in (group.get("pozycje") or []) if str(item or "").strip()]
        inner = f'<h3>{esc(group.get("grupa") or "")}</h3>'
        if items:
            inner += "<ul>" + "".join(f"<li>{esc(gear_preview_name(item))}</li>" for item in items[:2]) + "</ul>"
        if len(items) > 2:
            inner += f'<p class="gear-more">{gear_more_label(len(items) - 2)}</p>'
        blocks.append(f'<section class="gear-group">{inner}</section>')
    return "\n".join(blocks)


def gear_html(data: dict, preview: bool = False) -> str:
    if preview:
        return gear_preview_html(data)
    groups = data.get("sprzet") if isinstance(data.get("sprzet"), list) else []
    blocks = []
    for group in groups:
        if not isinstance(group, dict):
            continue
        items = [str(item).strip() for item in (group.get("pozycje") or []) if str(item or "").strip()]
        lis = "\n".join(f"<li>{esc(item)}</li>" for item in items)
        blocks.append(f"<section><h2>{esc(group.get('grupa') or '')}</h2><ul>{lis}</ul></section>")
    return "\n".join(blocks)


# Odtwarzacze z linków "Sprawdź". Te same reguły są w js/site.js (parseEmbed).
# Adres iframe powstaje wyłącznie ze sprawdzonych identyfikatorów.
EMBED_URL = re.compile(r"[Hh][Tt][Tt][Pp][Ss]?://([A-Za-z0-9.-]+)(/[^?#]*)?(?:\?([^#]*))?(?:#.*)?", re.S)
YOUTUBE_HOSTS = {"youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com"}
YOUTUBE_EMBED_HOSTS = {"youtube-nocookie.com", "www.youtube-nocookie.com"}
YOUTUBE_ID = re.compile(r"[A-Za-z0-9_-]{11}")
SPOTIFY_TYPES = {"track": "compact", "episode": "compact", "album": "tall", "playlist": "tall", "show": "tall"}
SC_SLUG = re.compile(r"[A-Za-z0-9_-]{1,255}")
SC_TOKEN = re.compile(r"s-[A-Za-z0-9]{1,64}")
SC_SHORT = re.compile(r"[A-Za-z0-9]{1,64}")
SC_SITE_PATHS = {
    "discover", "stream", "you", "search", "upload", "charts", "pages", "settings", "messages",
    "notifications", "people", "tags", "stations", "feed", "popular", "terms-of-use", "imprint",
    "mobile", "jobs", "pro", "artists", "creators", "signin", "logout", "connect", "oembed",
    "player", "store", "getstarted", "n",
}
SC_PROFILE_TABS = {
    "tracks", "albums", "sets", "reposts", "likes", "spotlight", "comments", "popular-tracks",
    "toptracks", "followers", "following", "stats", "insights",
}
VIMEO_ID = re.compile(r"[0-9]{1,15}")
VIMEO_HASH = re.compile(r"[0-9a-f]{6,20}")
EMBED_PLATFORMS = {
    "youtube": ("YouTube", "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"),
    "vimeo": ("Vimeo", "autoplay; fullscreen; picture-in-picture; clipboard-write; encrypted-media"),
    "spotify": ("Spotify", "autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"),
    "soundcloud": ("SoundCloud", "autoplay; encrypted-media"),
}
EMBED_HEIGHTS = {
    ("spotify", "compact"): 152,
    ("spotify", "tall"): 352,
    ("soundcloud", "compact"): 166,
    ("soundcloud", "tall"): 400,
}
SC_PLAYER = "https://w.soundcloud.com/player/?url="
# Rozwiązane krótkie linki on.soundcloud.com: kod -> (rodzaj, id, token) albo None.
SC_RESOLVED: dict = {}
SC_STATE = {"offline": False, "loaded": False}


def split_embed_url(url: str):
    match = EMBED_URL.fullmatch(url)
    if not match:
        return None
    host = match.group(1).lower()
    path = match.group(2) or "/"
    if path.endswith("/"):
        path = path[:-1]
    parts = path[1:].split("/") if path else []
    query = {}
    for pair in (match.group(3) or "").split("&"):
        key, _, value = pair.partition("=")
        if key and key not in query:
            query[key] = value
    return host, parts, query


def youtube_start(value: str) -> int:
    if re.fullmatch(r"[0-9]{1,6}s?", value):
        return int(value.rstrip("s"))
    match = re.fullmatch(r"(?:([0-9]{1,2})h)?(?:([0-9]{1,3})m)?(?:([0-9]{1,3})s)?", value)
    if not value or not match:
        return 0
    hours, minutes, seconds = (int(item or 0) for item in match.groups())
    return hours * 3600 + minutes * 60 + seconds


def soundcloud_src(target: str, token: str = "") -> str:
    src = SC_PLAYER + quote(target, safe="")
    return src + ("&secret_token=" + token if token else "")


def soundcloud_api_embed(kind: str, ident: str, token: str, code: str) -> dict:
    return {
        "kind": "soundcloud",
        "size": "compact" if kind == "tracks" else "tall",
        "src": soundcloud_src(f"https://api.soundcloud.com/{kind}/{ident}", token),
        "short": code,
    }


def parse_soundcloud_oembed(markup: str):
    match = re.search(r'\ssrc="(https://w\.soundcloud\.com/player/\?[^"]*)"', markup)
    if not match:
        return None
    query = {}
    for pair in html.unescape(match.group(1)).split("?", 1)[1].split("&"):
        key, _, value = pair.partition("=")
        query.setdefault(key, value)
    target = re.fullmatch(r"https%3A%2F%2Fapi\.soundcloud\.com%2F(tracks|playlists)%2F([0-9]{1,20})", query.get("url", ""))
    if not target:
        return None
    token = query.get("secret_token", "")
    if token and not SC_TOKEN.fullmatch(token):
        return None
    return target.group(1), target.group(2), token


def load_resolved_soundcloud() -> None:
    # Wcześniej rozwiązane linki zostają w wygenerowanych stronach, więc zapis działa też bez sieci.
    SC_STATE["loaded"] = True
    pattern = re.compile(
        r'data-soundcloud-short="([A-Za-z0-9]{1,64})"><iframe src="https://w\.soundcloud\.com/player/\?url='
        r'https%3A%2F%2Fapi\.soundcloud\.com%2F(tracks|playlists)%2F([0-9]{1,20})(?:&amp;secret_token=(s-[A-Za-z0-9]{1,64}))?"'
    )
    for path in PAGES.glob("*.html"):
        try:
            text = path.read_text(encoding="utf-8")
        except (OSError, ValueError):
            continue
        start = text.rfind('<dl class="project-facts">')
        if start < 0:
            continue
        for code, kind, ident, token in pattern.findall(text[start:]):
            SC_RESOLVED[code] = (kind, ident, token)


def fetch_soundcloud_oembed(code: str):
    endpoint = "https://soundcloud.com/oembed?format=json&url=" + quote("https://on.soundcloud.com/" + code, safe="")
    context = ssl.create_default_context()
    # Python z python.org na macOS bywa bez certyfikatów; wtedy bierzemy systemowe.
    if not context.cert_store_stats().get("x509_ca") and Path("/etc/ssl/cert.pem").exists():
        context.load_verify_locations("/etc/ssl/cert.pem")
    request = urllib.request.Request(endpoint, headers={"User-Agent": "Mozilla/5.0", "Accept": "application/json"})
    with urllib.request.urlopen(request, timeout=5, context=context) as response:
        return json.loads(response.read(200000).decode("utf-8"))


def resolve_soundcloud_short(code: str):
    if not SC_STATE["loaded"]:
        load_resolved_soundcloud()
    if code in SC_RESOLVED:
        return SC_RESOLVED[code]
    if SC_STATE["offline"]:
        return None
    try:
        payload = fetch_soundcloud_oembed(code)
        found = parse_soundcloud_oembed(str(payload.get("html") or "")) if isinstance(payload, dict) else None
    except urllib.error.HTTPError as error:
        if error.code not in (403, 404):
            SC_STATE["offline"] = True
            return None
        found = None
    except Exception:
        # Bez sieci link zostaje zwykłym odnośnikiem; przeglądarka spróbuje jeszcze raz.
        SC_STATE["offline"] = True
        return None
    SC_RESOLVED[code] = found
    return found


def parse_embed(url: str):
    parsed = split_embed_url(url)
    if not parsed:
        return None
    host, parts, query = parsed
    count = len(parts)

    if host in YOUTUBE_HOSTS or host in YOUTUBE_EMBED_HOSTS or host in {"youtu.be", "www.youtu.be"}:
        ident = ""
        if host.endswith("youtu.be"):
            ident = parts[0] if count == 1 else ""
        elif count == 2 and parts[0] == "embed":
            ident = parts[1] if parts[1] != "videoseries" else ""
        elif host in YOUTUBE_HOSTS:
            if parts == ["watch"]:
                ident = query.get("v", "")
            elif count == 2 and parts[0] in {"shorts", "live"}:
                ident = parts[1]
        if not YOUTUBE_ID.fullmatch(ident):
            return None
        start = youtube_start(query.get("t") or query.get("start") or "")
        src = "https://www.youtube-nocookie.com/embed/" + ident + (f"?start={start}" if start else "")
        return {"kind": "youtube", "size": "video", "src": src}

    if host == "open.spotify.com":
        if parts and re.fullmatch(r"intl-[a-z]{2}(?:-[a-z]{2,4})?", parts[0]):
            parts = parts[1:]
        if parts and parts[0] == "embed":
            parts = parts[1:]
        if len(parts) != 2 or parts[0] not in SPOTIFY_TYPES or not re.fullmatch(r"[A-Za-z0-9]{22}", parts[1]):
            return None
        return {
            "kind": "spotify",
            "size": SPOTIFY_TYPES[parts[0]],
            "src": f"https://open.spotify.com/embed/{parts[0]}/{parts[1]}",
        }

    if host == "on.soundcloud.com":
        if count != 1 or not SC_SHORT.fullmatch(parts[0]):
            return None
        found = resolve_soundcloud_short(parts[0])
        return soundcloud_api_embed(*found, parts[0]) if found else None

    if host in {"soundcloud.com", "www.soundcloud.com", "m.soundcloud.com"}:
        if count < 2 or not SC_SLUG.fullmatch(parts[0]) or parts[0].lower() in SC_SITE_PATHS:
            return None
        is_set = parts[1] == "sets"
        base = 3 if is_set else 2
        if count not in (base, base + 1) or not SC_SLUG.fullmatch(parts[base - 1]):
            return None
        if not is_set and parts[1].lower() in SC_PROFILE_TABS:
            return None
        token = parts[base] if count > base else query.get("secret_token", "")
        if (count > base or token) and not SC_TOKEN.fullmatch(token):
            return None
        # Widget przyjmuje prywatny token tylko jako osobny parametr secret_token.
        target = "https://soundcloud.com/" + "/".join(parts[:base])
        return {"kind": "soundcloud", "size": "tall" if is_set else "compact", "src": soundcloud_src(target, token)}

    if host in {"vimeo.com", "www.vimeo.com", "player.vimeo.com"}:
        ident, secret = "", query.get("h", "")
        if host == "player.vimeo.com":
            if count == 2 and parts[0] == "video":
                ident = parts[1]
        elif count in (1, 2) and VIMEO_ID.fullmatch(parts[0]):
            ident = parts[0]
            if count == 2:
                secret = parts[1]
                if not secret:
                    return None
        elif count == 3 and parts[0] == "channels":
            ident = parts[2]
        elif count == 4 and (
            (parts[0] == "groups" and parts[2] == "videos")
            or (parts[0] in {"showcase", "album"} and parts[2] == "video")
        ):
            ident = parts[3]
        if not VIMEO_ID.fullmatch(ident) or (secret and not VIMEO_HASH.fullmatch(secret)):
            return None
        src = "https://player.vimeo.com/video/" + ident + (f"?h={secret}" if secret else "")
        return {"kind": "vimeo", "size": "video", "src": src}

    return None


def embed_html(embed: dict, url: str, title: str) -> str:
    kind, size = embed["kind"], embed["size"]
    name, allow = EMBED_PLATFORMS[kind]
    short = f' data-soundcloud-short="{embed["short"]}"' if embed.get("short") else ""
    frame_title = f"Odtwarzacz {name}: {title}" if title else f"Odtwarzacz {name}"
    sizing = " allowfullscreen" if size == "video" else f' height="{EMBED_HEIGHTS[(kind, size)]}"'
    return (
        f'<figure class="project-embed project-embed-{kind} project-embed-{size}"{short}>'
        f'<iframe src="{esc(embed["src"])}" title="{esc(frame_title)}" loading="lazy" allow="{allow}" '
        f'referrerpolicy="strict-origin-when-cross-origin"{sizing}></iframe>'
        f'<figcaption><a class="project-embed-link" href="{esc(url)}" target="_blank" rel="noopener noreferrer">'
        f"Otwórz na {name}</a></figcaption></figure>"
    )


def links_row(links: list[str], title: str) -> str:
    def plain_links(urls):
        anchors = "".join(
            f'<a href="{esc(url)}" target="_blank" rel="noopener noreferrer">{esc(url)}</a>'
            for url in urls
        )
        return f'<div class="project-links">{anchors}</div>'

    embeds = [parse_embed(url) for url in links]
    if not any(embeds):
        return f"<div><dt>Sprawdź:</dt><dd>{plain_links(links)}</dd></div>"
    blocks, pending = [], []
    for url, embed in zip(links, embeds):
        if not embed:
            pending.append(url)
            continue
        if pending:
            blocks.append(plain_links(pending))
            pending = []
        blocks.append(embed_html(embed, url, title))
    if pending:
        blocks.append(plain_links(pending))
    return '<div><dt>Sprawdź:</dt><dd class="project-embeds">' + "".join(blocks) + "</dd></div>"


def facts_html(project: dict) -> str:
    rows = []
    roles = project.get("role") if isinstance(project.get("role"), list) else []
    role_items = []
    for item in roles:
        if not isinstance(item, dict):
            continue
        role = str(item.get("rola") or "").strip()
        others = str(item.get("inni") or "").strip()
        if not role and not others:
            continue
        bits = []
        if role:
            bits.append(f'<span class="role-name">{esc(role)}</span>')
        if others:
            bits.append(f'<span class="role-shared">wspólnie z {esc(others)}</span>')
        role_items.append("<li>" + "".join(bits) + "</li>")
    if role_items:
        rows.append(
            "<div><dt>Mój udział w projekcie:</dt><dd><ul>"
            + "".join(role_items)
            + "</ul></dd></div>"
        )
    creators = project.get("tworcy") if isinstance(project.get("tworcy"), list) else []
    creator_items = []
    for item in creators:
        if not isinstance(item, dict):
            continue
        role = str(item.get("rola") or "").strip()
        person = str(item.get("osoba") or "").strip()
        if not role and not person:
            continue
        bits = []
        if role:
            bits.append(f'<span class="role-name">{esc(role)}{": " if person else ""}</span>')
        if person:
            bits.append(f'<span class="creator-name">{esc(person)}</span>')
        creator_items.append("<li>" + "".join(bits) + "</li>")
    if creator_items:
        rows.append("<div><dt>Twórcy:</dt><dd><ul>" + "".join(creator_items) + "</ul></dd></div>")
    if str(project.get("data") or "").strip():
        rows.append(f'<div><dt>Data wykonania projektu:</dt><dd>{esc(project.get("data"))}</dd></div>')
    if str(project.get("miejsce") or "").strip():
        rows.append(f'<div><dt>Miejsce projektu:</dt><dd>{esc(project.get("miejsce"))}</dd></div>')
    links = project_links(project)
    players = ""
    if links:
        row = links_row(links, str(project.get("tytul") or "").strip())
        # Odtwarzacze trafiają do osobnego bloku pod opisem, tak jak w js/site.js.
        if '<dd class="project-embeds">' in row:
            players = '<dl class="project-facts project-players">' + row + "</dl>"
        else:
            rows.append(row)
    facts = '<dl class="project-facts">' + "".join(rows) + "</dl>" if rows else ""
    return facts + players


def project_page(project: dict, name: str) -> str:
    title = str(project.get("tytul") or "Projekt")
    description = plain(project.get("opis")) or f"{title} — projekt z portfolio Kacpra Kiecany."
    images = project_images(project)
    gallery = []
    if images:
        first = images[0]
        gallery.append('<div class="detail-gallery"><div class="gallery-stage">')
        if re.search(r"\.(mp4|webm|mov)$", first, re.I):
            gallery.append(f'<video src="{esc(first)}" controls playsinline></video>')
        else:
            gallery.append(f'<img src="{esc(first)}" alt="{esc(photo_caption(project, first)[0] or title)}" />')
        gallery.append("</div>")
        first_caption = caption_inner(project, first)
        if first_caption:
            gallery.append(f'<p class="gallery-caption">{first_caption}</p>')
        if len(images) > 1:
            gallery.append('<div class="gallery-thumbs">')
            for index, src in enumerate(images):
                thumb = "gallery-thumb is-active" if index == 0 else "gallery-thumb"
                if re.search(r"\.(mp4|webm|mov)$", src, re.I):
                    gallery.append(f'<div class="{thumb}"><video src="{esc(src)}" muted playsinline></video></div>')
                else:
                    alt = esc(photo_caption(project, src)[0])
                    gallery.append(f'<div class="{thumb}"><img src="{esc(src)}" alt="{alt}" loading="lazy" /></div>')
            gallery.append("</div>")
            rest = [inner for inner in (caption_inner(project, src) for src in images[1:]) if inner]
            if rest:
                gallery.append('<ul class="gallery-caption-list">' + "".join(f"<li>{inner}</li>" for inner in rest) + "</ul>")
        gallery.append("</div>")
    else:
        gallery.append(
            '<div class="detail-gallery is-empty"><div class="gallery-stage">'
            + '<img src="img/brak-zdjecia.svg?v=analog" alt="" />'
            "</div></div>"
        )
    opis = str(project.get("opis") or "").strip()
    copy = f'<div class="project-copy rich-text">{opis}</div>' if opis else ""
    tabs = project_tab_ids(project)
    tab = tabs[0] if tabs else ""
    back = "portfolio.html?zakladka=" + esc(tab) if tab else "portfolio.html"
    return f"""<!DOCTYPE html>
<html lang="pl">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>{esc(title)} — {esc(name)}</title>
    <meta name="description" content="{esc(description[:240])}" />
    <link rel="canonical" href="{SITE}/prace/{esc(project.get("id") or "")}.html" />
    <base href="../" />
    <link rel="icon" href="favicon.ico" sizes="any" />
    <link rel="icon" href="favicon-48.png" type="image/png" sizes="48x48" />
    <link rel="icon" href="favicon-192.png" type="image/png" sizes="192x192" />
    <link rel="icon" href="favicon.svg" type="image/svg+xml" />
    <link rel="apple-touch-icon" href="apple-touch-icon.png" />
    <link rel="stylesheet" href="css/fonts.css" />
    <link rel="stylesheet" href="css/site.css" />
  </head>
  <body data-title-pl="{esc(title)} — {esc(name)}" data-title-en="{esc(title)} — {esc(name)}">
    <header class="top">
      <a class="brand" href="index.html" data-name>{esc(name)}</a>
      <div class="top-end">
        <nav data-i18n-aria="nav.label" aria-label="Strona">
          <a href="portfolio.html" aria-current="page" data-i18n="nav.portfolio">Portfolio</a>
          <a href="sprzet.html" data-i18n="nav.gear">Oprogramowanie i sprzęt</a>
          <a href="kontakt.html" data-i18n="nav.contact">Kontakt</a>
        </nav>
        <div class="lang" role="group" data-i18n-aria="lang.label" aria-label="Język">
          <button type="button" data-set-lang="pl" aria-pressed="true">PL</button>
          <button type="button" data-set-lang="en" aria-pressed="false">EN</button>
        </div>
      </div>
    </header>
    <main class="page" data-projekt data-project-id="{esc(project.get("id") or "")}">
      <a class="back-link" href="{back}">Wróć do portfolio</a>
      <h1>{esc(title)}</h1>
      {"".join(gallery)}
      {copy}
      {facts_html(project)}
    </main>
    <footer class="foot">
      <span data-name>{esc(name)}</span>
      <a data-mail href="mailto:kiekacper@gmail.com">kiekacper@gmail.com</a>
    </footer>
    <script src="js/format.js"></script>
    <script src="js/i18n.js"></script>
    <script src="js/site.js"></script>
    <script src="js/motion.js"></script>
  </body>
</html>
"""


def unavailable_page(name: str) -> str:
    """Zastępuje stronę prywatnego projektu. Nie zawiera żadnych jego danych."""
    return f"""<!DOCTYPE html>
<html lang="pl">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Projekt niedostępny — {esc(name)}</title>
    <meta name="robots" content="noindex" />
    <base href="../" />
{ICON_LINKS}
    <link rel="stylesheet" href="css/fonts.css" />
    <link rel="stylesheet" href="css/site.css" />
  </head>
  <body data-title-pl="Projekt niedostępny — {esc(name)}" data-title-en="Project unavailable — {esc(name)}">
    <header class="top">
      <a class="brand" href="index.html" data-name>{esc(name)}</a>
      <div class="top-end">
        <nav data-i18n-aria="nav.label" aria-label="Strona">
          <a href="portfolio.html" aria-current="page" data-i18n="nav.portfolio">Portfolio</a>
          <a href="sprzet.html" data-i18n="nav.gear">Oprogramowanie i sprzęt</a>
          <a href="kontakt.html" data-i18n="nav.contact">Kontakt</a>
        </nav>
        <div class="lang" role="group" data-i18n-aria="lang.label" aria-label="Język">
          <button type="button" data-set-lang="pl" aria-pressed="true">PL</button>
          <button type="button" data-set-lang="en" aria-pressed="false">EN</button>
        </div>
      </div>
    </header>
    <main class="page" data-projekt data-niedostepny>
      <a class="back-link" href="portfolio.html">Wróć do portfolio</a>
      <p class="empty">Nie znaleziono projektu.</p>
    </main>
    <footer class="foot">
      <span data-name>{esc(name)}</span>
      <a data-mail href="mailto:kiekacper@gmail.com">kiekacper@gmail.com</a>
    </footer>
    <script src="js/format.js"></script>
    <script src="js/i18n.js"></script>
    <script src="js/site.js"></script>
    <script src="js/motion.js"></script>
  </body>
</html>
"""


def ensure_markers() -> None:
    replacements = {
        ROOT / "index.html": [
            ('<div class="projects" data-wyroznione></div>', '<div class="projects" data-wyroznione>\n<!-- tresc:wyroznione -->\n<!-- /tresc:wyroznione -->\n</div>'),
            ('<div class="gear gear-preview" data-sprzet-skrot></div>', '<div class="gear gear-preview" data-sprzet-skrot>\n<!-- tresc:sprzet-skrot -->\n<!-- /tresc:sprzet-skrot -->\n</div>'),
            ('<div class="contact-stack" data-kontakt-skrot></div>', '<div class="contact-stack" data-kontakt-skrot>\n<!-- tresc:kontakt-skrot -->\n<!-- /tresc:kontakt-skrot -->\n</div>'),
        ],
        ROOT / "portfolio.html": [
            ('<div class="projects" data-projekty></div>', '<div class="projects" data-projekty>\n<!-- tresc:projekty -->\n<!-- /tresc:projekty -->\n</div>'),
        ],
        ROOT / "sprzet.html": [
            ('<div class="gear" data-sprzet></div>', '<div class="gear" data-sprzet>\n<!-- tresc:sprzet -->\n<!-- /tresc:sprzet -->\n</div>'),
        ],
        ROOT / "kontakt.html": [
            ('<div class="contact-stack" data-contact></div>', '<div class="contact-stack" data-contact>\n<!-- tresc:kontakt -->\n<!-- /tresc:kontakt -->\n</div>'),
        ],
    }
    for path, pairs in replacements.items():
        text = path.read_text(encoding="utf-8")
        changed = False
        for old, new in pairs:
            if old in text:
                text = text.replace(old, new, 1)
                changed = True
        if changed:
            write_text(path, text)


def ensure_icons(page: str) -> str:
    if 'href="favicon.ico"' in page:
        return page
    return page.replace(
        '    <link rel="icon" href="favicon.svg" type="image/svg+xml" />',
        ICON_LINKS,
        1,
    )


def update_page(path: Path, data: dict) -> None:
    page = ensure_icons(path.read_text(encoding="utf-8"))
    profil = data.get("profil") if isinstance(data.get("profil"), dict) else {}
    podpisy = data.get("podpisy") if isinstance(data.get("podpisy"), dict) else {}
    projekty = data.get("projekty") if isinstance(data.get("projekty"), list) else []
    name = str(profil.get("imie") or "Kacper Kiecana")
    if path.name == "index.html":
        role = str(profil.get("rola") or "").strip()
        city = str(profil.get("miasto") or "").strip()
        if role and city:
            page = re.sub(
                r'(<p class="eyebrow" data-eyebrow>)(.*?)(</p>)',
                rf"\1{esc(role)} · {esc(city)}\3",
                page,
                count=1,
                flags=re.S,
            )
        if profil.get("lead"):
            page = replace_inner(page, "data-lead", str(profil.get("lead")))
        about = profil.get("oMnie")
        if isinstance(about, list) and about:
            page = replace_inner(page, "data-about", "".join(str(item) for item in about))
        featured = [item for item in projekty if isinstance(item, dict) and item.get("przypiety")][:3]
        page = replace_mark(page, "wyroznione", "\n".join(preview_card(item) for item in featured))
        page = replace_mark(page, "sprzet-skrot", gear_html(data, preview=True))
        page = replace_mark(page, "kontakt-skrot", contact_html(data))
        description = plain(profil.get("lead")) or f"{name} — reżyseria dźwięku."
        page = re.sub(
            r'<meta name="description" content="[^"]*" />',
            f'<meta name="description" content="{esc(description[:240])}" />',
            page,
            count=1,
        )
    elif path.name == "portfolio.html":
        lead = str(podpisy.get("portfolio") or "").strip()
        if lead:
            page = replace_inner(page, 'data-page-lead="portfolio"', esc(lead))
        cards = "\n".join(preview_card(item) for item in projekty if isinstance(item, dict))
        page = replace_mark(page, "projekty", cards)
    elif path.name == "sprzet.html":
        lead = str(podpisy.get("sprzet") or "").strip()
        if lead:
            page = replace_inner(page, 'data-page-lead="sprzet"', esc(lead))
        page = replace_mark(page, "sprzet", gear_html(data))
    elif path.name == "kontakt.html":
        lead = str(podpisy.get("kontakt") or "").strip()
        if lead:
            page = replace_inner(page, 'data-page-lead="kontakt"', esc(lead))
        page = replace_mark(page, "kontakt", contact_html(data))
    email = ""
    kontakt = data.get("kontakt") if isinstance(data.get("kontakt"), dict) else {}
    for item in kontakt.get("pozycje") or []:
        if isinstance(item, dict) and item.get("typ") == "email" and item.get("wartosc"):
            email = str(item.get("wartosc")).strip()
            break
    if email:
        page = re.sub(
            r'<a data-mail href="mailto:[^"]*">[^<]*</a>',
            f'<a data-mail href="mailto:{esc(email)}">{esc(email)}</a>',
            page,
            count=1,
        )
    write_text(path, page)


def write_sitemap(projekty: list) -> None:
    urls = [
        f"{SITE}/",
        f"{SITE}/portfolio.html",
        f"{SITE}/sprzet.html",
        f"{SITE}/kontakt.html",
    ]
    for project in projekty:
        if isinstance(project, dict) and project.get("id"):
            urls.append(f"{SITE}/prace/{project['id']}.html")
    body = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    for url in urls:
        body.append(f"  <url><loc>{esc(url)}</loc></url>")
    body.append("</urlset>\n")
    write_text(ROOT / "sitemap.xml", "\n".join(body))
    write_text(
        ROOT / "robots.txt",
        "User-agent: *\nAllow: /\nSitemap: https://kacperkiecana.github.io/sitemap.xml\n",
    )


def generate(data: dict | None = None) -> None:
    full = data if isinstance(data, dict) else read_data()
    payload = public_data(full)
    SC_STATE["offline"] = False
    ensure_markers()
    for name in ("index.html", "portfolio.html", "sprzet.html", "kontakt.html"):
        update_page(ROOT / name, payload)
    PAGES.mkdir(exist_ok=True)
    projekty = payload.get("projekty") if isinstance(payload.get("projekty"), list) else []
    profil = payload.get("profil") if isinstance(payload.get("profil"), dict) else {}
    person = str(profil.get("imie") or "Kacper Kiecana")
    keep = set()
    for project in full.get("projekty") if isinstance(full.get("projekty"), list) else []:
        if is_private(project) and project.get("id"):
            filename = str(project["id"]) + ".html"
            keep.add(filename)
            write_text(PAGES / filename, unavailable_page(person))
    for project in projekty:
        if not isinstance(project, dict) or not project.get("id"):
            continue
        filename = str(project["id"]) + ".html"
        keep.add(filename)
        write_text(PAGES / filename, project_page(project, person))
    for path in PAGES.glob("projekt-*.html"):
        if path.name not in keep:
            path.unlink()
    write_sitemap(projekty)


if __name__ == "__main__":
    generate()
