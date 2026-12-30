#!/usr/bin/env python3
"""Serwer strony i panelu. Panel wymaga logowania."""

from __future__ import annotations

import hashlib
import hmac
import json
import os
import re
import secrets
import struct
import subprocess
import tempfile
import threading
import time
from html.parser import HTMLParser
from http.cookies import SimpleCookie
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlparse

from generuj_html import PRIVATE_DATA, generate, is_private, merge_private, public_data, read_private

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "dane" / "tresc.json"
SECRET = ROOT / "dane" / "panel-sekret.json"
PROJECTS = ROOT / "projekty"
START_PHOTOS = ROOT / "zdjecia"
HOST = os.environ.get("PANEL_HOST", "127.0.0.1")
PORT = int(os.environ.get("PANEL_PORT", "8765"))
MAX_UPLOAD = 80 * 1024 * 1024
HEIC_EXT = {".heic", ".heif"}
ALLOWED_EXT = {".jpg", ".jpeg", ".png", ".webp", ".gif"} | HEIC_EXT
ALLOWED_VIDEO_EXT = {".mp4", ".webm", ".mov"}
HEVC_BRANDS = {b"heic", b"heix", b"hevc", b"hevx", b"heim", b"heis", b"hevm", b"hevs"}
HEIF_BRANDS = {b"mif1", b"msf1"}
AVIF_BRANDS = {b"avif", b"avis"}
SIPS = "/usr/bin/sips"
SIPS_TIMEOUT = 120
JPEG_QUALITY = "90"
HEIC_ERROR = "Nie udało się przekonwertować zdjęcia HEIC na JPG. Sprawdź, czy plik nie jest uszkodzony."
# Obrót i odbicie (w tej kolejności), które ustawiają zdjęcie zgodnie z orientacją EXIF.
ORIENTATION_FIX = {
    2: (None, "horizontal"),
    3: ("180", None),
    4: (None, "vertical"),
    5: ("90", "horizontal"),
    6: ("90", None),
    7: ("90", "vertical"),
    8: ("270", None),
}
ID_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
ALLOWED_TAGS = {"p", "br", "strong", "b", "em", "i", "u", "h2", "h3", "ul", "ol", "li"}
# Jedyny dozwolony styl. Ten sam zapis i ta sama lista w js/format.js.
JUSTIFY_TAGS = {"p", "h2", "h3", "li"}
JUSTIFY_ATTR = ' style="text-align: justify;"'
JUSTIFY_ATTR_RE = r'(?: style="text-align: justify;")?'
PBKDF2_ITERATIONS = 600_000
SESSION_TTL = 12 * 60 * 60
COOKIE_NAME = "panel_sesja"
MIN_PASSWORD = 10
MAX_FAILS = 5
LOCK_SECONDS = 15 * 60
LOOPBACK = {"127.0.0.1", "::1", "localhost"}
BLOCKED_SUFFIXES = {".py", ".pyc", ".pyo", ".log", ".command", ".env"}
BLOCKED_NAMES = {".gitignore", ".ds_store"}

STATE_LOCK = threading.Lock()
SESSIONS: dict[str, dict] = {}
FAILS: dict[str, list[float]] = {}
LOCKED_UNTIL: dict[str, float] = {}


def is_justified(attrs) -> bool:
    style = next((value or "" for name, value in attrs if name == "style"), "")
    result = False
    for part in style.split(";"):
        name, colon, value = part.partition(":")
        if colon and name.strip().lower() == "text-align":
            result = bool(re.fullmatch(r"justify(?:\s*!\s*important)?", value.strip().lower()))
    return result


