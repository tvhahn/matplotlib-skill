# matplotlib skill: the demo page

A static page that is a playground for matplotlib: pick a chart from a strip of thumbnails, edit its code, press Run, and see the chart and the skill's checker result. The charts are the skill's own: every plate of its atlas (`skills/matplotlib/atlas/*.py`, run as written) and its pattern templates, run live in the browser (Pyodide 314.0.8 from cdn.jsdelivr.net). Under it, a slim install band. No backend, no analytics. This folder never changes `skills/` or `data/`.

Status (Dec 22, 2026): the minimal playground from `docs/specs/2026-12-10-demo-minimal/README.md` replaced the 10x page (`docs/specs/2026-12-10-demo-10x/`), and the "Playground, alive" round (`docs/specs/2026-12-21-playground-alive/`) made the code and the chart one live object: live typing, scrubbing, your own CSV, share links, session keep, intent preload and an offline cache. The v3 rebuild (`docs/specs/2026-12-22-playground-v3/`) puts the skill v3 atlas on the bench: every plate is an entry that draws in Pyodide as written, on an Atlas shelf beside the Everyday patterns, with two or three things to try per plate, a full-size view, the skill's proof sheet built in the browser, and a long draw that can be stopped. It is not deployed to tvhahn.com; that waits for Tim.

## Layout

```
build.py            orchestrator: catalog -> buildlib modules -> dist/ (+ --check)
buildlib/           section modules, each build(ctx) -> {"values", "manifest"}
  __init__.py       paths, BuildError, Ctx (ship(), native_dir), templating, the contract
  entries.py        catalog entries: extract block, substitute, render natively, pre-renders, data
  plates.py         atlas plates: discover, read docstring and data paths, run natively, ship
  playground.py     page values: strip thumbnails, dataset menu, presets, first entry, og.png
  evidence.py       NOT RUN: the 10x page's hero pairs and install listing
  steps.py          NOT RUN: the 10x page's P1 step ladder
  critic.py         NOT RUN: the 10x page's checker cases
  gallery.py        NOT RUN: the 10x page's gallery
catalog.yaml        entries (pattern block x dataset, adapter, exact-count substitutions,
                    presets), strip_labels (the short label under each pattern strip
                    thumbnail), plates (optional per-plate settings) and first_entry
evidence.yaml, steps.yaml, critic.yaml   inputs of the modules that are not run
src/
  index.html        page skeleton: head, header, intro, playground, install, footer
  partials/*.html   one per section; hero, steps, checker, gallery and story are not included
  css/*.css         site.css is CSS_ORDER in build.py; CSS_UNUSED (steps, checker, gallery) do not ship
  js/*.js           shipped flat as deferred scripts (worker.js is fetched, not tagged);
                    JS_UNUSED (gallery.js, steps.js) do not ship. app.js holds the
                    playground and window.Playground; editor.js, scrub.js (scrubbing),
                    owndata.js (your CSV), share.js (links, keep, intent, Run loader, strip)
  sw.js             the service worker (registered by share.js), shipped beside index.html
  before/*.py       plain-matplotlib scripts (the playground's plain.py)
  steps/P1/*.py     the 10x page's step scripts (not shipped)
  runtime.py        run + check + save, shared by the build and the browser (render for
                    patterns, render_plate for plates)
  hub.html          preview hub at dist/index.html (not shipped)
vendor/             fonts (Inter, JetBrains Mono, OFL) and the seaborn wheel's sha256
tests/              G2 test_demo_parity.py, G3 headless.mjs, G4 static_checks.py,
                    G5 browser.spec.mjs + share.spec.mjs + owndata.spec.mjs +
                    plates.spec.mjs, screens.mjs (review screenshots) and
                    plate_times.mjs (each plate's draw time in Chromium), neither a gate
docs/               site-recon.md (R1 to R9), visual-review.md
dist/               COMMITTED build output
  index.html        preview hub (not shipped)
  matplotlib-demo/  the only folder that ships
```

## Contracts

