# matplotlib skill: the demo page

A static page that is a playground for matplotlib: pick a chart from a strip of thumbnails, edit its code, press Run, and see the chart and the skill's checker result. Every chart starts from a pattern template of the skill, run live in the browser (Pyodide 314.0.8 from cdn.jsdelivr.net). Under it, a slim install band. No backend, no analytics. This folder never changes `skills/`.

Status (Dec 10, 2026): the minimal playground from `docs/specs/2026-12-10-demo-minimal/README.md` replaced the 10x page (`docs/specs/2026-12-10-demo-10x/`). It is not deployed to tvhahn.com; that waits for Tim.

## Layout

```
build.py            orchestrator: catalog -> buildlib modules -> dist/ (+ --check)
buildlib/           section modules, each build(ctx) -> {"values", "manifest"}
  __init__.py       paths, BuildError, Ctx (ship(), native_dir), templating, the contract
  entries.py        catalog entries: extract block, substitute, render natively, pre-renders, data
  playground.py     page values: strip thumbnails, dataset menu, presets, first entry, og.png
  evidence.py       NOT RUN: the 10x page's hero pairs and install listing
  steps.py          NOT RUN: the 10x page's P1 step ladder
  critic.py         NOT RUN: the 10x page's checker cases
  gallery.py        NOT RUN: the 10x page's gallery
catalog.yaml        entries (pattern block x dataset, adapter, exact-count substitutions,
                    presets) and strip_labels (the short label under each strip thumbnail)
evidence.yaml, steps.yaml, critic.yaml   inputs of the modules that are not run
src/
  index.html        page skeleton: head, header, intro, playground, install, footer
  partials/*.html   one per section; hero, steps, checker, gallery and story are not included
  css/*.css         site.css is CSS_ORDER in build.py; CSS_UNUSED (steps, checker, gallery) do not ship
  js/*.js           shipped flat as deferred scripts (worker.js is fetched, not tagged);
                    JS_UNUSED (gallery.js, steps.js) do not ship
  before/*.py       plain-matplotlib scripts (the playground's plain.py)
  steps/P1/*.py     the 10x page's step scripts (not shipped)
  runtime.py        run + check + save, shared by the build and the browser
  hub.html          preview hub at dist/index.html (not shipped)
vendor/             fonts (Inter, JetBrains Mono, OFL) and the seaborn wheel's sha256
tests/              G2 test_demo_parity.py, G3 headless.mjs, G4 static_checks.py,
                    G5 browser.spec.mjs, screens.mjs (review screenshots, not a gate)
docs/               site-recon.md (R1 to R9), visual-review.md
dist/               COMMITTED build output
  index.html        preview hub (not shipped)
  matplotlib-demo/  the only folder that ships
```

## Contracts

- Section ids: `#top` (the H1 and one line), `#playground`, `#install`. The playground ids G5 uses are stable: `#run`, `#reset`, `#code`, `#editor`, `#out-img`, `#out-label`, `#check-count`, `#issues`, `#timing`, `#live-chip`, `#status`, `#run-state`, `#pg-pattern` (its buttons carry `data-group`), `#pg-entry`, `#tab-skill`, `#tab-before`, `#tab-data`, `#switch`, `#show-skill`, `#show-before`, `#dl-png`, `#dl-svg`, `#dl-py`, `#dl-data`, `#start-btn`, `#loader`, `#failed`.
- The strip has one thumbnail per pattern group: the group's first playground entry, which is also what a click opens. Its label is `strip_labels` in catalog.yaml; a group without one fails the build. `#pg-entry` shows only when the group has more than one entry.
- The switch (`#show-skill`, `#show-before`) does what the `skill.py` and `plain.py` tabs do; it and the `plain.py` tab are hidden for an entry without a before script.
- `#run-state[data-state]` is `loading`, `ready`, `running`, `ok`, `error`, `restarted` or `failed`. Tests read the state, never the wording.
- Python starts when the playground comes within one viewport height on desktop (at load, since it is at the top), on the Start button on phones and Save-Data, or on Run. `manifest.json` is fetched at the same moment, after first paint.
- No inline `style=` and no injected `<style>`: the CSP's `style-src 'self'` forbids them. Sizes from data go through attributes, classes or `el.style.setProperty`.
- Each script's header names its data's source and licence (`# Data: ... (licence: ...)`); the page shows no attribution line.
- Copy: no em-dashes in authored text (partials, yaml); text the build quotes from `skills/` (checker messages) keeps its own. No timing in static text. G5 holds the visible words in `<main>` under 70 (header and footer are blog chrome; code, dataset options, thumbnail labels and preset chips are not counted).

## Playground API (`window.Playground`)

app.js exposes a small API so a feature can live in its own `src/js/<feature>.js` without editing app.js. build.py tags `page.js`, `editor.js`, `app.js` first and every other script after them in sorted order, so a feature script can use `window.Playground` as soon as it runs. The full contract is the comment at the top of app.js; in short:

