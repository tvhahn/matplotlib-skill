# matplotlib skill page, 10x: plan (Dec 10, 2026)

Status: plan only, nothing built. Branch `demo/pyodide`. Supersedes the page described in `docs/specs/2026-12-10-demo-interactive-editor/README.md`; the playground built there is kept and becomes one section of a longer page.

Tim's two complaints: the page does not match the blog's theme, and it does not sell the skill. A third requirement arrived mid-planning: show many more real charts, covering every pattern file (P1 to P9 and `other-charts.md`), get the `.npz` patterns (P6, P9) in, and make adding a pattern a catalog entry and nothing else, with a "new in this version" slot for patterns a parallel skill-improvement effort may add.

## 1. Diagnosis: why the current page does not sell

Evidence: `demo/.cache/screens/desktop-live.png`, `phone-live.png`, and the blog captures in the scratchpad `blogshots/` folder.

1. It is a different site. White ground, a rounded blue primary button, pill-shaped pattern buttons, a system sans face, and a thin bar that says "tvhahn.com". The blog is steel-950 night, Inter 500 titles, JetBrains Mono eyebrows in tracked capitals, square hairline frames, one warm colour (the lamp, `#f2ac7e`), and charts on a cream paper matte with a lamp "FIG. 1" label. Nothing on the demo says it belongs to the same author.
2. The headline sells the mechanism. "Edit the chart code. Run it. Python draws it in your browser." is about Pyodide. The product is a Claude Code skill. A visitor who reads only the headline learns nothing about what the skill does for them.
3. The first viewport is 26 lines of code clipped at the right edge. The chart, which is the product, gets less than half the width and sits beside a scroll box. On the phone the first chart is about one and a half screens down, below 20 clipped lines of Python and four preset buttons.
4. The comparison is hidden. "Without the skill" exists only as a `plain.py` tab and a thumbnail below the fold. And it is matplotlib's defaults written by hand, which is a weaker claim than the repo can make: `docs/gallery/comparisons/` holds real Claude output with and without the skill.
5. The page says "Nothing here calls Claude" and then shows no Claude output at all. The strongest evidence in the repo (three real pairs, nine real skill outputs) is absent.
6. The checker is shown in its dullest state: "0 errors, 0 style. No issues." A critic with nothing to say proves nothing. It only becomes interesting after a visitor finds a preset and presses it.
7. One chart at a time, four patterns out of ten pattern files. Nobody can see the range.
8. No install. There is no command to copy, no statement of what is in the skill, no link to the story of how it was built. The only exit is a text link to GitHub in the lede.
9. No order of persuasion. The page opens at the deepest level of engagement (edit code) and has nowhere to go from there.

## 2. Positioning, promise, big idea

Positioning: an open-source Claude Code skill that makes Claude's matplotlib charts look like Tim's hand-made ones. For people who already ask Claude for charts and then fix them.

The one promise: ask for a chart in one line and get one you do not have to fix.

The big idea, the sentence a visitor repeats: "It is a folder of Markdown that gives Claude one person's taste in charts, plus a checker that holds it to that taste."

The page's most specific provable fact: the skill's chart of the Dow Jones labelled the 1929 peak and the default one did not; same data, same prompt (`docs/gallery/comparisons/p3-*.png`, README "Before vs. After"). It goes in the first viewport.

## 3. Decision: standalone page, themed with the blog's tokens

Recommendation: keep the standalone static page built by `demo/build.py` in this repo, and reproduce the blog's shell exactly with copied tokens, self-hosted fonts and a static header and footer. Do not move it into the Astro site.

Reasons:

- The gates live here. G2 to G5, the byte-identical `--check`, the exact-match CSP test and the marlin preview all run against `demo/dist/`. An Astro page would put the page in one repo and its tests in another.
- The blog's own pages cannot meet this CSP. Astro emits inline scripts and Shiki writes inline styles (`code-night.css` needs `!important` for that reason). `style-src 'self'` with no inline attributes is easier to keep on a hand-built page.
- The blog header is React islands (search, mobile menu) fed by a site-wide search index. We need the look, not the islands.
- The skill is pinned by commit. The page is rendered from `skills/` at a known commit and says so. That provenance is lost if the site repo vendors a copy.
- Previews already run from this repo on marlin 8772 and 8447.

Cost of this choice, and how it is contained: the theme is copied, so it can drift. Packet 1 records the source commit of `feelit_tim` `origin/master` in `demo/src/theme.css` and G4 checks that the token values (`--color-inlet`, `--color-lamp`, the steel scale, the font stacks) equal a list in the test. A later blog theme change is then a one-file update with a failing check to prompt it.

What "exact" means here:

