# matplotlib skill: the demo page

A static page that sells the skill and lets a visitor run it: two real Claude Code charts with and without the skill, the P1 template built up in seven steps, the checker at work on three one-line mistakes, a gallery of every pattern on real data, a live playground (Pyodide 314.0.8 from cdn.jsdelivr.net), install commands and a link to the essay. No backend, no analytics. This folder never changes `skills/`.

Status (Dec 10, 2026): the 10x page from `docs/specs/2026-12-10-demo-10x/plan.md` is built and gated; results in `docs/specs/2026-12-10-demo-10x/README.md`. It is not deployed to tvhahn.com; that waits for Tim.

## Layout

```
build.py            orchestrator: catalog -> buildlib modules -> dist/ (+ --check)
buildlib/           one module per section, each build(ctx) -> {"values", "manifest"}
  __init__.py       paths, BuildError, Ctx (ship(), native_dir), templating, the contract
  entries.py        catalog entries: extract block, substitute, render natively, tiles, data
  evidence.py       hero pairs (docs/gallery/comparisons), og.png, install listing
  steps.py          the P1 step ladder (src/steps/P1/N.py)
  critic.py         the checker cases (critic.yaml)
  gallery.py        gallery groups, the New row, the dialog's data
  playground.py     playground values (entry picker, presets, first entry)
catalog.yaml        entries: pattern block x dataset, adapter, exact-count substitutions, presets
evidence.yaml       hero pairs, captions, alt text
steps.yaml          step titles and whys (counts and added lines are computed)
critic.yaml         which entry:preset pairs the checker section shows
src/
  index.html        page skeleton with {{> partial}} markers
  partials/*.html   one per section: head, header, hero, steps, checker, gallery, playground, install, story, footer
  css/*.css         concatenated into site.css in build.py's CSS_ORDER
  js/*.js           shipped flat as deferred scripts (worker.js is fetched, not tagged)
  before/*.py       plain-matplotlib scripts (the playground's plain.py)
  steps/P1/*.py     the step ladder's scripts; the last equals the P1-femto skill script
  runtime.py        run + check + save, shared by the build and the browser
  hub.html          preview hub at dist/index.html (not shipped)
vendor/             fonts (Inter, JetBrains Mono, OFL) and the seaborn wheel's sha256
tests/              G2 test_demo_parity.py, G3 headless.mjs, G4 static_checks.py, G5 browser.spec.mjs
docs/               site-recon.md (R1 to R9), visual-review.md
dist/               COMMITTED build output
  index.html        preview hub (not shipped)
  matplotlib-demo/  the only folder that ships
```

## Contracts

- Section ids: `#top`, `#steps`, `#checker`, `#gallery`, `#playground`, `#install`, `#story`. The playground ids G5 uses (`#run`, `#reset`, `#code`, `#out-img`, `#check-count`, `#pg-pattern`, `#pg-entry`, and the rest in plan section 5.2) are stable.
- Any link may carry `data-run="<entry>"`, `data-run="<entry>:<preset>"`, or `data-run="<entry>" data-step="N"`. `app.js` handles it page-wide: scroll to the playground, start Python (a click is consent, also on phones), open the entry, apply the preset or load the step script. Without JavaScript it is a plain `#playground` link.
- Python starts when the playground comes within one viewport height on desktop, on a `[data-run]` click, or on the Start button on phones and Save-Data. `manifest.json` is fetched at the same moment, not at page load.
- No inline `style=` and no injected `<style>`: the CSP's `style-src 'self'` forbids them. Sizes from data go through attributes, classes or `el.style.setProperty`.
- Every figure carries one source label set by the build: `CLAUDE CODE, NO SKILL`, `CLAUDE CODE + SKILL`, or `TEMPLATE, RENDERED BY THIS BUILD`.
- Copy: no em-dashes in authored text (partials, yaml); text the build quotes from `skills/` (checker messages, "Use for" lines) keeps its own. No timing in static text.

## How to add a catalog entry

One entry in `catalog.yaml` and, optionally, a before script in `src/before/`. No HTML, CSS, JS or test edits.

1. Pick the pattern file and block index, and a dataset name from `data/datasets.yaml`.
2. Write an `adapter` if the dataset's columns are not the ones the template reads. It runs before the template in the same script and may rewrite `data.csv`; the browser stages the raw file again before every run.
3. List `substitutions` (at least the title). Each `old` must match exactly `count` times in the block, or the build fails; each changed line gets a `# demo: <note>` marker.
4. Optional: `before: before/<name>.py` (plain matplotlib, same data), `presets` (one-click edits with exact counts), `gallery: false`, `playground: false`, `new: true` for a new block in an existing pattern file.
5. `uv run demo/build.py`. The build fails if the skill script has any checker ERROR, if a pattern file or block has no entry (unless listed under `uncovered:` with a reason), or if a substitution or preset count is off. A pattern file added to git after `whats_new.baseline` puts its entries in the "New in this version" row by itself.

Fix a broken entry in the catalog. Never edit `skills/` to make an entry pass; report it to the skill work instead.

## Binary files in dist/

`dist/` is built and committed on marlin with ordinary git. Files are UTF-8 text except `.woff2`, `.png` and `.npz` under `fonts/`, `img/` or `data/` (G4 enforces the allowlist). The manifest carries a sha256 for every shipped file. SVG pre-renders ship where the skill SVG is at most 150 KB, otherwise the PNG; seaborn ships as a JSON bundle of its pinned wheel. Real Claude outputs are copied byte for byte. Budgets (G4): first view at most 600 KB, total at most 8 MB, each data file at most 200 KB.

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
# G2 native parity under Pyodide's versions: every entry, preset, step and checker case
uv run --no-project --python 3.14 --with pytest --with matplotlib==3.10.8 --with pandas==3.0.2 \
    --with numpy==2.4.6 --with seaborn==0.13.2 --with pyyaml pytest demo/tests -q -W error::FutureWarning
# G3 real Pyodide in Node (after `npm ci` in demo/): every playground entry, preset, an error case
node demo/tests/headless.mjs               # add --recon for the R3 PDF/SVG/zip probe
# G4 static checks
uv run demo/tests/static_checks.py
# G5 real browser (after `npx playwright install chromium-headless-shell`)
cd demo && DEMO_PORT=8791 npx playwright test   # DEMO_OUT=<dir> serves and reads another build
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
