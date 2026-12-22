# Playground, alive: plan (Dec 21, 2026)

Tim's ask (Dec 22 UTC): take the matplotlib playground much further, "unreasonably ambitious, 10x". Constraint carried from Dec 11: the 10x page with seven sections was "way too busy"; he wants minimalist, far less text, an intuitive and quick way to see what it is. So this round adds no sections and almost no words. The page stays one screen: headline, strip, code, chart, install. What changes is that the code and the chart become one live object you can play with, and that you can use it on your own data.

## The five moves

1. Live as you type. Once Python is on, the chart redraws about 350 ms after the last keystroke, with a short cross-fade and no layout shift. A broken edit keeps the last good chart and marks the line, without flashing an error for half-typed code (errors show only after a longer pause or on Run). Run stays, and still starts Python.
2. Scrub the code. Every number literal in the editor is a handle: hover shows a resize cursor, dragging left or right changes the value and the chart follows while you drag (latest-wins, one render in flight). Step size comes from the literal (1 for ints, one unit of its last decimal place for floats; Shift is 10x, Alt is 0.1x). Colour strings (`"#4575b4"`, named colours such as `"dimgrey"`) show a swatch that opens the native colour input; palette names (`"Blues_d"`, `"rocket"`, `"RdBu_r"`, cubehelix) open a small popover of the skill's palettes from style-reference.md, rendered as swatch rows. Boolean literals toggle on click. All of it is keyboard reachable (focus a token with Alt+arrow keys, change with arrow keys) and none of it gets in the way of ordinary typing: handles act on drag, a plain click still places the caret.
3. Your data. Drop a CSV on the page, or paste one into the data tab. The page reads the header and column types in the browser, and for the open chart shows a one-row mapper only when it has to choose ("category: [col] value: [col]"); it writes the choice as the visible adapter lines at the top of skill.py, so the code stays honest and copyable. If the open chart cannot draw the file (for example a correlation heatmap from a two-column file), the strip dims the charts that do not fit and the page moves to the best fit. "Reset" returns the sample data. Nothing is uploaded; the file never leaves the tab.
4. Share and keep. "Link" copies a URL whose hash carries the chart id, the edited code and (when small) the data, compressed; opening it restores the state and, on Run, the chart. The page also remembers the last edit per chart in sessionStorage so a reload does not lose work.
5. Feel instant. Python begins loading on intent (pointer or focus entering the editor on desktop, never on phones or Save-Data), so by the first edit it is usually up. The Run button is the progress indicator (a thin lamp bar along its bottom edge and a count), replacing the floating loader card. A service worker caches Pyodide's files after the first load so a return visit is live in about two seconds, offline included. Strip thumbnails and the open chart cross-fade; arrow keys move along the strip.

## What does not change

The blog theme, the CSP string (no inline styles, no eval; a same-origin service worker is allowed by `worker-src 'self' blob:`), the word budget (under 75 words in `<main>`), no server, no analytics, no Claude calls, never edit `skills/`, every catalog entry still runs, all gates (G1 to G5, `--check` byte-identical).

## Packets

- Wave 0 + Packet A (one engineer, first): a small public API in app.js (`window.Playground`: current entry, get/set text per file, run with latest-wins, events `result`, `error`, `entry`, `live`), then moves 1 and 2 in `editor.js`, new `scrub.js`, `playground.css`, `playground.html`. Palette data from `skills/matplotlib/style-reference.md` is extracted at build into the manifest.
- Packet B (after wave 0, parallel with C): move 3 in new `owndata.js`, `catalog.yaml` roles per entry, `buildlib/entries.py`, worker bytes path if needed.
- Packet C (after wave 0, parallel with B): moves 4 and 5 in new `share.js`, `sw.js`, loader-in-button, strip keys and fades.
- Packet D (last): integration, gates, G5 tests for each move, axe, screenshots at 1440 and 390, README and spec record, dist.

## Risks and cuts

Scrubbing must never fight typing; if it does on touch devices, handles are desktop-only. Own-data mapping covers the patterns with tabular inputs (P1, P2, P3, P4, P5, P8, P10, P11, P12, P13 confusion, other-charts); matrix and .npz charts are dimmed for a dropped file. Cut order if short: service worker, palette popover, share data-in-link. Never cut: live typing, number scrubbing, own data on the bar/line/scatter family.
