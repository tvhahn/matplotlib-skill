# Recon answers (Step 0)

Recorded Dec 10, 2026 by the build session on the build VM (Muse). Marlin-side rows
(R8 part 2, R9) await the Marlin agent's answer; the exact prompt is in the
Step 1 report and repeated at the bottom of this file.

| # | Question | Answer | Fallback selected |
|---|---|---|---|
| R1 | Site rules: check-dist, deploy workflow, PR push from Marlin | **Answered (Dec 23, 2026).** The blog (tvhahn.github.io, `astro/`) deploys from master and runs `astro/scripts/check-dist.mjs` on every pull request: internal links and fragments resolve, share images exist and are raster, one title, description and canonical, no Google Fonts. The page is copied to `astro/public/matplotlib-demo/` by `npm run sync:matplotlib-demo`. | G4 now checks the same rules on `dist/` (its R1 lines); no SKIP left. |
| R2 | Headless Chromium on this VM? | **Yes**, with two VM-only workarounds. `npx playwright install chromium` (full Chrome for Testing) failed to download; `chromium-headless-shell` 160.0.8195.19 (Playwright 1.66.0) installed and launches. To reach the CDN it needs (a) `tests/proxy-shim.mjs`, a local CONNECT shim adding preemptive proxy auth, and (b) `ignoreHTTPSErrors`, because the egress proxy re-signs TLS with a VM-local CA that Chromium's NSS store doesn't trust. Both are enabled only by `DEMO_PROXY_SHIM=1`. | G5 runs on this VM. Consequence of (b): Chromium does not HTTP-cache responses with certificate errors, so warm-cache timings measured here are not representative (see R7). |
| R3 | PDF / SVG savefig and in-memory zipfile inside Pyodide 314.0.8 | **All yes** (Node, `headless.mjs --recon`). P1 × FEMTO: SVG 37 KB / 51 KB, PDF 14 KB / 22 KB (`%PDF-` header), zip of chart.py + data.csv + PNG + PDF built with stdlib `zipfile` (48 KB / 79 KB), `testzip()` clean. | None needed: the Step 7 kit can include PNG, PDF and the script. |
| R4 | Pixel parity, P1 × FEMTO, Pyodide vs native (pinned versions) | **Same dimensions; not pixel-identical.** before 1124×880: mean abs diff 1.43/255, 1.9 % of pixels differ. skill 1196×862: mean 0.17/255, 1.0 %. Differences are rasterisation only (glyph antialiasing and 1-px line snapping; a diff map shows text outlines and spines, nothing else). **SVG output is byte-identical** between Pyodide and native. | G3 thresholds = measured + margin: mean ≤ 2.0/255 and ≤ 3 % of pixels differing, plus SVG byte identity to the shipped pre-render. The page never claims "identical"; static pre-renders (SVG) are replaced by live PNGs after load. |
| R5 | CSP without `'unsafe-eval'` | **Pyodide loads under the plan's CSP with no `'unsafe-eval'`.** One change: `worker-src 'self' blob:`. A worker built from a same-origin script URL gets its CSP from that script's response headers, and GitHub Pages sends none, so the plan's CSP would not have bound the worker, which makes every network request. The worker is created from a `blob:` URL instead and inherits the page's CSP. G5 proves it: from inside the worker, `fetch("https://example.com/")` is blocked and the pinned CDN is allowed; zero CSP violations otherwise. Also: `style-src 'self'` blocks `style=""` attributes, so the wipe geometry is in a generated `hero.css`. | "Enforced" privacy wording is accurate for page and worker. Navigation links (GitHub, pyodide.org, home) are not requests. |
| R6 | Size of the native pre-renders | Hero: 37 KB (before) + 51 KB (skill) as SVG. First view 109 KB of the 600 KB budget; total shipped 1.2 MB, of which 1.06 MB is the seaborn bundle (text; ~300 KB gzipped; lazy). | Pre-renders are SVG (the transport is text-only). Watch item for Step 3+: P6 decision-boundary meshes and dense scatters may make large SVGs; measure there, apply the trim order. |
| R7 | Worker restart time from the HTTP cache | **Not measurable on this VM.** Measured 20.9 s, but Chromium refuses to cache responses with certificate errors (R2b), so every restart re-downloaded ~30 MB through the proxy. | Measure in Tim's browser or Marlin's (A5). Until then the Step 7 watchdog shows "restarting Python (~N s)" with the measured N. |
| R8 | Ports 127.0.0.1:8772 and `tailscale serve --https=8447` free on Marlin | **Partly.** Through the tunnel proxy: `:8445` (house-print) answers 200, so the route works; `:8447` gives an empty reply, consistent with nothing serving there. 8772 is localhost-only on Marlin and cannot be probed from here. | Marlin's `ss -ltn` / `tailscale serve status` confirm; otherwise the next free pair in 8768–8775 / 8447–8450. |
| R9 | `systemd --user` timer on Marlin (lingering) | **Pending (Marlin).** | If not available: Tim pastes the one-line `git pull --ff-only` per update. |

## Other facts found during recon

- **Push transport is text-only.** The GitHub snapshot connector rejects binary
  files, so `dist/` contains no PNG, no wheel. Effects: pre-renders are SVG; seaborn
  ships as `wheels/seaborn-0.13.2-py3-none-any.json` (every file of the pinned wheel,
  sha256 `636f8336…61987` verified at build); `og.png` is **not built yet** (decision
  needed, see the Step 1 report). The snapshot push also cannot delete files, so a
  renamed or removed `dist/` file stays on the branch until removed another way.
- Build environment proven before use: `tests/test_patterns.py` = 15 passed with
  current packages and 15 passed with Pyodide's pins under `-W error::FutureWarning`.
- Live timings in headless Chromium (cold cache, through the VM proxy): first paint
  0.3 s; live swap 27 s; renders 176 ms + 266 ms, checker 172 ms.
- `<noscript>`: Playwright's JS-off mode does not render `<noscript>` content in
  Chromium, so G5 checks the markup and that the static charts load with JS off.

## Marlin recon prompt (for R1, R8, R9)

See the Step 1 report; it is the plan's Stage 0 prompt with the port list and the
preview clone path made explicit.
