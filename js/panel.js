(function () {
  const status = document.getElementById("status");
  const loginScreen = document.getElementById("login-screen");
  const panelShell = document.getElementById("panel-shell");
  const loginForm = document.getElementById("login-form");
  const loginLead = document.getElementById("login-lead");
  const loginError = document.getElementById("login-error");
  const loginSubmit = document.getElementById("login-submit");
  const loginPassword = document.getElementById("login-password");
  const loginRepeat = document.getElementById("login-repeat");
  const loginCurrent = document.getElementById("login-current");
  const loginRepeatWrap = document.getElementById("login-repeat-wrap");
  const loginCurrentWrap = document.getElementById("login-current-wrap");
  let data = null;
  let currentId = null;
  let currentTab = null;
  let currentView = "start";
  let replacePinnedId = null;
  // Serwer uruchomiony przed dodaniem projektów prywatnych opublikowałby je na stronie.
  let privateSupported = false;
  const PRIVATE_RESTART = "Uruchom ponownie serwer panelu, żeby ukrywać projekty jako prywatne.";
  let csrf = "";
  let loginMode = "login";
  let panelReady = false;
  let stopPhotoDrag = null;
  let stopListDrag = null;
  let coverCropEditor = null;
  let photoPreviewIndex = 0;
  let photoPreviewOpener = null;
  let photoPreviewSkipClick = false;
  let photoEditBusy = false;
  let photoBlurState = null;
  const photoPreview = document.getElementById("photo-preview");
  const photoPreviewStage = document.getElementById("photo-preview-stage");
  const photoPreviewCaption = document.getElementById("photo-preview-caption");
  const photoPreviewPrev = document.getElementById("photo-preview-prev");
  const photoPreviewNext = document.getElementById("photo-preview-next");
  const photoPreviewClose = document.getElementById("photo-preview-close");
  const photoBlur = document.getElementById("photo-blur");
  const photoBlurCanvas = document.getElementById("photo-blur-canvas");
  const photoBlurUndo = document.getElementById("photo-blur-undo");
  const photoBlurApply = document.getElementById("photo-blur-apply");
  const photoBlurCancel = document.getElementById("photo-blur-cancel");
  const photoBlurRect = document.getElementById("photo-blur-rect");
  const photoBlurPaint = document.getElementById("photo-blur-paint");
  const photoBlurSize = document.getElementById("photo-blur-size");
  const photoBlurSizeValue = document.getElementById("photo-blur-size-value");
  const photoBlurIntensity = document.getElementById("photo-blur-intensity");
  const photoBlurIntensityValue = document.getElementById("photo-blur-intensity-value");
  // Do pierwszego użycia „Wyjustuj” w „O mnie” strona justuje ten tekst po staremu.
  let aboutOwnAlign = false;
  const JUSTIFIED = 'style="text-align: justify;"';

  const titles = {
    start: ["Strona główna", "Teksty na starcie"],
    kontakt: ["Kontakt", "Pozycje i odnośniki"],
    sprzet: ["Oprogramowanie i sprzęt", "Grupy i pozycje"],
    portfolio: ["Portfolio", "Projekty, zdjęcia i odnośniki"],
  };

  document.querySelectorAll("[data-view]").forEach((button) => {
    button.addEventListener("click", () => show(button.dataset.view));
  });
  document.querySelectorAll("[data-save]").forEach((button) => {
    button.addEventListener("click", saveAll);
  });
  document.getElementById("add-group").addEventListener("click", () => {
    data.sprzet.push({ grupa: "", pozycje: [""] });
    renderGear();
  });
  document.getElementById("add-contact").addEventListener("click", () => {
    collect();
    if (!data.kontakt || !Array.isArray(data.kontakt.pozycje)) {
      data.kontakt = { pozycje: [] };
    }
    data.kontakt.pozycje.push({
      id: "kontakt-" + Date.now(),
      typ: "strona",
      etykieta: "",
      wartosc: "",
    });
    renderContact();
  });
  document.getElementById("add-project").addEventListener("click", addProject);
  document.getElementById("add-role").addEventListener("click", () => {
    const project = currentProject();
    if (!project) return;
    readProjectForm(project);
    project.role.push({ rola: "", inni: "" });
    renderRoles(project);
  });
  document.getElementById("add-creator").addEventListener("click", () => {
    const project = currentProject();
    if (!project) return;
    readProjectForm(project);
    project.tworcy.push({ rola: "", osoba: "" });
    renderCreators(project);
  });
  document.getElementById("add-link").addEventListener("click", () => {
    const project = currentProject();
    if (!project) return;
    writeLinkRows(project, [...readLinkRows(), { url: "", hidden: false }]);
    renderLinks(project);
  });
  document.getElementById("add-tab").addEventListener("click", addTab);
  document.getElementById("rename-tab").addEventListener("click", renameTab);
  document.getElementById("delete-tab").addEventListener("click", deleteTab);
  const searchFilters = {};
  ["role", "person", "keyword"].forEach((key) => {
    searchFilters[key] = bindSearchFilter(key);
  });
  document.getElementById("filter-clear").addEventListener("click", () => {
    Object.values(searchFilters).forEach((filter) => {
      filter.input.value = "";
      filter.selected = [];
      renderFilterChips(filter);
      closeFilterOptions(filter);
    });
    renderProjects();
  });
  const STATE_KEY = "panel-stan-projektow";
  const STATE_LABELS = { wszystkie: "Wszystkie", "w-toku": "W toku", ukonczone: "Ukończone" };
  let projectState = readProjectState();
  document.querySelectorAll("#project-state [data-state]").forEach((button) => {
    button.addEventListener("click", () => setProjectState(button.dataset.state));
  });
  const SORT_KEY = "panel-sortowanie-projektow";
  const sortSelect = document.getElementById("project-sort");
  let projectSort = readProjectSort();
  sortSelect.value = projectSort;
  sortSelect.addEventListener("change", () => setProjectSort(sortSelect.value));
  const ALL_TABS_KEY = "panel-wszystkie-projekty";
  // W widoku wszystkich projektów currentTab zostaje domyślną zakładką dla nowego projektu.
  let allTabs = readAllTabs();
  document.getElementById("project-form").addEventListener("submit", (event) => {
    event.preventDefault();
    showSaveResult("");
    saveProject().then(() => showSaveResult(status.textContent));
  });
  document.getElementById("przypiety").addEventListener("change", onPinToggle);
  document.getElementById("prywatny").addEventListener("change", onPrivateToggle);
  document.getElementById("pin-swap-cancel").addEventListener("click", cancelPinSwap);
  document.getElementById("copy-project").addEventListener("click", copyProject);
  document.getElementById("delete-project").addEventListener("click", deleteProject);
  document.getElementById("photos").addEventListener("change", uploadPhotos);
  document.getElementById("start-photos").addEventListener("change", uploadStartPhotos);
  document.querySelectorAll(".editor").forEach((editor) => {
    Format.bindEditor(editor.querySelector("[data-editor-bar]"), editor.querySelector(".editor-area"));
  });
  document.getElementById("o-mnie").addEventListener("input", noteAboutAlign);
  loginForm.addEventListener("submit", submitLogin);
  document.getElementById("login-cancel").addEventListener("click", () => enterPanel());
  document.getElementById("logout").addEventListener("click", logout);
  document.getElementById("show-password").addEventListener("click", () => showLogin("change"));
  photoPreviewClose.addEventListener("click", closePhotoPreview);
  photoPreviewPrev.addEventListener("click", () => showPhotoPreview(photoPreviewIndex - 1));
  photoPreviewNext.addEventListener("click", () => showPhotoPreview(photoPreviewIndex + 1));
  photoPreview.addEventListener("click", (event) => {
    if (event.target === photoPreview) closePhotoPreview();
  });
  photoBlurCancel.addEventListener("click", closePhotoBlur);
  photoBlurApply.addEventListener("click", applyPhotoBlur);
  photoBlurUndo.addEventListener("click", undoPhotoBlur);
  photoBlurRect.addEventListener("click", () => setPhotoBlurMode("rect"));
  photoBlurPaint.addEventListener("click", () => setPhotoBlurMode("paint"));
  photoBlurSize.addEventListener("input", syncPhotoBlurControls);
  photoBlurIntensity.addEventListener("input", syncPhotoBlurControls);
  photoBlurCanvas.addEventListener("pointerdown", onPhotoBlurPointerDown);
  document.addEventListener("keydown", onPhotoPreviewKey);

  boot();

  async function boot() {
    try {
      const session = await readSession();
      if (session.zalogowany) {
        csrf = session.csrf || "";
        await enterPanel();
        return;
      }
      showLogin(session.wymagaUstawienia ? "setup" : "login", session);
    } catch (error) {
      showLogin("login");
      loginError.textContent = "Panel działa tylko przy uruchomionym serwerze strony.";
    }
  }

  async function readSession() {
    const response = await fetch("/api/sesja", { credentials: "same-origin" });
    if (!response.ok) throw new Error("session");
    return response.json();
  }

  function showLogin(mode, session) {
    loginMode = mode;
    document.body.classList.add("is-login");
    loginScreen.hidden = false;
    panelShell.hidden = true;
    window.scrollTo(0, 0);
    loginError.textContent = "";
    loginPassword.value = "";
    loginRepeat.value = "";
    loginCurrent.value = "";
    const setup = mode === "setup";
    const change = mode === "change";
    loginRepeatWrap.hidden = !setup && !change;
    loginCurrentWrap.hidden = !change;
    document.getElementById("login-cancel").hidden = !change;
    loginRepeat.required = setup || change;
    loginCurrent.required = change;
    loginPassword.autocomplete = setup || change ? "new-password" : "current-password";
    if (setup) {
      loginLead.textContent = session && session.moznaUstawic === false
        ? "Hasło panelu trzeba najpierw ustawić na komputerze, na którym stoi strona."
        : "Ustaw hasło panelu. Będzie potrzebne przy każdym logowaniu.";
      loginSubmit.textContent = "Ustaw hasło";
      loginSubmit.disabled = Boolean(session && session.moznaUstawic === false);
    } else if (change) {
      loginLead.textContent = "Podaj obecne hasło i ustaw nowe.";
      loginSubmit.textContent = "Zapisz nowe hasło";
      loginSubmit.disabled = false;
    } else {
      loginLead.textContent = "Zaloguj się, żeby edytować stronę.";
      loginSubmit.textContent = "Zaloguj się";
      loginSubmit.disabled = false;
    }
    (change ? loginCurrent : loginPassword).focus();
  }

  async function enterPanel() {
    document.body.classList.remove("is-login");
    loginScreen.hidden = true;
    panelShell.hidden = false;
    if (!panelReady) {
      panelReady = true;
    }
    await load();
  }

  async function submitLogin(event) {
    event.preventDefault();
    loginError.textContent = "";
    const password = loginPassword.value;
    const repeat = loginRepeat.value;
    try {
      let response;
      if (loginMode === "setup") {
        response = await fetch("/api/haslo", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ haslo: password, powtorz: repeat }),
        });
      } else if (loginMode === "change") {
        response = await api("/api/haslo-zmiana", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ stare: loginCurrent.value, haslo: password, powtorz: repeat }),
        });
      } else {
        response = await fetch("/api/logowanie", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ haslo: password }),
        });
      }
      const result = await response.json();
      if (!response.ok) {
        loginError.textContent = result.blad || "Nie udało się zalogować.";
        return;
      }
      csrf = result.csrf || "";
      loginPassword.value = "";
      loginRepeat.value = "";
      loginCurrent.value = "";
      await enterPanel();
    } catch (error) {
      loginError.textContent = "Nie udało się połączyć z serwerem.";
    }
  }

  async function logout() {
    try {
      await api("/api/wylogowanie", { method: "POST" });
    } catch (error) {
      /* sesja i tak znika po stronie przeglądarki po ponownym wejściu */
    }
    csrf = "";
    data = null;
    closePhotoPreview();
    closePhotoBlur();
    showLogin("login");
  }

  async function api(url, options = {}) {
    const headers = Object.assign({}, options.headers || {});
    if (csrf && options.method && options.method !== "GET") {
      headers["X-CSRF-Token"] = csrf;
    }
    const response = await fetch(url, Object.assign({}, options, {
      credentials: "same-origin",
      headers,
    }));
    if (response.status === 401 || response.status === 403) {
      csrf = "";
      showLogin("login");
      loginError.textContent = "Sesja wygasła. Zaloguj się ponownie.";
    }
    return response;
  }

  async function load() {
    await checkPrivateSupport();
    const response = await api("/api/tresc");
    if (!response.ok) {
      setStatus("Panel działa tylko przy uruchomionym serwerze strony.");
      return;
    }
    data = await response.json();
    if (!Array.isArray(data.zakladki)) data.zakladki = [];
    if (!Array.isArray(data.projekty)) data.projekty = [];
    data.projekty.forEach(normalizeProject);
    data.kontakt = normalizeKontakt(data.kontakt);
    if (!Array.isArray(data.profil.zdjecia)) data.profil.zdjecia = [];
    if (!data.podpisy || typeof data.podpisy !== "object") data.podpisy = {};
    const saved = readLocation();
    currentTab = data.zakladki[0] ? data.zakladki[0].id : null;
    currentId = null;
    document.getElementById("project-form").hidden = true;
    fillStart();
    fillLeads();
    renderContact();
    renderGear();
    renderTabs();
    renderProjectSearchOptions();
    renderProjects();
    currentView = saved.view;
    if (saved.view === "portfolio" && data.projekty.some((project) => project.id === saved.id)) {
      openProject(saved.id);
    }
    show(saved.view);
  }

  /* Adres #widok albo #portfolio/id-projektu pamięta miejsce w panelu po odświeżeniu i ponownym logowaniu. */
  function readLocation() {
    const [view, id = ""] = window.location.hash.slice(1).split("/");
    if (!Object.prototype.hasOwnProperty.call(titles, view)) return { view: "start", id: "" };
    try {
      return { view, id: decodeURIComponent(id) };
    } catch (error) {
      return { view, id: "" };
    }
  }

  function rememberLocation() {
    let hash = "#" + currentView;
    if (currentView === "portfolio" && currentId) hash += "/" + encodeURIComponent(currentId);
    if (currentView === "start" && !window.location.hash) return;
    if (window.location.hash !== hash) history.replaceState(history.state, "", hash);
  }

  function show(view) {
    closePhotoPreview();
    closePhotoBlur();
    currentView = view;
    rememberLocation();
    document.querySelectorAll("[data-view]").forEach((button) => {
      button.classList.toggle("is-on", button.dataset.view === view);
    });
    document.querySelectorAll("[data-panel]").forEach((panel) => {
      panel.hidden = panel.dataset.panel !== view;
    });
    document.getElementById("view-kicker").textContent = titles[view][0];
    document.getElementById("view-title").textContent = titles[view][1];
  }

  function fillStart() {
    document.getElementById("imie").value = data.profil.imie || "";
    document.getElementById("miasto").value = data.profil.miasto || "";
    document.getElementById("rola").value = data.profil.rola || "";
    document.getElementById("lead").innerHTML = Format.toEditorHtml(data.profil.lead || "");
    const about = Format.toEditorHtml(data.profil.oMnie || []);
    document.getElementById("o-mnie").innerHTML = about;
    aboutOwnAlign = data.profil.oMnieWlasneJustowanie === true || about.includes(JUSTIFIED);
    const hint = document.getElementById("o-mnie-hint");
    hint.hidden = aboutOwnAlign || !about;
    hint.textContent = "Teraz strona sama justuje ten tekst na komputerach, a na telefonach wyrównuje go do lewej. Gdy użyjesz przycisku „Wyjustuj” i zapiszesz zmiany, wyjustowane będą tylko wybrane przez Ciebie akapity, także na telefonach. Pozostałe będą wyrównane do lewej.";
    renderStartPhotos();
  }

  function noteAboutAlign() {
    if (aboutOwnAlign) return;
    if (!Format.sanitize(document.getElementById("o-mnie").innerHTML).includes(JUSTIFIED)) return;
    aboutOwnAlign = true;
    document.getElementById("o-mnie-hint").textContent = "Po zapisaniu wyjustowane będą tylko wybrane przez Ciebie akapity, na komputerach i na telefonach. Pozostałe będą wyrównane do lewej.";
  }

  function fillLeads() {
    const podpisy = data.podpisy || {};
    document.getElementById("portfolio-podpis").value = podpisy.portfolio || "";
    document.getElementById("sprzet-podpis").value = podpisy.sprzet || "";
    document.getElementById("kontakt-podpis").value = podpisy.kontakt || "";
  }

  function renderStartPhotos() {
    const root = document.getElementById("start-photo-list");
    root.replaceChildren();
    (data.profil.zdjecia || []).forEach((src) => {
      const box = document.createElement("div");
      box.className = "photo";
      const img = document.createElement("img");
      img.src = src;
      img.alt = "";
      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "Usuń";
      remove.addEventListener("click", () => removeStartPhoto(src));
      box.append(img, remove);
      root.append(box);
    });
  }

  async function uploadStartPhotos(event) {
    const files = [...event.target.files];
    event.target.value = "";
    if (!files.length) return;
    collect();
    if (!Array.isArray(data.profil.zdjecia)) data.profil.zdjecia = [];
    for (const file of files) {
      const response = await api("/api/zdjecie?miejsce=start", {
        method: "POST",
        headers: {
          "Content-Type": file.type || "application/octet-stream",
          "X-Filename": encodeURIComponent(file.name),
        },
        body: file,
      });
      const result = await response.json();
      if (!response.ok) {
        setStatus(result.blad || "Nie udało się dodać zdjęcia.");
        return;
      }
      data.profil.zdjecia.push(result.sciezka);
    }
    renderStartPhotos();
    await saveAll();
  }

  async function removeStartPhoto(src) {
    collect();
    await api("/api/zdjecie/usun", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sciezka: src }),
    });
    data.profil.zdjecia = (data.profil.zdjecia || []).filter((item) => item !== src);
    renderStartPhotos();
    await saveAll();
  }

  function normalizeKontakt(raw) {
    if (raw && Array.isArray(raw.pozycje)) return raw;
    const pozycje = [];
    if (raw && raw.email) {
      pozycje.push({ id: "kontakt-email", typ: "email", etykieta: "E-mail", wartosc: raw.email });
    }
    if (raw && raw.telefon) {
      pozycje.push({ id: "kontakt-telefon", typ: "telefon", etykieta: "Telefon", wartosc: raw.telefon });
    }
    if (raw && raw.linkedin) {
      pozycje.push({
        id: "kontakt-linkedin",
        typ: "linkedin",
        etykieta: raw.linkedinPodpis || "LinkedIn",
        wartosc: raw.linkedin,
      });
    }
    return { pozycje };
  }

  const CONTACT_TYPES = [
    ["email", "E-mail"],
    ["telefon", "Telefon"],
    ["linkedin", "LinkedIn"],
    ["instagram", "Instagram"],
    ["soundcloud", "SoundCloud"],
    ["youtube", "YouTube"],
    ["spotify", "Spotify"],
    ["strona", "Inna strona"],
  ];

  function renderContact() {
    const root = document.getElementById("kontakt-list");
    root.replaceChildren();
    (data.kontakt.pozycje || []).forEach((item, index) => {
      const box = document.createElement("div");
      box.className = "contact-item";
      box.innerHTML = `
        <label>Rodzaj
          <select data-contact-type></select>
        </label>
        <label>Podpis <input data-contact-label /></label>
        <label>Adres, numer albo link <input data-contact-value /></label>
        <button type="button" class="danger">Usuń pozycję</button>
      `;
      const select = box.querySelector("[data-contact-type]");
      CONTACT_TYPES.forEach(([value, label]) => {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = label;
        option.selected = item.typ === value;
        select.append(option);
      });
      box.querySelector("[data-contact-label]").value = item.etykieta || "";
      box.querySelector("[data-contact-value]").value = item.wartosc || "";
      box.querySelector("button").addEventListener("click", () => {
        collect();
        data.kontakt.pozycje.splice(index, 1);
        renderContact();
      });
      root.append(box);
    });
  }

  function collect() {
    data.profil.imie = document.getElementById("imie").value.trim();
    data.profil.miasto = document.getElementById("miasto").value.trim();
    data.profil.rola = document.getElementById("rola").value.trim();
    data.profil.lead = Format.sanitize(document.getElementById("lead").innerHTML);
    data.profil.oMnie = [Format.sanitize(document.getElementById("o-mnie").innerHTML)].filter(Boolean);
    noteAboutAlign();
    if (aboutOwnAlign) data.profil.oMnieWlasneJustowanie = true;
    data.podpisy = {
      portfolio: document.getElementById("portfolio-podpis").value.trim(),
      sprzet: document.getElementById("sprzet-podpis").value.trim(),
      kontakt: document.getElementById("kontakt-podpis").value.trim(),
    };
    data.kontakt = {
      pozycje: [...document.querySelectorAll("#kontakt-list .contact-item")].map((box, index) => ({
        id: (data.kontakt.pozycje[index] && data.kontakt.pozycje[index].id) || "kontakt-" + Date.now() + "-" + index,
        typ: box.querySelector("[data-contact-type]").value,
        etykieta: box.querySelector("[data-contact-label]").value.trim(),
        wartosc: box.querySelector("[data-contact-value]").value.trim(),
      })),
    };
    data.sprzet = [...document.querySelectorAll(".group")].map((group) => ({
      grupa: group.querySelector("[data-group]").value.trim(),
      pozycje: group.querySelector("[data-items]").value.split("\n").map((line) => line.trim()).filter(Boolean),
    }));
  }

  function renderGear() {
    const root = document.getElementById("sprzet-list");
    root.replaceChildren();
    data.sprzet.forEach((group, index) => {
      const box = document.createElement("div");
      box.className = "group";
      box.innerHTML = `
        <label>Nazwa grupy <input data-group /></label>
        <label>Pozycje, jedna w linii <textarea data-items rows="5"></textarea></label>
        <button type="button" class="danger">Usuń grupę</button>
      `;
      box.querySelector("[data-group]").value = group.grupa || "";
      box.querySelector("[data-items]").value = (group.pozycje || []).join("\n");
      box.querySelector("button").addEventListener("click", () => {
        data.sprzet.splice(index, 1);
        renderGear();
      });
      root.append(box);
    });
  }

  function renderTabs() {
    const root = document.getElementById("tab-list");
    root.replaceChildren();
    if (data.zakladki.length) {
      const all = document.createElement("button");
      all.type = "button";
      all.id = "all-projects";
      all.textContent = "Wszystkie projekty";
      all.classList.toggle("is-on", allTabs);
      all.addEventListener("click", () => {
        setAllTabs(true);
        selectTab(currentTab);
      });
      root.append(all);
    }
    data.zakladki.forEach((tab) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = tab.nazwa || "Bez nazwy";
      button.classList.toggle("is-on", !allTabs && tab.id === currentTab);
      button.addEventListener("click", () => {
        setAllTabs(false);
        selectTab(tab.id);
      });
      root.append(button);
    });
    const manage = document.getElementById("tab-manage");
    const tab = data.zakladki.find((item) => item.id === currentTab);
    manage.hidden = !tab || allTabs;
    if (tab) document.getElementById("tab-rename").value = tab.nazwa || "";
    document.getElementById("add-project").hidden = !tab;
  }

  function readAllTabs() {
    try {
      return localStorage.getItem(ALL_TABS_KEY) === "1";
    } catch (error) {
      return false;
    }
  }

  function setAllTabs(on) {
    allTabs = on;
    try {
      localStorage.setItem(ALL_TABS_KEY, on ? "1" : "0");
    } catch (error) {
      /* wybór obowiązuje do odświeżenia strony */
    }
  }

  function selectTab(id) {
    currentTab = id;
    currentId = null;
    document.getElementById("project-form").hidden = true;
    rememberLocation();
    renderTabs();
    renderProjects();
  }

  async function addTab() {
    const name = document.getElementById("tab-name").value.trim();
    if (!name) {
      setStatus("Zakładka potrzebuje nazwy.");
      return;
    }
    const tab = { id: "zakladka-" + Date.now(), nazwa: name };
    data.zakladki.push(tab);
    setAllTabs(false);
    document.getElementById("tab-name").value = "";
    currentTab = tab.id;
    currentId = null;
    document.getElementById("project-form").hidden = true;
    rememberLocation();
    renderTabs();
    renderProjects();
    await saveAll();
  }

  async function renameTab() {
    const tab = data.zakladki.find((item) => item.id === currentTab);
    const name = document.getElementById("tab-rename").value.trim();
    if (!tab) return;
    if (!name) {
      setStatus("Zakładka potrzebuje nazwy.");
      return;
    }
    tab.nazwa = name;
    renderTabs();
    const open = currentProject();
    if (open) fillTabChecks(projectTabIds(open));
    await saveAll();
  }

  async function deleteTab() {
    const tab = data.zakladki.find((item) => item.id === currentTab);
    if (!tab) return;
    const wouldOrphan = data.projekty.some((project) => {
      const tabs = projectTabIds(project);
      return tabs.includes(tab.id) && tabs.every((id) => id === tab.id);
    });
    if (wouldOrphan) {
      setStatus("Nie można usunąć zakładki: któryś projekt zostałby bez zakładki.");
      return;
    }
    if (!confirm("Usunąć tę zakładkę?")) return;
    data.projekty.forEach((project) => {
      const tabs = projectTabIds(project).filter((id) => id !== tab.id);
      if (!tabs.length) return;
      const primary = tabs.includes(project.zakladka) ? project.zakladka : tabs[0];
      project.zakladka = primary;
      if (tabs.length > 1) project.zakladki = [primary, ...tabs.filter((id) => id !== primary)];
      else delete project.zakladki;
    });
    data.zakladki = data.zakladki.filter((item) => item.id !== tab.id);
    currentTab = data.zakladki[0] ? data.zakladki[0].id : null;
    renderTabs();
    const open = currentProject();
    if (open) fillTabChecks(projectTabIds(open));
    renderProjects();
    await saveAll();
  }

  function fillTabChecks(selectedIds) {
    const root = document.getElementById("zakladka");
    const selected = new Set(selectedIds || []);
    root.replaceChildren();
    data.zakladki.forEach((tab) => {
      const label = document.createElement("label");
      label.className = "check";
      const input = document.createElement("input");
      input.type = "checkbox";
      input.value = tab.id;
      input.checked = selected.has(tab.id);
      input.addEventListener("change", () => {
        if (![...root.querySelectorAll("input:checked")].length) {
          input.checked = true;
          setStatus("Projekt musi zostać w co najmniej jednej zakładce.");
        }
      });
      label.append(input, " " + (tab.nazwa || "Bez nazwy"));
      root.append(label);
    });
  }

  function readTabChecks() {
    return [...document.querySelectorAll("#zakladka input:checked")].map((input) => input.value);
  }

  function renderProjects() {
    const root = document.getElementById("project-list");
    const statusLine = document.getElementById("filter-status");
    root.replaceChildren();
    if (!data) return;
    const filters = projectFilters();
    const searching = Boolean(filters.role.length || filters.person.length || filters.keyword.length);
    const matching = data.projekty.filter((project) => {
      if (!searching && !allTabs && currentTab && !projectInTab(project, currentTab)) return false;
      return projectMatchesFilters(project, filters);
    });
    const visible = matching.filter((project) => projectMatchesState(project, projectState));
    renderProjectState(matching);
    if (statusLine) {
      statusLine.hidden = !searching;
      statusLine.textContent = searching ? projectCountLabel(visible.length) : "";
    }
    if (!visible.length) {
      const empty = document.createElement("p");
      empty.className = "project-search-empty";
      if (matching.length) {
        empty.textContent = (projectState === "w-toku" ? "Brak projektów w toku." : "Brak ukończonych projektów.")
          + " Wybierz „Wszystkie”, żeby zobaczyć pozostałe.";
      } else {
        empty.textContent = searching ? "Brak projektów dla wybranych filtrów." : "Brak projektów w tej zakładce.";
      }
      root.append(empty);
      return;
    }
    sortProjects(visible).forEach(({ project, value }) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = project.tytul || "Bez tytułu";
      const meta = document.createElement("span");
      meta.className = "project-meta";
      const date = document.createElement("span");
      date.className = "project-date";
      const raw = String(project.data || "").trim();
      date.textContent = !raw ? "bez daty" : value == null ? raw + " (nierozpoznana data)" : raw;
      meta.append(date);
      if (isFinished(project)) {
        const mark = document.createElement("span");
        mark.className = "project-done";
        mark.textContent = "ukończony";
        meta.append(" · ", mark);
      }
      if (isPrivate(project)) {
        const mark = document.createElement("span");
        mark.className = "project-private";
        mark.textContent = "prywatny";
        meta.append(" · ", mark);
      }
      button.append(" ", meta);
      if (allTabs) {
        const category = document.createElement("span");
        category.className = "project-meta project-category";
        category.textContent = projectTabNames(project);
        button.append(" ", category);
      }
      button.classList.toggle("is-on", project.id === currentId);
      button.classList.toggle("is-private", isPrivate(project));
      button.addEventListener("click", () => openProject(project.id));
      root.append(button);
    });
  }

  /* Sortujemy tylko widok. Przy tej samej dacie zostaje kolejność z danych, a projekty bez daty są na końcu. */
  function sortProjects(projects) {
    const now = Date.now();
    return projects
      .map((project, index) => ({ project, index, value: projectDateValue(project, now) }))
      .sort((a, b) => {
        if (a.value == null && b.value == null) return a.index - b.index;
        if (a.value == null) return 1;
        if (b.value == null) return -1;
        const diff = projectSort === "najstarsze" ? a.value - b.value : b.value - a.value;
        return diff || a.index - b.index;
      });
  }

  /* Te same zasady co projectDateValue w js/site.js, żeby panel i strona miały tę samą kolejność. */
  function projectDateValue(project, now = Date.now()) {
    const raw = String(project.data || "").trim();
    if (!raw) return null;
    const text = raw
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
    if (/(w trakcie|in progress|obecnie|current)/.test(text)) return now;
    const iso = text.match(/\b((?:19|20)\d{2})-(\d{1,2})(?:-(\d{1,2}))?\b/);
    if (iso) return Date.UTC(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3] || 1));
    const dmy = text.match(/\b(\d{1,2})[./-](\d{1,2})[./-]((?:19|20)\d{2})\b/);
    if (dmy) return Date.UTC(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1]));
    const yearMatch = text.match(/\b((?:19|20)\d{2})\b/);
    const year = yearMatch ? Number(yearMatch[1]) : null;
    const months = [];
    const names = {
      styczen: 1, stycznia: 1, january: 1,
      luty: 2, lutego: 2, february: 2,
      marzec: 3, marca: 3, march: 3,
      kwiecien: 4, kwietnia: 4, april: 4,
      maj: 5, maja: 5, may: 5,
      czerwiec: 6, czerwca: 6, june: 6,
      lipiec: 7, lipca: 7, july: 7,
      sierpien: 8, sierpnia: 8, august: 8,
      wrzesien: 9, wrzesnia: 9, september: 9,
      pazdziernik: 10, pazdziernika: 10, october: 10,
      listopad: 11, listopada: 11, november: 11,
      grudzien: 12, grudnia: 12, december: 12,
    };
    for (const [name, month] of Object.entries(names)) {
      if (new RegExp("\\b" + name + "\\b").test(text)) months.push(month);
    }
    if (year && months.length) return Date.UTC(year, Math.max(...months) - 1, 1);
    if (year) return Date.UTC(year, 0, 1);
    return null;
  }

  function readProjectSort() {
    try {
      if (localStorage.getItem(SORT_KEY) === "najstarsze") return "najstarsze";
    } catch (error) {
      /* bez dostępu do pamięci przeglądarki zostaje domyślny wybór */
    }
    return "najnowsze";
  }

  function setProjectSort(value) {
    projectSort = value === "najstarsze" ? "najstarsze" : "najnowsze";
    sortSelect.value = projectSort;
    try {
      localStorage.setItem(SORT_KEY, projectSort);
    } catch (error) {
      /* wybór obowiązuje do odświeżenia strony */
    }
    renderProjects();
  }

  /* ukonczony = true tylko w ukończonych projektach. Pole służy wyłącznie panelowi. */
  function isFinished(project) {
    return project.ukonczony === true;
  }

  /* prywatny = true tylko w prywatnych projektach. Serwer trzyma je poza publicznym dane/tresc.json. */
  function isPrivate(project) {
    return Boolean(project.prywatny);
  }

  /* Stare projekty mają tylko zakladka. Nowe mogą mieć też listę zakladki. */
  function projectTabIds(project) {
    const ids = [];
    const add = (value) => {
      const id = String(value || "").trim();
      if (id && !ids.includes(id)) ids.push(id);
    };
    if (project && Array.isArray(project.zakladki)) project.zakladki.forEach(add);
    if (project) add(project.zakladka);
    const primary = String((project && project.zakladka) || "").trim();
    if (primary && ids.includes(primary) && ids[0] !== primary) {
      return [primary, ...ids.filter((id) => id !== primary)];
    }
    return ids;
  }

  function projectInTab(project, tabId) {
    return Boolean(tabId) && projectTabIds(project).includes(tabId);
  }

  function projectTabNames(project) {
    const names = projectTabIds(project).map((id) => {
      const tab = data.zakladki.find((item) => item.id === id);
      return tab ? tab.nazwa || "Bez nazwy" : "";
    }).filter(Boolean);
    return names.length ? names.join(", ") : "Bez zakładki";
  }

  function writeProjectTabs(project, ids) {
    const known = data.zakladki.map((tab) => tab.id);
    const unique = [];
    (ids || []).forEach((value) => {
      const id = String(value || "").trim();
      if (known.includes(id) && !unique.includes(id)) unique.push(id);
    });
    if (!unique.length && currentTab && known.includes(currentTab)) unique.push(currentTab);
    if (!unique.length) {
      project.zakladka = currentTab || "";
      delete project.zakladki;
      return;
    }
    const primary = unique.includes(project.zakladka) ? project.zakladka : unique[0];
    project.zakladka = primary;
    project.zakladki = [primary, ...unique.filter((id) => id !== primary)];
  }

  async function checkPrivateSupport() {
    try {
      privateSupported = (await readSession()).prywatne === true;
    } catch (error) {
      privateSupported = false;
    }
    return privateSupported;
  }

  function projectMatchesState(project, state) {
    if (state === "wszystkie") return true;
    return isFinished(project) === (state === "ukonczone");
  }

  function readProjectState() {
    try {
      const saved = localStorage.getItem(STATE_KEY);
      if (Object.prototype.hasOwnProperty.call(STATE_LABELS, saved)) return saved;
    } catch (error) {
      /* bez dostępu do pamięci przeglądarki zostaje domyślny wybór */
    }
    return "w-toku";
  }

  function setProjectState(state) {
    projectState = state;
    try {
      localStorage.setItem(STATE_KEY, state);
    } catch (error) {
      /* wybór obowiązuje do odświeżenia strony */
    }
    renderProjects();
  }

  function renderProjectState(matching) {
    document.querySelectorAll("#project-state [data-state]").forEach((button) => {
      const state = button.dataset.state;
      const on = state === projectState;
      button.classList.toggle("is-on", on);
      button.setAttribute("aria-pressed", String(on));
      button.querySelector(".project-state-count").textContent =
        matching.filter((project) => projectMatchesState(project, state)).length;
    });
    /* otwarty projekt zostaje w edytorze, nawet gdy filtr ukrywa go na liście */
    const open = document.getElementById("project-form").hidden ? null : currentProject();
    const hidden = Boolean(open && !projectMatchesState(open, projectState));
    const note = document.getElementById("project-state-note");
    note.hidden = !hidden;
    note.textContent = hidden
      ? "Otwarty projekt „" + (open.tytul || "Bez tytułu") + "” jest ukryty na liście przez filtr „"
        + STATE_LABELS[projectState] + "”. Nadal możesz go edytować i zapisać."
      : "";
  }

  function renderProjectSearchOptions() {
    if (!data) return;
    searchFilters.role.options = uniqueProjectRoles();
    searchFilters.person.options = uniqueProjectPeople();
  }

  function bindSearchFilter(key) {
    const root = document.querySelector('[data-filter="' + key + '"]');
    const filter = {
      input: document.getElementById("filter-" + key),
      list: document.getElementById("filter-" + key + "-options"),
      chips: root.querySelector("[data-filter-chips]"),
      selected: [],
      options: [],
      shown: [],
      active: -1,
    };
    const add = root.querySelector("[data-filter-add]");

    filter.input.addEventListener("input", () => {
      openFilterOptions(filter);
      renderProjects();
    });
    filter.input.addEventListener("keydown", (event) => onFilterKey(filter, event));
    add.addEventListener("click", () => {
      addFilterValue(filter, filter.input.value);
      filter.input.focus({ preventScroll: true });
      closeFilterOptions(filter);
    });

    if (filter.list) {
      filter.input.addEventListener("focus", () => openFilterOptions(filter));
      filter.input.addEventListener("click", () => {
        if (filter.list.hidden) openFilterOptions(filter);
      });
      filter.input.addEventListener("blur", () => closeFilterOptions(filter));
      /* kursor zostaje w polu, żeby lista nie zniknęła przed kliknięciem */
      filter.list.addEventListener("mousedown", (event) => event.preventDefault());
    }
    return filter;
  }

  function onFilterKey(filter, event) {
    if (event.isComposing) return;
    const open = Boolean(filter.list && !filter.list.hidden);
    if (event.key === "Enter") {
      event.preventDefault();
      addFilterValue(filter, open && filter.active >= 0 ? filter.shown[filter.active] : filter.input.value);
    } else if ((event.key === "ArrowDown" || event.key === "ArrowUp") && filter.list) {
      event.preventDefault();
      if (!open) openFilterOptions(filter);
      const count = filter.shown.length;
      if (!count) return;
      if (event.key === "ArrowDown") filter.active = (filter.active + 1) % count;
      else filter.active = filter.active <= 0 ? count - 1 : filter.active - 1;
      [...filter.list.children].forEach((item, index) => {
        const on = index === filter.active;
        item.classList.toggle("is-on", on);
        item.setAttribute("aria-selected", String(on));
        if (on) {
          filter.input.setAttribute("aria-activedescendant", item.id);
          item.scrollIntoView({ block: "nearest" });
        }
      });
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      closeFilterOptions(filter);
    }
  }

  function addFilterValue(filter, raw) {
    const typed = String(raw || "").trim();
    const key = foldSearch(typed);
    if (!key) return;
    const matches = filter.options.filter((option) => foldSearch(option).includes(key));
    const value = matches.find((option) => foldSearch(option) === key) || (matches.length === 1 ? matches[0] : typed);
    if (!filter.selected.some((item) => foldSearch(item) === foldSearch(value))) filter.selected.push(value);
    filter.input.value = "";
    closeFilterOptions(filter);
    renderFilterChips(filter);
    renderProjects();
  }

  function renderFilterChips(filter) {
    filter.chips.replaceChildren();
    filter.chips.hidden = !filter.selected.length;
    filter.selected.forEach((value, index) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "filter-chip";
      chip.setAttribute("aria-label", "Usuń z filtra: " + value);
      chip.title = "Usuń z filtra";
      const text = document.createElement("span");
      text.textContent = value;
      const mark = document.createElement("span");
      mark.className = "filter-chip-remove";
      mark.setAttribute("aria-hidden", "true");
      mark.textContent = "×";
      chip.append(text, mark);
      chip.addEventListener("click", (event) => {
        filter.selected.splice(index, 1);
        renderFilterChips(filter);
        renderProjects();
        if (event.detail === 0) {
          const next = filter.chips.children[Math.min(index, filter.selected.length - 1)];
          (next || filter.input).focus();
        }
      });
      filter.chips.append(chip);
    });
  }

  function openFilterOptions(filter) {
    if (!filter.list) return;
    const query = foldSearch(filter.input.value);
    const taken = new Set(filter.selected.map(foldSearch));
    filter.shown = filter.options.filter((option) => {
      const key = foldSearch(option);
      return !taken.has(key) && key.includes(query);
    });
    if (!filter.shown.length) {
      closeFilterOptions(filter);
      return;
    }
    filter.active = -1;
    filter.input.removeAttribute("aria-activedescendant");
    filter.list.replaceChildren();
    filter.shown.forEach((value, index) => {
      const item = document.createElement("li");
      item.id = filter.list.id + "-" + index;
      item.setAttribute("role", "option");
      item.setAttribute("aria-selected", "false");
      item.textContent = value;
      item.addEventListener("click", () => addFilterValue(filter, value));
      filter.list.append(item);
    });
    filter.list.scrollTop = 0;
    filter.list.hidden = false;
    filter.input.setAttribute("aria-expanded", "true");
  }

  function closeFilterOptions(filter) {
    if (!filter.list) return;
    filter.shown = [];
    filter.active = -1;
    filter.list.hidden = true;
    filter.list.replaceChildren();
    filter.input.setAttribute("aria-expanded", "false");
    filter.input.removeAttribute("aria-activedescendant");
  }

  function projectFilters() {
    /* wpisywany tekst filtruje na bieżąco, razem z dodanymi wartościami */
    const values = (filter) => [...filter.selected, filter.input.value].map(foldSearch).filter(Boolean);
    return {
      role: values(searchFilters.role),
      person: values(searchFilters.person),
      keyword: values(searchFilters.keyword),
    };
  }

  function projectMatchesFilters(project, filters) {
    if (filters.role.length) {
      const roles = projectRoles(project).map(foldSearch);
      if (!filters.role.every((wanted) => roles.some((role) => role.includes(wanted)))) return false;
    }
    if (filters.person.length) {
      const people = projectPeople(project).map(foldSearch);
      if (!filters.person.every((wanted) => people.some((person) => person.includes(wanted)))) return false;
    }
    if (filters.keyword.length) {
      const haystack = foldSearch((project.tytul || "") + " " + plainText(project.opis));
      if (!filters.keyword.every((wanted) => haystack.includes(wanted))) return false;
    }
    return true;
  }

  function projectRoles(project) {
    return (project.role || []).map((item) => String((item && item.rola) || "").trim()).filter(Boolean);
  }

  function projectPeople(project) {
    const names = [];
    (project.role || []).forEach((item) => names.push(...splitPeople(item && item.inni)));
    (project.tworcy || []).forEach((item) => names.push(...splitPeople(item && item.osoba)));
    return names;
  }

  function uniqueProjectRoles() {
    const seen = new Map();
    data.projekty.forEach((project) => {
      projectRoles(project).forEach((role) => rememberFolded(seen, role));
    });
    return [...seen.values()].sort((a, b) => a.localeCompare(b, "pl"));
  }

  function uniqueProjectPeople() {
    const seen = new Map();
    data.projekty.forEach((project) => {
      projectPeople(project).forEach((person) => rememberFolded(seen, person));
    });
    return [...seen.values()].sort((a, b) => a.localeCompare(b, "pl"));
  }

  function rememberFolded(map, value) {
    const key = foldSearch(value);
    if (key && !map.has(key)) map.set(key, value);
  }

  function splitPeople(value) {
    return String(value || "")
      .split(/[,;/]|\s+oraz\s+|\s+and\s+/i)
      .map((part) => part.trim())
      .filter(Boolean);
  }

  function foldSearch(value) {
    return String(value || "")
      .trim()
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/ł/g, "l");
  }

  function plainText(value) {
    const box = document.createElement("div");
    box.innerHTML = String(value || "");
    return box.textContent || "";
  }

  function projectCountLabel(count) {
    if (count === 1) return "1 projekt";
    if (count % 10 >= 2 && count % 10 <= 4 && (count % 100 < 12 || count % 100 > 14)) {
      return count + " projekty";
    }
    return count + " projektów";
  }

  function addProject() {
    if (!currentTab) {
      setStatus("Najpierw dodaj zakładkę.");
      return;
    }
    const id = "projekt-" + Date.now();
    const project = {
      id,
      zakladka: currentTab,
      zakladki: currentTab ? [currentTab] : [],
      tytul: "",
      opis: "",
      udzial: "",
      role: [{ rola: "", inni: "" }],
      tworcy: [],
      data: "",
      miejsce: "",
      link: "",
      linki: [""],
      zdjecia: [],
      przypiety: false,
    };
    data.projekty.unshift(project);
    openProject(id);
    renderProjects();
  }

  async function copyProject() {
    const source = currentProject();
    if (!source) return;
    readProjectForm(source);
    const id = "projekt-" + Date.now();
    /* kopia nie przejmuje pola ukonczony, więc zaczyna jako projekt w toku */
    const copiedTabs = projectTabIds(source);
    const copy = {
      id,
      zakladka: copiedTabs[0] || source.zakladka || currentTab,
      zakladki: copiedTabs.length ? copiedTabs.slice() : [source.zakladka || currentTab].filter(Boolean),
      tytul: source.tytul ? source.tytul + " (kopia)" : "",
      opis: source.opis || "",
      udzial: source.udzial || "",
      role: (source.role || []).map((item) => ({ rola: item.rola || "", inni: item.inni || "" })),
      tworcy: (source.tworcy || []).map((item) => ({ rola: item.rola || "", osoba: item.osoba || "" })),
      data: source.data || "",
      miejsce: source.miejsce || "",
      link: source.link || "",
      linki: [...(source.linki || [])],
      linkiUkryte: [...(source.linkiUkryte || [])],
      zdjecia: [],
      przypiety: false,
    };
    /* kopia prywatnego projektu zostaje prywatna, bo zapisuje się od razu */
    if (isPrivate(source)) copy.prywatny = true;
    if (!copy.role.length) copy.role = [{ rola: "", inni: "" }];
    if (!copy.linki.length) copy.linki = [""];
    if (!copy.linkiUkryte.length) delete copy.linkiUkryte;
    data.projekty.unshift(copy);
    if (!allTabs && copy.zakladka && !projectInTab(copy, currentTab)) currentTab = copy.zakladka;
    openProject(id);
    let photosOk = true;
    for (const src of source.zdjecia || []) {
      try {
        const fileResponse = await fetch(src);
        if (!fileResponse.ok) throw new Error("plik");
        const blob = await fileResponse.blob();
        const filename = src.split("/").pop() || "zdjecie.jpg";
        const response = await api("/api/zdjecie?projekt=" + encodeURIComponent(id), {
          method: "POST",
          headers: {
            "Content-Type": blob.type || "application/octet-stream",
            "X-Filename": encodeURIComponent(filename),
          },
          body: blob,
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.blad || "plik");
        copy.zdjecia.push(result.sciezka);
        setPhotoCaption(copy, result.sciezka, photoCaption(source, src));
        if (source.zdjecieGlowne === src) copy.zdjecieGlowne = result.sciezka;
        const crop = coverCrop(source, src);
        if (crop) copy.kadrPodgladu = { zdjecie: result.sciezka, x: crop.x, y: crop.y };
      } catch (error) {
        photosOk = false;
      }
    }
    renderPhotos(copy);
    renderProjectSearchOptions();
    const saved = await saveAll();
    if (!saved) return;
    setStatus(
      photosOk
        ? "Skopiowano projekt. Zmień szczegóły i zapisz, jeśli coś poprawisz."
        : "Projekt skopiowany, ale nie udało się skopiować wszystkich zdjęć.",
    );
  }

  function openProject(id) {
    currentId = id;
    const project = data.projekty.find((item) => item.id === id);
    const form = document.getElementById("project-form");
    form.hidden = !project;
    showSaveResult("");
    rememberLocation();
    if (!project) return;
    const openTabs = projectTabIds(project);
    if (openTabs.length && !projectInTab(project, currentTab)) {
      currentTab = project.zakladka && openTabs.includes(project.zakladka) ? project.zakladka : openTabs[0];
      renderTabs();
    }
    document.getElementById("tytul").value = project.tytul || "";
    document.getElementById("opis").innerHTML = Format.toEditorHtml(project.opis || "");
    document.getElementById("data").value = project.data || "";
    renderRoles(project);
    renderCreators(project);
    renderLinks(project);
    document.getElementById("miejsce").value = project.miejsce || "";
    document.getElementById("przypiety").checked = Boolean(project.przypiety);
    document.getElementById("ukonczony").checked = isFinished(project);
    document.getElementById("prywatny").checked = isPrivate(project);
    syncPinAvailability();
    replacePinnedId = null;
    hidePinSwap();
    fillTabChecks(openTabs.length ? openTabs : [project.zakladka || currentTab].filter(Boolean));
    renderPhotos(project);
    renderProjects();
  }

  /* Podpisy leżą obok listy ścieżek: podpisyZdjec = { ścieżka: { opis, autor, rodzaj } }. */
  function cleanCaption(entry) {
    const caption = {
      opis: String((entry && entry.opis) || "").trim(),
      autor: String((entry && entry.autor) || "").trim(),
    };
    const rodzaj = String((entry && entry.rodzaj) || "").trim();
    if (rodzaj) caption.rodzaj = rodzaj;
    return caption;
  }

  function photoCaption(project, src) {
    const map = project.podpisyZdjec;
    const entry = map && typeof map === "object" && Object.prototype.hasOwnProperty.call(map, src) ? map[src] : null;
    return cleanCaption(entry);
  }

  function setPhotoCaption(project, src, caption) {
    const next = cleanCaption(caption);
    const map = {};
    (project.zdjecia || []).forEach((path) => {
      const entry = path === src ? next : photoCaption(project, path);
      if (entry.opis || entry.autor || entry.rodzaj) map[path] = entry;
    });
    if (Object.keys(map).length) project.podpisyZdjec = map;
    else delete project.podpisyZdjec;
  }

  function readPhotoCaptions(project) {
    const root = document.getElementById("photo-list");
    if (root.dataset.project !== project.id) return;
    readPhotoOrder(project);
    root.querySelectorAll(".photo-row").forEach((row) => row._readCaption());
  }

  function photoRows() {
    return [...document.querySelectorAll("#photo-list .photo-row")];
  }

  /* Kolejność bierzemy z listy w panelu. Pliki wgrane w tle, których lista jeszcze nie ma, zostają na końcu. */
  function readPhotoOrder(project) {
    const root = document.getElementById("photo-list");
    if (root.dataset.project !== project.id || !Array.isArray(project.zdjecia)) return;
    const rest = [...project.zdjecia];
    const ordered = [];
    photoRows().forEach((row) => {
      const at = rest.indexOf(row._src);
      if (at >= 0) ordered.push(rest.splice(at, 1)[0]);
    });
    project.zdjecia = ordered.concat(rest);
    clearMissingCover(project);
  }

  /* zdjecieGlowne = ścieżka wybranego zdjęcia na podgląd. Bez tego pola podgląd bierze pierwsze zdjęcie. */
  function clearMissingCover(project) {
    if ("zdjecieGlowne" in project && !(project.zdjecia || []).includes(project.zdjecieGlowne)) {
      delete project.zdjecieGlowne;
    }
    if ("kadrPodgladu" in project && !coverCrop(project, projectCover(project))) delete project.kadrPodgladu;
  }

  function projectCover(project) {
    const images = project.zdjecia || [];
    return images.includes(project.zdjecieGlowne) ? project.zdjecieGlowne : images[0] || "";
  }

  /* kadrPodgladu = { zdjecie, x, y }: object-position w procentach, tylko dla tego jednego pliku.
     Bez tego pola podgląd jest wyśrodkowany. */
  function coverCrop(project, src) {
    const crop = project.kadrPodgladu;
    if (!src || !crop || typeof crop !== "object" || crop.zdjecie !== src) return null;
    const valid = (value) => typeof value === "number" && value >= 0 && value <= 100;
    return valid(crop.x) && valid(crop.y) ? crop : null;
  }

  function setCoverCrop(project, src, x, y) {
    const round = (value) => Math.round(Math.min(100, Math.max(0, value)) * 10) / 10;
    const crop = { zdjecie: src, x: round(x), y: round(y) };
    if (crop.x === 50 && crop.y === 50) delete project.kadrPodgladu;
    else project.kadrPodgladu = crop;
  }

  /* Całe zdjęcie z prostokątem 16:10, takim samym jak podgląd na stronie. */
  function renderCoverCrop(project, src) {
    if (coverCropEditor && coverCropEditor.project === project && coverCropEditor.src === src) return;
    if (coverCropEditor) coverCropEditor.stop();
    coverCropEditor = null;
    const root = document.getElementById("cover-crop");
    const hint = document.getElementById("cover-crop-hint");
    const body = document.getElementById("cover-crop-body");
    const reset = document.getElementById("cover-crop-reset");
    body.replaceChildren();
    reset.hidden = true;
    reset.onclick = null;
    root.hidden = !src;
    if (!src) return;

    const video = isVideoSrc(src);
    const noun = video ? "filmu" : "zdjęcia";
    const editor = { project, src, stop: () => {} };
    coverCropEditor = editor;
    hint.textContent = "Wczytywanie " + noun + "…";

    const media = document.createElement(video ? "video" : "img");
    media.draggable = false;
    if (video) {
      media.muted = true;
      media.playsInline = true;
      media.preload = "auto";
    } else {
      media.alt = "";
    }
    const fail = () => {
      if (coverCropEditor !== editor) return;
      hint.textContent = "Nie udało się wczytać " + noun + ", więc nie można teraz zmienić kadru podglądu.";
    };
    media.addEventListener("error", fail, { once: true });
    media.addEventListener(video ? "loadedmetadata" : "load", () => {
      if (coverCropEditor !== editor) return;
      const width = video ? media.videoWidth : media.naturalWidth;
      const height = video ? media.videoHeight : media.naturalHeight;
      if (!width || !height) {
        fail();
        return;
      }
      build(width / height);
    }, { once: true });
    media.src = src;

    function build(ratio) {
      const tile = 16 / 10;
      // Ułamek szerokości i wysokości, który mieści się w prostokącie.
      let shareX = Math.min(1, tile / ratio);
      let shareY = Math.min(1, ratio / tile);
      const axis = shareX < 0.995 ? "x" : shareY < 0.995 ? "y" : "";
      if (!axis) shareX = shareY = 1;
      const share = axis === "x" ? shareX : shareY;

      const stage = document.createElement("div");
      stage.className = "cover-crop-stage";
      stage.style.aspectRatio = String(ratio);
      stage.style.width = "min(100%, " + Math.round(Math.min(520, 420 * ratio)) + "px)";
      const frame = document.createElement("div");
      frame.className = "cover-crop-frame";
      frame.style.width = shareX * 100 + "%";
      frame.style.height = shareY * 100 + "%";
      stage.append(media, frame);
      body.replaceChildren(stage);

      const current = () => {
        const crop = coverCrop(project, src);
        return crop && axis ? crop[axis] : 50;
      };
      const draw = () => {
        const value = current();
        frame.style.left = (1 - shareX) * value + "%";
        frame.style.top = (1 - shareY) * value + "%";
        if (!axis) return;
        frame.setAttribute("aria-valuenow", String(Math.round(value)));
        reset.disabled = value === 50;
      };
      const moveTo = (value) => {
        if (axis === "x") setCoverCrop(project, src, value, 50);
        else setCoverCrop(project, src, 50, value);
        draw();
      };
      const announce = () => setStatus("Zmieniono kadr podglądu. Zapisz projekt, żeby go zachować.");

      if (!axis) {
        stage.classList.add("is-fixed");
        hint.textContent = (video ? "Ten film ma" : "To zdjęcie ma") + " proporcje 16:10, więc na podglądzie widać całość.";
        draw();
        return;
      }

      hint.textContent = "Przeciągnij ramkę " + (axis === "x" ? "w lewo albo w prawo" : "w górę albo w dół")
        + ", żeby wybrać fragment " + noun + " widoczny na podglądzie projektu. Na stronie projektu "
        + (video ? "film" : "zdjęcie") + " nadal będzie w całości. Kadr zapiszesz przyciskiem „Zapisz projekt”.";
      frame.tabIndex = 0;
      frame.setAttribute("role", "slider");
      frame.setAttribute("aria-label", "Położenie kadru podglądu");
      frame.setAttribute("aria-describedby", "cover-crop-hint");
      frame.setAttribute("aria-orientation", axis === "x" ? "horizontal" : "vertical");
      frame.setAttribute("aria-valuemin", "0");
      frame.setAttribute("aria-valuemax", "100");
      frame.dataset.axis = axis;

      frame.addEventListener("pointerdown", (event) => {
        if (event.button !== 0 || !event.isPrimary) return;
        editor.stop();
        event.preventDefault();
        const box = stage.getBoundingClientRect();
        const travel = (axis === "x" ? box.width : box.height) * (1 - share);
        if (travel <= 0) return;
        const pointerId = event.pointerId;
        const at = (point) => (axis === "x" ? point.clientX + window.scrollX : point.clientY + window.scrollY);
        const start = at(event);
        const from = current();
        const onMove = (move) => {
          if (move.pointerId === pointerId) moveTo(from + ((at(move) - start) / travel) * 100);
        };
        const onUp = (up) => {
          if (up.pointerId === pointerId) editor.stop();
        };
        editor.stop = () => {
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
          window.removeEventListener("pointercancel", onUp);
          frame.classList.remove("is-dragging");
          editor.stop = () => {};
          if (current() !== from) announce();
        };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
        window.addEventListener("pointercancel", onUp);
        frame.setPointerCapture(pointerId);
        frame.classList.add("is-dragging");
      });

      frame.addEventListener("keydown", (event) => {
        const step = event.shiftKey ? 20 : 5;
        const keys = axis === "x" ? { ArrowLeft: -step, ArrowRight: step } : { ArrowUp: -step, ArrowDown: step };
        let next;
        if (event.key in keys) next = current() + keys[event.key];
        else if (event.key === "Home") next = 0;
        else if (event.key === "End") next = 100;
        else return;
        event.preventDefault();
        moveTo(next);
        announce();
      });

      reset.hidden = false;
      reset.onclick = () => {
        moveTo(50);
        announce();
      };
      draw();
    }
  }

  function refreshPhotoRows(project) {
    const rows = photoRows();
    const paths = rows.map((row) => row._src);
    const cover = paths.includes(project.zdjecieGlowne) ? project.zdjecieGlowne : paths[0];
    rows.forEach((row, index) => {
      const name = (isVideoSrc(row._src) ? "Film " : "Zdjęcie ") + (index + 1);
      const main = row._src === cover;
      row.setAttribute("aria-label", name);
      row.classList.toggle("is-main", main && rows.length > 1);
      const up = row.querySelector('[data-photo-move="-1"]');
      const down = row.querySelector('[data-photo-move="1"]');
      if (!up) return;
      row.querySelector(".photo-number").textContent = index + 1;
      up.disabled = index === 0;
      down.disabled = index === rows.length - 1;
      up.setAttribute("aria-label", "Przesuń wyżej: " + name);
      down.setAttribute("aria-label", "Przesuń niżej: " + name);
      row.querySelector("[data-photo-cover]").checked = main;
    });
    // W trakcie przeciągania wiersza kadr czeka, żeby układ strony się nie przesuwał.
    if (!stopPhotoDrag) renderCoverCrop(project, cover || "");
  }

  /* Przestawiamy sąsiednie wiersze, żeby przeciągany wiersz nie tracił wskaźnika ani fokusu. */
  function movePhotoRow(row, to) {
    moveRow(row, to, photoRows());
  }

  function moveRow(row, to, rows) {
    const root = row.parentNode;
    const from = rows.indexOf(row);
    if (from < 0 || to === from || to < 0 || to >= rows.length) return;
    if (to > from) {
      for (let index = from + 1; index <= to; index += 1) root.insertBefore(rows[index], row);
    } else {
      const after = row.nextSibling;
      for (let index = to; index < from; index += 1) root.insertBefore(rows[index], after);
    }
  }

  function commitPhotoOrder(project, row) {
    readPhotoCaptions(project);
    refreshPhotoRows(project);
    const rows = photoRows();
    const text = "Nowa pozycja: " + (rows.indexOf(row) + 1) + " z " + rows.length + ". Zapisz projekt, żeby zachować kolejność.";
    document.getElementById("photo-order-status").textContent = text;
    setStatus(text);
  }

  function photoOrderBar(project, row, src, video) {
    const bar = document.createElement("div");
    bar.className = "photo-order";
    bar.innerHTML = `
      <span class="row-drag photo-drag" title="Przeciągnij, żeby zmienić kolejność" aria-hidden="true">⋮⋮</span>
      <span class="photo-number" aria-hidden="true"></span>
      <button type="button" class="photo-move" data-photo-move="-1" title="Przesuń wyżej">↑</button>
      <button type="button" class="photo-move" data-photo-move="1" title="Przesuń niżej">↓</button>
      <label class="photo-cover" title="Pokaż na podglądzie projektu"><input type="radio" name="photo-cover" data-photo-cover /> ${video ? "Główny na podglądzie" : "Zdjęcie główne"}</label>
    `;
    bar.querySelectorAll("[data-photo-move]").forEach((button) => {
      button.addEventListener("click", () => {
        movePhotoRow(row, photoRows().indexOf(row) + Number(button.dataset.photoMove));
        commitPhotoOrder(project, row);
        const next = button.disabled ? bar.querySelector("[data-photo-move]:not(:disabled)") : button;
        if (next) next.focus();
      });
    });
    bar.querySelector("[data-photo-cover]").addEventListener("change", () => {
      project.zdjecieGlowne = src;
      clearMissingCover(project);
      refreshPhotoRows(project);
      setStatus("Wybrano zdjęcie główne. Zapisz projekt, żeby je zachować.");
    });
    const handle = bar.querySelector(".photo-drag");
    handle.addEventListener("pointerdown", (event) => startPhotoDrag(event, project, row, true));
    handle.addEventListener("contextmenu", (event) => event.preventDefault());
    const media = row.querySelector(".photo img, .photo video");
    media.draggable = false;
    /* myszą można złapać też samą miniaturę; dotyk na miniaturze dalej przewija stronę */
    media.addEventListener("pointerdown", (event) => {
      if (event.pointerType === "mouse") startPhotoDrag(event, project, row, false);
    });
    return bar;
  }

  /* Docelowe miejsce wiersza: górna połowa celu = przed, dolna = za. W siatce liczą się lewa i prawa połowa. */
  function photoDropIndex(row, x, y) {
    const rows = photoRows();
    const from = rows.indexOf(row);
    const rects = rows.map((item) => item.getBoundingClientRect());
    const grid = rects.some((rect, index) => index > 0 && Math.abs(rect.top - rects[index - 1].top) < 2);
    let to = from;
    if (!grid) {
      const middle = (index) => rects[index].top + rects[index].height / 2;
      while (to < rows.length - 1 && y >= middle(to + 1)) to += 1;
      if (to === from) {
        while (to > 0 && y < middle(to - 1)) to -= 1;
      }
      return to;
    }
    let target = -1;
    let best = Infinity;
    rects.forEach((rect, index) => {
      const dx = Math.max(rect.left - x, 0, x - rect.right);
      const dy = Math.max(rect.top - y, 0, y - rect.bottom);
      const distance = dx + dy * 4;
      if (distance < best) {
        best = distance;
        target = index;
      }
    });
    if (target < 0 || target === from) return from;
    const before = x < rects[target].left + rects[target].width / 2;
    to = before ? target : target + 1;
    return to > from ? to - 1 : to;
  }

  function startPhotoDrag(event, project, row, immediate) {
    if (event.button !== 0 || !event.isPrimary || stopPhotoDrag) return;
    event.preventDefault();
    const root = row.parentNode;
    const pointerId = event.pointerId;
    const startX = event.clientX;
    const startY = event.clientY;
    const startIndex = photoRows().indexOf(row);
    let x = startX;
    let y = startY;
    let active = false;
    let moved = false;
    let frame = 0;

    const activate = () => {
      active = true;
      row.classList.add("is-dragging");
      root.classList.add("is-sorting");
    };
    const place = () => {
      const to = photoDropIndex(row, x, y);
      if (to === photoRows().indexOf(row)) return;
      movePhotoRow(row, to);
      refreshPhotoRows(project);
    };
    const scroll = () => {
      frame = requestAnimationFrame(scroll);
      if (!active || !moved) return;
      const edge = Math.min(80, window.innerHeight / 6);
      const box = root.getBoundingClientRect();
      let step = 0;
      if (y < edge && box.top < edge) step = -Math.ceil((edge - Math.max(y, 0)) / 5);
      else if (y > window.innerHeight - edge && box.bottom > window.innerHeight - edge) {
        step = Math.ceil((Math.min(y, window.innerHeight) - (window.innerHeight - edge)) / 5);
      }
      if (!step) return;
      window.scrollBy(0, step);
      place();
    };
    const onMove = (move) => {
      if (move.pointerId !== pointerId) return;
      x = move.clientX;
      y = move.clientY;
      if (!moved && Math.hypot(x - startX, y - startY) < 6) return;
      moved = true;
      if (!active) activate();
      place();
    };
    const stop = (cancel, fromPointerUp) => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("blur", onBlur);
      row.classList.remove("is-dragging");
      root.classList.remove("is-sorting");
      stopPhotoDrag = null;
      /* kliknięcie miniatury bez przesunięcia otwiera podgląd; preventDefault na pointerdown często blokuje click */
      if (fromPointerUp && !cancel && !moved && !active && event.pointerType === "mouse") {
        photoPreviewSkipClick = true;
        openPhotoPreview(photoRows().indexOf(row), row.querySelector(".photo img, .photo video"));
        window.setTimeout(() => { photoPreviewSkipClick = false; }, 0);
      }
      if (moved) {
        photoPreviewSkipClick = true;
        window.setTimeout(() => { photoPreviewSkipClick = false; }, 0);
      }
      if (!active || row.parentNode !== root) return;
      if (cancel) {
        movePhotoRow(row, startIndex);
        refreshPhotoRows(project);
      } else if (photoRows().indexOf(row) !== startIndex) {
        commitPhotoOrder(project, row);
      }
    };
    const onUp = (up) => {
      if (up.pointerId === pointerId) stop(false, true);
    };
    const onCancel = (cancel) => {
      if (cancel.pointerId === pointerId) stop(true);
    };
    const onKey = (key) => {
      if (key.key === "Escape") stop(true);
    };
    const onBlur = () => stop(false);

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey);
    window.addEventListener("blur", onBlur);
    stopPhotoDrag = stop;
    if (immediate) activate();
    frame = requestAnimationFrame(scroll);
  }

  function renderPhotos(project) {
    const root = document.getElementById("photo-list");
    if (stopPhotoDrag) stopPhotoDrag(false);
    closePhotoPreview();
    closePhotoBlur();
    root.replaceChildren();
    root.dataset.project = project.id;
    const sortable = (project.zdjecia || []).length > 1;
    document.getElementById("photo-order-hint").hidden = !sortable;
    document.getElementById("photo-order-status").textContent = "";
    (project.zdjecia || []).forEach((src, index) => {
      const box = document.createElement("div");
      box.className = "photo";
      const media = isVideoSrc(src) ? document.createElement("video") : document.createElement("img");
      media.src = src;
      media.tabIndex = 0;
      media.setAttribute("role", "button");
      media.setAttribute("aria-label", (isVideoSrc(src) ? "Otwórz film " : "Otwórz zdjęcie ") + (index + 1) + " w powiększeniu");
      if (media.tagName === "VIDEO") {
        media.muted = true;
        media.playsInline = true;
        media.preload = "metadata";
      } else {
        media.alt = "";
      }
      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "Usuń";
      remove.addEventListener("click", () => removePhoto(src));
      box.append(media, remove);
      if (!isVideoSrc(src)) box.append(photoEditTools(project, src, index));

      const video = isVideoSrc(src);
      const row = document.createElement("div");
      row.className = "photo-row";
      row.setAttribute("role", "group");
      row.setAttribute("aria-label", (video ? "Film " : "Zdjęcie ") + (index + 1));
      const fields = document.createElement("div");
      fields.className = "photo-fields";
      fields.innerHTML = `
        <label>${video ? "Co jest na filmie" : "Co jest na zdjęciu"} <input data-photo-caption placeholder="np. Sesja nagraniowa w studiu" autocomplete="off" /></label>
        <label>Rodzaj materiału <input data-photo-kind list="photo-kind-options" placeholder="np. Zrzut ekranu" autocomplete="off" /></label>
        <label>${video ? "Autor filmu" : "Autor zdjęcia"} <input data-photo-author placeholder="np. Anna Nowak" autocomplete="off" /></label>
      `;
      const caption = photoCaption(project, src);
      const captionInput = fields.querySelector("[data-photo-caption]");
      const kindInput = fields.querySelector("[data-photo-kind]");
      const authorInput = fields.querySelector("[data-photo-author]");
      captionInput.value = caption.opis;
      kindInput.value = caption.rodzaj || "";
      authorInput.value = caption.autor;
      row._readCaption = () => setPhotoCaption(project, src, {
        opis: captionInput.value,
        autor: authorInput.value,
        rodzaj: kindInput.value,
      });
      /* zapamiętane od razu, żeby dodanie albo usunięcie innego pliku nie zgubiło wpisu */
      fields.addEventListener("input", row._readCaption);
      fields.addEventListener("change", row._readCaption);
      row._src = src;
      row.append(box, fields);
      if (sortable) row.prepend(photoOrderBar(project, row, src, video));
      bindPhotoPreview(row, media);
      root.append(row);
    });
    refreshPhotoRows(project);
  }

  function bindPhotoPreview(row, media) {
    media.addEventListener("click", () => {
      if (photoPreviewSkipClick) return;
      openPhotoPreview(photoRows().indexOf(row), media);
    });
    media.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      openPhotoPreview(photoRows().indexOf(row), media);
    });
  }

  function photoPreviewCaptionText(row) {
    const caption = row.querySelector("[data-photo-caption]");
    const kind = row.querySelector("[data-photo-kind]");
    const author = row.querySelector("[data-photo-author]");
    const parts = [
      caption && caption.value.trim(),
      kind && kind.value.trim(),
      author && author.value.trim(),
    ].filter(Boolean);
    return parts.join(" · ");
  }

  function openPhotoPreview(index, opener) {
    const rows = photoRows();
    if (index < 0 || index >= rows.length) return;
    photoPreviewOpener = opener || rows[index].querySelector(".photo img, .photo video");
    photoPreview.hidden = false;
    document.body.classList.add("photo-preview-open");
    showPhotoPreview(index);
    photoPreviewClose.focus();
  }

  function showPhotoPreview(nextIndex) {
    const rows = photoRows();
    if (!rows.length) {
      closePhotoPreview();
      return;
    }
    photoPreviewIndex = (nextIndex + rows.length) % rows.length;
    const row = rows[photoPreviewIndex];
    const src = row._src;
    const video = isVideoSrc(src);
    const caption = photoPreviewCaptionText(row);
    photoPreviewStage.replaceChildren();
    const media = document.createElement(video ? "video" : "img");
    media.src = src;
    if (video) {
      media.controls = true;
      media.playsInline = true;
      media.preload = "metadata";
    } else {
      media.alt = caption || "Zdjęcie " + (photoPreviewIndex + 1);
    }
    photoPreviewStage.append(media);
    photoPreviewCaption.textContent = caption;
    photoPreviewCaption.hidden = !caption;
    photoPreview.classList.toggle("has-caption", Boolean(caption));
    const many = rows.length > 1;
    photoPreviewPrev.hidden = !many;
    photoPreviewNext.hidden = !many;
    photoPreview.setAttribute("aria-label", (video ? "Film " : "Zdjęcie ") + (photoPreviewIndex + 1) + " z " + rows.length);
  }

  function closePhotoPreview() {
    if (!photoPreview || photoPreview.hidden) return;
    const playing = photoPreviewStage.querySelector("video");
    if (playing) playing.pause();
    photoPreviewStage.replaceChildren();
    photoPreviewCaption.textContent = "";
    photoPreviewCaption.hidden = true;
    photoPreview.classList.remove("has-caption");
    photoPreview.hidden = true;
    document.body.classList.remove("photo-preview-open");
    if (photoPreviewOpener && document.contains(photoPreviewOpener)) photoPreviewOpener.focus();
    photoPreviewOpener = null;
  }

  function onPhotoPreviewKey(event) {
    if (!photoBlur.hidden) {
      if (event.key === "Escape") {
        event.preventDefault();
        closePhotoBlur();
      }
      return;
    }
    if (photoPreview.hidden) return;
    if (event.key === "Escape") {
      event.preventDefault();
      closePhotoPreview();
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      showPhotoPreview(photoPreviewIndex - 1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      showPhotoPreview(photoPreviewIndex + 1);
    }
  }

  function photoEditTools(project, src, index) {
    const tools = document.createElement("div");
    tools.className = "photo-tools";
    const left = document.createElement("button");
    left.type = "button";
    left.dataset.photoRotate = "-1";
    left.title = "Obróć w lewo";
    left.setAttribute("aria-label", "Obróć w lewo zdjęcie " + (index + 1));
    left.textContent = "↺";
    const right = document.createElement("button");
    right.type = "button";
    right.dataset.photoRotate = "1";
    right.title = "Obróć w prawo";
    right.setAttribute("aria-label", "Obróć w prawo zdjęcie " + (index + 1));
    right.textContent = "↻";
    const blur = document.createElement("button");
    blur.type = "button";
    blur.dataset.photoBlur = "1";
    blur.title = "Rozmyj twarz";
    blur.setAttribute("aria-label", "Rozmyj twarz na zdjęciu " + (index + 1));
    blur.textContent = "Rozmyj";
    left.addEventListener("click", () => rotateProjectPhoto(src, -1));
    right.addEventListener("click", () => rotateProjectPhoto(src, 1));
    blur.addEventListener("click", () => openPhotoBlur(src));
    tools.append(left, right, blur);
    return tools;
  }

  function photoFileName(src) {
    return String(src || "").split("/").pop() || "zdjecie.jpg";
  }

  function photoExportType(src) {
    const ext = photoFileName(src).split(".").pop().toLowerCase();
    if (ext === "png") return "image/png";
    if (ext === "webp") return "image/webp";
    return "image/jpeg";
  }

  function loadPhotoImage(src) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("load"));
      image.src = src;
    });
  }

  function canvasToBlob(canvas, src) {
    const type = photoExportType(src);
    const quality = type === "image/jpeg" ? 0.92 : undefined;
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (!blob) {
          reject(new Error("blob"));
          return;
        }
        if (type === "image/webp" && blob.type && blob.type !== "image/webp") {
          canvas.toBlob((fallback) => {
            if (!fallback) reject(new Error("blob"));
            else resolve({ blob: fallback, name: photoFileName(src).replace(/\.webp$/i, ".png") });
          }, "image/png");
          return;
        }
        resolve({ blob, name: photoFileName(src) });
      }, type, quality);
    });
  }

  function remapPhotoPath(project, oldSrc, newSrc) {
    project.zdjecia = (project.zdjecia || []).map((path) => (path === oldSrc ? newSrc : path));
    if (project.zdjecieGlowne === oldSrc) project.zdjecieGlowne = newSrc;
    if (project.kadrPodgladu && project.kadrPodgladu.zdjecie === oldSrc) {
      project.kadrPodgladu = {
        zdjecie: newSrc,
        x: project.kadrPodgladu.x,
        y: project.kadrPodgladu.y,
      };
    }
    if (project.podpisyZdjec && typeof project.podpisyZdjec === "object"
      && Object.prototype.hasOwnProperty.call(project.podpisyZdjec, oldSrc)) {
      project.podpisyZdjec[newSrc] = project.podpisyZdjec[oldSrc];
      delete project.podpisyZdjec[oldSrc];
    }
  }

  async function uploadEditedPhoto(project, oldSrc, blob, filename) {
    const response = await api("/api/zdjecie?projekt=" + encodeURIComponent(project.id), {
      method: "POST",
      headers: {
        "Content-Type": blob.type || "application/octet-stream",
        "X-Filename": encodeURIComponent(filename),
      },
      body: blob,
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.blad || "upload");
    remapPhotoPath(project, oldSrc, result.sciezka);
    return result.sciezka;
  }

  function setPhotoRowBusy(src, busy) {
    photoRows().forEach((row) => {
      if (row._src === src) row.classList.toggle("is-busy", busy);
    });
  }

  async function rotateProjectPhoto(src, direction) {
    const project = currentProject();
    if (!project || photoEditBusy || isVideoSrc(src)) return;
    photoEditBusy = true;
    setPhotoRowBusy(src, true);
    setStatus("Obracanie zdjęcia…");
    try {
      readProjectForm(project);
      const image = await loadPhotoImage(src);
      const canvas = document.createElement("canvas");
      canvas.width = image.naturalHeight;
      canvas.height = image.naturalWidth;
      const ctx = canvas.getContext("2d");
      if (direction < 0) {
        ctx.translate(0, canvas.height);
        ctx.rotate(-Math.PI / 2);
      } else {
        ctx.translate(canvas.width, 0);
        ctx.rotate(Math.PI / 2);
      }
      ctx.drawImage(image, 0, 0);
      const exported = await canvasToBlob(canvas, src);
      await uploadEditedPhoto(project, src, exported.blob, exported.name);
      renderPhotos(project);
      renderProjects();
      const saved = await saveAll();
      if (saved) setStatus("Obrócono zdjęcie i zapisano projekt. Poprzedni plik został na dysku.");
    } catch (error) {
      setStatus("Nie udało się obrócić zdjęcia.");
      setPhotoRowBusy(src, false);
    } finally {
      photoEditBusy = false;
    }
  }

  function blurRadiusFor(width, height, intensity) {
    const base = Math.max(10, Math.round(Math.min(width, height) / 28));
    const strength = Number(intensity);
    const scale = Number.isFinite(strength) ? Math.max(10, Math.min(100, strength)) / 50 : 1;
    return Math.max(2, Math.round(base * scale));
  }

  function brushRadiusFor(width, height, size) {
    const base = Math.max(16, Math.round(Math.min(width, height) / 18));
    const value = Number(size);
    const scale = Number.isFinite(value) ? Math.max(10, Math.min(100, value)) / 50 : 1;
    return Math.max(4, Math.round(base * scale));
  }

  function syncPhotoBlurControls() {
    photoBlurSizeValue.textContent = photoBlurSize.value;
    photoBlurIntensityValue.textContent = photoBlurIntensity.value;
  }

  function resetPhotoBlurControls() {
    photoBlurSize.value = "50";
    photoBlurIntensity.value = "50";
    syncPhotoBlurControls();
  }

  function applyBlurPatch(target, source, clip, intensity) {
    const ctx = target.getContext("2d");
    const patch = document.createElement("canvas");
    patch.width = target.width;
    patch.height = target.height;
    const patchCtx = patch.getContext("2d");
    patchCtx.filter = "blur(" + blurRadiusFor(target.width, target.height, intensity) + "px)";
    patchCtx.drawImage(source, 0, 0);
    ctx.save();
    clip(ctx);
    ctx.drawImage(patch, 0, 0);
    ctx.restore();
  }

  function redrawPhotoBlur() {
    const state = photoBlurState;
    if (!state) return;
    const ctx = photoBlurCanvas.getContext("2d");
    ctx.clearRect(0, 0, photoBlurCanvas.width, photoBlurCanvas.height);
    ctx.drawImage(state.base, 0, 0);
    state.ops.forEach((op) => {
      applyBlurPatch(photoBlurCanvas, state.baseAfter(op, state), (clipCtx) => {
        clipCtx.beginPath();
        if (op.type === "rect") {
          clipCtx.rect(op.x, op.y, op.w, op.h);
        } else {
          op.points.forEach((point) => {
            clipCtx.moveTo(point.x + op.radius, point.y);
            clipCtx.arc(point.x, point.y, op.radius, 0, Math.PI * 2);
          });
        }
        clipCtx.clip();
      }, op.intensity);
    });
    if (state.draft) drawPhotoBlurDraft(ctx, state.draft);
    photoBlurUndo.disabled = !state.ops.length;
  }

  function drawPhotoBlurDraft(ctx, draft) {
    ctx.save();
    ctx.strokeStyle = "#d97724";
    ctx.lineWidth = Math.max(2, Math.round(Math.min(photoBlurCanvas.width, photoBlurCanvas.height) / 220));
    if (draft.type === "rect") {
      ctx.strokeRect(draft.x + 0.5, draft.y + 0.5, draft.w, draft.h);
    } else if (draft.points.length) {
      ctx.fillStyle = "rgba(217, 119, 36, 0.28)";
      draft.points.forEach((point) => {
        ctx.beginPath();
        ctx.arc(point.x, point.y, draft.radius, 0, Math.PI * 2);
        ctx.fill();
      });
    }
    ctx.restore();
  }

  function photoBlurPoint(event) {
    const box = photoBlurCanvas.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * photoBlurCanvas.width;
    const y = ((event.clientY - box.top) / box.height) * photoBlurCanvas.height;
    return {
      x: Math.min(photoBlurCanvas.width, Math.max(0, x)),
      y: Math.min(photoBlurCanvas.height, Math.max(0, y)),
    };
  }

  function setPhotoBlurMode(mode) {
    if (!photoBlurState) return;
    photoBlurState.mode = mode === "paint" ? "paint" : "rect";
    photoBlur.classList.toggle("is-paint", photoBlurState.mode === "paint");
    photoBlurRect.setAttribute("aria-pressed", String(photoBlurState.mode === "rect"));
    photoBlurPaint.setAttribute("aria-pressed", String(photoBlurState.mode === "paint"));
    photoBlurRect.classList.toggle("is-on", photoBlurState.mode === "rect");
    photoBlurPaint.classList.toggle("is-on", photoBlurState.mode === "paint");
  }

  async function openPhotoBlur(src) {
    const project = currentProject();
    if (!project || photoEditBusy || isVideoSrc(src)) return;
    closePhotoPreview();
    setStatus("Wczytywanie zdjęcia do rozmycia…");
    try {
      const image = await loadPhotoImage(src);
      photoBlurCanvas.width = image.naturalWidth;
      photoBlurCanvas.height = image.naturalHeight;
      const base = document.createElement("canvas");
      base.width = image.naturalWidth;
      base.height = image.naturalHeight;
      base.getContext("2d").drawImage(image, 0, 0);
      photoBlurState = {
        src,
        projectId: project.id,
        base,
        ops: [],
        mode: "rect",
        draft: null,
        pointerId: null,
        start: null,
        baseAfter: (op, state) => {
          const canvas = document.createElement("canvas");
          canvas.width = state.base.width;
          canvas.height = state.base.height;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(state.base, 0, 0);
          const index = state.ops.indexOf(op);
          state.ops.slice(0, index).forEach((earlier) => {
            applyBlurPatch(canvas, canvas, (clipCtx) => {
              clipCtx.beginPath();
              if (earlier.type === "rect") clipCtx.rect(earlier.x, earlier.y, earlier.w, earlier.h);
              else earlier.points.forEach((point) => {
                clipCtx.moveTo(point.x + earlier.radius, point.y);
                clipCtx.arc(point.x, point.y, earlier.radius, 0, Math.PI * 2);
              });
              clipCtx.clip();
            }, earlier.intensity);
          });
          return canvas;
        },
      };
      photoBlur.hidden = false;
      document.body.classList.add("photo-blur-open");
      setPhotoBlurMode("rect");
      resetPhotoBlurControls();
      redrawPhotoBlur();
      photoBlurCancel.focus();
      setStatus("");
    } catch (error) {
      setStatus("Nie udało się otworzyć zdjęcia do rozmycia.");
    }
  }

  function closePhotoBlur() {
    if (!photoBlur || photoBlur.hidden) {
      photoBlurState = null;
      return;
    }
    if (photoBlurState && photoBlurState.pointerId != null) {
      window.removeEventListener("pointermove", onPhotoBlurPointerMove);
      window.removeEventListener("pointerup", onPhotoBlurPointerUp);
      window.removeEventListener("pointercancel", onPhotoBlurPointerUp);
    }
    photoBlur.hidden = true;
    document.body.classList.remove("photo-blur-open");
    photoBlur.classList.remove("is-paint");
    photoBlurState = null;
    photoBlurUndo.disabled = true;
  }

  function undoPhotoBlur() {
    if (!photoBlurState || !photoBlurState.ops.length) return;
    photoBlurState.ops.pop();
    photoBlurState.draft = null;
    redrawPhotoBlur();
  }

  function onPhotoBlurPointerDown(event) {
    if (!photoBlurState || event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    const point = photoBlurPoint(event);
    photoBlurState.pointerId = event.pointerId;
    photoBlurState.start = point;
    if (photoBlurState.mode === "paint") {
      photoBlurState.draft = {
        type: "paint",
        radius: brushRadiusFor(photoBlurCanvas.width, photoBlurCanvas.height, photoBlurSize.value),
        intensity: Number(photoBlurIntensity.value),
        points: [point],
      };
    } else {
      photoBlurState.draft = {
        type: "rect",
        x: point.x,
        y: point.y,
        w: 0,
        h: 0,
        intensity: Number(photoBlurIntensity.value),
      };
    }
    window.addEventListener("pointermove", onPhotoBlurPointerMove);
    window.addEventListener("pointerup", onPhotoBlurPointerUp);
    window.addEventListener("pointercancel", onPhotoBlurPointerUp);
    redrawPhotoBlur();
  }

  function onPhotoBlurPointerMove(event) {
    if (!photoBlurState || event.pointerId !== photoBlurState.pointerId || !photoBlurState.draft) return;
    const point = photoBlurPoint(event);
    if (photoBlurState.draft.type === "paint") {
      const last = photoBlurState.draft.points[photoBlurState.draft.points.length - 1];
      if (!last || Math.hypot(point.x - last.x, point.y - last.y) >= 3) {
        photoBlurState.draft.points.push(point);
      }
    } else {
      const start = photoBlurState.start;
      photoBlurState.draft.x = Math.min(start.x, point.x);
      photoBlurState.draft.y = Math.min(start.y, point.y);
      photoBlurState.draft.w = Math.abs(point.x - start.x);
      photoBlurState.draft.h = Math.abs(point.y - start.y);
    }
    redrawPhotoBlur();
  }

  function onPhotoBlurPointerUp(event) {
    if (!photoBlurState || event.pointerId !== photoBlurState.pointerId) return;
    window.removeEventListener("pointermove", onPhotoBlurPointerMove);
    window.removeEventListener("pointerup", onPhotoBlurPointerUp);
    window.removeEventListener("pointercancel", onPhotoBlurPointerUp);
    const draft = photoBlurState.draft;
    photoBlurState.pointerId = null;
    photoBlurState.start = null;
    photoBlurState.draft = null;
    if (draft && draft.type === "rect" && draft.w >= 4 && draft.h >= 4) {
      photoBlurState.ops.push(draft);
    } else if (draft && draft.type === "paint" && draft.points.length) {
      photoBlurState.ops.push(draft);
    }
    redrawPhotoBlur();
  }

  async function applyPhotoBlur() {
    const project = currentProject();
    const state = photoBlurState;
    if (!project || !state || photoEditBusy) return;
    if (!state.ops.length) {
      setStatus("Najpierw zaznacz obszar do rozmycia.");
      return;
    }
    photoEditBusy = true;
    photoBlurApply.disabled = true;
    setStatus("Zapisywanie rozmycia…");
    try {
      readProjectForm(project);
      photoBlurState.draft = null;
      redrawPhotoBlur();
      const exported = await canvasToBlob(photoBlurCanvas, state.src);
      await uploadEditedPhoto(project, state.src, exported.blob, exported.name);
      closePhotoBlur();
      renderPhotos(project);
      renderProjects();
      const saved = await saveAll();
      if (saved) setStatus("Rozmyto zdjęcie i zapisano projekt. Poprzedni plik został na dysku.");
    } catch (error) {
      setStatus("Nie udało się zapisać rozmycia.");
    } finally {
      photoEditBusy = false;
      photoBlurApply.disabled = false;
    }
  }

  function currentProject() {
    return data.projekty.find((item) => item.id === currentId);
  }

  function readProjectForm(project) {
    project.tytul = document.getElementById("tytul").value.trim();
    project.opis = Format.sanitize(document.getElementById("opis").innerHTML);
    project.role = [...document.querySelectorAll("#role-list .role-item")].map((box) => ({
      rola: box.querySelector("[data-role]").value.trim(),
      inni: box.querySelector("[data-role-others]").value.trim(),
    })).filter((item) => item.rola || item.inni);
    project.tworcy = [...document.querySelectorAll("#creator-list .creator-item")].map((box) => ({
      rola: box.querySelector("[data-creator-role]").value.trim(),
      osoba: box.querySelector("[data-creator-name]").value.trim(),
    })).filter((item) => item.rola || item.osoba);
    project.udzial = formatUdzial(project.role);
    project.data = document.getElementById("data").value.trim();
    project.miejsce = document.getElementById("miejsce").value.trim();
    writeLinkRows(project, readLinkRows().filter((row) => row.url));
    writeProjectTabs(project, readTabChecks());
    project.przypiety = document.getElementById("przypiety").checked;
    if (document.getElementById("ukonczony").checked) project.ukonczony = true;
    else delete project.ukonczony;
    if (document.getElementById("prywatny").checked) {
      project.prywatny = true;
      project.przypiety = false;
    } else {
      delete project.prywatny;
    }
    readPhotoCaptions(project);
  }

  async function saveProject() {
    const project = currentProject();
    if (!project) return;
    readProjectForm(project);
    if (!project.tytul) {
      setStatus("Projekt potrzebuje tytułu.");
      return;
    }
    if (!projectTabIds(project).length) {
      setStatus("Projekt musi zostać w co najmniej jednej zakładce.");
      return;
    }
    if (project.przypiety) {
      const pinned = otherPinned(project.id);
      if (pinned.length >= 3) {
        const replacement = pinned.find((item) => item.id === replacePinnedId);
        if (!replacement) {
          showPinSwap(pinned);
          setStatus("Wybierz projekt, który ma ustąpić miejsca na stronie głównej.");
          return;
        }
        replacement.przypiety = false;
      }
    } else {
      replacePinnedId = null;
      hidePinSwap();
    }
    await saveAll();
    replacePinnedId = null;
    hidePinSwap();
    if (!allTabs && !projectInTab(project, currentTab)) currentTab = project.zakladka;
    renderTabs();
    renderProjectSearchOptions();
    renderProjects();
  }

  async function uploadPhotos(event) {
    const project = currentProject();
    const files = [...event.target.files];
    event.target.value = "";
    if (!project || !files.length) return;
    readProjectForm(project);
    for (const file of files) {
      let response;
      try {
        response = await api("/api/zdjecie?projekt=" + encodeURIComponent(project.id), {
          method: "POST",
          headers: {
            "Content-Type": file.type || "application/octet-stream",
            // Nazwa z polskimi znakami nie mieści się w nagłówku HTTP, więc jest zakodowana.
            "X-Filename": encodeURIComponent(file.name),
          },
          body: file,
        });
      } catch (error) {
        setStatus("Nie udało się dodać pliku „" + file.name + "”.");
        return;
      }
      const result = await response.json();
      if (!response.ok) {
        setStatus(result.blad || "Nie udało się dodać pliku.");
        return;
      }
      project.zdjecia.push(result.sciezka);
    }
    readPhotoCaptions(project);
    renderPhotos(project);
    renderProjects();
    await saveAll();
  }

  function photoUsedElsewhere(src, projectId) {
    return data.projekty.some((project) => project.id !== projectId && (project.zdjecia || []).includes(src));
  }

  async function removePhoto(src) {
    const project = currentProject();
    if (!project) return;
    if (!photoUsedElsewhere(src, project.id)) {
      await api("/api/zdjecie/usun", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sciezka: src }),
      });
    }
    readPhotoCaptions(project);
    project.zdjecia = project.zdjecia.filter((item) => item !== src);
    clearMissingCover(project);
    setPhotoCaption(project, src, {});
    renderPhotos(project);
    renderProjects();
    await saveAll();
  }

  async function deleteProject() {
    const project = currentProject();
    if (!project) return;
    if (!confirm("Usunąć ten projekt z portfolio?")) return;
    for (const src of project.zdjecia || []) {
      if (photoUsedElsewhere(src, project.id)) continue;
      await api("/api/zdjecie/usun", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sciezka: src }),
      });
    }
    data.projekty = data.projekty.filter((item) => item.id !== project.id);
    currentId = null;
    document.getElementById("project-form").hidden = true;
    rememberLocation();
    renderProjectSearchOptions();
    renderProjects();
    await saveAll();
  }

  async function saveAll() {
    collect();
    if (data.projekty.some(isPrivate) && !(await checkPrivateSupport())) {
      setStatus("Nie zapisano. " + PRIVATE_RESTART);
      return false;
    }
    const response = await api("/api/tresc", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    const result = await response.json();
    setStatus(response.ok ? "Zapisane." : result.blad || "Nie udało się zapisać.");
    // Serwer uruchomiony przed dodaniem justowania usuwa je przy zapisie.
    const texts = [data.profil.lead, ...(data.profil.oMnie || []), ...data.projekty.map((project) => project.opis)];
    if (response.ok && !result.justowanie && texts.some((text) => String(text || "").includes(JUSTIFIED))) {
      setStatus("Zapisane bez justowania. Uruchom ponownie serwer panelu, zaloguj się i wyjustuj tekst jeszcze raz.");
    }
    return response.ok;
  }

  function normalizeProject(project) {
    if (!Array.isArray(project.role) || !project.role.length) {
      project.role = splitUdzial(project.udzial);
    }
    if (!project.role.length) project.role = [{ rola: "", inni: "" }];
    if (!Array.isArray(project.tworcy)) project.tworcy = [];
    if (isPrivate(project)) project.przypiety = false;
    const tabs = projectTabIds(project);
    if (tabs.length && !project.zakladka) project.zakladka = tabs[0];
    if (!Array.isArray(project.linki) || !project.linki.length) {
      project.linki = project.link ? [project.link] : [""];
    }
    const links = new Set(project.linki.map((item) => String(item || "").trim()).filter(Boolean));
    const hidden = [];
    if (Array.isArray(project.linkiUkryte)) {
      for (const item of project.linkiUkryte) {
        const url = String(item || "").trim();
        if (url && links.has(url) && !hidden.includes(url)) hidden.push(url);
      }
    }
    if (hidden.length) project.linkiUkryte = hidden;
    else delete project.linkiUkryte;
  }

  function splitUdzial(value) {
    const source = String(value || "").trim();
    if (!source) return [];
    const parts = [];
    let current = "";
    let depth = 0;
    for (let index = 0; index < source.length; index += 1) {
      const char = source[index];
      if (char === "(") depth += 1;
      if (char === ")") depth = Math.max(0, depth - 1);
      const rest = source.slice(index).toLowerCase();
      const separator = depth === 0 && (
        char === "," || char === ";" || char === "/" ||
        rest.startsWith(" oraz ") || rest.startsWith(" and ")
      );
      if (separator) {
        if (current.trim()) parts.push(parseRolePart(current));
        current = "";
        if (rest.startsWith(" oraz ")) index += 5;
        if (rest.startsWith(" and ")) index += 4;
        continue;
      }
      current += char;
    }
    if (current.trim()) parts.push(parseRolePart(current));
    return parts;
  }

  function parseRolePart(value) {
    const text = String(value || "").trim();
    const match = text.match(/^(.*?)\s*\((.*)\)\s*$/);
    if (match) return { rola: match[1].trim(), inni: match[2].trim() };
    return { rola: text, inni: "" };
  }

  function formatUdzial(rows) {
    return (rows || [])
      .map((item) => {
        const role = String(item.rola || "").trim();
        const others = String(item.inni || "").trim();
        if (role && others) return role + " (" + others + ")";
        if (role) return role;
        if (others) return "(" + others + ")";
        return "";
      })
      .filter(Boolean)
      .join(", ");
  }

  function renderRoles(project) {
    const root = document.getElementById("role-list");
    if (stopListDrag) stopListDrag(true);
    root.replaceChildren();
    const rows = project.role && project.role.length ? project.role : [{ rola: "", inni: "" }];
    rows.forEach((item) => {
      const box = document.createElement("div");
      box.className = "role-item";
      box.innerHTML = `
        ${rowOrderControls()}
        <label>Rola <input data-role placeholder="np. Reżyser dźwięku" /></label>
        <label>Osoby, które też to robiły <input data-role-others placeholder="np. Jan Kowalski, Anna Nowak" /></label>
        <button type="button" class="danger">Usuń</button>
      `;
      box.querySelector("[data-role]").value = item.rola || "";
      box.querySelector("[data-role-others]").value = item.inni || "";
      root.append(box);
    });
    bindListOrder(root, project, "Rola", () => renderRoles(project));
  }

  function rowOrderControls() {
    return `
      <div class="row-order">
        <button type="button" class="row-drag" aria-label="Przeciągnij, żeby zmienić kolejność" title="Przeciągnij, żeby zmienić kolejność">⋮⋮</button>
        <button type="button" class="row-move" data-row-move="-1" title="Przesuń wyżej">↑</button>
        <button type="button" class="row-move" data-row-move="1" title="Przesuń niżej">↓</button>
      </div>
    `;
  }

  function refreshListRows(root, label) {
    const rows = [...root.children];
    rows.forEach((row, index) => {
      const name = label + " " + (index + 1);
      const up = row.querySelector('[data-row-move="-1"]');
      const down = row.querySelector('[data-row-move="1"]');
      up.disabled = index === 0;
      down.disabled = index === rows.length - 1;
      up.setAttribute("aria-label", "Przesuń wyżej: " + name);
      down.setAttribute("aria-label", "Przesuń niżej: " + name);
    });
  }

  function commitListOrder(root, project, label, row, to) {
    moveRow(row, to, [...root.children]);
    readProjectForm(project);
    refreshListRows(root, label);
    setStatus("Nowa pozycja: " + (to + 1) + " z " + root.children.length + ". Zapisz projekt, żeby zachować kolejność.");
  }

  function bindListOrder(root, project, label, onEmpty) {
    [...root.children].forEach((row) => {
      row.querySelectorAll("[data-row-move]").forEach((button) => {
        button.addEventListener("click", () => {
          const rows = [...root.children];
          const to = rows.indexOf(row) + Number(button.dataset.rowMove);
          if (to < 0 || to >= rows.length) return;
          commitListOrder(root, project, label, row, to);
          const next = button.disabled ? row.querySelector("[data-row-move]:not(:disabled)") : button;
          if (next) next.focus();
        });
      });
      /* Usuwamy ten konkretny wiersz, bo po przestawieniu jego numer z chwili rysowania już nie pasuje. */
      row.querySelector(".danger").addEventListener("click", () => {
        row.remove();
        readProjectForm(project);
        if (!root.children.length && onEmpty) onEmpty();
        else refreshListRows(root, label);
      });
      const handle = row.querySelector(".row-drag");
      handle.addEventListener("pointerdown", (event) => startListDrag(event, root, project, label, row));
      handle.addEventListener("contextmenu", (event) => event.preventDefault());
    });
    refreshListRows(root, label);
  }

  /* Podczas przeciągania wiersze przesuwa tylko transform. Wymiary czytamy raz, a DOM zmienia się po puszczeniu. */
  function startListDrag(event, root, project, label, row) {
    if (event.button !== 0 || !event.isPrimary || stopListDrag) return;
    event.preventDefault();
    const rows = [...root.children];
    if (rows.length < 2) return;
    const handle = event.currentTarget;
    const pointerId = event.pointerId;
    const startY = event.clientY;
    const startScroll = window.scrollY;
    const height = window.innerHeight;
    const edge = Math.min(80, height / 6);
    const boxes = rows.map((item) => {
      const rect = item.getBoundingClientRect();
      return { top: rect.top + startScroll, bottom: rect.bottom + startScroll, height: rect.height };
    });
    const from = rows.indexOf(row);
    const box = boxes[from];
    const listTop = boxes[0].top;
    const listBottom = boxes[boxes.length - 1].bottom;
    const gap = boxes[1].top - boxes[0].bottom;
    const shift = box.height + gap;
    const middle = (index) => boxes[index].top + boxes[index].height / 2;
    let y = startY;
    let to = from;
    let moved = false;
    let frame = 0;

    const place = () => {
      const offset = Math.min(Math.max(y - startY + window.scrollY - startScroll, listTop - box.top), listBottom - box.bottom);
      row.style.transform = "translate3d(0, " + offset + "px, 0)";
      let next = from;
      while (next < rows.length - 1 && box.bottom + offset > middle(next + 1)) next += 1;
      if (next === from) {
        while (next > 0 && box.top + offset < middle(next - 1)) next -= 1;
      }
      if (next === to) return;
      to = next;
      rows.forEach((item, index) => {
        if (index === from) return;
        let by = 0;
        if (index > from && index <= to) by = -shift;
        else if (index < from && index >= to) by = shift;
        const value = by ? "translate3d(0, " + by + "px, 0)" : "";
        if (item.style.transform !== value) item.style.transform = value;
      });
    };
    const scrollStep = () => {
      if (!moved) return 0;
      if (y < edge && y < startY && listTop - window.scrollY < edge) return -Math.ceil((edge - Math.max(y, 0)) / 5);
      if (y > height - edge && y > startY && listBottom - window.scrollY > height - edge) {
        return Math.ceil((Math.min(y, height) - (height - edge)) / 5);
      }
      return 0;
    };
    const tick = () => {
      frame = 0;
      const step = scrollStep();
      let scrolling = false;
      if (step) {
        const before = window.scrollY;
        window.scrollBy(0, step);
        scrolling = window.scrollY !== before;
      }
      place();
      if (scrolling) schedule();
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(tick);
    };
    const onMove = (move) => {
      if (move.pointerId !== pointerId) return;
      if (move.pointerType === "mouse" && move.buttons === 0) {
        stop(false);
        return;
      }
      y = move.clientY;
      if (!moved && Math.abs(y - startY) < 4) return;
      moved = true;
      schedule();
    };
    const stop = (cancel) => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("scroll", schedule);
      stopListDrag = null;
      if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId);
      if (!cancel && moved) place();
      row.classList.remove("is-dragging");
      root.classList.remove("is-sorting");
      rows.forEach((item) => { item.style.transform = ""; });
      if (!cancel && to !== from && row.parentNode === root) commitListOrder(root, project, label, row, to);
    };
    const onUp = (up) => {
      if (up.pointerId !== pointerId) return;
      if (moved) y = up.clientY;
      stop(false);
    };
    const onCancel = (cancel) => {
      if (cancel.pointerId === pointerId) stop(true);
    };
    const onKey = (key) => {
      if (key.key === "Escape") stop(true);
    };
    const onBlur = () => stop(false);

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey);
    window.addEventListener("blur", onBlur);
    window.addEventListener("scroll", schedule, { passive: true });
    stopListDrag = stop;
    handle.setPointerCapture(pointerId);
    root.classList.add("is-sorting");
    row.classList.add("is-dragging");
  }

  function renderCreators(project) {
    const root = document.getElementById("creator-list");
    if (stopListDrag) stopListDrag(true);
    root.replaceChildren();
    (project.tworcy || []).forEach((item) => {
      const box = document.createElement("div");
      box.className = "creator-item";
      box.innerHTML = `
        ${rowOrderControls()}
        <label>Funkcja <input data-creator-role placeholder="np. Reżyser" /></label>
        <label>Imię i nazwisko <input data-creator-name /></label>
        <button type="button" class="danger">Usuń</button>
      `;
      box.querySelector("[data-creator-role]").value = item.rola || "";
      box.querySelector("[data-creator-name]").value = item.osoba || "";
      root.append(box);
    });
    bindListOrder(root, project, "Osoba");
  }

  function hiddenLinks(project) {
    return new Set((Array.isArray(project.linkiUkryte) ? project.linkiUkryte : [])
      .map((item) => String(item || "").trim())
      .filter(Boolean));
  }

  function readLinkRows() {
    return [...document.querySelectorAll("#link-list .link-item")].map((box) => ({
      url: box.querySelector("[data-link]").value.trim(),
      hidden: Boolean(box.querySelector("[data-link-hidden]") && box.querySelector("[data-link-hidden]").checked),
    }));
  }

  function writeLinkRows(project, rows) {
    project.linki = rows.map((row) => row.url);
    const hidden = [];
    for (const row of rows) {
      if (row.url && row.hidden && !hidden.includes(row.url)) hidden.push(row.url);
    }
    if (hidden.length) project.linkiUkryte = hidden;
    else delete project.linkiUkryte;
    project.link = project.linki.find((url) => url && !hidden.includes(url)) || "";
  }

  function renderLinks(project) {
    const root = document.getElementById("link-list");
    root.replaceChildren();
    const rows = project.linki && project.linki.length ? project.linki : [""];
    const hidden = hiddenLinks(project);
    rows.forEach((value, index) => {
      const url = String(value || "");
      const isHidden = Boolean(url.trim() && hidden.has(url.trim()));
      const box = document.createElement("div");
      box.className = isHidden ? "link-item is-hidden" : "link-item";
      box.innerHTML = `
        <label>Link <input data-link placeholder="https://" /></label>
        <label class="check link-hide"><input type="checkbox" data-link-hidden /> Ukryj na stronie</label>
        <button type="button" class="danger">Usuń</button>
      `;
      box.querySelector("[data-link]").value = url;
      const hide = box.querySelector("[data-link-hidden]");
      hide.checked = isHidden;
      hide.addEventListener("change", () => {
        box.classList.toggle("is-hidden", hide.checked);
      });
      box.querySelector("button").addEventListener("click", () => {
        const next = readLinkRows();
        next.splice(index, 1);
        if (!next.length) next.push({ url: "", hidden: false });
        writeLinkRows(project, next);
        renderLinks(project);
      });
      root.append(box);
    });
  }

  function otherPinned(projectId) {
    return data.projekty.filter((item) => item.przypiety && !isPrivate(item) && item.id !== projectId);
  }

  function syncPinAvailability() {
    const pin = document.getElementById("przypiety");
    const hidden = document.getElementById("prywatny").checked;
    if (hidden) pin.checked = false;
    pin.disabled = hidden;
    pin.parentElement.title = hidden ? "Prywatnego projektu nie można pokazać na stronie głównej." : "";
  }

  function onPrivateToggle() {
    const box = document.getElementById("prywatny");
    if (box.checked && !privateSupported) {
      box.checked = false;
      setStatus(PRIVATE_RESTART);
      return;
    }
    const wasPinned = document.getElementById("przypiety").checked;
    syncPinAvailability();
    if (!box.checked) return;
    replacePinnedId = null;
    hidePinSwap();
    if (wasPinned) setStatus("Projekt nie będzie już przypięty na stronie głównej. Zapisz projekt.");
  }

  function onPinToggle() {
    const project = currentProject();
    const checked = document.getElementById("przypiety").checked;
    if (!project || !checked) {
      replacePinnedId = null;
      hidePinSwap();
      return;
    }
    const pinned = otherPinned(project.id);
    if (pinned.length >= 3) showPinSwap(pinned);
    else hidePinSwap();
  }

  function showPinSwap(pinned) {
    const box = document.getElementById("pin-swap");
    const list = document.getElementById("pin-swap-list");
    box.hidden = false;
    list.replaceChildren();
    pinned.forEach((item) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = item.tytul || "Bez tytułu";
      button.classList.toggle("is-on", item.id === replacePinnedId);
      button.addEventListener("click", () => {
        replacePinnedId = item.id;
        showPinSwap(pinned);
        setStatus("Ten projekt zastąpi: " + (item.tytul || "Bez tytułu") + ". Zapisz projekt.");
      });
      list.append(button);
    });
  }

  function hidePinSwap() {
    document.getElementById("pin-swap").hidden = true;
    document.getElementById("pin-swap-list").replaceChildren();
  }

  function cancelPinSwap() {
    replacePinnedId = null;
    document.getElementById("przypiety").checked = false;
    hidePinSwap();
    setStatus("Przypięcie anulowane.");
  }

  function isVideoSrc(src) {
    return /\.(mp4|webm|mov)$/i.test(String(src || ""));
  }

  function setStatus(text) {
    status.textContent = text;
    showSaveResult("");
  }

  /* Ten sam wynik zapisu obok obu przycisków „Zapisz projekt”. */
  function showSaveResult(text) {
    document.querySelectorAll("[data-save-result]").forEach((node) => {
      node.textContent = text;
    });
  }
})();