class HtmlSanitizer(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self.lists: list[bool] = []

    def handle_starttag(self, tag: str, attrs) -> None:
        if tag == "div":
            tag = "p"
        if tag == "h1":
            tag = "h2"
        if tag in ALLOWED_TAGS:
            inherited = bool(self.lists) and self.lists[-1]
            if tag in {"ul", "ol"}:
                self.lists.append(inherited or is_justified(attrs))
            justified = tag in JUSTIFY_TAGS and (inherited or is_justified(attrs))
            self.parts.append(f"<{tag}{JUSTIFY_ATTR if justified else ''}>")

    def handle_endtag(self, tag: str) -> None:
        if tag in {"ul", "ol"} and self.lists:
            self.lists.pop()
        if tag == "div":
            tag = "p"
        if tag == "h1":
            tag = "h2"
        if tag in ALLOWED_TAGS and tag != "br":
            self.parts.append(f"</{tag}>")

    def handle_data(self, data: str) -> None:
        self.parts.append(
            data.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
        )

    def handle_startendtag(self, tag: str, attrs) -> None:
        if tag == "br":
            self.parts.append("<br>")


def clean_text(value) -> str:
    return str(value or "").strip()


def clean_project_tabs(project: dict, tab_ids: set) -> None:
    """Zostawia zakladka jako główną zakładkę i zakladki jako pełną listę."""
    raw = project.get("zakladki")
    tabs: list[str] = []
    if raw is None:
        pass
    elif not isinstance(raw, list):
        raise ValueError("Zakładki projektu muszą być listą.")
    else:
        for item in raw:
            tab_id = clean_text(item)
            if not tab_id:
                continue
            if tab_id not in tab_ids:
                raise ValueError("Projekt wskazuje nieistniejącą zakładkę.")
            if tab_id not in tabs:
                tabs.append(tab_id)
    primary = clean_text(project.get("zakladka"))
    if primary:
        if primary not in tab_ids:
            raise ValueError("Projekt wskazuje nieistniejącą zakładkę.")
        if primary not in tabs:
            tabs.insert(0, primary)
        elif tabs[0] != primary:
            tabs = [primary, *[tab_id for tab_id in tabs if tab_id != primary]]
    if not tabs:
        project["zakladka"] = ""
        project.pop("zakladki", None)
        return
    project["zakladka"] = primary if primary in tabs else tabs[0]
    if project["zakladka"] != tabs[0]:
        tabs = [project["zakladka"], *[tab_id for tab_id in tabs if tab_id != project["zakladka"]]]
    if len(tabs) > 1 or isinstance(raw, list):
        project["zakladki"] = tabs
    else:
        project.pop("zakladki", None)


def clean_role_rows(value) -> list:
    if not isinstance(value, list):
        return []
    rows = []
    for item in value:
        if not isinstance(item, dict):
            continue
        role = clean_text(item.get("rola"))
        others = clean_text(item.get("inni"))
        if role or others:
            rows.append({"rola": role, "inni": others})
    return rows


def clean_creator_rows(value) -> list:
    if not isinstance(value, list):
        return []
    rows = []
    for item in value:
        if not isinstance(item, dict):
            continue
        role = clean_text(item.get("rola"))
        person = clean_text(item.get("osoba"))
        if role or person:
            rows.append({"rola": role, "osoba": person})
    return rows


def clean_links(value, fallback="") -> list:
    rows = []
    source = value if isinstance(value, list) else []
    for item in source:
        link = clean_text(item)
        if link and link not in rows:
            rows.append(link)
    fallback_link = clean_text(fallback)
    if not rows and fallback_link:
        rows.append(fallback_link)
    return rows


def clean_hidden_links(value, links: list) -> list:
    rows = []
    source = value if isinstance(value, list) else []
    allowed = set(links)
    for item in source:
        link = clean_text(item)
        if link and link in allowed and link not in rows:
            rows.append(link)
    return rows


def format_udzial(rows: list) -> str:
    parts = []
    for item in rows:
        role = item.get("rola") or ""
        others = item.get("inni") or ""
        if role and others:
            parts.append(f"{role} ({others})")
        elif role:
            parts.append(role)
        elif others:
            parts.append(f"({others})")
    return ", ".join(parts)


def sanitize_html(value: str) -> str:
    text = str(value or "").strip()
    if not text:
        return ""
    if "<" not in text:
        return text
    parser = HtmlSanitizer()
    parser.feed(text)
    parser.close()
    cleaned = "".join(parser.parts).strip()
    cleaned = re.sub(rf"<p{JUSTIFY_ATTR_RE}>(\s*<(?:ul|ol|h2|h3){JUSTIFY_ATTR_RE}>)", r"\1", cleaned)
    cleaned = re.sub(r"(</(?:ul|ol|h2|h3)>\s*)</p>", r"\1", cleaned)
    cleaned = re.sub(rf"<p{JUSTIFY_ATTR_RE}>\s*</p>", "", cleaned)
    return cleaned.strip()


def read_data() -> dict:
    with DATA.open(encoding="utf-8") as handle:
        return merge_private(json.load(handle))


def write_json(path: Path, payload: dict) -> None:
    tmp = path.with_suffix(".json.tmp")
    with tmp.open("w", encoding="utf-8") as handle:
        json.dump(payload, handle, ensure_ascii=False, indent=2)
        handle.write("\n")
    tmp.replace(path)


def write_data(payload: dict) -> None:
    previous = read_private()
    public = public_data(payload)
    private = [
        {"pozycja": index, "projekt": project}
        for index, project in enumerate(payload["projekty"])
        if is_private(project)
    ]
    # Projekt, który wraca na stronę, zostaje w prywatnym pliku do czasu zapisu publicznego.
    published = {project["id"] for project in public["projekty"]}
    moving = [row for row in previous if row["projekt"].get("id") in published]
    if private or moving:
        write_json(PRIVATE_DATA, {"projekty": private + moving})
    write_json(DATA, public)
    if moving or (PRIVATE_DATA.exists() and not private):
        write_json(PRIVATE_DATA, {"projekty": private})


def password_is_set() -> bool:
    return SECRET.is_file()


def read_secret() -> dict:
    with SECRET.open(encoding="utf-8") as handle:
        payload = json.load(handle)
    if not isinstance(payload, dict):
        raise ValueError("Nie udało się odczytać hasła panelu.")
    return payload


def write_secret(payload: dict) -> None:
    SECRET.parent.mkdir(exist_ok=True)
    tmp = SECRET.with_suffix(".json.tmp")
    with tmp.open("w", encoding="utf-8") as handle:
        json.dump(payload, handle, ensure_ascii=False, indent=2)
        handle.write("\n")
    tmp.replace(SECRET)
    os.chmod(SECRET, 0o600)


def hash_password(password: str, salt: bytes | None = None, iterations: int = PBKDF2_ITERATIONS) -> dict:
    salt = salt or secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)
    return {
        "alg": "pbkdf2-sha256",
        "iteracje": iterations,
        "sol": salt.hex(),
        "skrot": digest.hex(),
    }


