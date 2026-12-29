#!/usr/bin/env python3
"""Zapisuje treść z panelu do HTML-a, żeby była widoczna bez JavaScriptu."""

from __future__ import annotations

import html
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "dane" / "tresc.json"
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


def read_data() -> dict:
    with DATA.open(encoding="utf-8") as handle:
        return json.load(handle)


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


def project_links(project: dict) -> list[str]:
    source = project.get("linki") if isinstance(project.get("linki"), list) else []
    if not source and project.get("link"):
        source = [project.get("link")]
    return [str(item).strip() for item in source if str(item or "").strip()]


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


def caption_inner(project: dict, src: str) -> str:
    text, author = photo_caption(project, src)
    kind = photo_kind(project, src)
    parts = []
    if text:
        parts.append(f'<span class="caption-text">{esc(text)}</span>')
    meta = []
    if kind:
        meta.append(f'<span class="caption-kind">{esc(kind)}</span>')
    if author:
        meta.append(f'<span class="caption-author"><span class="caption-label">Autor:</span> {esc(author)}</span>')
    if meta:
        parts.append(f'<span class="caption-meta">{" · ".join(meta)}</span>')
    return " ".join(parts)


def project_href(project: dict) -> str:
    return "prace/" + esc(project.get("id") or "") + ".html"


def preview_card(project: dict) -> str:
    title = esc(project.get("tytul") or "Projekt")
    images = project_images(project)
    if images:
        # Wybrane zdjęcie główne; bez wyboru (albo gdy go już nie ma) pierwsze z listy.
        chosen = str(project.get("zdjecieGlowne") or "").strip()
        cover = chosen if chosen in images else images[0]
        alt = esc(photo_caption(project, cover)[0]) or title
        if re.search(r"\.(mp4|webm|mov)$", cover, re.I):
            media = f'<video src="{esc(cover)}" muted playsinline preload="metadata" aria-label="{alt}"></video>'
        else:
            media = f'<img src="{esc(cover)}" alt="{alt}" />'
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


def gear_count_label(count: int) -> str:
    if count == 1:
        return "1 pozycja"
    if 2 <= count % 10 <= 4 and not 12 <= count % 100 <= 14:
        return f"{count} pozycje"
    return f"{count} pozycji"


def gear_more_label(count: int) -> str:
    if count == 1:
        return "i 1 kolejna"
    if 2 <= count % 10 <= 4 and not 12 <= count % 100 <= 14:
        return f"i {count} kolejne"
    return f"i {count} kolejnych"


def gear_short_name(item: str) -> str:
    # Skrót na stronie głównej pomija końcową liczbę sztuk, np. " x2,".
    text = re.sub(r"[\s,;]+$", "", item)
    return re.sub(r"\s+[x×]\s*\d+$", "", text, flags=re.I).strip() or text or item


def gear_list(items: list[str]) -> str:
    return "<ul>" + "".join(f"<li>{esc(gear_short_name(item))}</li>" for item in items) + "</ul>"


def gear_preview_html(data: dict) -> str:
    groups = data.get("sprzet") if isinstance(data.get("sprzet"), list) else []
    groups = [group for group in groups if isinstance(group, dict)]
    # Grupa "Inne" zawsze na końcu skrótu; kolejność w danych zostaje bez zmian.
    groups.sort(key=lambda group: str(group.get("grupa") or "").strip().lower() == "inne")
    blocks = []
    for group in groups:
        items = [str(item).strip() for item in (group.get("pozycje") or []) if str(item or "").strip()]
        parts = [
            f'<div class="gear-head"><h3>{esc(group.get("grupa") or "")}</h3>'
            f'<p class="gear-count">{gear_count_label(len(items))}</p></div>'
        ]
        if items:
            parts.append(gear_list(items[:2]))
        cls = "gear-card"
        if len(items) > 2:
            cls += " has-extra"
            more = ""
            if len(items) > 5:
                more = f'<a class="gear-more" href="sprzet.html">{gear_more_label(len(items) - 5)}</a>'
            parts.append(
                f'<div class="gear-extra"><div class="gear-extra-inner"><div class="gear-extra-body">'
                f"{gear_list(items[2:5])}{more}</div></div></div>"
            )
        blocks.append(f'<section class="{cls}">{"".join(parts)}</section>')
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
    if links:
        anchors = "".join(
            f'<a href="{esc(url)}" target="_blank" rel="noopener noreferrer">{esc(url)}</a>'
            for url in links
        )
        rows.append(f'<div><dt>Sprawdź:</dt><dd><div class="project-links">{anchors}</div></dd></div>')
    if not rows:
        return ""
    return '<dl class="project-facts">' + "".join(rows) + "</dl>"


def project_page(project: dict, name: str) -> str:
    title = str(project.get("tytul") or "Projekt")
    description = plain(project.get("opis")) or f"{title} — projekt z portfolio Kacpra Kiecany."
    images = project_images(project)
    gallery = []
    if images:
        gallery.append('<div class="detail-gallery"><div class="gallery-stage">')
        first = images[0]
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
            for src in images:
                if re.search(r"\.(mp4|webm|mov)$", src, re.I):
                    gallery.append(f'<div class="gallery-thumb"><video src="{esc(src)}" muted playsinline></video></div>')
                else:
                    alt = esc(photo_caption(project, src)[0])
                    gallery.append(f'<div class="gallery-thumb"><img src="{esc(src)}" alt="{alt}" /></div>')
            gallery.append("</div>")
            rest = [inner for inner in (caption_inner(project, src) for src in images[1:]) if inner]
            if rest:
                gallery.append('<ul class="gallery-caption-list">' + "".join(f"<li>{inner}</li>" for inner in rest) + "</ul>")
        gallery.append("</div>")
    else:
        gallery.append(
            '<div class="detail-gallery"><div class="gallery-stage">'
            '<img src="img/brak-zdjecia.svg?v=analog" alt="" />'
            "</div></div>"
        )
    opis = str(project.get("opis") or "").strip()
    copy = f'<div class="project-copy rich-text">{opis}</div>' if opis else ""
    tab = str(project.get("zakladka") or "")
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
    payload = data if isinstance(data, dict) else read_data()
    ensure_markers()
    for name in ("index.html", "portfolio.html", "sprzet.html", "kontakt.html"):
        update_page(ROOT / name, payload)
    PAGES.mkdir(exist_ok=True)
    projekty = payload.get("projekty") if isinstance(payload.get("projekty"), list) else []
    profil = payload.get("profil") if isinstance(payload.get("profil"), dict) else {}
    person = str(profil.get("imie") or "Kacper Kiecana")
    keep = set()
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
