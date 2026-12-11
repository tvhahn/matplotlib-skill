# /// script
# requires-python = ">=3.11"
# dependencies = ["pyyaml"]
# ///
"""G4: static checks on the shipped folder (no Python rendering, no network).

    uv run demo/tests/static_checks.py

Prints one line per check (PASS / FAIL / SKIP with a reason) and writes
demo/.cache/g4.json. Exit 1 on any FAIL. SKIP is never counted as a pass.
"""

import hashlib
import json
import re
import sys
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlparse

import yaml

DEMO = Path(__file__).resolve().parent.parent
DIST = DEMO / "dist"
SHIP = DIST / "matplotlib-demo"
CDN_PREFIX = "https://cdn.jsdelivr.net/pyodide/v314.0.8/full/"
# The plan's CSP, plus `blob:` in worker-src: the worker is created from a blob: URL so
# that it inherits this CSP (a same-origin worker script would get no policy at all on
# GitHub Pages, which cannot send headers). See docs/site-recon.md, R5.
PLAN_CSP = (
    "default-src 'self'; script-src 'self' https://cdn.jsdelivr.net 'wasm-unsafe-eval'; "
    "connect-src 'self' https://cdn.jsdelivr.net; img-src 'self' blob: data:; worker-src 'self'; "
    "style-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'"
)
EXPECTED_CSP = PLAN_CSP.replace("worker-src 'self';", "worker-src 'self' blob:;")
# Navigation links (not fetched by the page) that may leave the shipped folder.
NAV_ALLOW = {"../", "https://github.com/tvhahn/matplotlib-skill", "https://pyodide.org/",
             "https://www.tvhahn.com/matplotlib-demo/"}
BUDGET_FIRST_VIEW = 600 * 1024
BUDGET_DATA_FILE = 200 * 1024
BUDGET_TOTAL = 8 * 1024 * 1024

results = []


def check(name, ok, detail=""):
    results.append({"check": name, "status": "PASS" if ok else "FAIL", "detail": detail})


def skip(name, reason):
    results.append({"check": name, "status": "SKIP", "detail": reason})


class Refs(HTMLParser):
    def __init__(self):
        super().__init__()
        self.resources, self.nav, self.meta, self.title = [], [], {}, None
        self._in_title = False

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag in ("img", "script") and a.get("src"):
            self.resources.append(a["src"])
        if tag == "link":
            (self.nav if a.get("rel") == "canonical" else self.resources).append(a.get("href"))
        if tag == "a" and a.get("href"):
            self.nav.append(a["href"])
        if tag == "meta":
            key = a.get("http-equiv") or a.get("name") or a.get("property")
            if key:
                self.meta[key.lower()] = a.get("content")
        self._in_title = tag == "title"

    def handle_data(self, data):
        if self._in_title:
            self.title = (self.title or "") + data

    def handle_endtag(self, tag):
        self._in_title = False


def inside(rel_from, ref):
    """Resolve a relative reference against a shipped file; return the target Path or None."""
    url = urljoin(f"https://x/{SHIP.name}/{rel_from}", ref)
    path = urlparse(url).path
    prefix = f"/{SHIP.name}/"
    if not path.startswith(prefix):
        return None
    return SHIP / path[len(prefix):]