def verify_password(password: str, stored: dict) -> bool:
    try:
        salt = bytes.fromhex(str(stored.get("sol", "")))
        expected = bytes.fromhex(str(stored.get("skrot", "")))
        iterations = int(stored.get("iteracje") or PBKDF2_ITERATIONS)
    except (TypeError, ValueError):
        return False
    actual = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)
    return hmac.compare_digest(actual, expected)


def validate_new_password(password: str, repeat: str) -> str:
    password = str(password or "")
    repeat = str(repeat or "")
    if len(password) < MIN_PASSWORD:
        raise ValueError(f"Hasło musi mieć co najmniej {MIN_PASSWORD} znaków.")
    if password != repeat:
        raise ValueError("Hasła nie są takie same.")
    return password


def client_ip(handler: SimpleHTTPRequestHandler) -> str:
    return handler.client_address[0]


def is_loopback(handler: SimpleHTTPRequestHandler) -> bool:
    return client_ip(handler) in LOOPBACK


def purge_sessions(now: float | None = None) -> None:
    now = time.time() if now is None else now
    expired = [token for token, session in SESSIONS.items() if session["expires"] <= now]
    for token in expired:
        SESSIONS.pop(token, None)


def create_session() -> tuple[str, str]:
    token = secrets.token_urlsafe(32)
    csrf = secrets.token_urlsafe(32)
    with STATE_LOCK:
        purge_sessions()
        SESSIONS[token] = {"expires": time.time() + SESSION_TTL, "csrf": csrf}
    return token, csrf


def drop_session(token: str) -> None:
    with STATE_LOCK:
        SESSIONS.pop(token, None)


def session_for(token: str) -> dict | None:
    if not token:
        return None
    with STATE_LOCK:
        purge_sessions()
        session = SESSIONS.get(token)
        if not session:
            return None
        session["expires"] = time.time() + SESSION_TTL
        return dict(session)


