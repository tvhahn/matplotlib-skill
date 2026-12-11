# Fable review of the Pyodide demo (Dec 10, 2026)

Read-only review of `demo/` on branch `demo/pyodide` (build `d2c1682-6ffc798526`), done before the interactive-editor pass. Tim's verdict that started it: the live page renders but shows nothing worthwhile; visitors should see the code, edit it and re-run it.

## 1. What is weak today

- The wipe is structurally wrong, not just mis-sized. The two tight-bbox images are 1124x880 (before) and 1196x862 (skill) with different axes positions. `placement()` in `build.py` centres them in a shared canvas, so at 50% the divider cuts through the title and bars of unrelated rows meet. Neither chart is readable whole.
- `hero.css` bakes build-time geometry into `#img-before` / `#img-skill`, so any live edit that changes `figsize` or title length is stretched into the old box. This blocks editing until removed.
- No code anywhere. The page's claim ("template taken verbatim") is unverifiable; `py/charts/P1-femto.py` ships but is never shown.
- The skill's best evidence is hidden: the checker result sits in collapsed `<details>`.
- Copy describes mechanics, not the payoff. Nothing says what the skill did (sorted, highlighted leader, direct labels, computed takeaway subtitle).
- Nothing to do after it goes "Live": 30 MB of Python loads to redraw two identical images.

## 2. Structure, ranked by impact vs effort

Build first:

1. Replace the wipe with editor + live output, side by side (stacked on narrow screens). Code pane with tabs `Skill template` / `Plain matplotlib`; one output image at natural aspect ratio; issues list always visible beneath it.
2. Run button plus Ctrl/Cmd+Enter, and Reset. Disabled until Python is ready; pre-rendered SVG shown meanwhile. Code visible before Pyodide arrives.
3. Error panel separate from the boot-failure `fail()`: Python exception with the user-script line number; keep the last good image, dimmed.
4. Live checker panel re-rendered on every run. Gutter annotations are not possible: `check_figure.inspect()` returns no line numbers and `skills/` is off-limits.
5. "Break it" presets: buttons that apply a named edit and re-run (delete `sns.despine`, change `highlight`, change the palette, change the title). Define them in `catalog.yaml` and validate with the exact-count `substitute()` so pattern drift fails the build.
6. New copy: h1 about the outcome; lede "Edit the code. Press Run. Python runs in your browser." Version/timing detail in a small footer line.

Second pass:

7. Pattern picker for CSV-backed patterns only (P2, P3, P4, P5, P7, P8). P6 and P9 read `.npz`, which is binary and cannot ship in `dist/`.
8. Download PNG / SVG / script (R3 confirms SVG/PDF work in Pyodide). The script needs an import header because `plt`, `sns`, `np`, `pd` are injected by `run_script()`.
9. Diff view between before and skill code: low value, the scripts share almost no lines. Tabs are enough.

Defer: form controls that rewrite code, editable data rows, dataset picker, share-by-URL, autocomplete.

## 3. Editor: plain `<textarea>` with a self-written highlight overlay

- Fits the repo: `app.js` is hand-written with no bundler; CodeMirror 6 needs a bundling step, a ~400 KB committed bundle and a new static-check entry.
- CSP risk: CM6 injects themes through `style-mod` (constructable stylesheets, or a `<style>` element that needs a nonce), unverified under `style-src 'self'` with a static `<meta>` CSP.
- The scripts are ~45 lines; folding, search and multi-cursor add nothing.

Implementation: `<pre aria-hidden="true">` behind a transparent-text `<textarea spellcheck="false">`, same font metrics, scroll synced; a small Python tokenizer emitting `<span class="tok-*">` via `createElement`; colours in `style.css`. Tab inserts spaces, Escape releases focus. Mark the error line with a class.

## 4. Bugs and gaps

`app.js`
- No render timeout, and `pending` is never rejected on worker death. A `while True:` hangs forever. Interrupt buffers need cross-origin isolation, which GitHub Pages cannot serve, so the fix is a watchdog that terminates the worker, rejects all pending calls and re-inits.
- User errors would route through `fail()`, a boot-failure message. `goLive()` returns without `worker.terminate()` on render failure.
- Blob URLs are never revoked; a leak per re-run.
- No latest-wins guard: a slow earlier render can overwrite a newer one.

`worker.js`
- Errors are a bare string: the full Pyodide traceback including `runtime.py` frames, no line number or exception type.
- stderr and warnings are discarded; stdout is returned but never displayed, and lost on exception.
- `pyodide.globals.get("runtime")` leaks one proxy per render.

`runtime.py`
- `run_script()` should return a structured error: exception type, message, the line number of the frame whose filename equals `name`, captured stdout. Also catch `SyntaxError`.
- A script with no figure silently yields a blank image; check `plt.get_fignums()`.
- State leaks between runs beyond rcParams (`pd.options`, `np.random`, workdir files). Acceptable if documented.
- `__name__` is `"__demo__"`, so `if __name__ == "__main__":` blocks do nothing.

## Tests to update

- `browser.spec.mjs`: drop the wipe and phone-toggle checks; keep live == native parity against the new output; add edit-and-run, syntax error with line number, presets, and infinite-loop recovery.
- `static_checks.py`: the no-`style="` check stays valid.
- `build.py`: drop `placement()` and `hero.css`, add preset validation.