def main():
    files = sorted(p for p in SHIP.rglob("*") if p.is_file())
    rel = {p: p.relative_to(SHIP).as_posix() for p in files}
    manifest = json.loads((SHIP / "manifest.json").read_text())
    catalog = yaml.safe_load((DEMO / "catalog.yaml").read_text())

    # --- every file is UTF-8 text (the only push route to GitHub is text-only)
    bad = []
    for p in files:
        try:
            p.read_bytes().decode("utf-8")
        except UnicodeDecodeError:
            bad.append(rel[p])
    check("all shipped files are UTF-8 text", not bad, ", ".join(bad))

    # --- HTML references
    page = (SHIP / "index.html").read_text()
    refs = Refs()
    refs.feed(page)
    missing = [r for r in refs.resources if not (inside("index.html", r) or Path("/nonexistent")).is_file()]
    check("every HTML resource reference resolves inside the shipped folder", not missing, ", ".join(missing))
    nav_out = [r for r in refs.nav if inside("index.html", r) is None and r not in NAV_ALLOW]
    check("navigation links leaving the folder are on the allowlist", not nav_out, ", ".join(nav_out))
    nav_in = [r for r in refs.nav if inside("index.html", r) and r not in NAV_ALLOW and not inside("index.html", r).exists()]
    check("in-folder navigation links resolve", not nav_in, ", ".join(nav_in))

    # --- JS references: fetch(...) literals and manifest-driven paths
    js_refs = []
    for name in ("app.js", "worker.js"):
        js_refs += [(name, m) for m in re.findall(r"""fetch\(\s*["']([^"']+)["']""", (SHIP / name).read_text())]
    for e in manifest["entries"]:
        js_refs.append(("manifest", e["data"]))
        for v in e["variants"].values():
            js_refs += [("manifest", v["script"]), ("manifest", v["prerender"])]
    js_refs += [("manifest", manifest["seaborn_bundle"]["path"]), ("worker", "py/runtime.py"),
                ("worker", "py/check_figure.py")]
    missing = [f"{src}:{r}" for src, r in js_refs if not (SHIP / r).is_file()]
    check("every script/manifest path resolves inside the shipped folder", not missing, ", ".join(missing))

    # --- external hosts actually requested by the page
    hosts = set()
    for p in files:
        if p.suffix in (".html", ".js", ".css"):
            text = p.read_text()
            for u in re.findall(r"https?://[^\s\"'<>)`;]+", text):
                if p.suffix == ".html" and (u in NAV_ALLOW or u.rstrip("/") + "/" in NAV_ALLOW):
                    continue
                hosts.add(u)
    fetched = {u for u in hosts if not u.startswith("https://cdn.jsdelivr.net")}
    cdn = {u for u in hosts if u.startswith("https://cdn.jsdelivr.net")}
    cdn_bad = {u for u in cdn if not (u.startswith(CDN_PREFIX) or u == "https://cdn.jsdelivr.net")}
    check("the only fetched external host is cdn.jsdelivr.net/pyodide/v314.0.8/",
          not fetched and not cdn_bad, ", ".join(sorted(fetched | cdn_bad)))
    check("manifest Pyodide CDN is the pinned version", manifest["pyodide_cdn"] == CDN_PREFIX)

    # --- no Google Fonts anywhere
    gf = [rel[p] for p in files if re.search(r"fonts\.(googleapis|gstatic)\.com", p.read_text())]
    check("no Google Fonts", not gf, ", ".join(gf))

    # --- CSP
    csp = refs.meta.get("content-security-policy")
    check("CSP meta present and equal to the plan's (+ blob: worker, R5)", csp == EXPECTED_CSP, csp or "missing")
    check("no 'unsafe-eval' or 'unsafe-inline' in CSP", csp and "unsafe-eval'" not in csp.replace("wasm-unsafe-eval", "") and "unsafe-inline" not in csp)
    inline = re.findall(r"<script(?![^>]*\bsrc=)(?![^>]*application/json)[^>]*>", page)
    check("no inline executable scripts", not inline, ", ".join(inline))
    check("no inline style attributes (blocked by style-src 'self')", 'style="' not in page)

    # --- page metadata the site will want
    check("<title> present", bool(refs.title and refs.title.strip()), refs.title or "")
    check("meta description present", bool(refs.meta.get("description")))
    check("canonical URL present", "https://www.tvhahn.com/matplotlib-demo/" in refs.nav)
    if "og:image" in refs.meta:
        check("og:image resolves", (inside("index.html", refs.meta["og:image"]) or Path("/x")).is_file())
    else:
        skip("og:image present", "deferred: og.png is binary and the VM->GitHub route is text-only; "
             "decision for Tim (see report). check-dist rules unknown until R1.")
    skip("check-dist rules (R1)", "not yet known: awaits the Marlin recon answer")

    # --- payload budgets
    # The page, its stylesheet(s) and every <script src> it loads (all shipped flat), the
    # manifest app.js fetches at start, and the hero's pre-rendered pair.
    page_assets = [r for r in refs.resources if r and inside("index.html", r)
                   and r.endswith((".css", ".js"))]
    first_view = ["index.html", *page_assets, "manifest.json",
                  *[v["prerender"] for e in manifest["entries"] if e["hero"] for v in e["variants"].values()]]
    fv = sum((SHIP / f).stat().st_size for f in first_view)
    check(f"first view ≤ 600 KB ({fv / 1024:.0f} KB: {', '.join(first_view)})", fv <= BUDGET_FIRST_VIEW)
    big = [f"{rel[p]} {p.stat().st_size // 1024} KB" for p in files
           if rel[p].startswith("data/") and p.stat().st_size > BUDGET_DATA_FILE]
    check("each data file ≤ 200 KB", not big, ", ".join(big))
    total = sum(p.stat().st_size for p in files)
    check(f"total shipped ≤ 8 MB ({total / 1024:.0f} KB, {len(files)} files)", total <= BUDGET_TOTAL)

    # --- paths, pins, hub placement
    under = [rel[p] for p in files if any(part.startswith("_") for part in Path(rel[p]).parts)]
    check("no leading-underscore paths", not under, ", ".join(under))
    bundle = json.loads((SHIP / manifest["seaborn_bundle"]["path"]).read_text())
    pin = catalog["seaborn_wheel"]["sha256"]
    check("seaborn wheel sha256 pinned (catalog = manifest = bundle)",
          pin == manifest["seaborn_bundle"]["wheel_sha256"] == bundle["wheel_sha256"], pin)
    check("hub is outside the shipped folder", (DIST / "index.html").is_file()
          and "Preview hub" not in page and not (SHIP / "review").exists())
    sums = {r: hashlib.sha256((SHIP / r).read_bytes()).hexdigest() for r in manifest["files"]}
    check("manifest sha256 matches every shipped file", sums == manifest["files"]
          and set(manifest["files"]) == set(rel.values()) - {"manifest.json"})

    width = max(len(r["check"]) for r in results)
    for r in results:
        print(f"{r['status']:<5} {r['check']:<{width}}  {r['detail']}".rstrip())
    fails = [r for r in results if r["status"] == "FAIL"]
    (DEMO / ".cache").mkdir(exist_ok=True)
    (DEMO / ".cache" / "g4.json").write_text(json.dumps({"results": results, "pass": not fails}, indent=1))
    print("G4 FAIL" if fails else "G4 PASS (with SKIPs listed above)" if any(
        r["status"] == "SKIP" for r in results) else "G4 PASS")
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