def login_blocked(ip: str) -> int:
    now = time.time()
    with STATE_LOCK:
        until = LOCKED_UNTIL.get(ip, 0)
        if until > now:
            return int(until - now)
        if until:
            LOCKED_UNTIL.pop(ip, None)
        FAILS[ip] = [stamp for stamp in FAILS.get(ip, []) if now - stamp < LOCK_SECONDS]
        return 0


def register_failure(ip: str) -> None:
    now = time.time()
    with STATE_LOCK:
        stamps = [stamp for stamp in FAILS.get(ip, []) if now - stamp < LOCK_SECONDS]
        stamps.append(now)
        FAILS[ip] = stamps
        if len(stamps) >= MAX_FAILS:
            LOCKED_UNTIL[ip] = now + LOCK_SECONDS
            FAILS[ip] = []


def clear_failures(ip: str) -> None:
    with STATE_LOCK:
        FAILS.pop(ip, None)
        LOCKED_UNTIL.pop(ip, None)


def safe_id(value: str) -> str:
    if not ID_RE.fullmatch(value or ""):
        raise ValueError("Nieprawidłowy identyfikator projektu.")
    return value


def safe_image_name(name: str, allow_video: bool = False) -> str:
    base = Path(name).name
    stem = re.sub(r"[^a-zA-Z0-9._-]+", "-", Path(base).stem).strip("-._") or "zdjecie"
    ext = Path(base).suffix.lower()
    allowed = ALLOWED_EXT | ALLOWED_VIDEO_EXT if allow_video else ALLOWED_EXT
    if ext not in allowed:
        if allow_video:
            raise ValueError("Dozwolone są pliki JPG, PNG, WEBP, GIF, HEIC, MP4, WEBM i MOV.")
        raise ValueError("Dozwolone są pliki JPG, PNG, WEBP, GIF i HEIC.")
    return stem + ext


def is_heic(body: bytes) -> bool:
    """Rozpoznaje HEIC/HEIF po nagłówku ftyp."""
    if len(body) < 16 or body[4:8] != b"ftyp":
        return False
    size = min(struct.unpack(">I", body[:4])[0], len(body), 4096)
    major = body[8:12]
    brands = {major} | {body[i:i + 4] for i in range(16, size - 3, 4)}
    if major in HEVC_BRANDS:
        return True
    return major in HEIF_BRANDS and not brands & AVIF_BRANDS


def jpeg_segments(data: bytes):
    """Zwraca (znacznik, początek, koniec) segmentów nagłówka JPEG aż do danych obrazu."""
    if data[:2] != b"\xff\xd8":
        return
    pos = 2
    while pos + 4 <= len(data) and data[pos] == 0xFF:
        marker = data[pos + 1]
        if marker == 0xDA:
            yield marker, pos, len(data)
            return
        end = pos + 2 + struct.unpack(">H", data[pos + 2:pos + 4])[0]
        if end < pos + 4 or end > len(data):
            return
        yield marker, pos + 4, end
        pos = end


def find_orientation(data: bytes) -> tuple[int, int, str]:
    """Zwraca orientację EXIF, jej położenie w pliku i kolejność bajtów."""
    for marker, start, end in jpeg_segments(data):
        if marker != 0xE1 or data[start:start + 6] != b"Exif\x00\x00":
            continue
        tiff = start + 6
        order = {b"II": "<", b"MM": ">"}.get(bytes(data[tiff:tiff + 2]))
        if not order or tiff + 8 > end:
            break
        ifd = tiff + struct.unpack(order + "I", data[tiff + 4:tiff + 8])[0]
        if ifd + 2 > end:
            break
        count = struct.unpack(order + "H", data[ifd:ifd + 2])[0]
        for index in range(count):
            entry = ifd + 2 + index * 12
            if entry + 12 > end:
                break
            tag, kind = struct.unpack(order + "HH", data[entry:entry + 4])
            if tag == 0x0112 and kind == 3:
                value = struct.unpack(order + "H", data[entry + 8:entry + 10])[0]
                return value, entry + 8, order
        break
    return 1, 0, ">"


