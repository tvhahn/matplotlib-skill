# matplotlib skill: live Pyodide demo

A static page that runs the skill's own pattern templates and checker in the
browser (Pyodide 314.0.8 from cdn.jsdelivr.net). No backend, no analytics.
Plan: `PLAN.md` in the planning folder (revision 2). This folder never changes
`skills/`.

Status: **Live playground built and gated** (Dec 10, 2026). The Step 1 before/after
wipe was replaced by a code editor beside the live output: four patterns (P1, P3, P5,
P7), editable `skill.py` / `plain.py` / `data.csv`, Run with Ctrl/⌘ + Enter, the
skill's checker on every run, "Try an edit" presets, Python errors with the line
marked, a 20 s watchdog that restarts Python, and PNG / SVG / script / data
downloads. Review and plan: `docs/specs/2026-12-10-demo-interactive-editor/`.

## Layout

```
catalog.yaml        entries: pattern block × dataset, adapter, exact-count substitutions, presets
build.py            extract → substitute → native render → dist/ (+ --check)
src/                page (index.html, app.js, worker.js, style.css), runtime.py, hub.html, before/
vendor/             seaborn wheel sha256 (the wheel itself is fetched + verified into .cache/)
tests/              G2 test_demo_parity.py · G3 headless.mjs · G4 static_checks.py · G5 browser.spec.mjs
docs/site-recon.md  R1–R9 answers
dist/               COMMITTED build output
  index.html        preview hub (not shipped)
  matplotlib-demo/  the only folder that ships
```

Everything in `dist/` is UTF-8 text: the build VM reaches GitHub only through a
text-only snapshot push. Pre-renders are therefore SVG (byte-identical to what
Pyodide produces), and seaborn ships as a JSON bundle of its pinned wheel's files.

## Build and gates

All commands from the repo root. On the build VM set `TMPDIR` to the home disk
(`/tmp` is a 512 MB tmpfs) and use `~/.local/bin/uv`.

```bash
uv run demo/build.py                       # build into demo/dist/
uv run demo/build.py --check               # rebuild to scratch, must be byte-identical

# G1 skill unchanged and green
git diff --stat master -- skills/          # must be empty
uv run --no-project --with pytest --with matplotlib --with seaborn --with pandas --with numpy --with pyyaml \
    pytest tests/test_patterns.py -q
# G2 native parity under Pyodide's versions
uv run --no-project --python 3.14 --with pytest --with matplotlib==3.10.8 --with pandas==3.0.2 \
    --with numpy==2.4.6 --with seaborn==0.13.2 --with pyyaml pytest demo/tests -q -W error::FutureWarning
# G3 real Pyodide in Node (after `npm ci` in demo/)
node demo/tests/headless.mjs               # add --recon for the R3 PDF/SVG/zip probe
# G4 static checks
uv run demo/tests/static_checks.py
# G5 real browser (after `npx playwright install chromium-headless-shell`)
cd demo && npx playwright test             # on the build VM: DEMO_PROXY_SHIM=1 npx playwright test
```

`DEMO_PROXY_SHIM=1` is only for the build VM, whose egress proxy needs preemptive
auth and re-signs TLS with a VM-local CA. It is not used anywhere else.

## Preview on Marlin (Stage A2, first time only)

Ports 8772 (localhost) and 8447 (tailscale serve), pending R8 confirmation.

```bash
git clone --branch demo/pyodide --single-branch https://github.com/tvhahn/matplotlib-skill ~/Documents/matplotlib-demo-preview
systemd-run --user --unit=matplotlib-demo-preview python3 -m http.server 8772 --bind 127.0.0.1 --directory ~/Documents/matplotlib-demo-preview/demo/dist
tailscale serve --bg --https=8447 http://127.0.0.1:8772
# D9 auto-pull every 60 s (needs lingering; see R9):
systemd-run --user --unit=matplotlib-demo-pull --on-calendar='*:*:00' git -C ~/Documents/matplotlib-demo-preview pull --ff-only
curl -s http://127.0.0.1:8772/matplotlib-demo/manifest.json | head -c 400; tailscale serve status
```

Without the timer, each update is `git -C ~/Documents/matplotlib-demo-preview pull --ff-only`.
Teardown: `systemctl --user stop matplotlib-demo-preview matplotlib-demo-pull.timer; tailscale serve --https=8447 off`.

View: on Marlin `http://127.0.0.1:8772/` (hub) → demo; on the tailnet
`https://marlin.tail4af5aa.ts.net:8447/`.
