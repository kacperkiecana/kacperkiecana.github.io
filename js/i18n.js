window.I18N = (function () {
  const LANG_KEY = "jezyk";
  const CACHE_KEY = "tlumaczenia";

  const UI = {
    pl: {
      "nav.portfolio": "Portfolio",
      "nav.gear": "Oprogramowanie i sprzęt",
      "nav.contact": "Kontakt",
      "nav.label": "Strona",
      "lang.label": "Język",
      "home.portfolio": "Portfolio",
      "home.write": "Napisz",
      "home.more": "Czytaj więcej",
      "home.about": "O mnie",
      "portfolio.eyebrow": "Realizacje",
      "portfolio.title": "Portfolio",
      "portfolio.empty": "Realizacje pojawią się tutaj.",
      "portfolio.tabEmpty": "W tej zakładce nie ma jeszcze projektów.",
      "portfolio.all": "Wszystko",
      "portfolio.role": "Rola",
      "portfolio.roleAll": "Wszystkie role",
      "portfolio.sort": "Sortowanie",
      "portfolio.newest": "Od najnowszych",
      "portfolio.oldest": "Od najstarszych",
      "portfolio.view": "Widok",
      "portfolio.tiles": "Kafelki",
      "portfolio.list": "Lista",
      "portfolio.filterEmpty": "Brak projektów dla wybranych filtrów.",
      "gear.eyebrow": "Warsztat",
      "gear.title": "Oprogramowanie i sprzęt",
      "gear.expand": "Więcej pozycji",
      "contact.eyebrow": "Kraków",
      "contact.title": "Kontakt",
      "project.role": "Mój udział w projekcie:",
      "project.shared": "wspólnie z",
      "project.creators": "Twórcy:",
      "project.date": "Data wykonania projektu:",
      "project.place": "Miejsce projektu:",
      "project.link": "Sprawdź:",
      "project.back": "Wróć do portfolio",
      "project.missing": "Nie znaleziono projektu.",
      "gallery.prev": "Poprzednie zdjęcie",
      "gallery.next": "Następne zdjęcie",
      "gallery.close": "Zamknij podgląd",
      "gallery.credit": "Autor {kind}:",
      "gallery.creditOther": "Autor ({kind}):",
      "ui.top": "Wróć na górę",
    },
    en: {
      "nav.portfolio": "Portfolio",
      "nav.gear": "Software and gear",
      "nav.contact": "Contact",
      "nav.label": "Site",
      "lang.label": "Language",
      "home.portfolio": "Portfolio",
      "home.write": "Write",
      "home.more": "Read more",
      "home.about": "About",
      "portfolio.eyebrow": "Work",
      "portfolio.title": "Portfolio",
      "portfolio.empty": "Work will appear here.",
      "portfolio.tabEmpty": "There are no projects in this section yet.",
      "portfolio.all": "All",
      "portfolio.role": "Role",
      "portfolio.roleAll": "All roles",
      "portfolio.sort": "Sort",
      "portfolio.newest": "Newest first",
      "portfolio.oldest": "Oldest first",
      "portfolio.view": "View",
      "portfolio.tiles": "Tiles",
      "portfolio.list": "List",
      "portfolio.filterEmpty": "No projects match the selected filters.",
      "gear.eyebrow": "Studio",
      "gear.title": "Software and gear",
      "gear.expand": "More items",
      "contact.eyebrow": "Kraków",
      "contact.title": "Contact",
      "project.role": "My role on the project:",
      "project.shared": "together with",
      "project.creators": "Credits:",
      "project.date": "Project date:",
      "project.place": "Project location:",
      "project.link": "Check:",
      "project.back": "Back to portfolio",
      "project.missing": "Project not found.",
      "gallery.prev": "Previous photo",
      "gallery.next": "Next photo",
      "gallery.close": "Close preview",
      "gallery.credit": "{kind} by",
      "gallery.creditOther": "Author ({kind}):",
      "ui.top": "Back to top",
    },
  };

  const MANUAL = {
    "Reżyseria dźwięku": "Sound direction",
    "Mikrofony": "Microphones",
    "Inne": "Other",
    "Dźwięk w filmie": "Sound for film",
    "Dźwięk w grach": "Sound for games",
    "Realizacje muzyczne": "Music productions",
    "Dźwięk na planie": "Production sound",
    "Kompozytor": "Composer",
    "Reżyser dźwięku": "Sound director",
    "Realizacja nagrania": "Recording",
    "mix": "Mix",
    "mastering": "Mastering",
    "W trakcie": "In progress",
    "Telefon": "Phone",
    "Zdjęcie": "Photo",
    "zdjęcie": "Photo",
    "Zrzut ekranu": "Screenshot",
    "zrzut ekranu": "Screenshot",
    "Obraz": "Image",
    "obraz": "Image",
    "Grafika": "Graphic",
    "grafika": "Graphic",
  };

  // Rodzaj materiału: [dopełniacz, angielska nazwa]. Nieznany rodzaj: "Autor (…):" / "Author (…):".
  // Ten sam słownik jest w generuj_html.py (KIND_GENITIVE).
  const KINDS = new Map([
    ["zdjęcie", ["zdjęcia", "Photo"]],
    ["grafika", ["grafiki", "Graphic"]],
    ["obraz", ["obrazu", "Image"]],
    ["zrzut ekranu", ["zrzutu ekranu", "Screenshot"]],
    ["film", ["filmu", "Film"]],
    ["rysunek", ["rysunku", "Drawing"]],
    ["ilustracja", ["ilustracji", "Illustration"]],
    ["fotografia", ["fotografii", "Photograph"]],
    ["plakat", ["plakatu", "Poster"]],
    ["animacja", ["animacji", "Animation"]],
    ["okładka", ["okładki", "Cover"]],
    ["szkic", ["szkicu", "Sketch"]],
    ["kadr", ["kadru", "Still"]],
    ["fotos", ["fotosu", "Production still"]],
    ["portret", ["portretu", "Portrait"]],
    ["projekt", ["projektu", "Design"]],
    ["wizualizacja", ["wizualizacji", "Visualization"]],
    ["render", ["renderu", "Render"]],
    ["kolaż", ["kolażu", "Collage"]],
    ["infografika", ["infografiki", "Infographic"]],
    ["komiks", ["komiksu", "Comic"]],
    ["logo", ["logo", "Logo"]],
    ["schemat", ["schematu", "Diagram"]],
    ["mapa", ["mapy", "Map"]],
    ["skan", ["skanu", "Scan"]],
    ["partytura", ["partytury", "Score"]],
    ["nagranie", ["nagrania", "Recording"]],
    ["wideo", ["wideo", "Video"]],
    ["teledysk", ["teledysku", "Music video"]],
    ["zwiastun", ["zwiastuna", "Trailer"]],
  ]);

  const KEEP = new Set([
    "Kacper Kiecana",
    "Kraków",
    "LinkedIn",
    "Instagram",
    "SoundCloud",
    "YouTube",
    "Spotify",
    "E-mail",
    "Reaper",
    "FL Studio",
  ]);

  function lang() {
    return localStorage.getItem(LANG_KEY) === "en" ? "en" : "pl";
  }

  function setLang(next) {
    const value = next === "en" ? "en" : "pl";
    localStorage.setItem(LANG_KEY, value);
    document.documentElement.lang = value;
    document.dispatchEvent(new CustomEvent("jezyk"));
  }

  function ui(key) {
    return UI[lang()][key] || UI.pl[key] || key;
  }

  function readCache() {
    try {
      return JSON.parse(localStorage.getItem(CACHE_KEY) || "{}");
    } catch (error) {
      return {};
    }
  }

  function shouldKeep(text) {
    if (!text) return true;
    if (KEEP.has(text)) return true;
    if (text.includes("@") || text.startsWith("http") || text.startsWith("mailto:")) return true;
    if (/^[\d\s+().-]+$/.test(text)) return true;
    return false;
  }

  async function translate(text) {
    const source = String(text || "").trim();
    if (!source || lang() === "pl" || shouldKeep(source)) return source;
    if (MANUAL[source]) return MANUAL[source];
    const cache = readCache();
    if (cache[source]) return cache[source];
    try {
      const url =
        "https://api.mymemory.translated.net/get?q=" +
        encodeURIComponent(source) +
        "&langpair=pl|en";
      const response = await fetch(url);
      const data = await response.json();
      const translated = data && data.responseData && data.responseData.translatedText;
      if (translated && Number(data.responseStatus) === 200) {
        cache[source] = translated;
        localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
        return translated;
      }
    } catch (error) {
      return source;
    }
    return source;
  }

  /* Początek linii z autorem, np. "Autor zdjęcia:" albo "Photo by". */
  async function creditLabel(kind, isVideo) {
    const source = String(kind || "").trim() || (isVideo ? "film" : "zdjęcie");
    const key = source.toLowerCase().split(/\s+/).join(" ");
    const known = KINDS.get(key);
    const word = known ? known[lang() === "en" ? 1 : 0] : "";
    const template = ui(word ? "gallery.credit" : "gallery.creditOther");
    const shown = word || String(await translate(source)).toLowerCase();
    return template.replace("{kind}", () => shown);
  }

  function applyChrome() {
    const current = lang();
    document.documentElement.lang = current;
    document.querySelectorAll("[data-i18n]").forEach((node) => {
      node.textContent = ui(node.getAttribute("data-i18n"));
    });
    document.querySelectorAll("[data-i18n-aria]").forEach((node) => {
      node.setAttribute("aria-label", ui(node.getAttribute("data-i18n-aria")));
    });
    const title = document.body.getAttribute("data-title-" + current);
    if (title) document.title = title;
    document.querySelectorAll("[data-set-lang]").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.getAttribute("data-set-lang") === current));
    });
  }

  function bind() {
    document.querySelectorAll("[data-set-lang]").forEach((button) => {
      button.addEventListener("click", () => setLang(button.getAttribute("data-set-lang")));
    });
  }

  document.documentElement.lang = lang();
  return { lang, setLang, ui, translate, creditLabel, applyChrome, bind };
})();