def run_sips(options: list, source: Path, target: Path) -> None:
    result = subprocess.run(
        [SIPS, *options, str(source), "--out", str(target)],
        capture_output=True,
        timeout=SIPS_TIMEOUT,
    )
    if result.returncode != 0 or not target.is_file():
        raise ValueError(HEIC_ERROR)


def sips_to_jpeg(source: Path, target: Path, extra: list) -> bytes:
    run_sips(["-s", "format", "jpeg", "-s", "formatOptions", JPEG_QUALITY, *extra], source, target)
    data = target.read_bytes()
    # Przy uciętym pliku sips potrafi zwrócić sam nagłówek JPEG bez obrazu.
    segments = list(jpeg_segments(data))
    if not segments or segments[-1][0] != 0xDA or data.find(b"\xff\xd9", segments[-1][1]) < 0:
        raise ValueError(HEIC_ERROR)
    return data


def heic_to_jpeg(body: bytes) -> bytes:
    if not os.path.isfile(SIPS):
        raise ValueError("Konwersja zdjęć HEIC działa tylko na macOS. Dodaj zdjęcie w formacie JPG.")
    try:
        with tempfile.TemporaryDirectory(prefix="panel-heic-") as tmp:
            source = Path(tmp) / "wejscie.heic"
            source.write_bytes(body)
            data = sips_to_jpeg(source, Path(tmp) / "wynik.jpg", [])
            orientation = find_orientation(data)[0]
            if orientation in ORIENTATION_FIX:
                rotate, flip = ORIENTATION_FIX[orientation]
                extra = ["-r", rotate] if rotate else ["-f", flip]
                if rotate and flip:
                    # Dwa kroki, bo sips nie trzyma się kolejności opcji w jednym wywołaniu.
                    middle = Path(tmp) / "posredni.tiff"
                    run_sips(["-s", "format", "tiff", "-r", rotate], source, middle)
                    source, extra = middle, ["-f", flip]
                data = bytearray(sips_to_jpeg(source, Path(tmp) / "obrocony.jpg", extra))
                _, offset, order = find_orientation(data)
                if offset:
                    data[offset:offset + 2] = struct.pack(order + "H", 1)
                data = bytes(data)
    except (OSError, subprocess.SubprocessError, struct.error) as error:
        raise ValueError(HEIC_ERROR) from error
    if len(data) > MAX_UPLOAD:
        raise ValueError("Zdjęcie po konwersji na JPG jest większe niż 80 MB.")
    return data


