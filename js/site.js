(async function () {
  const i18n = window.I18N;
  let profil = {};
  let kontakt = {};
  let projekty = [];
  let sprzet = [];
  let zakladki = [];
  let podpisy = {};
  let aktywnaZakladka = "wszystko";
  let aktywnaRola = "";
  let sortowanie = "najnowsze";
  let widok = "kafelki";
  let renderId = 0;
  let heroTimer = null;
  const soundcloudResolved = new Map();
  const soundcloudPending = new Map();

  try {
    const response = await fetch("dane/tresc.json", { cache: "no-store" });
    const data = await response.json();
    profil = data.profil || {};
    kontakt = normalizeKontakt(data.kontakt);
    projekty = Array.isArray(data.projekty) ? data.projekty : [];
    sprzet = Array.isArray(data.sprzet) ? data.sprzet : [];
    zakladki = Array.isArray(data.zakladki) ? data.zakladki : [];
    podpisy = data.podpisy && typeof data.podpisy === "object" ? data.podpisy : {};
    const params = new URLSearchParams(location.search);
    const requestedTab = params.get("zakladka");
    aktywnaZakladka = zakladki.some((tab) => tab.id === requestedTab) ? requestedTab : "wszystko";
    aktywnaRola = params.get("rola") || "";
    sortowanie = params.get("sort") === "najstarsze" ? "najstarsze" : "najnowsze";
    const requestedView = params.get("widok");
    if (requestedView === "lista" || requestedView === "kafelki") widok = requestedView;
    else widok = localStorage.getItem("portfolio-widok") === "lista" ? "lista" : "kafelki";
  } catch (error) {
    profil = {};
  }

  i18n.bind();
  document.addEventListener("jezyk", render);
  render();
  reveal();

  async function render() {
    const id = ++renderId;
    closeLightbox();
    i18n.applyChrome();

    document.querySelectorAll("[data-name]").forEach((node) => {
      if (profil.imie) node.textContent = profil.imie;
    });

    const eyebrows = document.querySelectorAll("[data-eyebrow]");
    if (eyebrows.length && profil.rola && profil.miasto) {
      const role = await i18n.translate(profil.rola);
      if (id !== renderId) return;
      eyebrows.forEach((eyebrow) => {
        eyebrow.textContent = role + " · " + profil.miasto;
      });
    }

    renderHeroPhotos();

    const lead = document.querySelector("[data-lead]");
    if (lead) {
      if (profil.lead) {
        const html = await translateHtml(profil.lead);
        if (id !== renderId) return;
        lead.innerHTML = html;
      } else {
        lead.replaceChildren();
      }
    }

    const about = document.querySelector("[data-about]");
    if (about) {
      if (Array.isArray(profil.oMnie) && profil.oMnie.length) {
        const html = await translateHtml(profil.oMnie);
        if (id !== renderId) return;
        about.toggleAttribute("data-own-align", profil.oMnieWlasneJustowanie === true);
        about.innerHTML = html;
      } else {
        about.replaceChildren();
      }
    }

    const pageLead = document.querySelector("[data-page-lead]");
    if (pageLead) {
      const key = pageLead.getAttribute("data-page-lead");
      const source = Object.prototype.hasOwnProperty.call(podpisy, key)
        ? String(podpisy[key] || "").trim()
        : pageLead.textContent.trim();
      if (source) {
        pageLead.hidden = false;
        pageLead.textContent = await i18n.translate(source);
        if (id !== renderId) return;
      } else {
        pageLead.hidden = true;
        pageLead.textContent = "";
      }
    }

    const mail = document.querySelector("[data-mail]");
    const emailItem = contactItems().find((item) => item.typ === "email");
    if (mail && emailItem) {
      mail.href = contactHref(emailItem);
      mail.textContent = emailItem.wartosc;
    }

    const contact = document.querySelector("[data-contact]");
    if (contact) {
      await renderContact(contact, id);
      if (id !== renderId) return;
    }

    const tabsRoot = document.querySelector("[data-zakladki]");
    if (tabsRoot) {
      tabsRoot.replaceChildren();
      const tabs = [{ id: "wszystko", nazwa: i18n.ui("portfolio.all") }, ...zakladki];
      for (const tab of tabs) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = tab.id === "wszystko" ? tab.nazwa : await i18n.translate(tab.nazwa || "");
        if (id !== renderId) return;
        button.classList.toggle("is-on", tab.id === aktywnaZakladka);
        button.addEventListener("click", () => {
          aktywnaZakladka = tab.id;
          if (aktywnaRola && !rolesForTab(aktywnaZakladka).includes(aktywnaRola)) aktywnaRola = "";
          syncPortfolioUrl();
          render();
        });
        tabsRoot.append(button);
      }
    }

    const tools = document.querySelector("[data-portfolio-tools]");
    if (tools) {
      const roleSelect = tools.querySelector("[data-filtr-rola]");
      const sortSelect = tools.querySelector("[data-sortowanie]");
      const roles = rolesForTab(aktywnaZakladka);
      if (aktywnaRola && !roles.includes(aktywnaRola)) aktywnaRola = "";
      roleSelect.replaceChildren();
      const allRoles = document.createElement("option");
      allRoles.value = "";
      allRoles.textContent = i18n.ui("portfolio.roleAll");
      roleSelect.append(allRoles);
      for (const role of roles) {
        const option = document.createElement("option");
        option.value = role;
        option.textContent = await i18n.translate(role);
        if (id !== renderId) return;
        roleSelect.append(option);
      }
      roleSelect.value = aktywnaRola;
      sortSelect.value = sortowanie;
      roleSelect.onchange = () => {
        aktywnaRola = roleSelect.value;
        syncPortfolioUrl();
        render();
      };
      sortSelect.onchange = () => {
        sortowanie = sortSelect.value === "najstarsze" ? "najstarsze" : "najnowsze";
        syncPortfolioUrl();
        render();
      };
      tools.querySelectorAll("[data-widok]").forEach((button) => {
        const value = button.getAttribute("data-widok") === "lista" ? "lista" : "kafelki";
        button.classList.toggle("is-on", widok === value);
        button.setAttribute("aria-pressed", String(widok === value));
        button.onclick = () => {
          widok = value;
          localStorage.setItem("portfolio-widok", widok);
          syncPortfolioUrl();
          render();
        };
      });
    }

    const projectsRoot = document.querySelector("[data-projekty]");
    if (projectsRoot) {
      projectsRoot.replaceChildren();
      projectsRoot.classList.toggle("is-list", widok === "lista");
      const visible = visibleProjects();
      if (!visible.length) {
        const empty = document.createElement("p");
        empty.className = "empty";
        empty.textContent = i18n.ui(
          projekty.length ? (aktywnaRola ? "portfolio.filterEmpty" : "portfolio.tabEmpty") : "portfolio.empty",
        );
        projectsRoot.append(empty);
      }
      for (const project of visible) {
        const card = await projectPreview(project, id);
        if (id !== renderId) return;
        if (card) {
          projectsRoot.append(card);
          observe(card);
        }
      }
    }

    const featuredRoot = document.querySelector("[data-wyroznione]");
    if (featuredRoot) {
      featuredRoot.replaceChildren();
      const featured = projekty.filter((project) => project.przypiety).slice(0, 3);
      if (!featured.length) {
        const empty = document.createElement("p");
        empty.className = "empty";
        empty.textContent = i18n.ui("portfolio.empty");
        featuredRoot.append(empty);
      }
      for (const project of featured) {
        const card = await projectPreview(project, id);
        if (id !== renderId) return;
        if (card) {
          featuredRoot.append(card);
          observe(card);
        }
      }
    }

    const gearPreview = document.querySelector("[data-sprzet-skrot]");
    if (gearPreview) {
      const cards = [];
      // Grupa "Inne" zawsze na końcu skrótu; kolejność w danych zostaje bez zmian.
      const isOther = (group) => String(group.grupa || "").trim().toLowerCase() === "inne";
      const ordered = [...sprzet.filter((group) => !isOther(group)), ...sprzet.filter(isOther)];
      for (const [index, group] of ordered.entries()) {
        const name = await i18n.translate(group.grupa || "");
        if (id !== renderId) return;
        cards.push(gearPreviewCard(group, name, index));
      }
      gearPreview.replaceChildren(...cards);
    }

    const contactPreview = document.querySelector("[data-kontakt-skrot]");
    if (contactPreview) {
      await renderContact(contactPreview, id);
      if (id !== renderId) return;
    }

    const detailRoot = document.querySelector("[data-projekt]");
    if (detailRoot) {
      await renderProjectPage(detailRoot, id);
      if (id !== renderId) return;
    }

    const gearRoot = document.querySelector("[data-sprzet]");
    if (gearRoot) {
      const groups = [];
      for (const group of sprzet) {
        groups.push({
          name: await i18n.translate(group.grupa),
          items: group.pozycje || [],
        });
        if (id !== renderId) return;
      }
      gearRoot.replaceChildren();
      for (const group of groups) {
        const section = document.createElement("section");
        const heading = document.createElement("h2");
        const list = document.createElement("ul");
        heading.textContent = group.name;
        for (const item of group.items) {
          const li = document.createElement("li");
          li.textContent = item;
          list.append(li);
        }
        section.className = "gear-card reveal";
        section.append(heading, list);
        gearRoot.append(section);
      }
    }

    reveal();
    document.dispatchEvent(new CustomEvent("site-rendered"));
  }

  function projectRoleRows(project) {
    if (Array.isArray(project.role) && project.role.some((item) => item && (item.rola || item.inni))) {
      return project.role
        .map((item) => ({
          rola: String((item && item.rola) || "").trim(),
          inni: String((item && item.inni) || "").trim(),
        }))
        .filter((item) => item.rola || item.inni);
    }
    return splitLegacyRoles(project.udzial);
  }

  function splitLegacyRoles(value) {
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
        if (current.trim()) parts.push(parseLegacyRole(current));
        current = "";
        if (rest.startsWith(" oraz ")) index += 5;
        if (rest.startsWith(" and ")) index += 4;
        continue;
      }
      current += char;
    }
    if (current.trim()) parts.push(parseLegacyRole(current));
    return parts;
  }

  function parseLegacyRole(value) {
    const text = String(value || "").trim();
    const match = text.match(/^(.*?)\s*\((.*)\)\s*$/);
    if (match) return { rola: match[1].trim(), inni: match[2].trim() };
    return { rola: text, inni: "" };
  }

  function projectRoles(project) {
    return projectRoleRows(project).map((item) => item.rola).filter(Boolean);
  }

  async function formatProjectRole(project) {
    const parts = [];
    for (const item of projectRoleRows(project)) {
      const role = item.rola ? await i18n.translate(item.rola) : "";
      if (role) parts.push(role);
    }
    return parts.join(", ");
  }

  function sharedRoleNote(others) {
    const names = String(others || "").trim();
    if (!names) return "";
    const prefix = i18n.ui("project.shared");
    if (names.toLowerCase().startsWith(prefix.toLowerCase())) return names;
    return prefix + " " + names;
  }

  async function projectRoleDetails(project) {
    const rows = [];
    for (const item of projectRoleRows(project)) {
      rows.push({
        role: item.rola ? await i18n.translate(item.rola) : "",
        others: item.inni || "",
      });
    }
    return rows.filter((item) => item.role || item.others);
  }

  async function formatCreators(project) {
    const rows = Array.isArray(project.tworcy) ? project.tworcy : [];
    const lines = [];
    for (const item of rows) {
      const role = String((item && item.rola) || "").trim();
      const person = String((item && item.osoba) || "").trim();
      if (!role && !person) continue;
      lines.push({
        role: role ? await i18n.translate(role) : "",
        person,
      });
    }
    return lines;
  }

  function rolesForTab(tabId) {
    const source = tabId === "wszystko" ? projekty : projekty.filter((project) => project.zakladka === tabId);
    return [...new Set(source.flatMap(projectRoles))].sort((a, b) => a.localeCompare(b, "pl"));
  }

  function visibleProjects() {
    const filtered = projekty.filter((project) => {
      const tabOk = aktywnaZakladka === "wszystko" || !zakladki.length || project.zakladka === aktywnaZakladka;
      const roleOk = !aktywnaRola || projectRoles(project).includes(aktywnaRola);
      return tabOk && roleOk;
    });
    return filtered.sort((a, b) => {
      const left = projectDateValue(a);
      const right = projectDateValue(b);
      if (left == null && right == null) return 0;
      if (left == null) return 1;
      if (right == null) return -1;
      return sortowanie === "najstarsze" ? left - right : right - left;
    });
  }

  function projectDateValue(project) {
    const raw = String(project.data || "").trim();
    if (!raw) return null;
    const text = raw
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
    if (/(w trakcie|in progress|obecnie|current)/.test(text)) return Date.now();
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

  function syncPortfolioUrl() {
    if (!document.querySelector("[data-projekty]")) return;
    const url = new URL(location.href);
    if (aktywnaZakladka && aktywnaZakladka !== "wszystko") url.searchParams.set("zakladka", aktywnaZakladka);
    else url.searchParams.delete("zakladka");
    if (aktywnaRola) url.searchParams.set("rola", aktywnaRola);
    else url.searchParams.delete("rola");
    if (sortowanie === "najstarsze") url.searchParams.set("sort", "najstarsze");
    else url.searchParams.delete("sort");
    if (widok === "lista") url.searchParams.set("widok", "lista");
    else url.searchParams.delete("widok");
    history.replaceState(null, "", url);
  }

  async function translateHtml(value) {
    const html = Format.toEditorHtml(value);
    if (!html || i18n.lang() === "pl") return html;
    const wrap = document.createElement("div");
    wrap.innerHTML = html;
    const walker = document.createTreeWalker(wrap, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const node of nodes) {
      const original = node.textContent;
      const trimmed = original.trim();
      if (!trimmed) continue;
      const translated = await i18n.translate(trimmed);
      node.textContent = original.replace(trimmed, translated);
    }
    return wrap.innerHTML;
  }

  function gearCountLabel(count) {
    if (i18n.lang() === "en") return count === 1 ? "1 item" : count + " items";
    if (count === 1) return "1 pozycja";
    const mod10 = count % 10;
    const mod100 = count % 100;
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return count + " pozycje";
    return count + " pozycji";
  }

  function gearMoreLabel(count) {
    if (i18n.lang() === "en") return "and " + count + " more";
    if (count === 1) return "i 1 kolejna";
    const mod10 = count % 10;
    const mod100 = count % 100;
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return "i " + count + " kolejne";
    return "i " + count + " kolejnych";
  }

  // Skrót na stronie głównej pomija końcową liczbę sztuk, np. " x2,".
  function gearShortName(item) {
    const text = item.replace(/[\s,;]+$/, "");
    return text.replace(/\s+[x×]\s*\d+$/i, "").trim() || text || item;
  }

  function gearList(items) {
    const list = document.createElement("ul");
    for (const item of items) {
      const li = document.createElement("li");
      li.textContent = gearShortName(item);
      list.append(li);
    }
    return list;
  }

  function gearPreviewCard(group, name, index) {
    const collapsed = 2;
    const expanded = 5;
    const items = (group.pozycje || []).map((item) => String(item || "").trim()).filter(Boolean);
    const card = document.createElement("section");
    card.className = "gear-card reveal";

    const head = document.createElement("div");
    head.className = "gear-head";
    const heading = document.createElement("h3");
    heading.textContent = name;
    const count = document.createElement("p");
    count.className = "gear-count";
    count.textContent = gearCountLabel(items.length);
    head.append(heading, count);
    card.append(head);
    if (items.length) card.append(gearList(items.slice(0, collapsed)));
    if (items.length <= collapsed) return card;

    const extra = document.createElement("div");
    extra.className = "gear-extra";
    extra.id = "gear-extra-" + index;
    const inner = document.createElement("div");
    inner.className = "gear-extra-inner";
    const body = document.createElement("div");
    body.className = "gear-extra-body";
    body.append(gearList(items.slice(collapsed, expanded)));
    if (items.length > expanded) {
      const more = document.createElement("a");
      more.className = "gear-more";
      more.href = "sprzet.html";
      more.textContent = gearMoreLabel(items.length - expanded);
      body.append(more);
    }
    inner.append(body);
    extra.append(inner);

    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "gear-toggle";
    toggle.setAttribute("aria-controls", extra.id);
    toggle.setAttribute("aria-expanded", "false");
    toggle.setAttribute("aria-label", i18n.ui("gear.expand") + ": " + name);
    toggle.textContent = "+" + (items.length - collapsed);
    card.classList.add("has-extra");
    card.append(toggle, extra);

    let timer = null;
    const setOpen = (open) => {
      clearTimeout(timer);
      if (open) {
        card.parentElement?.querySelectorAll(".gear-card.is-open").forEach((other) => {
          if (other !== card) other._closeGear();
        });
      }
      card.classList.toggle("is-open", open);
      toggle.setAttribute("aria-expanded", String(open));
    };
    card._closeGear = () => setOpen(false);
    card.addEventListener("pointerenter", (event) => {
      if (event.pointerType !== "mouse") return;
      clearTimeout(timer);
      timer = setTimeout(() => setOpen(true), 80);
    });
    card.addEventListener("pointerleave", (event) => {
      if (event.pointerType !== "mouse") return;
      clearTimeout(timer);
      if (card.querySelector(":focus-visible")) return;
      timer = setTimeout(() => setOpen(false), 120);
    });
    card.addEventListener("click", (event) => {
      if (event.target.closest("a")) return;
      setOpen(!card.classList.contains("is-open"));
    });
    card.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || !card.classList.contains("is-open")) return;
      setOpen(false);
      toggle.focus();
    });
    card.addEventListener("focusout", (event) => {
      if (event.relatedTarget && !card.contains(event.relatedTarget)) setOpen(false);
    });
    return card;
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

  function contactItems() {
    return (kontakt.pozycje || []).filter((item) => String(item.wartosc || "").trim());
  }

  function contactHref(item) {
    const value = String(item.wartosc || "").trim();
    if (!value) return "";
    if (item.typ === "email") return value.startsWith("mailto:") ? value : "mailto:" + value;
    if (item.typ === "telefon") return "tel:" + value.replace(/\s+/g, "");
    if (/^https?:\/\//i.test(value)) return value;
    const handle = value.replace(/^@/, "");
    if (item.typ === "instagram") return "https://www.instagram.com/" + handle;
    if (item.typ === "soundcloud") return "https://soundcloud.com/" + handle;
    if (item.typ === "linkedin") return "https://www.linkedin.com/in/" + handle;
    if (item.typ === "youtube") return "https://www.youtube.com/" + handle;
    if (item.typ === "spotify") return "https://open.spotify.com/" + handle;
    if (value.includes(".")) return "https://" + value.replace(/^\/\//, "");
    return value;
  }

  function contactLabel(item) {
    if (item.typ === "email" || item.typ === "telefon") return item.wartosc;
    return item.etykieta || item.wartosc;
  }

  async function renderContact(root, id) {
    const items = [];
    for (const item of contactItems()) {
      items.push({
        item,
        label: await i18n.translate(contactLabel(item)),
      });
      if (id !== renderId) return;
    }
    root.replaceChildren();
    for (const entry of items) {
      root.append(contactLink(entry.item, entry.label));
    }
  }

  function contactLink(item, label) {
    const href = contactHref(item);
    const anchor = document.createElement("a");
    anchor.className = "contact-item reveal";
    anchor.href = href;
    const text = document.createElement("span");
    text.textContent = label;
    anchor.append(contactIcon(item.typ), text);
    if (href.startsWith("http")) {
      anchor.target = "_blank";
      anchor.rel = "noopener noreferrer";
    }
    return anchor;
  }

  function contactIcon(type) {
    const paths = {
      email: "M20 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4-8 5L4 8V6l8 5 8-5v2z",
      telefon: "M6.62 10.79a15.05 15.05 0 0 0 6.59 6.59l2.2-2.2a1 1 0 0 1 1.01-.24c1.12.37 2.33.57 3.58.57a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1C10.4 21 3 13.6 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.46.57 3.58a1 1 0 0 1-.25 1.02l-2.2 2.19z",
      linkedin: "M19 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zM8.34 18.34H5.67V9.75h2.67v8.59zM7 8.57A1.55 1.55 0 1 1 7 5.47a1.55 1.55 0 0 1 0 3.1zm11.34 9.77h-2.67v-4.18c0-1-.02-2.28-1.39-2.28-1.39 0-1.6 1.09-1.6 2.21v4.25H9.99V9.75h2.56v1.17h.04c.36-.68 1.23-1.39 2.53-1.39 2.7 0 3.2 1.78 3.2 4.09v4.72z",
      instagram: "M7.5 3h9A4.5 4.5 0 0 1 21 7.5v9a4.5 4.5 0 0 1-4.5 4.5h-9A4.5 4.5 0 0 1 3 16.5v-9A4.5 4.5 0 0 1 7.5 3zm0 1.8A2.7 2.7 0 0 0 4.8 7.5v9a2.7 2.7 0 0 0 2.7 2.7h9a2.7 2.7 0 0 0 2.7-2.7v-9a2.7 2.7 0 0 0-2.7-2.7h-9zM12 8.2A3.8 3.8 0 1 1 12 15.8 3.8 3.8 0 0 1 12 8.2zm0 1.8A2 2 0 1 0 12 14a2 2 0 0 0 0-4zm4.55-3.05a1.05 1.05 0 1 1 0 2.1 1.05 1.05 0 0 1 0-2.1z",
      soundcloud: "M17.2 10.2c-.2 0-.4 0-.6.1C16.2 8.4 14.6 7 12.6 7c-1.5 0-2.8.8-3.5 2-.3-.1-.6-.2-.9-.2-1.6 0-2.9 1.2-3.1 2.7C3.8 11.8 3 12.8 3 14c0 1.4 1.1 2.5 2.5 2.5h11.7c1.5 0 2.8-1.2 2.8-2.8 0-1.5-1.2-2.7-2.8-2.7zM6.2 16.1H5.4v-3.3h.8v3.3zm1.5 0h-.8V12h.8v4.1zm1.5 0h-.8v-4.6h.8v4.6zm1.5 0h-.8V10.8h.8v5.3z",
      youtube: "M21.6 8.2a2.7 2.7 0 0 0-1.9-1.9C18 5.8 12 5.8 12 5.8s-6 0-7.7.5A2.7 2.7 0 0 0 2.4 8.2 28 28 0 0 0 2 12a28 28 0 0 0 .4 3.8 2.7 2.7 0 0 0 1.9 1.9c1.7.5 7.7.5 7.7.5s6 0 7.7-.5a2.7 2.7 0 0 0 1.9-1.9A28 28 0 0 0 22 12a28 28 0 0 0-.4-3.8ZM10.2 15.1V8.9L15.5 12l-5.3 3.1Z",
      spotify: "M12 3.5A8.5 8.5 0 1 0 12 20.5 8.5 8.5 0 0 0 12 3.5Zm3.9 12.26a.66.66 0 0 1-.9.22c-2.47-1.5-5.58-1.85-9.24-1.01a.66.66 0 1 1-.3-1.28c4-.92 7.44-.52 10.22 1.17.31.19.41.6.22.9Zm1.04-2.32a.82.82 0 0 1-1.13.27c-2.82-1.74-7.13-2.24-10.47-1.23a.82.82 0 1 1-.48-1.57c3.82-1.16 8.56-.6 11.8 1.4.39.24.51.75.28 1.13Zm.09-2.42C13.7 8.9 8.4 8.72 5.3 9.66a.99.99 0 1 1-.57-1.89c3.56-1.08 9.4-.87 13.1 1.33a.99.99 0 0 1-1 1.7Z",
      strona: "M12 3.5A8.5 8.5 0 1 0 12 20.5 8.5 8.5 0 0 0 12 3.5Zm6.7 7.75h-2.86a13.3 13.3 0 0 0-1.3-4.3 6.9 6.9 0 0 1 4.16 4.3ZM12 5.2c.7 1 1.5 2.86 1.86 6.05H10.14C10.5 8.06 11.3 6.2 12 5.2ZM5.3 12.75h2.86c.16 1.58.6 3.05 1.3 4.3A6.9 6.9 0 0 1 5.3 12.75Zm2.86-1.5H5.3A6.9 6.9 0 0 1 9.46 6.95a13.3 13.3 0 0 0-1.3 4.3ZM12 18.8c-.7-1-1.5-2.86-1.86-6.05h3.72C13.5 15.94 12.7 17.8 12 18.8Zm2.54-1.75c.7-1.25 1.14-2.72 1.3-4.3h2.86a6.9 6.9 0 0 1-4.16 4.3Z",
    };
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.classList.add("contact-icon");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", paths[type] || paths.strona);
    path.setAttribute("fill", "currentColor");
    svg.append(path);
    return svg;
  }

  async function projectPreview(project, id) {
    const title = await i18n.translate(project.tytul || "");
    const role = await formatProjectRole(project);
    const date = project.data ? await i18n.translate(project.data) : "";
    const cover = projectCover(project);
    const coverCaption = cover ? coverCaptionText(project, cover) : "";
    const coverAlt = coverCaption ? await i18n.translate(coverCaption) : title;
    if (id !== renderId) return null;

    const link = document.createElement("a");
    link.className = "project-preview reveal";
    link.href = "prace/" + encodeURIComponent(project.id) + ".html";
    const media = document.createElement("span");
    media.className = "project-media";
    if (cover) {
      media.append(mediaPreview(cover, coverAlt || title));
    } else {
      const placeholder = document.createElement("img");
      placeholder.className = "preview-empty";
      placeholder.src = "img/brak-zdjecia.svg?v=analog";
      placeholder.alt = "";
      media.append(placeholder);
    }
    link.append(media);
    const heading = document.createElement("h2");
    heading.textContent = title;
    link.append(heading);
    if (role) {
      const meta = document.createElement("p");
      meta.className = "project-role";
      meta.textContent = role;
      link.append(meta);
    }
    if (date) {
      const when = document.createElement("p");
      when.className = "preview-date";
      when.textContent = date;
      link.append(when);
    }
    return link;
  }

  async function renderProjectPage(root, id) {
    const projectId = root.getAttribute("data-project-id") || new URLSearchParams(location.search).get("id");
    const project = projekty.find((item) => item.id === projectId);
    rememberResolvedSoundcloud(root);
    root.replaceChildren();
    if (!project) {
      const missing = document.createElement("p");
      missing.className = "empty";
      missing.textContent = i18n.ui("project.missing");
      root.append(missing);
      return;
    }

    const title = await i18n.translate(project.tytul || "");
    const description = project.opis ? await translateHtml(project.opis) : "";
    const roles = await projectRoleDetails(project);
    const creators = await formatCreators(project);
    const place = project.miejsce ? await i18n.translate(project.miejsce) : "";
    const captions = await projectCaptions(project);
    if (id !== renderId) return;

    document.title = title + " — " + (profil.imie || "Kacper Kiecana");

    const back = document.createElement("a");
    back.className = "back-link";
    back.href = project.zakladka
      ? "portfolio.html?zakladka=" + encodeURIComponent(project.zakladka)
      : "portfolio.html";
    back.textContent = i18n.ui("project.back");

    const heading = document.createElement("h1");
    heading.textContent = title;

    const images = projectMedia(project);
    root.append(back, heading);
    root.append(projectGallery(images, title, captions));
    if (description) {
      const text = document.createElement("div");
      text.className = "project-copy rich-text";
      text.innerHTML = description;
      root.append(text);
    }

    const facts = document.createElement("dl");
    facts.className = "project-facts";
    addFactRoles(facts, i18n.ui("project.role"), roles);
    addFactCreators(facts, i18n.ui("project.creators"), creators);
    addFact(facts, i18n.ui("project.date"), project.data || "");
    addFact(facts, i18n.ui("project.place"), place);
    // Linki z odtwarzaczami trafiają do osobnego bloku pod opisem; zwykłe linki zostają w faktach.
    const links = projectLinks(project);
    const players = document.createElement("dl");
    players.className = "project-facts project-players";
    addFactLinks(links.some((url) => parseEmbed(url)) ? players : facts, i18n.ui("project.link"), links, title);
    if (facts.childElementCount) root.append(facts);
    if (players.childElementCount) root.append(players);
  }

  async function projectCaptions(project) {
    const map = project.podpisyZdjec;
    const captions = new Map();
    if (!map || typeof map !== "object") return captions;
    for (const src of projectMedia(project)) {
      const entry = Object.prototype.hasOwnProperty.call(map, src) ? map[src] : null;
      const text = String((entry && entry.opis) || "").trim();
      const author = String((entry && entry.autor) || "").trim();
      const kind = String((entry && entry.rodzaj) || "").trim();
      if (!text && !author && !kind) continue;
      captions.set(src, {
        kind: kind && !author ? await i18n.translate(kind) : "",
        text: text ? await i18n.translate(text) : "",
        author,
        label: author ? await i18n.creditLabel(kind, isVideoSrc(src)) : "",
      });
    }
    return captions;
  }

  function captionBox(className) {
    const box = document.createElement("p");
    box.className = className;
    box.hidden = true;
    return box;
  }

  function fillCaption(box, caption) {
    box.replaceChildren();
    box.hidden = !caption;
    if (!caption) return;
    const span = (className, content) => {
      const node = document.createElement("span");
      node.className = className;
      node.textContent = content;
      return node;
    };
    if (caption.text) box.append(span("caption-text", caption.text));
    if (!caption.kind && !caption.author) return;
    const meta = span("caption-meta", "");
    if (caption.author) {
      const author = span("caption-author", "");
      author.append(span("caption-label", caption.label), " " + caption.author);
      meta.append(author);
    } else {
      meta.append(span("caption-kind", caption.kind));
    }
    if (caption.text) box.append(" ");
    box.append(meta);
  }

  function captionAlt(captions, src, fallback) {
    const caption = captions.get(src);
    return (caption && caption.text) || fallback;
  }

  /* Ramka galerii ma stały rozmiar z CSS, a zdjęcie mieści się w niej w całości. */
  function projectGallery(images, title, captions = new Map()) {
    const gallery = document.createElement("div");
    gallery.className = "detail-gallery";
    if (!images.length) {
      gallery.classList.add("is-empty");
      const frame = document.createElement("div");
      frame.className = "gallery-stage";
      frame.append(mediaPreview("img/brak-zdjecia.svg?v=analog", "", false));
      gallery.append(frame);
      return gallery;
    }

    const english = i18n.lang() === "en";
    const many = images.length > 1;
    let current = 0;
    let featured = mediaPreview(images[0], captionAlt(captions, images[0], title), false);

    const stage = document.createElement("button");
    stage.type = "button";
    stage.className = "gallery-stage";
    stage.append(featured);
    const open = () => openLightbox(images, current, title, captions, many ? select : null);
    stage.addEventListener("click", open);
    gallery.append(stage);

    const bar = document.createElement("div");
    bar.className = "gallery-bar";
    // Wszystkie podpisy leżą w jednym miejscu, więc pasek ma wysokość najdłuższego i nie skacze.
    const captionStack = document.createElement("div");
    captionStack.className = "gallery-captions";
    const captionBoxes = images.map((src) => {
      const box = captionBox("gallery-caption");
      fillCaption(box, captions.get(src));
      captionStack.append(box);
      return box;
    });
    const controls = document.createElement("div");
    controls.className = "gallery-controls";
    bar.append(captionStack, controls);
    gallery.append(bar);

    const control = (label, content, action) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "gallery-control";
      button.setAttribute("aria-label", label);
      button.title = label;
      button.append(content);
      button.addEventListener("click", action);
      controls.append(button);
      return button;
    };

    let counter = null;
    if (many) {
      control(i18n.ui("gallery.prev"), "‹", () => select(current - 1));
      counter = document.createElement("span");
      counter.className = "gallery-counter";
      counter.setAttribute("aria-live", "polite");
      controls.append(counter);
      control(i18n.ui("gallery.next"), "›", () => select(current + 1));
    }
    control(english ? "Open fullscreen" : "Powiększ na pełny ekran", expandIcon(), open);

    const thumbButtons = [];
    let setExpanded = null;
    if (many) {
      const thumbs = document.createElement("div");
      thumbs.className = "gallery-thumbs";
      images.forEach((src, index) => {
        const thumb = document.createElement("button");
        thumb.type = "button";
        thumb.className = "gallery-thumb";
        const number = (english ? "Photo " : "Zdjęcie ") + (index + 1) + (english ? " of " : " z ") + images.length;
        const alt = captionAlt(captions, src, "");
        thumb.setAttribute("aria-label", alt ? number + ": " + alt : number);
        const preview = mediaPreview(src, "", true);
        if (preview.tagName === "IMG") preview.loading = "lazy";
        thumb.append(preview);
        // Pierwsze kliknięcie pokazuje zdjęcie w ramce, drugie otwiera pełny ekran.
        thumb.addEventListener("click", () => {
          if (index === current) open();
          else select(index);
        });
        thumbButtons.push(thumb);
        thumbs.append(thumb);
      });
      gallery.append(thumbs);
      // Duże galerie pokazują na start dwa rzędy miniatur; liczbę kolumn ustala CSS.
      if (images.length > 8) {
        thumbs.classList.add("is-collapsible");
        const more = document.createElement("button");
        more.type = "button";
        more.className = "gallery-more";
        setExpanded = (expanded) => {
          thumbs.classList.toggle("is-collapsed", !expanded);
          more.setAttribute("aria-expanded", String(expanded));
          more.textContent = expanded
            ? (english ? "Show fewer photos" : "Zwiń miniatury")
            : (english ? "Show all photos (" : "Pokaż wszystkie zdjęcia (") + images.length + ")";
        };
        more.addEventListener("click", () => setExpanded(thumbs.classList.contains("is-collapsed")));
        setExpanded(false);
        gallery.append(more);
      }
    }

    function mark() {
      captionBoxes.forEach((box, index) => box.classList.toggle("is-active", index === current));
      thumbButtons.forEach((thumb, index) => {
        thumb.classList.toggle("is-active", index === current);
        if (index === current) thumb.setAttribute("aria-current", "true");
        else thumb.removeAttribute("aria-current");
      });
      if (counter) counter.textContent = current + 1 + " / " + images.length;
      const active = thumbButtons[current];
      if (setExpanded && active && active.isConnected && !active.getClientRects().length) setExpanded(true);
    }

    function select(nextIndex) {
      const index = (nextIndex + images.length) % images.length;
      if (index === current) return;
      current = index;
      const next = mediaPreview(images[index], captionAlt(captions, images[index], title), false);
      next.classList.add("is-switched");
      featured.replaceWith(next);
      featured = next;
      mark();
    }

    mark();
    return gallery;
  }

  function expandIcon() {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", "M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5");
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-width", "1.8");
    svg.append(path);
    return svg;
  }

  function projectMedia(project) {
    return Array.isArray(project.zdjecia) ? project.zdjecia.filter(Boolean) : [];
  }

  /* Wybrane zdjęcie główne; bez wyboru (albo gdy go już nie ma) pierwsze z listy. */
  function projectCover(project) {
    const images = projectMedia(project);
    return images.includes(project.zdjecieGlowne) ? project.zdjecieGlowne : images[0] || "";
  }

  function coverCaptionText(project, src) {
    const map = project.podpisyZdjec;
    const entry = map && typeof map === "object" && Object.prototype.hasOwnProperty.call(map, src) ? map[src] : null;
    return String((entry && entry.opis) || "").trim();
  }

  function isVideoSrc(src) {
    return /\.(mp4|webm|mov)$/i.test(String(src || ""));
  }

  function mediaPreview(src, title, mutedThumb) {
    if (!isVideoSrc(src)) {
      const img = document.createElement("img");
      img.src = src;
      img.alt = title || "";
      return img;
    }
    const video = document.createElement("video");
    video.src = src;
    video.muted = true;
    video.playsInline = true;
    video.preload = "metadata";
    if (!mutedThumb) video.controls = false;
    return video;
  }

  function openLightbox(images, start, title, captions = new Map(), onChange = null) {
    closeLightbox();
    let index = start;
    const box = document.createElement("div");
    box.className = "lightbox";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    box.setAttribute("aria-label", title);

    const image = document.createElement("img");
    image.alt = title;
    const video = document.createElement("video");
    video.controls = true;
    video.playsInline = true;
    video.hidden = true;

    const prev = document.createElement("button");
    prev.type = "button";
    prev.className = "lightbox-nav prev";
    prev.setAttribute("aria-label", i18n.ui("gallery.prev"));
    prev.textContent = "‹";

    const next = document.createElement("button");
    next.type = "button";
    next.className = "lightbox-nav next";
    next.setAttribute("aria-label", i18n.ui("gallery.next"));
    next.textContent = "›";

    const close = document.createElement("button");
    close.type = "button";
    close.className = "lightbox-close";
    close.setAttribute("aria-label", i18n.ui("gallery.close"));
    close.textContent = "×";

    const caption = captions.size ? captionBox("lightbox-caption") : null;
    if (caption) caption.setAttribute("aria-live", "polite");

    function show(nextIndex) {
      index = (nextIndex + images.length) % images.length;
      if (onChange) onChange(index);
      const src = images[index];
      if (caption) {
        fillCaption(caption, captions.get(src));
        box.classList.toggle("has-caption", captions.has(src));
        image.alt = captionAlt(captions, src, title);
      }
      image.classList.remove("is-shown");
      video.classList.remove("is-shown");
      if (isVideoSrc(src)) {
        image.hidden = true;
        video.hidden = false;
        video.src = src;
        video.classList.add("is-shown");
        video.play().catch(() => {});
      } else {
        video.pause();
        video.removeAttribute("src");
        video.hidden = true;
        image.hidden = false;
        image.src = src;
        image.classList.add("is-shown");
      }
    }

    prev.hidden = images.length < 2;
    next.hidden = images.length < 2;
    prev.addEventListener("click", (event) => {
      event.stopPropagation();
      show(index - 1);
    });
    next.addEventListener("click", (event) => {
      event.stopPropagation();
      show(index + 1);
    });
    close.addEventListener("click", closeLightbox);
    box.addEventListener("click", (event) => {
      if (event.target === box) closeLightbox();
    });

    function onKey(event) {
      if (event.key === "Escape") closeLightbox();
      if (event.key === "ArrowLeft") show(index - 1);
      if (event.key === "ArrowRight") show(index + 1);
    }

    box.tabIndex = -1;
    document.addEventListener("keydown", onKey);
    box.dataset.keys = "on";
    box._onKey = onKey;
    show(index);
    box.append(prev, image, video, next, close);
    if (caption) box.insertBefore(caption, next);
    document.body.append(box);
    document.body.classList.add("lightbox-open");
    close.focus();
  }

  function closeLightbox() {
    const box = document.querySelector(".lightbox");
    if (!box) return;
    const playing = box.querySelector("video");
    if (playing) playing.pause();
    if (box._onKey) document.removeEventListener("keydown", box._onKey);
    box.remove();
    document.body.classList.remove("lightbox-open");
  }

  function addFact(list, label, value) {
    if (!value) return;
    const row = document.createElement("div");
    const term = document.createElement("dt");
    const detail = document.createElement("dd");
    term.textContent = label;
    detail.textContent = value;
    row.append(term, detail);
    list.append(row);
  }

  function addFactRoles(list, label, rows) {
    if (!rows || !rows.length) return;
    const row = document.createElement("div");
    const term = document.createElement("dt");
    const detail = document.createElement("dd");
    const items = document.createElement("ul");
    term.textContent = label;
    rows.forEach((entry) => {
      const item = document.createElement("li");
      if (entry.role) {
        const role = document.createElement("span");
        role.className = "role-name";
        role.textContent = entry.role;
        item.append(role);
      }
      if (entry.others) {
        const shared = document.createElement("span");
        shared.className = "role-shared";
        shared.textContent = sharedRoleNote(entry.others);
        item.append(shared);
      }
      items.append(item);
    });
    detail.append(items);
    row.append(term, detail);
    list.append(row);
  }

  function addFactCreators(list, label, rows) {
    if (!rows || !rows.length) return;
    const row = document.createElement("div");
    const term = document.createElement("dt");
    const detail = document.createElement("dd");
    const items = document.createElement("ul");
    term.textContent = label;
    rows.forEach((entry) => {
      const item = document.createElement("li");
      if (entry.role) {
        const role = document.createElement("span");
        role.className = "role-name";
        role.textContent = entry.person ? entry.role + ": " : entry.role;
        item.append(role);
      }
      if (entry.person) {
        const person = document.createElement("span");
        person.className = "creator-name";
        person.textContent = entry.person;
        item.append(person);
      }
      items.append(item);
    });
    detail.append(items);
    row.append(term, detail);
    list.append(row);
  }

  function projectLinks(project) {
    const source = Array.isArray(project.linki) && project.linki.length
      ? project.linki
      : project.link
        ? [project.link]
        : [];
    return source.map((item) => String(item || "").trim()).filter(Boolean);
  }

  // Odtwarzacze z linków "Sprawdź". Te same reguły są w generuj_html.py (parse_embed).
  // Adres iframe powstaje wyłącznie ze sprawdzonych identyfikatorów.
  function splitEmbedUrl(url) {
    const match = /^[Hh][Tt][Tt][Pp][Ss]?:\/\/([A-Za-z0-9.-]+)(\/[^?#]*)?(?:\?([^#]*))?(?:#[\s\S]*)?$/.exec(url);
    if (!match) return null;
    let path = match[2] || "/";
    if (path.endsWith("/")) path = path.slice(0, -1);
    return {
      host: match[1].toLowerCase(),
      parts: path ? path.slice(1).split("/") : [],
      query: embedQuery(match[3] || ""),
    };
  }

  function embedQuery(text) {
    const query = new Map();
    for (const pair of text.split("&")) {
      const cut = pair.indexOf("=");
      const key = cut < 0 ? pair : pair.slice(0, cut);
      if (key && !query.has(key)) query.set(key, cut < 0 ? "" : pair.slice(cut + 1));
    }
    return (key) => query.get(key) || "";
  }

  function youtubeStart(value) {
    if (/^[0-9]{1,6}s?$/.test(value)) return parseInt(value, 10);
    const match = /^(?:([0-9]{1,2})h)?(?:([0-9]{1,3})m)?(?:([0-9]{1,3})s)?$/.exec(value);
    if (!value || !match) return 0;
    return Number(match[1] || 0) * 3600 + Number(match[2] || 0) * 60 + Number(match[3] || 0);
  }

  function soundcloudSrc(target, token) {
    return "https://w.soundcloud.com/player/?url=" + encodeURIComponent(target) + (token ? "&secret_token=" + token : "");
  }

  function soundcloudApiEmbed(found, code) {
    return {
      kind: "soundcloud",
      size: found.kind === "tracks" ? "compact" : "tall",
      src: soundcloudSrc("https://api.soundcloud.com/" + found.kind + "/" + found.id, found.token),
      short: code,
    };
  }

  // Z cudzego adresu odtwarzacza bierzemy tylko identyfikator i token.
  function soundcloudApiTarget(src) {
    const prefix = "https://w.soundcloud.com/player/?";
    if (!src.startsWith(prefix)) return null;
    const query = embedQuery(src.slice(prefix.length));
    const target = /^https%3A%2F%2Fapi\.soundcloud\.com%2F(tracks|playlists)%2F([0-9]{1,20})$/.exec(query("url"));
    const token = query("secret_token");
    if (!target || (token && !/^s-[A-Za-z0-9]{1,64}$/.test(token))) return null;
    return { kind: target[1], id: target[2], token };
  }

  function rememberResolvedSoundcloud(root) {
    root.querySelectorAll(":scope > .project-facts > div > .project-embeds > [data-soundcloud-short]").forEach((box) => {
      const code = box.getAttribute("data-soundcloud-short");
      const frame = box.querySelector(":scope > iframe");
      const found = frame && soundcloudApiTarget(frame.getAttribute("src") || "");
      if (found && /^[A-Za-z0-9]{1,64}$/.test(code)) soundcloudResolved.set(code, found);
    });
  }

  function resolveSoundcloudShort(code) {
    if (soundcloudPending.has(code)) return soundcloudPending.get(code);
    const endpoint = "https://soundcloud.com/oembed?format=json&url=" + encodeURIComponent("https://on.soundcloud.com/" + code);
    const request = fetch(endpoint, { credentials: "omit", referrerPolicy: "no-referrer" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        const match = /\ssrc="(https:\/\/w\.soundcloud\.com\/player\/\?[^"]*)"/.exec(String((data && data.html) || ""));
        const found = match ? soundcloudApiTarget(match[1].replace(/&amp;/g, "&")) : null;
        if (found) soundcloudResolved.set(code, found);
        return found;
      })
      .catch(() => null);
    soundcloudPending.set(code, request);
    return request;
  }

  function parseEmbed(url) {
    const parsed = splitEmbedUrl(url);
    if (!parsed) return null;
    const { host, query } = parsed;
    let parts = parsed.parts;
    const count = parts.length;

    const youtube = ["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com"].includes(host);
    const youtubeShort = host === "youtu.be" || host === "www.youtu.be";
    if (youtube || youtubeShort || host === "youtube-nocookie.com" || host === "www.youtube-nocookie.com") {
      let id = "";
      if (youtubeShort) id = count === 1 ? parts[0] : "";
      else if (count === 2 && parts[0] === "embed") id = parts[1] !== "videoseries" ? parts[1] : "";
      else if (youtube) {
        if (count === 1 && parts[0] === "watch") id = query("v");
        else if (count === 2 && (parts[0] === "shorts" || parts[0] === "live")) id = parts[1];
      }
      if (!/^[A-Za-z0-9_-]{11}$/.test(id)) return null;
      const start = youtubeStart(query("t") || query("start"));
      return { kind: "youtube", size: "video", src: "https://www.youtube-nocookie.com/embed/" + id + (start ? "?start=" + start : "") };
    }

    if (host === "open.spotify.com") {
      if (parts.length && /^intl-[a-z]{2}(?:-[a-z]{2,4})?$/.test(parts[0])) parts = parts.slice(1);
      if (parts[0] === "embed") parts = parts.slice(1);
      const sizes = new Map([["track", "compact"], ["episode", "compact"], ["album", "tall"], ["playlist", "tall"], ["show", "tall"]]);
      if (parts.length !== 2 || !sizes.has(parts[0]) || !/^[A-Za-z0-9]{22}$/.test(parts[1])) return null;
      return { kind: "spotify", size: sizes.get(parts[0]), src: "https://open.spotify.com/embed/" + parts[0] + "/" + parts[1] };
    }

    if (host === "on.soundcloud.com") {
      if (count !== 1 || !/^[A-Za-z0-9]{1,64}$/.test(parts[0])) return null;
      const found = soundcloudResolved.get(parts[0]);
      return found ? soundcloudApiEmbed(found, parts[0]) : { pending: parts[0] };
    }

    if (["soundcloud.com", "www.soundcloud.com", "m.soundcloud.com"].includes(host)) {
      const slug = /^[A-Za-z0-9_-]{1,255}$/;
      const sitePaths = [
        "discover", "stream", "you", "search", "upload", "charts", "pages", "settings", "messages",
        "notifications", "people", "tags", "stations", "feed", "popular", "terms-of-use", "imprint",
        "mobile", "jobs", "pro", "artists", "creators", "signin", "logout", "connect", "oembed",
        "player", "store", "getstarted", "n",
      ];
      const profileTabs = [
        "tracks", "albums", "sets", "reposts", "likes", "spotlight", "comments", "popular-tracks",
        "toptracks", "followers", "following", "stats", "insights",
      ];
      if (count < 2 || !slug.test(parts[0]) || sitePaths.includes(parts[0].toLowerCase())) return null;
      const isSet = parts[1] === "sets";
      const base = isSet ? 3 : 2;
      if ((count !== base && count !== base + 1) || !slug.test(parts[base - 1])) return null;
      if (!isSet && profileTabs.includes(parts[1].toLowerCase())) return null;
      const token = count > base ? parts[base] : query("secret_token");
      if ((count > base || token) && !/^s-[A-Za-z0-9]{1,64}$/.test(token)) return null;
      // Widget przyjmuje prywatny token tylko jako osobny parametr secret_token.
      const path = parts.slice(0, base).join("/");
      return { kind: "soundcloud", size: isSet ? "tall" : "compact", src: soundcloudSrc("https://soundcloud.com/" + path, token) };
    }

    if (["vimeo.com", "www.vimeo.com", "player.vimeo.com"].includes(host)) {
      const numeric = /^[0-9]{1,15}$/;
      let id = "";
      let secret = query("h");
      if (host === "player.vimeo.com") {
        if (count === 2 && parts[0] === "video") id = parts[1];
      } else if ((count === 1 || count === 2) && numeric.test(parts[0])) {
        id = parts[0];
        if (count === 2) {
          secret = parts[1];
          if (!secret) return null;
        }
      } else if (count === 3 && parts[0] === "channels") {
        id = parts[2];
      } else if (count === 4 && (
        (parts[0] === "groups" && parts[2] === "videos") ||
        ((parts[0] === "showcase" || parts[0] === "album") && parts[2] === "video")
      )) {
        id = parts[3];
      }
      if (!numeric.test(id) || (secret && !/^[0-9a-f]{6,20}$/.test(secret))) return null;
      return { kind: "vimeo", size: "video", src: "https://player.vimeo.com/video/" + id + (secret ? "?h=" + secret : "") };
    }

    return null;
  }

  function embedBox(embed, url, title) {
    const platforms = {
      youtube: { name: "YouTube", allow: "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" },
      vimeo: { name: "Vimeo", allow: "autoplay; fullscreen; picture-in-picture; clipboard-write; encrypted-media" },
      spotify: { name: "Spotify", allow: "autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture", compact: 152, tall: 352 },
      soundcloud: { name: "SoundCloud", allow: "autoplay; encrypted-media", compact: 166, tall: 400 },
    };
    const platform = platforms[embed.kind];
    const english = i18n.lang() === "en";
    const box = document.createElement("figure");
    box.className = "project-embed project-embed-" + embed.kind + " project-embed-" + embed.size;
    if (embed.short) box.setAttribute("data-soundcloud-short", embed.short);

    const frame = document.createElement("iframe");
    const label = english ? platform.name + " player" : "Odtwarzacz " + platform.name;
    frame.title = title ? label + ": " + title : label;
    frame.setAttribute("loading", "lazy");
    frame.setAttribute("allow", platform.allow);
    frame.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
    if (embed.size === "video") frame.setAttribute("allowfullscreen", "");
    else frame.setAttribute("height", String(platform[embed.size]));
    frame.src = embed.src;

    const caption = document.createElement("figcaption");
    const link = document.createElement("a");
    link.className = "project-embed-link";
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = (english ? "Open on " : "Otwórz na ") + platform.name;
    caption.append(link);
    box.append(frame, caption);
    return box;
  }

  function linksGroup() {
    const wrap = document.createElement("div");
    wrap.className = "project-links";
    return wrap;
  }

  // Wstawia odtwarzacz w miejsce odnośnika, nie ruszając pozostałych odtwarzaczy.
  function swapInEmbed(detail, anchor, box) {
    const wrap = anchor.parentElement;
    if (!wrap) return;
    const after = [];
    while (anchor.nextElementSibling) {
      after.push(anchor.nextElementSibling);
      anchor.nextElementSibling.remove();
    }
    anchor.remove();
    detail.classList.add("project-embeds");
    wrap.after(box);
    if (!wrap.childElementCount) wrap.remove();
    if (after.length) {
      const rest = linksGroup();
      rest.append(...after);
      box.after(rest);
    }
  }

  function addFactLinks(list, label, urls, title) {
    if (!urls.length) return;
    const row = document.createElement("div");
    const term = document.createElement("dt");
    const detail = document.createElement("dd");
    let wrap = null;
    term.textContent = label;
    urls.forEach((url) => {
      const embed = parseEmbed(url);
      if (embed && !embed.pending) {
        detail.classList.add("project-embeds");
        detail.append(embedBox(embed, url, title));
        wrap = null;
        return;
      }
      if (!wrap) {
        wrap = linksGroup();
        detail.append(wrap);
      }
      const kind = linkKind(url);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.target = "_blank";
      anchor.rel = "noopener noreferrer";
      anchor.className = "project-link project-link-" + kind;
      const label = document.createElement("span");
      label.textContent = linkLabel(url);
      anchor.append(linkIcon(kind), label);
      wrap.append(anchor);
      if (embed && embed.pending) {
        resolveSoundcloudShort(embed.pending).then((found) => {
          if (found) swapInEmbed(detail, anchor, embedBox(soundcloudApiEmbed(found, embed.pending), url, title));
        });
      }
    });
    row.append(term, detail);
    list.append(row);
  }

  function linkKind(url) {
    const value = url.toLowerCase();
    if (value.includes("soundcloud.")) return "soundcloud";
    if (value.includes("spotify.")) return "spotify";
    if (value.includes("youtube.") || value.includes("youtu.be")) return "youtube";
    if (value.includes("vimeo.")) return "vimeo";
    if (value.includes("bandcamp.")) return "bandcamp";
    if (value.includes("instagram.")) return "instagram";
    return "strona";
  }

  function linkLabel(url) {
    const labels = {
      soundcloud: "SoundCloud",
      spotify: "Spotify",
      youtube: "YouTube",
      vimeo: "Vimeo",
      bandcamp: "Bandcamp",
      instagram: "Instagram",
    };
    return labels[linkKind(url)] || url;
  }

  function linkIcon(kind) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.classList.add("project-link-icon");
    const addPath = (d, fill) => {
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", d);
      path.setAttribute("fill", fill);
      svg.append(path);
    };
    if (kind === "youtube") {
      addPath("M21.6 8.2a2.7 2.7 0 0 0-1.9-1.9C18 5.8 12 5.8 12 5.8s-6 0-7.7.5A2.7 2.7 0 0 0 2.4 8.2 28 28 0 0 0 2 12a28 28 0 0 0 .4 3.8 2.7 2.7 0 0 0 1.9 1.9c1.7.5 7.7.5 7.7.5s6 0 7.7-.5a2.7 2.7 0 0 0 1.9-1.9A28 28 0 0 0 22 12a28 28 0 0 0-.4-3.8Z", "#ff0033");
      addPath("M10.2 15.1V8.9L15.5 12l-5.3 3.1Z", "#ffffff");
      return svg;
    }
    if (kind === "spotify") {
      addPath("M12 3.5A8.5 8.5 0 1 0 12 20.5 8.5 8.5 0 0 0 12 3.5Z", "#1ed760");
      addPath("M15.9 15.76a.66.66 0 0 1-.9.22c-2.47-1.5-5.58-1.85-9.24-1.01a.66.66 0 1 1-.3-1.28c4-.92 7.44-.52 10.22 1.17.31.19.41.6.22.9Zm1.04-2.32a.82.82 0 0 1-1.13.27c-2.82-1.74-7.13-2.24-10.47-1.23a.82.82 0 1 1-.48-1.57c3.82-1.16 8.56-.6 11.8 1.4.39.24.51.75.28 1.13Zm.09-2.42C13.7 8.9 8.4 8.72 5.3 9.66a.99.99 0 1 1-.57-1.89c3.56-1.08 9.4-.87 13.1 1.33a.99.99 0 0 1-1 1.7Z", "#04140a");
      return svg;
    }
    const fills = {
      soundcloud: "#ff5500",
      vimeo: "#1ab7ea",
      bandcamp: "#1da0c3",
      instagram: "#e4405f",
      strona: "#d97724",
    };
    const paths = {
      soundcloud: "M17.2 10.2c-.2 0-.4 0-.6.1C16.2 8.4 14.6 7 12.6 7c-1.5 0-2.8.8-3.5 2-.3-.1-.6-.2-.9-.2-1.6 0-2.9 1.2-3.1 2.7C3.8 11.8 3 12.8 3 14c0 1.4 1.1 2.5 2.5 2.5h11.7c1.5 0 2.8-1.2 2.8-2.8 0-1.5-1.2-2.7-2.8-2.7zM6.2 16.1H5.4v-3.3h.8v3.3zm1.5 0h-.8V12h.8v4.1zm1.5 0h-.8v-4.6h.8v4.6zm1.5 0h-.8V10.8h.8v5.3z",
      vimeo: "M22 8.2c-.1 2.2-1.6 5.2-4.6 9-3.1 3.9-5.7 5.8-7.8 5.8-1.3 0-2.4-1.2-3.3-3.6L4.7 13c-.6-2.2-1.3-3.3-2-3.3-.2 0-.7.3-1.6 1L0 9.4c1-.9 2-1.8 3-2.7 1.4-1.2 2.4-1.8 3.1-1.9 1.6-.2 2.6 1 3 3.4.4 2.6.7 4.2.9 4.8.5 2.2 1 3.3 1.6 3.3.4 0 1.1-.7 2-2 .9-1.3 1.4-2.3 1.5-3 .1-1.1-.3-1.6-1.3-1.6-.5 0-1 .1-1.5.3.9-3.1 2.7-4.6 5.4-4.5 2 .1 2.9 1.3 2.8 3.7Z",
      bandcamp: "M3 6.5h18L16.5 17.5H3L7.5 6.5Z",
      instagram: "M7.5 3h9A4.5 4.5 0 0 1 21 7.5v9a4.5 4.5 0 0 1-4.5 4.5h-9A4.5 4.5 0 0 1 3 16.5v-9A4.5 4.5 0 0 1 7.5 3zm0 1.8A2.7 2.7 0 0 0 4.8 7.5v9a2.7 2.7 0 0 0 2.7 2.7h9a2.7 2.7 0 0 0 2.7-2.7v-9a2.7 2.7 0 0 0-2.7-2.7h-9zM12 8.2A3.8 3.8 0 1 1 12 15.8 3.8 3.8 0 0 1 12 8.2zm0 1.8A2 2 0 1 0 12 14a2 2 0 0 0 0-4zm4.55-3.05a1.05 1.05 0 1 1 0 2.1 1.05 1.05 0 0 1 0-2.1z",
      strona: "M12 3.5A8.5 8.5 0 1 0 12 20.5 8.5 8.5 0 0 0 12 3.5Zm6.7 7.75h-2.86a13.3 13.3 0 0 0-1.3-4.3 6.9 6.9 0 0 1 4.16 4.3ZM12 5.2c.7 1 1.5 2.86 1.86 6.05H10.14C10.5 8.06 11.3 6.2 12 5.2ZM5.3 12.75h2.86c.16 1.58.6 3.05 1.3 4.3A6.9 6.9 0 0 1 5.3 12.75Zm2.86-1.5H5.3A6.9 6.9 0 0 1 9.46 6.95a13.3 13.3 0 0 0-1.3 4.3ZM12 18.8c-.7-1-1.5-2.86-1.86-6.05h3.72C13.5 15.94 12.7 17.8 12 18.8Zm2.54-1.75c.7-1.25 1.14-2.72 1.3-4.3h2.86a6.9 6.9 0 0 1-4.16 4.3Z",
    };
    addPath(paths[kind] || paths.strona, fills[kind] || fills.strona);
    return svg;
  }

  function renderHeroPhotos() {
    const gallery = document.querySelector("[data-hero-zdjecia]");
    const wave = document.querySelector(".hero-wave");
    const hero = document.querySelector(".hero");
    if (heroTimer) {
      clearInterval(heroTimer);
      heroTimer = null;
    }
    if (!gallery) return;
    const photos = Array.isArray(profil.zdjecia) ? profil.zdjecia.filter(Boolean) : [];
    gallery.replaceChildren();
    if (!photos.length) {
      gallery.hidden = true;
      gallery.classList.remove("is-ready");
      if (wave) wave.hidden = true;
      if (hero) hero.classList.add("is-text-only");
      return;
    }
    gallery.hidden = false;
    gallery.classList.add("is-ready");
    if (wave) wave.hidden = true;
    if (hero) hero.classList.remove("is-text-only");
    photos.forEach((src, index) => {
      const img = document.createElement("img");
      img.src = src;
      img.alt = "";
      img.classList.toggle("is-on", index === 0);
      gallery.append(img);
    });
    if (photos.length < 2 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let current = 0;
    heroTimer = setInterval(() => {
      const images = gallery.querySelectorAll("img");
      if (images.length < 2) return;
      images[current].classList.remove("is-on");
      current = (current + 1) % images.length;
      images[current].classList.add("is-on");
    }, 3000);
  }

  function reveal() {
    document.querySelectorAll(".reveal").forEach(observe);
  }

  function observe(node) {
    if (node.classList.contains("is-in")) return;
    const rect = node.getBoundingClientRect();
    const visible = rect.bottom > 0 && rect.top < window.innerHeight;
    if (!("IntersectionObserver" in window) || window.matchMedia("(prefers-reduced-motion: reduce)").matches || visible) {
      node.classList.add("is-in");
      return;
    }
    const watcher = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-in");
            watcher.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.08, rootMargin: "0px 0px -6% 0px" },
    );
    watcher.observe(node);
  }
})();
