// The gallery (#gallery): pattern filter and the detail <dialog>.
//
// Without this script every tile is a link to its full image and every filter chip is
// an in-page link to its group. With it, the chips become toggle buttons that hide the
// other groups, and a tile opens #gal-dialog filled from manifest.json: the full figure,
// the source label, data source and licence, the checker result, the script in a night
// code block (Copy is page.js's delegated handler), Open in the playground (a [data-run]
// link that app.js handles), and Previous / Next through the visible tiles.
(function () {
  "use strict";
  const root = document.getElementById("gallery");
  const dlg = document.getElementById("gal-dialog");
  if (!root || !dlg) return;
  const $ = (id) => document.getElementById(id);

  let manifest = null;
  const scripts = new Map();
  let items = [];        // tiles (li) in the order Previous / Next walk them
  let pos = -1;
  let opener = null;     // the link that opened the dialog; focus returns to it

  function loadManifest() {
    if (!manifest) {
      manifest = fetch("manifest.json").then((r) => {
        if (!r.ok) throw new Error(`manifest.json: HTTP ${r.status}`);
        return r.json();
      });
    }
    return manifest;
  }

  function loadScript(path) {
    if (!scripts.has(path)) {
      scripts.set(path, fetch(path).then((r) => {
        if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
        return r.text();
      }));
    }
    return scripts.get(path);
  }

  // ---------------------------------------------------------------- filter

  const chips = [];
  const status = $("gal-status");

  function groups() {
    return Array.from(root.querySelectorAll(".gal-group"));
  }

  function applyFilter(key) {
    let shown = 0;
    for (const g of groups()) {
      const on = key === "all" ? g.dataset.group !== "new" : g.dataset.group === key;
      g.hidden = !on;
      if (on) shown += g.querySelectorAll(".gal-tile").length;
    }
    // With "All", the new row stays visible above the groups.
    if (key === "all") {
      const nw = root.querySelector('.gal-group[data-group="new"]');
      if (nw) nw.hidden = false;
    }
    for (const c of chips) c.setAttribute("aria-pressed", String(c.dataset.filter === key));
    if (status) status.textContent = `Showing ${shown} chart${shown === 1 ? "" : "s"}.`;
  }

  const nav = $("gal-filter");
  if (nav) {
    for (const a of Array.from(nav.querySelectorAll("a.gal-chip"))) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = a.className;
      b.dataset.filter = a.dataset.filter;
      b.textContent = a.textContent;
      b.setAttribute("aria-pressed", String(a.dataset.filter === "all"));
      b.addEventListener("click", () => applyFilter(b.dataset.filter));
      a.replaceWith(b);
      chips.push(b);
    }
  }

  // ---------------------------------------------------------------- dialog

  function badge(c) {
    if (!c.ERROR && !c.WARN && !c.STYLE) return "Checker: clean";
    return "Checker: " + ["ERROR", "WARN", "STYLE"].filter((k) => c[k]).map((k) => `${c[k]} ${k}`).join(", ");
  }

  function setText(id, text) {
    const el = $(id);
    el.textContent = text || "";
    el.hidden = !text;
  }

  function findEntry(m, id) {
    return m.entries.find((e) => e.id === id);
  }

  function findReal(m, src) {
    for (const g of m.gallery.groups) for (const r of g.real) if (r.src === src) return [r, g];
    return [null, null];
  }

  function groupOf(m, id) {
    return m.gallery.groups.find((g) => g.id === id);
  }

  async function fill(li) {
    const m = await loadManifest();
    const img = $("gal-d-img");
    const code = $("gal-d-code").querySelector("code");
    const check = $("gal-d-check");
    const run = $("gal-d-run");
    const wrap = $("gal-d-codewrap");
    check.replaceChildren();

    if (li.dataset.entry) {
      const e = findEntry(m, li.dataset.entry);
      const g = groupOf(m, e.group);
      const sk = e.variants.skill;
      setText("gal-d-kicker", `${g ? g.pid + " · " : ""}Template, rendered by this build${e.new ? " · New" : ""}`);
      setText("gal-d-title", e.label);
      img.src = sk.prerender;
      img.width = e.tile_size[0];
      img.height = e.tile_size[1];
      img.alt = sk.alt || e.label;
      setText("gal-d-cap", sk.alt);
      setText("gal-d-data", `Data: ${e.source} (${e.license}). ${e.description}.`);
      const head = document.createElement("p");
      head.className = "gal-d-checkhead";
      head.textContent = badge(sk.counts);
      check.append(head);
      if (sk.issues.length) {
        const ul = document.createElement("ul");
        for (const i of sk.issues) {
          const liI = document.createElement("li");
          const sev = document.createElement("span");
          sev.className = `gal-sev gal-sev--${i.severity.toLowerCase()}`;
          sev.textContent = i.severity;
          liI.append(sev, " ", i.message);
          ul.append(liI);
        }
        check.append(ul);
      }
      check.hidden = false;
      run.hidden = !e.playground;
      run.dataset.run = e.id;
      wrap.hidden = false;
      $("gal-d-codelabel").textContent = `${e.id}.py`;
      code.textContent = "Loading the script…";
      const want = li;
      try {
        const text = await loadScript(sk.script);
        if (items[pos] === want) code.textContent = text;
      } catch (err) {
        if (items[pos] === want) code.textContent = `Could not load the script: ${err.message}`;
      }
    } else {
      const [r, g] = findReal(m, li.dataset.real);
      setText("gal-d-kicker", `${g ? g.pid + " · " : ""}${r.label}`);
      setText("gal-d-title", g ? g.name : "Claude Code output");
      img.src = r.src;
      img.width = r.size[0];
      img.height = r.size[1];
      img.alt = r.caption;
      setText("gal-d-cap", r.caption);
      setText("gal-d-data", "Output Claude Code produced with the skill installed, copied unchanged.");
      check.hidden = true;
      run.hidden = true;
      run.dataset.run = "";
      wrap.hidden = true;
      code.textContent = "";
    }
  }

  function visibleItems() {
    return Array.from(root.querySelectorAll(".gal-group:not([hidden]) .gal-tile"));
  }

  function updateNav() {
    $("gal-d-prev").disabled = pos <= 0;
    $("gal-d-next").disabled = pos >= items.length - 1;
    $("gal-d-pos").textContent = `${pos + 1} of ${items.length}`;
    // A button that just became disabled drops focus; hand it to the other one.
    const f = document.activeElement;
    if (f && f.disabled) (f.id === "gal-d-prev" ? $("gal-d-next") : $("gal-d-prev")).focus();
  }

  async function show(i) {
    pos = i;
    updateNav();
    $("gal-d-code").scrollTop = 0;
    await fill(items[pos]);
  }

  async function open(li, link) {
    items = visibleItems();
    opener = link;
    const i = items.indexOf(li);
    if (!dlg.open) dlg.showModal();
    try {
      await show(i < 0 ? 0 : i);
    } catch (err) {
      setText("gal-d-title", "Could not load this chart's details");
      setText("gal-d-cap", err.message);
    }
  }

  let restoreFocus = true;
  function close(focusBack) {
    restoreFocus = focusBack;
    if (dlg.open) dlg.close();
  }

  dlg.addEventListener("close", () => {
    // The tile currently shown gets focus, so Previous / Next leave the reader there.
    const li = items[pos];
    const target = li && li.querySelector(".gal-open");
    if (restoreFocus && (target || opener)) (target || opener).focus({ preventScroll: false });
    restoreFocus = true;
  });

  root.addEventListener("click", (ev) => {
    const a = ev.target.closest && ev.target.closest("a.gal-open");
    if (!a || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
    ev.preventDefault();
    open(a.closest(".gal-tile"), a);
  });

  $("gal-d-close").addEventListener("click", () => close(true));
  $("gal-d-prev").addEventListener("click", () => { if (pos > 0) show(pos - 1); });
  $("gal-d-next").addEventListener("click", () => { if (pos < items.length - 1) show(pos + 1); });
  // app.js scrolls to the playground on [data-run] clicks; close first, focus stays put.
  $("gal-d-run").addEventListener("click", () => close(false));
  // A click on the backdrop lands on the <dialog> element itself, outside its box.
  dlg.addEventListener("click", (ev) => {
    if (ev.target !== dlg) return;
    const r = dlg.getBoundingClientRect();
    const inside = ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom;
    if (!inside) close(true);
  });
  dlg.addEventListener("keydown", (ev) => {
    if (ev.target.closest && ev.target.closest("pre, button, a")) return;
    if (ev.key === "ArrowLeft" && pos > 0) { ev.preventDefault(); show(pos - 1); }
    if (ev.key === "ArrowRight" && pos < items.length - 1) { ev.preventDefault(); show(pos + 1); }
  });
})();
