window.Format = (function () {
  const ALLOWED = new Set(["P", "BR", "STRONG", "B", "EM", "I", "U", "H2", "H3", "UL", "OL", "LI"]);
  // Jedyny dozwolony styl. Ten sam zapis i ta sama lista w serwer.py.
  const JUSTIFY_TAGS = new Set(["P", "H2", "H3", "LI"]);
  const JUSTIFY_STYLE = "text-align: justify;";
  const BLOCKS = "p, div, h1, h2, h3, li";
  const ANY_BLOCK = BLOCKS + ", ul, ol";

  function looksLikeHtml(value) {
    return /<\/?[a-z][\s\S]*>/i.test(String(value || ""));
  }

  function escapeText(value) {
    return String(value || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function plainToHtml(value) {
    const text = String(value || "").trim();
    if (!text) return "";
    return text
      .split(/\n{2,}/)
      .map((block) => "<p>" + escapeText(block).replace(/\n/g, "<br>") + "</p>")
      .join("");
  }

  function toEditorHtml(value) {
    if (Array.isArray(value)) {
      return value.map((item) => toEditorHtml(item)).join("");
    }
    const text = String(value || "").trim();
    if (!text) return "";
    return sanitize(looksLikeHtml(text) ? text : plainToHtml(text));
  }

  function isJustified(node) {
    let result = false;
    String(node.getAttribute("style") || "").split(";").forEach((part) => {
      const colon = part.indexOf(":");
      if (colon < 0 || part.slice(0, colon).trim().toLowerCase() !== "text-align") return;
      result = /^justify(\s*!\s*important)?$/.test(part.slice(colon + 1).trim().toLowerCase());
    });
    return result;
  }

  function setJustified(node, on) {
    if (on) node.setAttribute("style", JUSTIFY_STYLE);
    else node.removeAttribute("style");
  }

  function sanitize(html) {
    const source = document.createElement("div");
    source.innerHTML = String(html || "");
    const clean = document.createElement("div");
    copyClean(source, clean);
    if (!clean.innerHTML.trim()) return "";
    if (![...clean.childNodes].some((node) => node.nodeType === 1)) {
      return plainToHtml(clean.textContent);
    }
    unwrapBlocks(clean);
    clean.querySelectorAll("p, h2, h3").forEach((node) => {
      if (!node.textContent.trim() && !node.querySelector("br")) node.remove();
    });
    return clean.innerHTML;
  }

  function unwrapBlocks(root) {
    [...root.querySelectorAll("p")].forEach((paragraph) => {
      if (paragraph.querySelector("ul, ol, h2, h3, p")) {
        if (isJustified(paragraph)) {
          wrapLoose(paragraph, () => true);
          paragraph.querySelectorAll("p, h2, h3, li").forEach((node) => setJustified(node, true));
        }
        paragraph.replaceWith(...paragraph.childNodes);
      }
    });
  }

  function copyClean(from, to, inherited) {
    from.childNodes.forEach((node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        to.append(node.textContent);
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      const tag = node.tagName === "DIV" ? "P" : node.tagName === "H1" ? "H2" : node.tagName;
      if (!ALLOWED.has(tag) && tag !== "SPAN") {
        copyClean(node, to, inherited);
        return;
      }
      if (tag === "SPAN") {
        copyClean(node, to, inherited);
        return;
      }
      const next = document.createElement(tag.toLowerCase());
      const justified = Boolean(inherited) || isJustified(node);
      if (JUSTIFY_TAGS.has(tag) && justified) setJustified(next, true);
      // Justowanie całej listy przechodzi na jej pozycje.
      const pass = tag === "UL" || tag === "OL" ? justified : false;
      if (tag !== "BR") copyClean(node, next, pass);
      to.append(next);
    });
  }

  function isBlock(node) {
    return node.nodeType === Node.ELEMENT_NODE && node.matches(ANY_BLOCK);
  }

  function hasContent(nodes) {
    return nodes.some((node) => node.textContent.trim() || (node.nodeType === 1 && (node.matches("br") || node.querySelector("br"))));
  }

  // Tekst wpisany w pusty edytor nie ma akapitu. Zamyka takie fragmenty w <p>.
  function wrapLoose(root, wanted) {
    const runs = [];
    let run = [];
    [...root.childNodes].forEach((node) => {
      if (isBlock(node)) {
        if (run.length) runs.push(run);
        run = [];
      } else {
        run.push(node);
      }
    });
    if (run.length) runs.push(run);
    runs.forEach((nodes) => {
      if (!hasContent(nodes) || !wanted(nodes)) return;
      const paragraph = document.createElement("p");
      nodes[0].before(paragraph);
      paragraph.append(...nodes);
    });
  }

  function blockAt(area, container, offset) {
    let node = container;
    if (node === area) {
      const child = area.childNodes[offset] || area.childNodes[offset - 1];
      if (!child) return null;
      node = child;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) node = node.parentElement;
    if (!node || node === area) return null;
    let block = node.closest(BLOCKS);
    if (!block && node.matches("ul, ol")) block = node.querySelector("li");
    return block && area.contains(block) ? block : null;
  }

  function overlaps(range, node) {
    if (!range.intersectsNode(node)) return false;
    const inner = document.createRange();
    inner.selectNodeContents(node);
    if (range.compareBoundaryPoints(Range.START_TO_START, inner) > 0) inner.setStart(range.startContainer, range.startOffset);
    if (range.compareBoundaryPoints(Range.END_TO_END, inner) < 0) inner.setEnd(range.endContainer, range.endOffset);
    if (inner.collapsed) return false;
    // Zaznaczenie kończące się na samym początku kolejnego akapitu go nie obejmuje.
    return Boolean(inner.toString()) || !node.textContent;
  }

  function selectedBlocks(area, range) {
    if (range.collapsed) {
      const block = blockAt(area, range.startContainer, range.startOffset);
      return block ? [block] : [];
    }
    const blocks = [...area.querySelectorAll(BLOCKS)].filter((block) => !block.querySelector(ANY_BLOCK) || block.matches("li"));
    const picked = blocks.filter((block) => overlaps(range, block));
    if (picked.length) return picked;
    const block = blockAt(area, range.startContainer, range.startOffset);
    return block ? [block] : [];
  }

  function currentRange(area) {
    const selection = window.getSelection();
    if (!selection || !selection.rangeCount) return null;
    const range = selection.getRangeAt(0);
    return area.contains(range.commonAncestorContainer) ? range : null;
  }

  // Zapamiętuje pozycję tak, żeby przetrwała opakowanie luźnego tekstu w <p>.
  function anchor(area, container, offset, isEnd) {
    if (container !== area) return [container, offset];
    const next = area.childNodes[offset];
    const prev = area.childNodes[offset - 1];
    const child = (isEnd && prev) || next || prev;
    if (!child) return [area, 0];
    const atEnd = child === prev;
    if (child.nodeType === Node.TEXT_NODE) return [child, atEnd ? child.length : 0];
    if (isBlock(child)) return [child, atEnd ? child.childNodes.length : 0];
    return { child, atEnd };
  }

  function resolve(point) {
    if (Array.isArray(point)) return point;
    const parent = point.child.parentNode;
    return [parent, [...parent.childNodes].indexOf(point.child) + (point.atEnd ? 1 : 0)];
  }

  // Przeglądarka potrafi zostawić listę w środku <p>. Justowanie takiego
  // opakowania przechodzi na bloki w środku, żeby dało się je wyłączyć osobno.
  function pushDown(area) {
    area.querySelectorAll("p[style], div[style], h1[style], h2[style], h3[style]").forEach((wrapper) => {
      if (!isJustified(wrapper) || !wrapper.querySelector(ANY_BLOCK)) return;
      setJustified(wrapper, false);
      wrapLoose(wrapper, () => true);
      [...wrapper.children].filter(isBlock).forEach((child) => {
        if (child.matches("ul, ol")) child.querySelectorAll("li").forEach((item) => setJustified(item, true));
        else setJustified(child, true);
      });
    });
  }

  function prepareBlocks(area, range) {
    if (!hasContent([...area.childNodes]) && !area.querySelector(ANY_BLOCK)) {
      const paragraph = document.createElement("p");
      paragraph.append(document.createElement("br"));
      area.replaceChildren(paragraph);
      const fresh = document.createRange();
      fresh.setStart(paragraph, 0);
      fresh.collapse(true);
      return fresh;
    }
    const collapsed = range.collapsed;
    const start = anchor(area, range.startContainer, range.startOffset, false);
    const end = collapsed ? start : anchor(area, range.endContainer, range.endOffset, true);
    const caretChild = range.startContainer === area
      ? area.childNodes[range.startOffset] || area.childNodes[range.startOffset - 1]
      : range.startContainer;
    wrapLoose(area, (nodes) => collapsed
      ? nodes.some((node) => node.contains(caretChild))
      : nodes.some((node) => overlaps(range, node)));
    pushDown(area);
    const restored = document.createRange();
    restored.setStart(...resolve(start));
    if (collapsed) restored.collapse(true);
    else restored.setEnd(...resolve(end));
    return restored;
  }

  function select(range) {
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  }

  function showsJustified(block, area) {
    if (isJustified(block)) return true;
    for (let node = block.parentElement; area && node && node !== area; node = node.parentElement) {
      if (node.matches("p, div, h1, h2, h3") && isJustified(node)) return true;
    }
    return false;
  }

  function allJustified(blocks, area) {
    return blocks.length > 0 && blocks.every((block) => showsJustified(block, area));
  }

  function bindEditor(toolbar, area) {
    const justifyButton = toolbar.querySelector('[data-cmd="justify"]');
    let savedRange = null;

    function paintJustify() {
      if (!justifyButton) return;
      let range = currentRange(area);
      if (range) savedRange = range.cloneRange();
      else if (toolbar.contains(document.activeElement)) range = savedRange;
      const on = Boolean(range) && area.contains(range.commonAncestorContainer) && allJustified(selectedBlocks(area, range), area);
      justifyButton.classList.toggle("is-on", on);
      justifyButton.setAttribute("aria-pressed", String(on));
    }

    function toggleJustify() {
      const range = currentRange(area);
      if (!range) return;
      const restored = prepareBlocks(area, range);
      const blocks = selectedBlocks(area, restored);
      const on = !allJustified(blocks);
      blocks.forEach((block) => setJustified(block, on));
      select(restored);
      area.dispatchEvent(new Event("input", { bubbles: true }));
    }

    toolbar.addEventListener("mousedown", (event) => {
      if (event.target.closest("button")) event.preventDefault();
    });
    toolbar.addEventListener("click", (event) => {
      const button = event.target.closest("button");
      if (!button) return;
      const hadRange = currentRange(area);
      area.focus();
      if (justifyButton && !hadRange && savedRange && area.contains(savedRange.commonAncestorContainer) && savedRange.startContainer !== area) {
        select(savedRange);
      }
      const command = button.dataset.cmd;
      const value = button.dataset.value || null;
      if (command === "justify") {
        toggleJustify();
      } else {
        const before = justifyButton && (command === "formatBlock" || command === "insertUnorderedList") ? currentRange(area) : null;
        const keep = Boolean(before) && allJustified(selectedBlocks(area, before), area);
        if (before) pushDown(area);
        document.execCommand(command, false, value);
        const after = keep ? currentRange(area) : null;
        if (after) {
          const restored = prepareBlocks(area, after);
          selectedBlocks(area, restored).forEach((block) => setJustified(block, true));
          select(restored);
        }
      }
      paintJustify();
    });
    area.addEventListener("paste", (event) => {
      event.preventDefault();
      const html = event.clipboardData.getData("text/html");
      const text = event.clipboardData.getData("text/plain");
      let clean = html ? sanitize(html) : plainToHtml(text);
      // W edytorach bez tego przycisku wklejony tekst zostaje bez justowania.
      if (html && !justifyButton) clean = clean.split(' style="' + JUSTIFY_STYLE + '"').join("");
      document.execCommand("insertHTML", false, clean);
    });
    if (justifyButton) {
      document.addEventListener("selectionchange", paintJustify);
      area.addEventListener("input", paintJustify);
      area.addEventListener("focus", paintJustify);
      new MutationObserver(() => {
        if (savedRange && (!area.contains(savedRange.startContainer) || savedRange.startContainer === area)) savedRange = null;
        paintJustify();
      }).observe(area, { childList: true });
      paintJustify();
    }
  }

  return { looksLikeHtml, plainToHtml, toEditorHtml, sanitize, bindEditor };
})();