- Tokens, `@font-face` fallbacks and the `.ps-*` component classes are copied verbatim from `astro/src/styles/global.css` (eyebrow, rule, title, h2, lede, meta, link, btn, chip, frame, focus).
- Fonts: Inter Variable and JetBrains Mono Variable, latin subset, from `@fontsource-variable/inter@5.3.0` and `@fontsource-variable/jetbrains-mono@5.3.0` (the versions in the site's lockfile; 48,256 and 40,404 bytes). Committed under `demo/vendor/fonts/` with their OFL licence files and sha256 values, copied to `dist/matplotlib-demo/fonts/`. Inter is preloaded as the blog does. Same-origin fonts need no CSP change (`default-src 'self'` covers `font-src`).
- Header: the blog's solid bar (sticky, steel-950 at 80% with blur, soft hairline under it, `max-width: 72rem`, 1rem side padding), "Tim von Hahn" in Inter 600, links Home, Posts, About, Projects, the divider, the GitHub icon. No link is marked current. The search icon is left out because search needs the site's index; this is the one visible difference and it is deliberate. On phones the blog shows the name, the GitHub icon, search and a three-line menu button (`blogshots/home-390.png`). The page shows the name, the GitHub icon and the same menu button in the same positions, built as `<details class="nav-menu"><summary aria-label="Menu">` with the four links in a panel under the bar, so it opens without JavaScript. Packet 1 opens the live blog's menu at 390 px and matches the panel's ground, spacing and type.
- Footer: the blog's three columns (About, Quick Links, Connect), the copyright line and the CC BY 4.0 link, same classes and spacing. The year comes from the HEAD commit date so the build stays deterministic.
- Links to the site are absolute (`https://www.tvhahn.com/posts` and so on) so they work from the marlin preview.
- Figures: every chart sits on the blog's matte panel (`#f4f1ea`, 14 px, square corners) with a mono lamp "FIG. N" label and a steel-400 caption, numbered by a CSS counter as in `Image.astro`.
- Code: the inlet ground, hairline frame, the header strip with a tracked mono label, and the "pacific night" token colours from `shikiNight.mjs` (keywords `#f8fafc`, text `#e2e8f0`, values `#cbd5e1`, comments and punctuation `#94a3b8`, strings in the lamp). The editor's `tok-*` classes map onto these.
- Cross-document fade: the page opts in with `@view-transition { navigation: auto }` and names the header `site-header` as the blog does, so arriving from a blog page holds the header still. Skipped under reduced motion.
- Dark only, as the blog is.

Binary files in `dist/`: allowed from now on, for `.woff2`, `.png` and `.npz` only. The UTF-8-only rule existed because the build VM could push text snapshots only. `dist/` is now built and committed on marlin with ordinary git, so the reason is gone. G4 changes from "every file decodes as UTF-8" to "every file decodes as UTF-8 unless its extension is on the binary allowlist and its path is under `fonts/`, `img/` or `data/`", and the manifest carries a sha256 for every file as it does today. The seaborn JSON bundle stays as it is.

CSP string: unchanged, byte for byte.

## 4. The page, top to bottom

Seven sections. Everything above the playground works with no JavaScript and no Python. Python never loads until the visitor reaches the playground or asks for it.

### 4.1 First viewport: two charts Claude drew

The visitor sees the blog's header, a lamp eyebrow, a two-line title, a three-line lede, two text links, and directly under them two charts side by side on paper: FIG. 1, Claude Code without the skill; FIG. 2, Claude Code with it. Both are the Dow Jones, 1915 to 1968. The left has axis lines and tick marks, rotated year labels, a legend box in the plot area and a red line with a dot on every year. The right has bars coloured by above or below average, a quiet legend, and a label on the 1929 peak. Under the pair, three chips switch the evidence to the other two real pairs (ranked bars of collision rates, violins of penguin body mass). No wipe: the pairs differ in size and aspect ratio, which is what broke the first wipe. Side by side at 900 px and wider, stacked below that.

### 4.2 What the skill changes: one chart, seven decisions

The visitor has seen the result and now sees the cause. One chart (FEMTO loss functions, the P1 template) starts as matplotlib's defaults and becomes the template's output in seven steps. Each step shows the chart, the few lines of code that step added, one sentence on why (quoting the skill's own design principle where one applies), and the checker's count for that state. The visitor drags a slider or presses Next. The last step is the P1 template itself, byte for byte.

### 4.3 It checks its own work

The visitor learns the skill is not only a style sheet. Three real failures, each a chart with one line changed, each with the checker's actual message beside it: a title pushed onto its subtitle, a legend moved onto the data, value labels shrunk to 5 pt. A two-way switch shows the broken and the fixed figure. Copy states what Claude does with this in the skill's workflow: run the checker, fix every ERROR, then look at the PNG.

### 4.4 The gallery: every pattern, on real data

The wall. Ten pattern groups (P1 to P9 and the four other-charts blocks), about thirty charts, every one rendered by this build from the skill's template text on a real dataset, plus the nine real outputs Claude made with the skill. Chips filter by pattern. Each tile says which kind it is. A tile opens a detail view with the full figure, the script, the data source and licence, and the checker's result. Tiles that can run live say so and open in the playground. If the skill gains a pattern since the baseline commit, a "New in this version" row appears first.

### 4.5 The playground: run the templates yourself

The existing editor and live output, restyled as a night code block beside a paper figure. Every gallery entry is selectable, including P6 and P9. Python starts when this section comes near the viewport on desktop, or on a button press on phones and Save-Data.

### 4.6 Install

Three commands with copy buttons, a one-line prompt to try, and a listing of what the folder contains with line counts taken from the files at build time.

### 4.7 How it was built

Two sentences and a link to the essay, a link to the repository, then the blog's footer.

## 5. Contracts shared by all packets

These are fixed before parallel work starts. Packet 1 lands them as a scaffold commit (wave 0).

### 5.1 File layout

`demo/build.py` becomes an orchestrator. It loads `demo/catalog.yaml`, calls each module in `demo/buildlib/` in a fixed order, concatenates CSS, assembles `index.html` from partials and writes the manifest. Each module exposes `build(ctx) -> dict` where `ctx` carries paths, the parsed catalog, the rendered entries and a `ship(rel_path, bytes)` function, and the returned dict is merged into the template values and into `manifest[<module name>]`.

`demo/src/partials/*.html`: one file per section, included by `{{> name}}` markers in `demo/src/index.html`. `demo/src/css/*.css`: concatenated in a fixed order into one `site.css`. `demo/src/js/*.js`: shipped as separate deferred files.

No inline `style=` and no injected `<style>` anywhere. A position or size that depends on data is set through a class, a `width`/`height` attribute, or CSSOM (`el.style.setProperty` is allowed by `style-src 'self'`; G5 asserts zero CSP violations to prove it).

### 5.2 Section ids and existing ids

Section ids: `#top`, `#steps`, `#checker`, `#gallery`, `#playground`, `#install`, `#story`. All ids the current G5 spec uses inside the playground stay as they are (`#run`, `#reset`, `#code`, `#out-img`, `#issues`, `#check-count`, `#run-state`, `#run-error`, `#err-head`, `#err-tb`, `#start-btn`, `#loader`, `#failed`, `#preset-list`, `#dl-png`, `#dl-svg`, `#dl-py`, `#dl-data`, `#tab-skill`, `#tab-before`, `#tab-data`, `#vs-skill`, `#vs-before`). `#status` moves from the old top bar into the playground's head.

### 5.3 Opening something in the playground

Any element may carry `data-run="<entry id>"` or `data-run="<entry id>:<preset id>"` on an `<a href="#playground">`. `app.js` handles clicks on `[data-run]` document-wide: scroll to the playground, start Python if it has not started (a click is consent, also on phones), select the entry, apply the preset. Without JavaScript the link scrolls to the playground. Other packets only write the attribute.

### 5.4 Catalog schema, version 2

One catalog drives the gallery and the playground. An entry is a pattern block on a dataset:

- `id`, `pattern_file`, `block`, `label`, `dataset` (a name in `data/datasets.yaml`), `data_as` (`data.csv` or `data.npz`, or a path such as `data/raw/precomputed/p9/dataset.npz` when the template reads one), `adapter`, `substitutions` with exact counts: as today.
- `gallery`: default true. `playground`: default true. `featured`: optional, marks the playground's first entry and the gallery's larger tiles.
- `before`: optional plain-matplotlib script. `presets`: optional.
- Nothing else is required. A new pattern file in `skills/matplotlib/patterns/` gets onto the page by adding one entry. No HTML, CSS, JS or test edits.

Build rules that make this safe:

- Coverage: the build fails if any `patterns/*.md` file has no gallery entry, and if any python block in a pattern file has none, unless the block is listed under `uncovered:` in the catalog with a reason. Today the only listed block is P7 block 1 (the spectrogram), which has no real dataset in `data/`; the tests feed it random numbers and the page shows real data only.
- Every entry must render with zero checker ERRORs or the build fails. WARN and STYLE counts are shown as they are.
- Pattern metadata (name from the file's H1, the "Use for" line) is read from the pattern file, never retyped.
- New in this version: the catalog has `whats_new: {baseline: d2c1682, label: "New in this version"}`. The build asks git which files under `skills/matplotlib/patterns/` were added after the baseline, marks their entries `new: true`, and the gallery renders the "New in this version" row only when at least one exists. Today the row is absent. An entry may also set `new: true` by hand for a new block in an existing file.

### 5.5 How P6 and P9 get in

They ship as the `.npz` files they are. The files are 4 to 8 KB each, binary is now allowed in `dist/`, and `np.load` works in Pyodide, so the templates run verbatim with no conversion and no edited template text. The worker fetches the file as bytes and writes it to the path the template reads. Converting to CSV or JSON would mean rewriting the template's loading lines, which breaks the "template taken verbatim" claim. In the playground the `data.csv` tab for these entries is labelled `data.npz` and shows a read-only listing of array names, dtypes and shapes produced at build; the script stays editable.

### 5.6 Image formats and budgets

Every catalog entry gets a gallery PNG rendered by the build at 100 DPI. An entry also ships SVG pre-renders (skill and plain) only when its skill SVG is at most 150 KB; the build measures this and records `prerender: svg` or `prerender: png` in the manifest. Dense figures (P6's probability dots, scatter clouds) are expected to exceed it; nobody has measured them yet, so the rule is by size, not by pattern name. The playground shows the SVG where there is one and the gallery PNG otherwise until the first live run. G3 keeps SVG byte equality for entries with `prerender: svg` and uses the existing raster threshold against the native PNG in `.cache/` for the rest. Real Claude outputs from `docs/gallery/` are copied byte for byte. Budgets in G4: first view at most 600 KB (index.html, site.css, two fonts, the first hero pair, deferred scripts; estimate 380 KB); every image below the first viewport has `loading="lazy"` and explicit `width` and `height`; total shipped at most 8 MB (estimate 4.5 MB).

### 5.7 Source labels

Every figure on the page carries exactly one of three labels, in mono capitals, and the build sets it, not the author of a partial: `CLAUDE CODE, NO SKILL` (the three `*-no-skill_1.png` files), `CLAUDE CODE + SKILL` (files from `docs/gallery/comparisons/*-skill_1.png` and `docs/gallery/01-final-improvement/`), `TEMPLATE, RENDERED BY THIS BUILD` (everything from the catalog).

## 6. Interactive elements

### 6.1 Evidence pair switcher (`#top`)

- What: three real pairs; one shown at a time. Chips: "Time series", "Ranked bars", "Distributions".
- Data: `docs/gallery/comparisons/p3-*`, `p1-*`, `p4-*` (copied, sha256 in manifest). Captions and alt text in `demo/evidence.yaml`.
- Mechanism: three visually hidden radio inputs (`#pair-p3`, `#pair-p1`, `#pair-p4`) with `<label class="ps-chip">`; CSS `:checked` sibling selectors show `#pair-fig-p3` and so on. No JavaScript.
- No-JS and failure: works as is. If CSS fails all three pairs show in sequence.
- Phone: figures stack, FIG. 1 above FIG. 2; chips are 40 px tall.
- Only the first pair's images are eager; the other two pairs are lazy.

### 6.2 Step ladder (`#steps`)

- What: seven states of the P1 FEMTO chart. Controls: `#steps-range` (`<input type="range" min="0" max="6">`), `#steps-prev`, `#steps-next`, `#steps-play`. Display: `#steps-fig` (two stacked `<img>` that cross-fade), `#steps-n` ("Step 3 of 7"), `#steps-title`, `#steps-why`, `#steps-code` (the lines this step added, as a night code block), `#steps-check` (checker counts and messages for this state), and a link "Open this step in the playground" (`data-run="P1-femto"` plus the step script, see below).
- Steps, as authored scripts `demo/src/steps/P1/0.py` to `6.py`: 0 matplotlib defaults; 1 the theme (`sns.set_theme`, whitegrid, DejaVu Sans); 2 sort so the largest is on top; 3 one hue, a darker shade on the bar the takeaway is about; 4 value labels on the bars, then drop the value axis and the grid; 5 despine, zero-length ticks, dimgrey text; 6 left-aligned title and a subtitle computed from the data. The engineer may regroup if a step does not change the picture enough, but there are at most eight and the list in `steps.yaml` is the single source.
- Truth rules enforced by the build: the last step's script must equal the catalog's `P1-femto` skill script exactly; every step must run; every step's checker counts and messages are recorded from the native render and shown as recorded; each step's "added lines" are computed by diffing against the previous step, never typed.
- Data: `demo/steps.yaml` (title, why, optional principle number per step), the step scripts, SVG pre-renders `img/steps/P1-N.svg`.
- No-JS: the section is an ordered list of seven figures with their text and code, fully readable. The script adds a class to the section that turns the list into the single-stage stepper.
- Failure: if a step image fails to load the text and code still change.
- Motion: cross-fade 200 ms; none under reduced motion. Play advances every 1.8 s and stops at the end, on any input, and when the section leaves the viewport. No autoplay.
- Keyboard: the range input takes arrow keys; buttons are ordinary buttons; step text is in an `aria-live="polite"` region.
- Phone: chart on top, slider and buttons (44 px) under it, then text, then code scrolling sideways inside its box.
- Opening a step in the playground: the step link carries `data-run="P1-femto"` and `data-step="N"`; `app.js` loads `py/steps/P1/N.py` into the editor as an edited `skill.py`.

### 6.3 Checker cases (`#checker`)

- What: three cards. Each has the figure, a two-way switch "With the edit" and "As the template writes it", the one-line diff, and the checker's messages for the edited state with their severity (ERROR, WARN, STYLE) as chips.
- Data: existing presets `P5-classifiers:pad`, `P3-temp:legend`, `P1-femto:tiny`, listed in `demo/critic.yaml`. In the current manifest these report 1 ERROR, 1 ERROR plus 1 WARN, and 1 WARN, so each has something to show. `buildlib/critic.py` renders each listed case itself (script from the entry, edit from the preset), saves the SVG and records the issue messages; `entries.py` keeps recording counts only.
- Build rule: a case whose edited render has zero issues fails the build, so the section cannot show a critic with nothing to say.
- Mechanism: radios and CSS as in 6.1 (`#case-<id>-edit`, `#case-<id>-clean`). No JavaScript.
- Each card links "Run this in the playground" with `data-run="<entry>:<preset>"`.
- No-JS: works. Phone: cards stack; the figure comes first.
- The checker returns no coordinates, so the page draws no boxes on the figure. Do not fake them.

### 6.4 Gallery (`#gallery`)

- What: a grid of tiles grouped by pattern, in pattern-file order, `other-charts` last. Group head: mono id ("P3"), the pattern's name and its "Use for" line, both read from the pattern file. Tiles: image on the matte, source label (5.7), dataset name, checker badge, and "Runs live" where `playground` is true.
- Content target, about 30 template renders plus 9 real outputs. At least two datasets per pattern. Proposed entries (the engineer confirms each renders cleanly and drops any that does not): P1 femto loss functions, IMS loss functions, car crashes top 10, Titanic survival by class; P2 mpg horsepower by cylinders, diamonds carat by clarity, Iowa electricity by source; P3 global temperature, Dow Jones, CO2, flights; P4 penguins body mass, diamonds price by colour, tips by day; P5 classifier AUC, health spending, GLUE, happiness by region; P6 penguins, iris, wine; P7 penguins, mpg, diamonds, flights pivot; P8 fmri by region, stocks; P9 breast cancer, titanic, penguins; other-charts line (stocks), scatter (penguins), histogram (diamonds price), grouped bar (tips). Adapters for P1, P2, P4, P8 and other-charts follow the fixtures in `tests/test_patterns.py`.
- Real outputs: the nine PNGs the README uses for its pattern table are placed first in their pattern's group with the `CLAUDE CODE + SKILL` label.
- Filter: chips `#gal-filter` with one chip per pattern plus "All" and, when present, "New". JavaScript toggles a `hidden` attribute on groups. Without JavaScript the chips are in-page links to each group's heading.
- Detail view: a native `<dialog id="gal-dialog">` filled from the manifest: full image, caption, source and licence from `data/datasets.yaml`, checker result, the script in a night code block with a Copy button, "Open in the playground" (`data-run`), Previous and Next. Escape and the backdrop close it; focus returns to the tile. Without JavaScript each tile is a link to the full PNG.
- New slot: section 5.4. The row sits above the first group and its tiles carry a lamp "NEW" chip.
- Phone: one column of tiles at full width, two columns from 480 px; the dialog is full-screen.

### 6.5 Playground (`#playground`)

Behaviour kept from today: three files, Run, Reset, presets, error line marking, watchdog, downloads, checker on every run. Changes:

- Entry picker: `#pg-pattern` chips (one per pattern group) and `#pg-entry` (a `<select>` of that pattern's datasets). Replaces the four pills. Built from the manifest, so a new catalog entry appears with no code change.
- Python start: on desktop, an IntersectionObserver starts the load when `#playground` is within one viewport height, or on any `[data-run]` click. Phones, Save-Data and reduced-data keep the Start button with the size stated. A visitor who never scrolls this far never downloads Pyodide.
- `.npz` entries: section 5.5. `worker.js` gains a bytes path.
- Look: editor as a night code block with a strip ("SKILL.PY", line count, Run and Reset in the strip); output as a matte figure with a "FIG." label whose caption is the live timing line; checker panel as a hairline frame with severity chips; presets as `ps-chip` buttons; downloads as mono links.
- Timings appear only in text the page measures at run time. No timing is written into static copy.

### 6.6 Copy buttons (`#install`, gallery dialog)

`<button class="copy" data-copy-target="<id of pre>">`. Uses `navigator.clipboard.writeText`; the label changes to "Copied" for two seconds in a fixed-width box. If the call rejects, the script selects the text of the block so Ctrl+C works. Without JavaScript the buttons are hidden by a `no-js` rule and the commands are plain selectable text.

### Cut after consideration

A draggable wipe (geometry differs between pairs), drawing checker boxes on the figure (no coordinates available), a prompt box that pretends to call Claude (no API calls, and it would be a fake), a light theme, scroll-driven animation, score charts from `results.tsv` (the essay itself says those scores rewarded the wrong thing), share-by-URL.

## 7. Copy

Voice: Tim's, first person where a person is speaking, plain, facts before adjectives. No em-dashes in any authored copy (checker messages quoted from the skill keep theirs). Canadian spelling ("colour") as in the essay.

Title tag: `The matplotlib skill for Claude Code: charts you don't have to fix`

Meta description: `An open-source Claude Code skill that makes Claude's matplotlib and seaborn charts look hand-made: sorted, labelled, despined, with the takeaway in the subtitle. See real before and after output, every template, and run them in your browser.`

### Top

- Eyebrow (lamp): `OPEN SOURCE · CLAUDE CODE SKILL`
- H1: `Claude drew both of these charts. The second one used the skill.`
- Lede: `The matplotlib skill is a folder of Markdown: a style reference, nine chart templates and a checker. It gives Claude Code my taste in charts, so a one-line request comes back sorted, labelled and annotated, without the fixing-up afterwards. Same data and same prompt for both charts below.`
- Links: `Install the skill` (to `#install`), `See every template` (to `#gallery`)
- FIG. 1 label: `CLAUDE CODE, NO SKILL`. Caption: `Dow Jones Industrial Average, 1915 to 1968. Axis lines and tick marks, rotated year labels, a red rolling mean with a dot on every year.`
- FIG. 2 label: `CLAUDE CODE + SKILL`. Caption: `Same data, same prompt. Bars are coloured by whether they sit above or below the average, and the 1929 peak is labelled where it happened.`
- Second pair captions: `Collision rate by state. Ten bars in one saturated red.` and `Sorted, one hue, the value printed on every bar, so the axis could go.`
- Third pair captions: `Penguin body mass by species. Three colours, a grey panel, a dashed grid.` and `Every bird drawn as a point over its violin, and the median printed on each.`

The engineer checks each caption against the image before shipping and rewrites any clause the image does not show.

### Steps

- Eyebrow: `WHAT THE SKILL CHANGES`
- H2: `One chart, seven decisions`
- Intro: `This is matplotlib's default bar chart of my PhD results, and then the same chart after each thing the template does to it. The last step is the template, unchanged.`
- Step titles: `Matplotlib's defaults` / `Set the theme once` / `Sort it` / `One colour, and one darker bar` / `Print the values, drop the axis` / `Remove the frame` / `Say what it shows`
- Step whys (one sentence each, to be checked against the render): `Nothing is wrong with it. Nothing is said by it either.` / `Whitegrid and DejaVu Sans, the same line in every template.` / `Categories with no natural order go largest first, so rank is read by position.` / `Colour that repeats bar length adds nothing. The darker bar is the one the subtitle talks about.` / `With the number on the bar, the reader does not need to trace a gridline. Principle 9: the reader should never do arithmetic.` / `Principle 5: despine, degrid, then add back only what the reader needs.` / `The subtitle is computed from the data, so it stays true when the data changes.`
- Controls: `Previous`, `Next`, `Play`, `Step 3 of 7`, `Open this step in the playground`
- Checker line: `Checker: 2 style issues` (numbers from the manifest), and for the last step `Checker: clean`

### Checker

- Eyebrow: `THE CHECKER`
- H2: `It measures the figure, not the code`
- Intro: `The skill ships a script that runs your chart and inspects what was drawn: text that collides, a legend sitting on data, labels too small to read, spines and tick marks that crept back. Claude runs it on every chart, fixes each error, and only then looks at the image. Here are three one-line mistakes and what it says about them.`
- Switch labels: `With the edit` / `As the template writes it`
- Card titles: `Title pushed onto the subtitle` / `Legend moved onto the data` / `Labels at 5 pt`
- Link: `Run this in the playground`

### Gallery

- Eyebrow: `THE TEMPLATES · {N} CHARTS FROM {M} PATTERN FILES` (numbers from the manifest)
- H2: `Every pattern, on real data`
- Intro: `Each chart marked TEMPLATE was drawn by this page's build from the skill's own template text, with only the title and the column names filled in. Charts marked CLAUDE CODE + SKILL are output Claude produced with the skill installed. Open one to read its script.`
- New row heading: `New in this version`
- Tile badges: `RUNS LIVE`, `NEW`, `CHECKER: CLEAN`, `CHECKER: 1 WARN`
- Dialog: `Script`, `Copy`, `Data: {source} ({licence})`, `Open in the playground`

### Playground

- Eyebrow: `RUN IT`
- H2: `Change a line and run it`
- Intro: `Python, matplotlib and the skill's checker run in your browser. Nothing you type leaves the page. Pick a chart, edit the script, and press Run.`
- Start button (phones): `Start Python (about 30 MB, first visit only)`
- Kept microcopy: `Try an edit`, `Reset`, `Run`, `edited`, the error and watchdog messages as they are.

### Install

- Eyebrow: `INSTALL`
- H2: `Three commands`
- Code block 1 (strip label `SHELL`):

```bash
git clone https://github.com/tvhahn/matplotlib-skill.git ~/matplotlib-skill
mkdir -p ~/.claude/skills
ln -s ~/matplotlib-skill/skills/matplotlib ~/.claude/skills/matplotlib
```

- Then: `Open Claude Code in any project and ask for a chart:`
- Code block 2 (strip label `CLAUDE CODE`): `make a chart of collision rates by state using the matplotlib skill`
- Then: `It picks the chart type, writes a script you keep, runs the checker, and saves a PDF and a PNG to ./figures/.`
- Sub-head: `What is in the folder`
- A mono listing generated at build, each line a file and its line count: `SKILL.md`, `style-reference.md`, the ten files in `patterns/`, `scripts/check_figure.py`. Followed by: `It needs matplotlib, seaborn, numpy and pandas. MIT licence.`
- Links: `Source on GitHub`, `Try it for one session only: claude --add-dir ~/matplotlib-skill`

The plugin commands in the README (`/plugin marketplace add tvhahn/matplotlib-skill`) are left off the page: the repo has `.claude-plugin/plugin.json` but no marketplace manifest, and commit `d391103` describes the marketplace method as non-existent. Tim to confirm before it is advertised.

### Story

- Eyebrow: `HOW IT WAS BUILT`
- H2: `Fifty iterations, and one wrong turn`
- Body: `I built the skill from charts I had made by hand over four projects, then let an automated loop improve it overnight. The scores went up and the charts got worse. The essay is about why.`
- Link: `Read: I Taught Claude to Make Beautiful Charts. Then It Forgot How.`
- Closing line above the footer, small mono: `Skill at commit {short sha}. Build {build id}. No server, no analytics.`

### Claims ledger

Packet 6 verifies each line against its source before the page ships, and removes or rewrites any that fails.

| Claim | Source |
|---|---|
| Same data, same prompt, with and without the skill | `README.md` "Before vs. After"; `docs/blog/building-a-claude-code-skill.md` |
| Nine templates plus other charts | `skills/matplotlib/patterns/` (P1 to P9, `other-charts.md`) |
| What the checker reports | `skills/matplotlib/SKILL.md` section 5; `scripts/check_figure.py` |
| Claude runs the checker, fixes errors, then looks at the PNG | `SKILL.md` workflow steps 5 and 6 |
| Dependencies | `SKILL.md` "Dependencies" line |
| Saves PDF and PNG to `./figures/`, writes a script you keep | `SKILL.md` section 4 |
| Fifty iterations; charts from four projects; scores up, charts worse | the essay |
| MIT | `LICENSE` |
| Nothing typed leaves the page; no analytics | CSP `connect-src`, G4 host check |
| Every count shown (charts, files, lines, checker issues) | generated from the manifest at build |

Not claimed anywhere: a model name or date for the comparison images (not recorded in the repo), any benchmark score, any timing in static text, "publication-quality" as the page's own adjective.

## 8. Work packets

Six packets. No file is owned by two. Wave 0 is Packet 1's scaffold and must be committed before the others start; Packets 2 to 5 then run in parallel; Packet 6 runs last and is the only one that builds and commits `dist/`. Every engineer reads `demo/README.md`, this plan, and `~/.claude/commands/commit.md` first, commits to `demo/pyodide` with explicit staging of their own files only, never edits `skills/`, never pushes to the site repo's master.

### Packet 1: foundation, theme, build orchestrator, G4

- Goal: the page shell is the blog's, and the build is modular so four engineers can add sections without touching the same file.
- Owns: `demo/build.py`, `demo/buildlib/__init__.py`, `demo/src/index.html`, `demo/src/partials/head.html`, `header.html`, `footer.html`, `demo/src/css/theme.css`, `demo/src/css/base.css`, `demo/vendor/fonts/*`, `demo/tests/static_checks.py`.
- Inputs: the blog sources in the scratchpad export and `feelit_tim` `origin/master` (`astro/src/styles/global.css`, `styles/code-night.css`, `components/Header.astro`, `Footer.astro`, `Image.astro`, `data/shikiNight.mjs`, `astro/package-lock.json` for font versions and integrity hashes).
- Wave 0 (first commit, about an hour): split `build.py` into the orchestrator plus `buildlib/entries.py` (today's entry rendering, moved unchanged), with empty stubs `buildlib/evidence.py`, `steps.py`, `critic.py`, `gallery.py`; partial includes; CSS concatenation; stub partials for every section with the ids in 5.2; move `style.css` to `css/playground.css` and `app.js`, `editor.js`, `worker.js` to `src/js/` unchanged. The page must build and look as it does today. Then announce the scaffold commit.
- After wave 0: theme.css (tokens, font faces, fallbacks, `.ps-*` classes, figure matte and FIG counter, night code block and strip, `tok-*` colours, chips, focus rings, reduced-motion and forced-colors rules), header and footer, view-transition opt-in, head metadata including `og:title`, `og:description`, `og:image` (the path only; Packet 3 makes the file), `theme-color` `#111827`. Fonts fetched once with `npm pack` at the pinned versions, integrity checked against the site's lockfile, committed with licences.
- G4 updates: binary allowlist (section 3), token-equality check, nav allowlist for the site and essay URLs, first-view budget computed over the new first-view set, lazy and width/height check for below-fold images, font files present and hashed, "no em-dash in authored copy" check (the partials and the yaml files; text the build inserts from `skills/` is exempt, because the checker's own messages contain em-dashes and are shown verbatim), no inline style check kept, CSP equality kept.
- Acceptance: `uv run demo/build.py` and `--check` pass; G4 passes; at 1440 and 390 the header and footer match the blog captures side by side (same heights, type, colours; screenshot pairs saved to `docs/specs/2026-12-10-demo-10x/screens/`); computed `font-family` of `h1` resolves to Inter Variable and of `.ps-eyebrow` to JetBrains Mono Variable; zero CSP violations in the console.

### Packet 2: catalog, entries and gallery

- Goal: every pattern file is on the page on real data, and adding one is a catalog entry.
- Owns: `demo/catalog.yaml`, `demo/buildlib/entries.py`, `demo/buildlib/gallery.py`, `demo/src/partials/gallery.html`, `demo/src/css/gallery.css`, `demo/src/js/gallery.js`, `demo/src/before/*`.
- Inputs: section 5.4 to 5.7 and 6.4; `tests/test_patterns.py` fixtures for adapters; `data/datasets.yaml`; `docs/gallery/01-final-improvement/`, `docs/gallery/comparisons/*-skill_1.png`.
- Work: catalog schema v2; about 30 entries; `.npz` support in native rendering and in what is shipped; coverage and zero-ERROR build rules; `whats_new` via git; PNG tiles at 100 DPI; manifest fields the playground needs (per entry: label, pattern, script path, data path and kind, `playground`, `new`, counts, issues, npz listing); gallery partial generated from the manifest; filter and dialog script.
- Acceptance: the build fails when a pattern file is temporarily added to a scratch copy of `skills/` without an entry, and passes when one entry is added, with the new tile and the "New in this version" row appearing and no other file edited (git only sees committed files, so do this on a throwaway local branch in a scratch worktree and delete the branch afterwards); every pattern file has at least two tiles; all entries render with zero ERRORs; gallery works with JavaScript off (links open PNGs, chip links jump to groups); dialog is keyboard operable and axe-clean; `--check` is byte-identical twice in a row.

### Packet 3: evidence, install, story

- Goal: the first viewport and the closing sections.
- Owns: `demo/evidence.yaml`, `demo/buildlib/evidence.py`, `demo/src/partials/hero.html`, `install.html`, `story.html`, `demo/src/css/sections.css`, `demo/src/js/page.js`.
- Inputs: section 4.1, 4.6, 4.7, 6.1, 6.6 and the copy in section 7; the three comparison pairs.
- Work: copy the comparison PNGs with hashes (`p3-skill_1.png` and `p4-skill_1.png` are byte-identical to `dowjones.png` and `skill-p4.png` in `01-final-improvement/`; `ctx.ship` stores each distinct file once, keyed by sha256, and Packet 2's gallery reuses the same path); optional and first to be cut, `img/og.png` at 1200x630 composed with matplotlib from the Dow pair on the inlet ground; pair switcher; captions verified against the images; install blocks with copy buttons; the file listing with line counts computed from `skills/matplotlib/`; `page.js` (copy buttons, `no-js` class removal).
- Acceptance: at 1440x900 both hero figures are fully inside the first viewport; at 390x844 the H1, the lede and the top of FIG. 1 are; the switcher works with JavaScript off; the three install commands run as written in a scratch `HOME` and `~/.claude/skills/matplotlib/SKILL.md` resolves afterwards; line counts on the page equal `wc -l`; no em-dashes.

### Packet 4: step ladder and checker cases

- Goal: show cause (the template's decisions) and the critic.
- Owns: `demo/steps.yaml`, `demo/src/steps/P1/*.py`, `demo/critic.yaml`, `demo/buildlib/steps.py`, `demo/buildlib/critic.py`, `demo/src/partials/steps.html`, `checker.html`, `demo/src/css/steps.css`, `demo/src/css/checker.css`, `demo/src/js/steps.js`.
- Inputs: section 6.2, 6.3; the P1 template; the existing presets in `catalog.yaml` (read only; if a preset must change, ask Packet 2).
- Acceptance: last step script equals the P1-femto skill script (asserted in the build); each step's picture visibly differs from the one before (pixel difference above a threshold, asserted in the build); added-lines blocks are computed diffs; each checker case shows at least one real message; the ladder reads correctly with JavaScript off; slider, buttons and Play work by keyboard; reduced motion removes the fade; phone layout has no horizontal page scroll.

### Packet 5: playground

- Goal: the existing playground in the blog's clothes, driven by the full catalog, with Python loaded only when wanted.
- Owns: `demo/src/js/app.js`, `demo/src/js/editor.js`, `demo/src/js/worker.js`, `demo/src/runtime.py`, `demo/src/partials/playground.html`, `demo/src/css/playground.css`, `demo/src/hub.html`.
- Inputs: section 5.2, 5.3, 5.5, 6.5; the manifest fields Packet 2 defines (agree the field names with Packet 2 on day one; until its catalog lands, develop against the four existing entries).
- Work: restyle; pattern chips and dataset select from the manifest; deferred Python start; `[data-run]` and `data-step` handling; bytes path for `.npz`; read-only npz listing tab; all current behaviour preserved.
- Acceptance: every id in 5.2 still exists; with the catalog of about 30 entries, every `playground: true` entry runs live and matches its pre-render under the existing parity rule; P6 and P9 run live; no Pyodide request is made until the playground nears the viewport (network log assertion); a `[data-run]` click from the gallery lands on the right entry with Python starting; watchdog, error marking, presets and downloads behave as before.

### Packet 6: integration and verification

- Goal: one page, all gates green, evidence saved.
- Owns: `demo/playwright.config.mjs`, `demo/package.json`, `demo/package-lock.json`, `demo/tests/browser.spec.mjs`, `demo/tests/headless.mjs`, `demo/tests/test_demo_parity.py`, `demo/README.md`, `demo/dist/**`, `docs/specs/2026-12-10-demo-10x/README.md` and `screens/`, `docs/specs/README.md`.
- Depends on: Packets 1 to 5 merged.
- Work and checks, all executed, none described:
  1. G1: `git diff --stat master -- skills/` is empty; `tests/test_patterns.py` passes.
  2. G2: parity tests extended to every catalog entry, every step script and every checker case, under Pyodide's pins.
  3. G3: `headless.mjs` runs every `playground: true` entry including `.npz` ones, every preset, an error case; SVG byte equality kept.
  4. G4: passes with Packet 1's new rules.
  5. G5: existing tests updated for the deferred start; new tests for the pair switcher, step ladder, checker switches, gallery filter and dialog, `[data-run]` hand-off, copy buttons, no-JS rendering of every section, zero CSP violations, no Pyodide request before the playground is near, axe with no serious or critical violations on the whole page at 1440 and 390 and with the dialog open.
  6. `uv run demo/build.py` then `--check`: byte-identical.
  7. Screenshots at 1440x900 and 390x844 of each section and full-page, plus the blog's home and post at the same sizes, saved to `screens/`; a side-by-side of header and footer against the blog.
  8. Visual pass in a real browser per Tim's global rule: console clean, each interaction exercised, at both sizes.
  9. Claims ledger: each row checked, results written into the spec README.
  10. Copy pass: grep the partials and yaml files for em-dashes, and the shipped HTML for the words "beautiful", "stunning", "powerful", "seamless" outside the essay's title; none.
  11. Update `demo/README.md` (layout, binary rule, gates) and write the spec README; commit `dist/`. Do not deploy; shipping to tvhahn.com waits for Tim.

### Order

Wave 0: Packet 1 scaffold. Wave 1 in parallel: Packet 1 (theme), 2, 3, 4, 5. Wave 2: Packet 6. Packet 5 depends on Packet 2's manifest field names (agreed at the start, not at the end). Packet 4 reads Packet 2's presets. Everything depends on Packet 1's `theme.css` class names, which are the blog's own and are known now.

## 9. Risks, and what to cut

- Theme drift from a copied stylesheet. Contained by the token-equality check and the recorded source commit.
- PNG tiles not byte-stable across machines. `--check` runs on the machine that built, and versions are pinned, so it holds on marlin. If it does not hold even there, switch tiles to SVG for all but P6 and rasterise P6 once into a committed file.
- Thirty entries is adapter work, and some templates will not render cleanly on some datasets. The rule is zero ERRORs or the entry is dropped; the floor is two per pattern file. Do not edit `skills/` to make an entry pass; report it to the skill-improvement effort instead.
- The parallel skill work may change template text and break exact-count substitutions and presets. That is the catalog doing its job; Packet 2 fixes the counts when the skill commit moves. Pin the build to one skill commit until Packet 6 is done.
- Caption accuracy for the real pairs. Captions describe only what is visible; Packet 3 checks each against the image.
- The comparison images have no recorded model or date. The page says "Claude Code" and nothing more specific.
- First-view weight. Fonts and the first pair are about 250 KB. If the budget is tight, serve the hero pair at their displayed size as build-resized copies (adds Pillow to the build) before dropping anything.
- The white chart grounds inside cream mattes are bright on a night page, thirty at once. This is the blog's own treatment for this essay's figures, so it matches; tiles are small and separated by hairlines. If it glares in the visual pass, dim tiles to 0.92 at rest and full on hover, as the blog's post lists do.
- G3 and G5 run time grows with the catalog. Acceptable; run entries in one Pyodide session.
- Plugin install command is unverified. Left off the page until Tim confirms.

Cut order if time runs short, first to go first: the og:image, the view-transition opt-in, Play on the step ladder, Previous and Next in the gallery dialog, the "open this step in the playground" link, the second and third evidence pairs (keep the Dow pair), gallery breadth down to two entries per pattern file, live P6 and P9 (keep them in the gallery as build renders). Never cut: the exact theme, the real pair in the first viewport, the step ladder, full pattern coverage in the gallery, install commands, the gates.

## 10. Open questions for Tim

1. H1 wording: "Claude drew both of these charts. The second one used the skill." or a first-person variant.
2. Is the plugin marketplace install real? If yes it becomes the first install command.
3. The header copy omits the search icon, and the phone menu is a `<details>` element instead of the blog's React menu. Acceptable?
4. P5 classifier names in the shipped data are still the raw ones (open from the previous pass).
5. Ship to tvhahn.com: not part of this plan; needs the site-side step and a go-ahead.