def is_blocked_path(path: str) -> bool:
    lowered = path.lower()
    name = Path(lowered).name
    if lowered.startswith("/.") or "/." in lowered:
        return True
    if name in BLOCKED_NAMES or Path(lowered).suffix in BLOCKED_SUFFIXES:
        return True
    if lowered.startswith("/dane/") and lowered != "/dane/tresc.json":
        return True
    if lowered in {"/dane", "/dane/"}:
        return True
    if "/__pycache__/" in lowered or lowered.endswith("/__pycache__"):
        return True
    return False


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "same-origin")
        self.send_header("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
        super().end_headers()

    def send_head(self):
        # Sprawdzamy też rzeczywistą ścieżkę pliku, żeby zakodowany adres nie omijał blokady.
        target = Path(self.translate_path(self.path)).resolve()
        try:
            relative = "/" + target.relative_to(ROOT).as_posix()
        except ValueError:
            relative = ""
        if relative and relative != "/." and is_blocked_path(relative):
            self.send_error(404)
            return None
        return super().send_head()

    def list_directory(self, path):
        self.send_error(404)
        return None

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path == "/api/sesja":
            self.send_session()
            return
        if parsed.path == "/api/tresc":
            if not self.require_login():
                return
            self.send_json(200, read_data())
            return
        if is_blocked_path(parsed.path):
            self.send_error(404)
            return
        super().do_GET()

    def do_HEAD(self):
        parsed = urlparse(self.path)
        if parsed.path.startswith("/api/") or is_blocked_path(parsed.path):
            self.send_error(404)
            return
        super().do_HEAD()

    def do_PUT(self):
        if urlparse(self.path).path != "/api/tresc":
            self.send_error(404)
            return
        if not self.require_login(need_csrf=True):
            return
        try:
            payload = self.read_json()
            self.validate(payload)
            write_data(payload)
            generate(payload)
        except ValueError as error:
            self.send_json(400, {"blad": str(error)})
            return
        except OSError:
            self.send_json(500, {"blad": "Zapisano treść, ale nie udało się zapisać jej do HTML-a."})
            return
        self.send_json(200, {"ok": True, "justowanie": True})

    def do_POST(self):
        parsed = urlparse(self.path)
        if parsed.path == "/api/logowanie":
            self.login()
            return
        if parsed.path == "/api/wylogowanie":
            self.logout()
            return
        if parsed.path == "/api/haslo":
            self.setup_password()
            return
        if parsed.path == "/api/haslo-zmiana":
            self.change_password()
            return
        if parsed.path == "/api/zdjecie":
            if not self.require_login(need_csrf=True):
                return
            self.upload(parsed)
            return
        if parsed.path == "/api/zdjecie/usun":
            if not self.require_login(need_csrf=True):
                return
            self.delete_image()
            return
        self.send_error(404)

    def cookie_token(self) -> str:
        raw = self.headers.get("Cookie", "")
        if not raw:
            return ""
        cookie = SimpleCookie()
        try:
            cookie.load(raw)
        except Exception:
            return ""
        morsel = cookie.get(COOKIE_NAME)
        return morsel.value if morsel else ""

    def current_session(self) -> dict | None:
        return session_for(self.cookie_token())

    def cookie_header(self, token: str, clear: bool = False) -> str:
        parts = [
            f"{COOKIE_NAME}={'' if clear else token}",
            "Path=/",
            "HttpOnly",
            "SameSite=Strict",
        ]
        if clear:
            parts.append("Max-Age=0")
        else:
            parts.append(f"Max-Age={SESSION_TTL}")
        if os.environ.get("PANEL_HTTPS") == "1":
            parts.append("Secure")
        return "; ".join(parts)

    def send_session(self) -> None:
        session = self.current_session()
        payload = {
            "zalogowany": bool(session),
            "wymagaUstawienia": not password_is_set(),
            "moznaUstawic": (not password_is_set()) and is_loopback(self),
        }
        if session:
            payload["csrf"] = session["csrf"]
            payload["prywatne"] = True
        self.send_json(200, payload)

    def require_login(self, need_csrf: bool = False) -> bool:
        session = self.current_session()
        if not session:
            self.send_json(401, {"blad": "Zaloguj się do panelu."})
            return False
        if need_csrf:
            given = self.headers.get("X-CSRF-Token", "")
            if not given or not hmac.compare_digest(given, session["csrf"]):
                self.send_json(403, {"blad": "Sesja wygasła. Zaloguj się ponownie."})
                return False
        return True

    def login(self) -> None:
        wait = login_blocked(client_ip(self))
        if wait:
            self.send_json(429, {"blad": f"Za dużo prób. Spróbuj ponownie za {wait} s."})
            return
        if not password_is_set():
            self.send_json(400, {"blad": "Najpierw ustaw hasło panelu na tym komputerze."})
            return
        try:
            payload = self.read_json()
            password = str(payload.get("haslo") or "")
            stored = read_secret()
        except ValueError as error:
            self.send_json(400, {"blad": str(error)})
            return
        if not verify_password(password, stored):
            register_failure(client_ip(self))
            time.sleep(0.4)
            self.send_json(401, {"blad": "Nieprawidłowe hasło."})
            return
        clear_failures(client_ip(self))
        token, csrf = create_session()
        self.send_json(200, {"ok": True, "csrf": csrf}, cookie=self.cookie_header(token))

    def logout(self) -> None:
        if not self.require_login(need_csrf=True):
            return
        drop_session(self.cookie_token())
        self.send_json(200, {"ok": True}, cookie=self.cookie_header("", clear=True))

    def setup_password(self) -> None:
        if password_is_set():
            self.send_json(400, {"blad": "Hasło panelu jest już ustawione."})
            return
        if not is_loopback(self):
            self.send_json(403, {"blad": "Hasło można ustawić tylko na tym komputerze."})
            return
        try:
            payload = self.read_json()
            password = validate_new_password(payload.get("haslo"), payload.get("powtorz"))
            write_secret(hash_password(password))
        except ValueError as error:
            self.send_json(400, {"blad": str(error)})
            return
        token, csrf = create_session()
        self.send_json(200, {"ok": True, "csrf": csrf}, cookie=self.cookie_header(token))

    def change_password(self) -> None:
        if not self.require_login(need_csrf=True):
            return
        try:
            payload = self.read_json()
            stored = read_secret()
            if not verify_password(str(payload.get("stare") or ""), stored):
                raise ValueError("Obecne hasło jest nieprawidłowe.")
            password = validate_new_password(payload.get("haslo"), payload.get("powtorz"))
            write_secret(hash_password(password))
        except ValueError as error:
            self.send_json(400, {"blad": str(error)})
            return
        drop_session(self.cookie_token())
        token, csrf = create_session()
        self.send_json(200, {"ok": True, "csrf": csrf}, cookie=self.cookie_header(token))

    def upload(self, parsed):
        try:
            query = parse_qs(parsed.query)
            is_start = query.get("miejsce", [""])[0] == "start"
            filename = safe_image_name(unquote(self.headers.get("X-Filename", "zdjecie.jpg")), allow_video=not is_start)
            length = int(self.headers.get("Content-Length", "0"))
            if length <= 0 or length > MAX_UPLOAD:
                raise ValueError("Plik jest pusty albo większy niż 80 MB.")
            body = self.rfile.read(length)
            if is_start:
                folder = START_PHOTOS
                prefix = "zdjecia"
            else:
                project_id = safe_id(query.get("projekt", [""])[0])
                folder = PROJECTS / project_id
                prefix = f"projekty/{project_id}"
            ext = Path(filename).suffix
            if ext in ALLOWED_EXT and (ext in HEIC_EXT or is_heic(body)):
                if not is_heic(body):
                    raise ValueError("Ten plik nie jest prawidłowym zdjęciem HEIC.")
                body = heic_to_jpeg(body)
                filename = Path(filename).stem + ".jpg"
            folder.mkdir(parents=True, exist_ok=True)
            target = folder / filename
            if target.exists():
                stem, ext = target.stem, target.suffix
                index = 2
                while target.exists():
                    target = folder / f"{stem}-{index}{ext}"
                    index += 1
            target.write_bytes(body)
            relative = f"{prefix}/{target.name}"
        except ValueError as error:
            self.send_json(400, {"blad": str(error)})
            return
        self.send_json(200, {"sciezka": relative})

    def delete_image(self):
        try:
            payload = self.read_json()
            relative = str(payload.get("sciezka", ""))
            path = (ROOT / relative).resolve()
            allowed = (PROJECTS.resolve(), START_PHOTOS.resolve())
            if not any(folder in path.parents for folder in allowed) or not path.is_file():
                raise ValueError("Nie znaleziono zdjęcia.")
            path.unlink()
        except ValueError as error:
            self.send_json(400, {"blad": str(error)})
            return
        self.send_json(200, {"ok": True})

    def read_json(self) -> dict:
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0 or length > 2_000_000:
            raise ValueError("Brak danych do zapisu.")
        try:
            payload = json.loads(self.rfile.read(length).decode("utf-8"))
        except json.JSONDecodeError as error:
            raise ValueError("Nie udało się odczytać danych.") from error
        if not isinstance(payload, dict):
            raise ValueError("Nieprawidłowy format danych.")
        return payload

    def validate(self, payload: dict) -> None:
        for key in ("profil", "kontakt", "sprzet", "projekty", "zakladki"):
            if key not in payload:
                raise ValueError("Brakuje sekcji " + key + ".")
        if (
            not isinstance(payload["projekty"], list)
            or not isinstance(payload["sprzet"], list)
            or not isinstance(payload["zakladki"], list)
        ):
            raise ValueError("Portfolio, zakładki i sprzęt muszą być listami.")
        profil = payload["profil"]
        if not isinstance(profil, dict):
            raise ValueError("Profil musi być obiektem.")
        profil["lead"] = sanitize_html(profil.get("lead", ""))
        about = profil.get("oMnie", [])
        if isinstance(about, list):
            profil["oMnie"] = [sanitize_html(item) for item in about if str(item).strip()]
        photos = profil.get("zdjecia", [])
        if photos is None:
            profil["zdjecia"] = []
        elif not isinstance(photos, list):
            raise ValueError("Zdjęcia strony głównej muszą być listą.")
        else:
            cleaned = []
            for item in photos:
                path = clean_text(item)
                if path.startswith("zdjecia/") and ".." not in path and path not in cleaned:
                    cleaned.append(path)
            profil["zdjecia"] = cleaned
        podpisy = payload.get("podpisy", {})
        if podpisy is None:
            payload["podpisy"] = {"portfolio": "", "sprzet": "", "kontakt": ""}
        elif not isinstance(podpisy, dict):
            raise ValueError("Podpisy podstron muszą być obiektem.")
        else:
            payload["podpisy"] = {
                "portfolio": clean_text(podpisy.get("portfolio")),
                "sprzet": clean_text(podpisy.get("sprzet")),
                "kontakt": clean_text(podpisy.get("kontakt")),
            }
        kontakt = payload["kontakt"]
        if not isinstance(kontakt, dict):
            raise ValueError("Kontakt musi być obiektem.")
        if "pozycje" in kontakt and not isinstance(kontakt["pozycje"], list):
            raise ValueError("Pozycje kontaktu muszą być listą.")
        tab_ids = set()
        for tab in payload["zakladki"]:
            tab_id = safe_id(str(tab.get("id", "")))
            if tab_id in tab_ids:
                raise ValueError("Dwie zakładki mają ten sam identyfikator.")
            tab_ids.add(tab_id)
        seen = set()
        for project in payload["projekty"]:
            project_id = safe_id(str(project.get("id", "")))
            if project_id in seen:
                raise ValueError("Dwa projekty mają ten sam identyfikator.")
            seen.add(project_id)
            clean_project_tabs(project, tab_ids)
            project["opis"] = sanitize_html(project.get("opis", ""))
            project["role"] = clean_role_rows(project.get("role"))
            project["tworcy"] = clean_creator_rows(project.get("tworcy"))
            if project["role"]:
                project["udzial"] = format_udzial(project["role"])
            project["linki"] = clean_links(project.get("linki"), project.get("link"))
            hidden_links = clean_hidden_links(project.get("linkiUkryte"), project["linki"])
            if hidden_links:
                project["linkiUkryte"] = hidden_links
            else:
                project.pop("linkiUkryte", None)
            visible_links = [link for link in project["linki"] if link not in hidden_links]
            project["link"] = visible_links[0] if visible_links else ""
            if is_private(project):
                project["prywatny"] = True
                project["przypiety"] = False
            else:
                project.pop("prywatny", None)

    def send_json(self, status: int, payload: dict, cookie: str | None = None) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        if cookie:
            self.send_header("Set-Cookie", cookie)
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, format, *args):
        try:
            print("[%s] %s" % (self.log_date_time_string(), format % args), flush=True)
        except OSError:
            pass


def say(text: str) -> None:
    try:
        print(text, flush=True)
    except OSError:
        pass


def host_is_local(host: str) -> bool:
    return host in LOOPBACK or host == "127.0.0.1"


def main() -> None:
    os.chdir(ROOT)
    PROJECTS.mkdir(exist_ok=True)
    START_PHOTOS.mkdir(exist_ok=True)
    DATA.parent.mkdir(exist_ok=True)
    try:
        generate()
    except (OSError, ValueError, json.JSONDecodeError) as error:
        say("Nie udało się zapisać treści do HTML-a: " + str(error))
    if not host_is_local(HOST) and not password_is_set():
        say("Najpierw ustaw hasło panelu lokalnie, potem uruchom serwer w internecie.")
        raise SystemExit(1)
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    say(f"Strona:  http://{HOST}:{PORT}/")
    say(f"Panel:   http://{HOST}:{PORT}/panel.html")
    if password_is_set():
        say("Panel wymaga logowania.")
    else:
        say("Przy pierwszym wejściu do panelu ustaw hasło.")
    say("Zatrzymasz serwer skrótem Control+C.")
    server.serve_forever()


if __name__ == "__main__":
    main()
