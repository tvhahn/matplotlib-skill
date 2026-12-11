// #steps: turns the ordered list of steps into the single-stage stepper.
// Everything the stage shows is copied from the list's own markup (no fetch), so the
// list stays the one source and the page reads the same with JavaScript off.
// Controls: range (arrow keys), Previous, Next, Play (every 1.8 s, stops at the end,
// on any other input, and when the section leaves the viewport). No autoplay.
"use strict";

(() => {
  const section = document.getElementById("steps");
  const stage = document.getElementById("steps-stage");
  const list = document.getElementById("steps-list");
  if (!section || !stage || !list) return;

  const items = Array.from(list.querySelectorAll(":scope > li.step"));
  if (items.length < 2) return;

  const $ = (id) => document.getElementById(id);
  const range = $("steps-range");
  const prev = $("steps-prev");
  const next = $("steps-next");
  const play = $("steps-play");
  const frame = $("steps-fig");
  const imgs = Array.from(frame.querySelectorAll("img"));
  const last = items.length - 1;
  const PLAY_MS = 1800;

  const steps = items.map((li) => {
    const img = li.querySelector(".fig-matte img");
    const q = (sel) => li.querySelector(sel);
    return {
      n: Number(li.dataset.step),
      src: img.getAttribute("src"),
      alt: img.getAttribute("alt"),
      label: q(".fig-label").textContent,
      caption: q("figcaption").lastChild.textContent.trim(),
      counter: q(".step-n").textContent,
      title: q(".step-title").textContent,
      why: q(".step-why"),
      principle: q(".step-principle"),
      check: q(".step-check"),
      code: q(".step-code"),
    };
  });

  const w = Number(stage.dataset.w);
  const h = Number(stage.dataset.h);
  if (w > 0 && h > 0) frame.style.setProperty("aspect-ratio", `${w} / ${h}`);

  let current = -1;
  let front = 0;
  let timer = null;

  function swapImage(s) {
    const back = imgs[1 - front];
    const shown = imgs[front];
    if (shown.getAttribute("src") === s.src) return;
    let done = false;
    const flip = () => {
      if (done) return;
      done = true;
      back.classList.add("is-front");
      shown.classList.remove("is-front");
      shown.setAttribute("alt", "");
      front = 1 - front;
    };
    back.alt = s.alt;
    back.addEventListener("load", flip, { once: true });
    back.addEventListener("error", flip, { once: true });
    back.src = s.src;
    if (back.complete && back.naturalWidth) flip();
  }

  function show(n) {
    n = Math.max(0, Math.min(last, n));
    if (n === current) return;
    current = n;
    const s = steps[n];
    // Text and code change at once; the picture follows when it has loaded.
    $("steps-n").textContent = s.counter;
    $("steps-title").textContent = s.title;
    $("steps-why").textContent = s.why.textContent;
    const pr = $("steps-principle");
    pr.textContent = s.principle ? s.principle.textContent : "";
    pr.hidden = !s.principle;
    $("steps-check").replaceChildren(...Array.from(s.check.childNodes, (c) => c.cloneNode(true)));
    $("steps-code").replaceChildren(s.code.cloneNode(true));
    $("steps-label").textContent = s.label;
    $("steps-caption").textContent = s.caption;
    $("steps-run").dataset.step = String(s.n);
    range.value = String(n);
    range.setAttribute("aria-valuetext", `${s.counter}: ${s.title}`);
    prev.disabled = n === 0;
    next.disabled = n === last;
    swapImage(s);
  }

  function stop() {
    if (timer === null) return;
    clearInterval(timer);
    timer = null;
    play.setAttribute("aria-pressed", "false");
    play.textContent = "Play";
  }

  function start() {
    if (current === last) show(0);
    play.setAttribute("aria-pressed", "true");
    play.textContent = "Pause";
    timer = setInterval(() => {
      if (current >= last) { stop(); return; }
      show(current + 1);
      if (current >= last) stop();
    }, PLAY_MS);
  }

  range.addEventListener("input", () => { stop(); show(Number(range.value)); });
  prev.addEventListener("click", () => { stop(); show(current - 1); });
  next.addEventListener("click", () => { stop(); show(current + 1); });
  play.addEventListener("click", () => { if (timer === null) start(); else stop(); });
  // Any other input inside the section (a link, a key, a tap on the code) stops Play.
  section.addEventListener("pointerdown", (e) => { if (!play.contains(e.target)) stop(); });
  section.addEventListener("keydown", (e) => { if (!play.contains(e.target)) stop(); });

  if ("IntersectionObserver" in window) {
    new IntersectionObserver((entries) => {
      for (const en of entries) if (!en.isIntersecting) stop();
    }).observe(section);
  }
  document.addEventListener("visibilitychange", () => { if (document.hidden) stop(); });

  imgs[0].classList.add("is-front");
  imgs[1].classList.remove("is-front");
  show(0);
  stage.hidden = false;
  section.classList.add("is-stepper");
})();