- `entry()` (manifest record, or `{ id }` before the manifest loads), `manifest()`, `ready()` (Promise: manifest and the open entry's texts loaded, no Python).
- `text(file)`, `setText(file, value, { mark, run, preview, source })` for `"skill"`, `"before"`, `"data"`; `file()`, `showFile(file)`, `selectEntry(id)`.
- `run({ script, reason, quiet })`: latest wins. One render in flight; a newer request for the same entry and script replaces a queued one (which resolves `{ superseded: true }` and never runs); a request for an entry that is no longer open resolves `{ dropped: true }`. A finished run's chart is shown even if a newer run is queued (so the chart follows a drag); its error is dropped in that case. Before Python is live it starts Python and resolves `{ notLive: true }`. Reasons `"type"` and `"scrub"` make errors quiet (see below).
- `ensureLive(reason)`, `isLive()`, `on(event, fn)` (returns an unsubscribe) for `"result"`, `"error"`, `"entry"`, `"live"`, `"text"`; `editor` is the DemoEditor instance (`preview`, `commit`, `replace`, `mark`, ...).

## How to add a catalog entry

One entry in `catalog.yaml` and, optionally, a before script in `src/before/`. No HTML, CSS, JS or test edits.

1. Pick the pattern file and block index, and a dataset name from `data/datasets.yaml`.
2. Write an `adapter` if the dataset's columns are not the ones the template reads. It runs before the template in the same script and may rewrite `data.csv`; the browser stages the raw file again before every run.
3. List `substitutions` (at least the title). Each `old` must match exactly `count` times in the block, or the build fails; each changed line gets a `# demo: <note>` marker.
4. Optional: `before: before/<name>.py` (plain matplotlib, same data), `presets` (one-click edits with exact counts), `playground: false`. A new pattern file also needs a `strip_labels` entry.
5. `uv run demo/build.py`. The build fails if the skill script has any checker ERROR, if a pattern file or block has no entry (unless listed under `uncovered:` with a reason), or if a substitution or preset count is off.

Fix a broken entry in the catalog. Never edit `skills/` to make an entry pass; report it to the skill work instead.

## Binary files in dist/

`dist/` is built and committed on marlin with ordinary git. Files are UTF-8 text except `.woff2`, `.png` and `.npz` under `fonts/`, `img/` or `data/` (G4 enforces the allowlist). The manifest carries a sha256 for every shipped file. SVG pre-renders ship where the skill SVG is at most 150 KB, otherwise a 100-DPI PNG; strip thumbnails are 240x150 palette PNGs; seaborn ships as a JSON bundle of its pinned wheel. Budgets (G4): first view (page, CSS, scripts, fonts, the chart and the 14 strip thumbnails) at most 600 KB, total at most 6 MB, each data file at most 200 KB.

## Build and gates

All commands from the repo root. Set `export TMPDIR=$HOME/.cache` (the build writes scratch files there).

```bash
uv run demo/build.py                       # build into demo/dist/
uv run demo/build.py --check               # rebuild to scratch, must be byte-identical
uv run demo/build.py --out DIR             # scratch build anywhere

# G1 skill tests green; skills/ unchanged by the demo
uv run --no-project --with pytest --with matplotlib --with seaborn --with pandas --with numpy --with pyyaml \
    pytest tests/ -q
git diff --stat <skill branch> -- skills/  # must be empty
# G2 native parity under Pyodide's versions: every entry and preset, plus build --check
uv run --no-project --python 3.14 --with pytest --with matplotlib==3.10.8 --with pandas==3.0.2 \
    --with numpy==2.4.6 --with seaborn==0.13.2 --with pyyaml pytest demo/tests -q -W error::FutureWarning
# G3 real Pyodide in Node (after `npm ci` in demo/): every playground entry, preset, an error case
node demo/tests/headless.mjs               # add --recon for the R3 PDF/SVG/zip probe
# G4 static checks
uv run demo/tests/static_checks.py
# G5 real browser (after `npx playwright install chromium-headless-shell`)
cd demo && DEMO_PORT=8791 npx playwright test   # DEMO_OUT=<dir> serves and reads another build
# Review screenshots (1440x900 and 390x844; viewport and full page; static and live)
node demo/tests/screens.mjs <out-dir> http://127.0.0.1:8772
```

G3 holds every SVG pre-render to byte equality with Pyodide's output except P9's three entries, which come out 0.09 pt narrower in Pyodide (cause not isolated); those are held to the raster rule and to checker messages equal up to their numbers. `DEMO_PROXY_SHIM=1` is only for the old build VM, whose egress proxy needs preemptive auth.

## Preview on marlin

Ports 8772 (localhost) and 8447 (tailscale serve).

```bash
git clone --branch demo/pyodide --single-branch https://github.com/tvhahn/matplotlib-skill ~/Documents/matplotlib-demo-preview
systemd-run --user --unit=matplotlib-demo-preview python3 -m http.server 8772 --bind 127.0.0.1 --directory ~/Documents/matplotlib-demo-preview/demo/dist
tailscale serve --bg --https=8447 http://127.0.0.1:8772
systemd-run --user --unit=matplotlib-demo-pull --on-calendar='*:*:00' git -C ~/Documents/matplotlib-demo-preview pull --ff-only
```

Teardown: `systemctl --user stop matplotlib-demo-preview matplotlib-demo-pull.timer; tailscale serve --https=8447 off`. View on marlin at `http://127.0.0.1:8772/` (hub), on the tailnet at `https://marlin.tail4af5aa.ts.net:8447/`.