- Section ids: `#top` (the H1 and one line), `#playground`, `#install`. The playground ids G5 uses are stable: `#run`, `#dl-proof` (made by proof.js), `#reset`, `#code`, `#editor`, `#out-img`, `#out-label`, `#check-count`, `#issues`, `#timing`, `#live-chip`, `#status`, `#run-state`, `#pg-pattern` (its buttons carry `data-group`), `#pg-entry`, `#tab-skill`, `#tab-before`, `#tab-data`, `#switch`, `#show-skill`, `#show-before`, `#dl-png`, `#dl-svg`, `#dl-py`, `#dl-data`, `#loader`, `#failed`, and for scrubbing `#scrub-tip`, `#scrub-chip`, `#scrub-color`, `#pal-pop`.
- The strip has one thumbnail per group, plates first: each plate is its own group (label: its `strip`), then one per pattern group (the group's first playground entry, which is also what a click opens; label: `strip_labels` in catalog.yaml, and a pattern group without one fails the build). The first `STRIP_EAGER` (14, about what 1440 px shows) thumbnails load with the page, the open chart's too; the rest are `loading="lazy"`. `#pg-entry` shows only when the group has more than one entry.
- The switch (`#show-skill`, `#show-before`) does what the `skill.py` and `plain.py` tabs do; it and the `plain.py` tab are hidden for an entry without a before script (every plate). A plate's code tab is named `<slug>.py`; its data tab is hidden when `data_tab` is "none", the `#dl-data` button when it reads no data, `#dl-svg` when `svg` is false.
- `#run-state[data-state]` is `idle`, `loading`, `ready`, `running`, `ok`, `pending` (a typed or scrubbed edit failed and its error waits, shown as "…"), `error`, `restarted`, `stopped` (a long draw was stopped from Run) or `failed`. Tests read the state, never the wording. `#run.nudge` (the lamp border) also marks an edit to a "run" plate that waits for Run.
- Python starts (`html[data-py-start]` names who asked first) on intent: on desktop the pointer resting 150 ms on the code or focus landing in it (`intent`, share.js); else the first Run or Try click (`run`, `preset`), the first scrub (`scrub`), a dropped or picked CSV (`owndata`, on phones too: a file is a request to see it drawn), or a keystroke where intent did not run (`edit`). Desktop is `Playground.eager()`: not narrow (under 600 px) or touch-only screens (`hover: none` and `pointer: coarse`, so phones in landscape too), Save-Data or reduced-data; there neither intent nor a keystroke starts Python. `manifest.json` loads (no Python) when a control needs it or the pointer or focus first enters the editor (for the palette names).
- The Run button is the loader (share.js): `.run-label` holds "▶ Run", or the seconds while Python loads ("▶ 7 s"); `.run-bar` is a lamp bar along its bottom edge, scaled by the custom property `--p` (0 to 1, set through CSSOM) from the `progress` events. The floating `#loader` card stays in the markup for app.js and is hidden by share.css. `#run.nudge` (a lamp border) marks a chart opened from a link and not run yet.
- plain.py is drawn (on opening an entry and at the live start) only while its tab is shown: under your data it is hidden, so no run that is bound to fail. A quiet run of a script not on view (plain.py beside skill.py) leaves `#run-state` alone, and a failed first draw at the live start keeps `error`. Typing while a newly opened entry's texts load is not that entry's text (no `text` event, nothing kept).
- Live typing: once Python is live, the chart redraws 350 ms after the last keystroke (app.js `LIVE_DELAY_MS`) and cross-fades from a ghost copy of the old picture (no layout shift; no fade under reduced motion). A failed typed or scrubbed edit keeps the last good chart and sets `pending`; the error and its marked line show after 1.2 s without an edit (`ERROR_IDLE_MS`) or at once on Run.
- Scrubbing (scrub.js; the contract is its header): number literals drag sideways, colour strings and the skill's palettes (`manifest.playground.palettes`, read from `style-reference.md` and coloured by seaborn at build time) get a chip that opens the native colour picker or a palette popover, True/False toggle from their chip, and Alt+Up/Down or Alt+Enter do the same from the keyboard. The textarea keeps every pointer event; DemoEditor measures the highlight layer's handle spans to hit-test, and a press on a number scrubs only after a mostly horizontal move, so clicks and selections are the browser's. A scrub previews in the highlight layer and commits once with `execCommand("insertText")` (one Ctrl+Z restores it); its frames run without the checker (`runtime.render(check=False)`), and the release runs it once.
- Share link (share.js): `.share-link`, a "link" button after the downloads, copies `#mpl=1.<base64url of deflate-raw JSON>` (`{ v: 1, e: entry, s?: skill.py, b?: plain.py, d?: data }`, only the files that differ from the shipped text, the data dropped first to keep the URL under 8,000 characters, then "too long"). Opening one restores the chart and texts without starting Python and sets `html[data-link]` to `edited` (or `entry`); the hash is untrusted (size caps before and after inflating, a playable entry id, texts only ever become editor text) and is removed from the address bar. With your own CSV in use the data rides along when it fits, and the button's name and its confirmation say so ("copied, with your data"; "copied, code only" when it does not fit; `data-carries` is `data` or `code`).
- Session keep (share.js): sessionStorage `mpl-demo:edits:<entry>` holds a chart's files that differ from the shipped text, `mpl-demo:open` the open chart; a reload restores them, all of a chart's files or none (a failed write keeps nothing). Reset forgets the chart.
- Your own data (owndata.js; its header is the contract): drop a CSV anywhere, pick one with the "+ csv" button (`#od-pick`, one visible word; the plus is CSS), or paste one into the data tab. Nothing is uploaded. `html[data-owndata]` is set while a file is in use; `#od-map` is the one-row mapper; `.thumb.od-off` dims what cannot draw the file. What a chart needs is its `roles:` in catalog.yaml (the schema is the catalog's header), carried into the manifest with `roles.script` (`py/own/<pattern>-<block>.py`, the template block as is). `window.OwnData` exposes the pure core (`parse`, `profile`, `plan`, `build`, `prefsFromCode`) for tests; under Node the file's `module.exports` is the same object. A share link or a reload that brings back your file's texts brings back its state (strip, mapper with the choices read from the code, Reset); before Python is live, `#out.od-wait` dims the sample's pre-render beside your code, only while that chart is open. A link that brings sample data ends the file in use. A data text over 200,000 characters is not highlighted: the editor shows it in the textarea itself (`.code.raw`), so a 2 MB file types at 40 to 220 ms a keystroke (the textarea's own cost, by line count; it was 3.6 s). A downloaded `.py` under your data ends its "your data" block with `df.to_csv("data.csv")`: run next to your file named data.csv, its first run rewrites that file with the mapped columns (keep a copy).
- Service worker (`sw.js?b=<build id>&py=<pyodide version>&cdn=<cdn base>`, scope the page's folder): registered by share.js after the first live start, or at once when one already controls the page. Caches `mpl-demo-py-<pyodide version>` (Pyodide's files, cache first, kept across builds; scipy is cached when a plate first loads it) and `mpl-demo-page-<build id>` (this build's files from the manifest, `py/own/*` and the skill's fonts under `fonts/skill/` included; not precached, cached on use: the pre-renders and plate pictures under `img/prerender/`, `img/og.png` and the plates' data under `data/raw/`; navigations and manifest.json network first); activate deletes only other `mpl-demo-` caches. On a first visit the Python worker starts before the service worker exists and its fetches pass it by, so share.js posts `{ type: "keep", urls, packages }` after each plate draw (and when the service worker takes control): the plate's data files and picture, and the packages it needed; the service worker caches those it lacks (own files under its lazy prefixes only; packages with their dependencies from pyodide-lock.json). The header of sw.js is the contract.
- No inline `style=` and no injected `<style>`: the CSP's `style-src 'self'` forbids them. Sizes from data go through attributes, classes or `el.style.setProperty`.
- Each script's header names its data's source and licence (`# Data: ... (licence: ...)`); the page shows no attribution line.
- Copy: no em-dashes in authored text (partials, yaml); text the build quotes from `skills/` (checker messages) keeps its own. No timing in static text. G5 holds the visible words in `<main>` under 75 in every state (plates.spec "every state"; header and footer are blog chrome; code, dataset options, thumbnail labels, preset chips and visually hidden text are not counted). With a modal open (full size, proof) the page behind is inert and covered, so the count is the dialog's own words, without the proof's quoted lists (the figure's numbers and the checker's messages); the page's words behind it are recorded, not held. Dec 22, 2026, at 1440 and 390: Atlas 64 and 64, Everyday 69 and 65, the mapper 64 and 64, a run plate drawing 63 and 63, full size 17 and 3 (63 behind), proof 27 and 27 (63 behind). Counted plainly (all of `<main>`, lists included) full size is 80 and 66 and proof 152 and 152: over the limit; the dialog rule is a decision recorded in `docs/specs/2026-12-22-playground-v3/README.md`, not settled.

## Plate entries (atlas plates)

Every `skills/matplotlib/atlas/<slug>.py` is an entry, found at build time by `buildlib/plates.py`; a plate added to the skill appears on the next build with no page, catalog or test change. Plates come first in `manifest.entries` and in the strip; the page opens on `catalog.yaml first_entry` (climate-poster: draws in 0.7 s, reads from across a room). Per-plate settings are optional, in `catalog.yaml plates:` (schema in its header).

Run as written. The editor holds the plate file byte for byte (`py/atlas/<slug>.py`; the build asserts it, G2 and G3 compare it with the skill's file, G5 with the editor's text). In Python the repo is mirrored at `/repo` in the browser (a temp folder natively, one per process): `/repo/skills/matplotlib/atlas/<slug>.py` (written before each run, so `__file__` is a real file), `/repo/skills/matplotlib/fonts/*.ttf` (written when Python starts), `/repo/data/raw/...` (a plate's data files, written before each of its draws) and `/repo/figures/`. `runtime.render_plate` runs the code as `__main__` with that `__file__`, cwd `/repo`, and returns the PNG the script itself saved (its own size, dpi and ground; no re-crop). It patches `Figure.savefig` for the run: a PDF save is skipped (the page draws no PDF, and it saves the time), the figure saved first as PNG is the one shown and checked. Edited code that saves no PNG but leaves a figure open shows that figure at 150 dpi. Errors keep the structured error path (`describe_error`, the plate's path as the script name). After each run `runtime.dedupe_fonts` drops repeats from matplotlib's font list: the plates add the skill's fonts on every run, and without it the list grew to 1,700 entries and a draw slowed by 40 % over 150 runs.

Checker. Plates are held to the free look, as `proof.py` is by default: the figure is inspected just before its first PNG save (as `check_figure.py` does), then STYLE findings and the classic "color='dimgrey'" rule are dropped (`runtime.free_look`). Patterns keep the classic look (every finding, as before). WARNs the atlas ships with are counted and shown; nothing else is hidden.

Manifest fields of a plate entry (besides the pattern fields the page already reads):

| field | meaning |
|---|---|
| `kind` | `"plate"` (pattern entries have no `kind`) |
| `id`, `group` | the slug; each plate is its own strip group |
| `label`, `form` | the form name from the docstring head ("Rising stripes") |
| `strip` | the strip label: `plates.<slug>.strip`, else the form name shortened (`plates.strip_label`) |
| `claim`, `use_when`, `avoid_when`, `technique`, `adapt` | the docstring, read as `scripts/build_atlas.py` reads it |
| `run_path` | `skills/matplotlib/atlas/<slug>.py`, the plate's place in the mirror |
| `variants.skill` | `script` (shipped copy), `prerender` (the skill's own `atlas/<slug>.jpg`), `size_px` (of the jpg), `counts`, `issues` (native, free look), `alt` (the docstring head) |
| `png` | `{size_px, bytes}` of the PNG the script saves, natively |
| `data_files` | `[{repo_path, url, bytes}]`: every data file the plate reads, in the order its source names them; `url` is shipped (deduplicated with identical pattern data) |
| `data`, `data_as`, `data_kind` | the main data file (the first one): url, repo path, extension; null when the plate reads none |
| `data_tab` | `"edit"` (text, at most 300 KB: the data tab shows and edits it), `"listing"` (.npz: a read-only listing, `npz_listing`), `"none"` (no data, or text over 300 KB: the tab is hidden) |
| `needs` | Pyodide packages loaded on demand before the first draw (`["scipy"]` for the four plates that import it) |
| `live` | `"type"` (redraws as you type, 350 ms), `"pause"` (redraws 1.2 s after the last key, without the checker; Run checks), `"run"` (only Run or a preset draws it) |
| `watchdog_ms` | how long one draw may run before Python is restarted |
| `draw_ms` | the draw time measured in Chromium, for the record (null for a plate not yet measured) |
| `policy_measured` | false when `live` and `watchdog_ms` are the defaults for an unmeasured plate ("pause", 30 s; "run", 120 s with scipy) |
| `svg` | the svg download is offered (not for "run" plates; not when the native SVG is over 4 MB, as for horizon, quake-globe and winter-sky) |
| `svg_bytes` | the native SVG's size |
| `fonts` | the font files the figure's text is drawn with, natively (G3 holds Pyodide to the same) |
| `thumb`, `thumb_size` | the strip thumbnail (a JPEG made from the jpg) |

`manifest.plates.fonts` is `{dir, files: [{repo_path, url, bytes}]}`: the skill's eleven TTFs and two OFL licences under `fonts/skill/`. The worker fetches the TTFs while Pyodide loads and writes them into `/repo` before the warm-up (loading them with the first plate instead would add their 3.5 MB to that draw; at the start they overlap Pyodide's 30 MB). The plates register them with matplotlib themselves, as in the repo.

Data. A plate's data files are found by reading its source (`plates.data_paths`: paths built from `ROOT`, names bound to such paths, f-strings as globs) and checked natively: the build runs each plate in a mirror that holds only those files, under an audit hook, and fails if it opens another data file or not all of them. They ship once under `data/raw/...` (or the path identical bytes already ship under) and are fetched only when the plate draws (or its data tab opens). An edit to the data tab is written over the shipped file before the next draw.

Live policy, in app.js: "type" is the pattern behaviour; "pause" waits `LIVE_PAUSE_MS` and draws without the checker; "run" draws only on Run, a preset, or the live start when a Run or preset asked for that entry (the one that started Python, or one pressed while Python loaded); anything else that would draw it (typing, scrubbing, Reset, opening, a link) puts the lamp border on Run (`#run.nudge`) instead. A plate's `needs` load in their own call (`LOAD_TIMEOUT_MS`, 180 s) before its first draw; the draw's watchdog is `watchdog_ms`. A plate has no plain.py: the switch and the plain.py tab are hidden; its tab is named `<slug>.py`; the py download is the plate file as it is; plates have no `roles:`, so under your own data they are dimmed, like P6 and P9.

Native build: the build runs the plates with Pyodide's package versions (scipy 1.18.0 and Pillow 12.2.0 are pinned from Pyodide 314.0.8's `pyodide-lock.json`) and with matplotlib's font list cut to the fonts matplotlib ships (`buildlib.bundled_fonts_only`), as Pyodide has them: paper-composite asks for Arial first, and a machine with Arial would draw it with other widths. The mirror path stays the same for every plate in a process: a font registered from a deleted folder makes matplotlib rebuild its font list and fall back to DejaVu on the next plate.

## The bench (atlas.js, proof.js, proof-sheet.js)

- **Shelves.** `section#playground[data-shelf]` is `atlas` (the plates; the page opens there) or `everyday` (the patterns). The switch is a radio group (`.shelf`, two words, stacked beside the strip on wide screens and above it on phones); CSS shows the open shelf's thumbnails, so the strip works without JS. Picking a shelf opens the chart last open there, else its first. Whatever opens a chart on the other shelf (a link, a kept session, your CSV) moves the shelf with it, and the shelf's name glows once (`.moved`, not under reduced motion).
- **Ground.** The chart panel takes the figure's own ground: the manifest's `ground` per plate (`[top, bottom]`, read from the plate's jpg by `plates.ground_of`: an edge row whose channels spread at most 12 is ground; a picture that runs to both edges gets the page's inlet, `#0e151d`), set as `--g1`/`--g2` on `.pg-matte` and the full view; a live draw is sampled the same way in atlas.js. Patterns sit on white. The panel holds one box, so a tall or a wide page never moves the code.
- **Full-size view.** `.full-open` (an icon, no word) or a click on the figure opens `dialog.pg-full` on the figure's ground with the picture on view: the live PNG at its own pixels after a live draw, else the skill's jpg. A click, a tap or the zoom button shows it at its pixel size (at least twice the fit) around that point; drag or scroll pans; Escape or close returns focus. One modal at a time: the full view never opens over the proof sheet, nor the proof sheet over it.
- **Phones (under 900 px).** One column: the chart first, then its row (full size, form name, checker count, downloads), then the code and its foot (run line, Try chips). A press of Run scrolls the chart back into view when it has scrolled away above. Under 600 px the strip runs to the screen's edges and the data tab shows its extension only (`.tab-stem` is visually hidden; the tab's name and title stay the whole file name), so both file tabs, Reset and Run fit at 390 px.
- **Draw progress.** A draw with `draw_ms` of 1.5 s or more fills a lamp line along the panel's foot (`#out.drawing`, `--p`): 80 % at the expected time (`draw_ms`, plus 8 s when scipy still has to load), then on toward the end without stopping, ever slower, so a busy machine shows as a slow bar, never a parked one.
- **Stopping a long draw** (app.js `stopDraw`). Python in a worker cannot be interrupted, so a draw of a "run" plate (7 to 35 s) ends by terminating the worker and starting a fresh one: when another chart is opened while it draws, or when Run is pressed during it. While a "run" plate draws, Run's label counts seconds as "■ 12 s" and its name is "Stop, ■ 12 s" (a visually hidden prefix, `.run-sr`, which also says "Loading Python, " while Python loads); at rest it is "▶ Run" again (no new word). A press in the first 600 ms of a draw does nothing (the second click of a double click is not a Stop); Ctrl+Enter still queues a Run rather than stopping. `Playground.stop()` and `stoppable()` do the same from code. The queue is dropped and the old worker can post nothing more, so no stale result lands. The fresh worker fetches Pyodide, the fonts and scipy again, from the service worker's caches (G5 asserts every such response came from it) or the HTTP cache. When it is up, the open chart is drawn as opening it would (a "run" plate only if Run or a preset was pressed meanwhile); a Stop leaves the chart as it was and sets `stopped`. The fresh worker keeps no figure, so a proof of a chart drawn before the restart draws it again first.
- **Plate presets.** `catalog.yaml plates.<slug>.presets`: two or three chips per plate (66 in all), each a list of exact edits with `count: 1` applied in order, a label of two to four words and a hint (the chip's title). The build applies each one, renders it natively and fails on a checker ERROR; its counts ride in the manifest, and G5 holds a live chip draw to them. A preset must leave every word and number on the figure true (a preset that changes what the key or title states edits that text too). On a "run" plate a chip draws, as Run does.
- **Proof** (proof.js, proof-sheet.js, `runtime.proof_sheet`). A `proof` button after the downloads, enabled with `#dl-png` (it needs a live draw). Its first press loads proof-sheet.js (not in the first view) and adds the dialog's rules to site.css through the CSSOM (`insertRule`; the CSP forbids injected `<style>`, not CSSOM changes, and G5 sees no CSP report). The worker keeps the figure of the last successful draw per entry and script (`<entry>/<script>`) with the rcParams it was made under; the skill's `scripts/proof.py`, shipped byte for byte as `py/proof.py` and fetched on the first proof, builds the sheet (whole figure, phone width, greyscale, deuteranopia, the busiest regions at full size) and lists every printed number, the saved size and the smallest text, as `proof.py chart.py` prints them; the dialog adds the bench's checker lines (the classic look for patterns, the free look for plates). Pillow comes with matplotlib in Pyodide. A chart shown from an earlier visit, or from before a restart, is drawn once more, then proofed. "png" downloads the sheet as `<entry>-proof.png` (`<entry>-plain-proof.png` for a pattern's plain.py).
- **Offline.** Plate pictures and data are cached as they are used online, not precached (the 29 pictures and their data are 12.9 MB). Offline, a plate opened before draws as online (scipy too, once a plate loaded it); one never opened online shows its code, no picture, and the run line says "Offline: this chart's files are not on this device yet. Open it once while online."

## Playground API (`window.Playground`)

app.js exposes a small API so a feature can live in its own `src/js/<feature>.js` without editing app.js. build.py tags `page.js`, `editor.js`, `app.js` first and every other script after them in sorted order, so a feature script can use `window.Playground` as soon as it runs. The full contract is the comment at the top of app.js; in short:

- `entry()` (manifest record, or `{ id }` before the manifest loads), `manifest()`, `ready()` (Promise: manifest and the open entry's texts loaded, no Python).
- `stop()` (stop a long draw, as Run does while one draws; false when there is none), `stoppable()`.
- `text(file)`, `setText(file, value, { mark, run, preview, source })` for `"skill"`, `"before"`, `"data"` (a plate's `"data"` is null until its text loads: when its tab opens, when it draws, or after `originals(id)`); `file()`, `showFile(file)`, `selectEntry(id, { autoRun })` (`autoRun: false` opens an entry without drawing it), `originals(id)` (an entry's shipped texts), `eager()` (desktop: may intent or a keystroke start Python).
- `run({ script, reason, quiet, fast })`: latest wins. One render in flight; a newer request for the same entry and script replaces a queued one (which resolves `{ superseded: true }` and never runs); a request for an entry that is no longer open resolves `{ dropped: true }`. A finished run's chart is shown even if a newer run is queued (so the chart follows a drag); its error is dropped in that case. Before Python is live it starts Python and resolves `{ notLive: true }`. On a "run" plate, a request that is not a Run or a preset resolves `{ held: true }` and lights the Run border. Reasons `"type"` and `"scrub"` make errors quiet (see below); `fast: true` skips the skill's checker (a scrub's frames; the badge keeps the last checked counts and the `"result"` event says `checked: false`). `setText` takes `fast` too.
- `ensureLive(reason)`, `isLive()`, `on(event, fn)` (returns an unsubscribe) for `"result"`, `"error"`, `"entry"` (the first entry included, when `ready()` resolves), `"live"`, `"text"`, `"progress"` (Python loading stages: `{ key, label, state, step, steps, ms }`); `editor` is the DemoEditor instance (`preview`, `commit`, `replace`, `mark`, ...).

## How to add a catalog entry

One entry in `catalog.yaml` and, optionally, a before script in `src/before/`. No HTML, CSS, JS or test edits.

1. Pick the pattern file and block index, and a dataset name from `data/datasets.yaml`.
2. Write an `adapter` if the dataset's columns are not the ones the template reads. It runs before the template in the same script and may rewrite `data.csv`; the browser stages the raw file again before every run.
3. List `substitutions` (at least the title). Each `old` must match exactly `count` times in the block, or the build fails; each changed line gets a `# demo: <note>` marker.
4. Optional: `before: before/<name>.py` (plain matplotlib, same data), `presets` (one-click edits with exact counts), `playground: false`. A new pattern file also needs a `strip_labels` entry.
5. `uv run demo/build.py`. The build fails if the skill script has any checker ERROR, if a pattern file or block has no entry (unless listed under `uncovered:` with a reason), or if a substitution or preset count is off.

Fix a broken entry in the catalog. Never edit `skills/` to make an entry pass; report it to the skill work instead.

## Binary files in dist/

`dist/` is built and committed on marlin with ordinary git. Files are UTF-8 text except `.woff2`, `.ttf`, `.png`, `.jpg`, `.npz` and `.gz` under `fonts/`, `img/` or `data/` (G4 enforces the allowlist). The manifest carries a sha256 for every shipped file. SVG pre-renders ship where the skill SVG is at most 150 KB, otherwise a 100-DPI PNG; a plate's static picture is the skill's own `atlas/<slug>.jpg`; pattern strip thumbnails are 240x150 palette PNGs, plate thumbnails 176x112 JPEGs made from the jpg; seaborn ships as a JSON bundle of its pinned wheel. Budgets (G4; the reasons are in static_checks.py): first view (page, CSS, scripts, two web fonts, the open chart's picture and the 14 eager strip thumbnails) at most 600 KB (548 KB; it was 599 KB before the build shipped site.css and the tagged scripts without comments, 574 KB with plates before the shelves, proof and presets, 460 KB before plates); each pattern data file at most 200 KB; each plate data file at most 1.7 MB; each plate's lazy cost (picture and data) at most 1.5 MB, paper-composite at most 4 MB (3.5 MB: the two .csv.gz of all runs that its result panel reads); total at most 24 MB (21.5 MB, 331 files; 5.5 MB before plates).

## Build and gates

All commands from the repo root. Set `export TMPDIR=$HOME/.cache` (the build writes scratch files there).

```bash
uv run demo/build.py                       # build into demo/dist/ (about 40 s warm, 5.5 min cold)
uv run demo/build.py --check               # rebuild to scratch with no cache, must be byte-identical
uv run demo/build.py --out DIR             # scratch build anywhere
uv run demo/build.py --no-cache            # render every plate natively again

# G1 skill tests green; skills/ unchanged by the demo
uv run --no-project --with pytest --with matplotlib --with seaborn --with pandas --with numpy \
    --with scipy --with pyyaml --with pillow pytest tests/ -q
git diff --stat <skill branch> -- skills/  # must be empty
# G2 native parity under Pyodide's versions: every entry, plate and preset, plus build --check
uv run --no-project --python 3.14 --with pytest --with matplotlib==3.10.8 --with pandas==3.0.2 \
    --with numpy==2.4.6 --with seaborn==0.13.2 --with scipy==1.18.0 --with pillow==12.2.0 \
    --with pyyaml pytest demo/tests -q -W error::FutureWarning   # G2_DIST=<out> for another build
# G3 real Pyodide in Node (after `npm ci` in demo/): every pattern entry, preset, plate, an error case
cd demo && node tests/headless.mjs         # --recon: R3 probe; G3_DIST=<out>; G3_ONLY=slug,slug
# Each plate's draw time in Chromium (not a gate; the numbers behind catalog plates:)
node demo/tests/plate_times.mjs http://127.0.0.1:8772           # --starts: cold and warm start only
# G4 static checks
uv run demo/tests/static_checks.py
# G5 real browser (after `npm ci` and `npx playwright install chromium-headless-shell` in demo/):
# browser.spec, share.spec, owndata.spec and plates.spec, one worker; share.spec also serves
# DEMO_PORT + 1, so keep that port free
cd demo && DEMO_PORT=8821 npx playwright test   # DEMO_OUT=<dir> serves and reads another build
cd demo && DEMO_PORT=8821 npx playwright test owndata.spec.mjs   # one spec
cd demo && DEMO_PORT=8821 npx playwright test plates.spec.mjs -g "every plate"   # one test
# Review screenshots: final-<state>-<width>.png at 1440x900 and 390x844, both at
# deviceScaleFactor 2 (Atlas, five plates live, a preset, proof, full size zoomed,
# Everyday with plain matplotlib, your CSV); a third argument picks states
node demo/tests/screens.mjs <out-dir> http://127.0.0.1:8772 [state,state]
```

The native renders of the plates and their presets are cached in `demo/.cache/renders/` (git-ignored), keyed by a sha256 of everything that decides them: the code, the bytes of every data file, `runtime.py`, `buildlib/__init__.py` and `plates.py`, the skill's scripts and fonts, Python and every installed package's version. A hit is used as is (a bad or missing entry is a miss and is rendered); `--check` and `--no-cache` neither read nor write the cache, so `--check` compares against renders made in that run. Old entries are not pruned: `rm -r demo/.cache/renders` clears them. `og.png` is drawn with its own look (matplotlib's defaults, Source Sans 3), not whatever the last native render left behind.

What ships is the source, except that site.css carries no comments and the tagged scripts (page.js ... share.js) no whole-line `//` comments, each opening with a line naming its commented source in `demo/src/js/` (`build.strip_js_comments`; the build fails if a template literal or string spans lines, the one case where that is unsafe). worker.js, proof-sheet.js and sw.js ship as they are.

G3 holds every SVG pre-render to byte equality with Pyodide's output except P9's three entries, which come out 0.09 pt narrower in Pyodide (cause not isolated); those are held to the raster rule and to checker messages equal up to their numbers. Plates: the shipped script equal to the skill's file, checker findings equal to the native ones exactly, the PNG the same size, the same font files (Source Sans or Serif where the plate asks for them) and the raster rule against the native PNG (all 29 pass the default rule; `PLATE_RULES` is empty). `DEMO_PROXY_SHIM=1` is only for the old build VM, whose egress proxy needs preemptive auth.

## Preview on marlin

Ports 8772 (localhost) and 8447 (tailscale serve).

```bash
git clone --branch demo/pyodide --single-branch https://github.com/tvhahn/matplotlib-skill ~/Documents/matplotlib-demo-preview
systemd-run --user --unit=matplotlib-demo-preview python3 -m http.server 8772 --bind 127.0.0.1 --directory ~/Documents/matplotlib-demo-preview/demo/dist
tailscale serve --bg --https=8447 http://127.0.0.1:8772
systemd-run --user --unit=matplotlib-demo-pull --on-calendar='*:*:00' git -C ~/Documents/matplotlib-demo-preview pull --ff-only
```

Teardown: `systemctl --user stop matplotlib-demo-preview matplotlib-demo-pull.timer; tailscale serve --https=8447 off`. View on marlin at `http://127.0.0.1:8772/` (hub), on the tailnet at `https://marlin.tail4af5aa.ts.net:8447/`.
