# /// script
# requires-python = ">=3.11"
# dependencies = ["pyyaml"]
# ///
"""G4: static checks on the shipped folder (no Python rendering, no network).

    uv run demo/tests/static_checks.py                  # checks demo/dist
    uv run demo/tests/static_checks.py --dist DIR       # checks a build made with --out DIR

Prints one line per check (PASS / FAIL / SKIP with a reason) and writes
demo/.cache/g4.json (g4-<hash>.json for another --dist). Exit 1 on any FAIL. SKIP is
never counted as a pass.
"""

import argparse
import hashlib
import html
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
# Exact links, and prefixes (the blog and the essay, Tim's GitHub and the skill's repo).
NAV_ALLOW = {"../", "https://pyodide.org/", "https://linkedin.com/in/vonhahn",
             "https://x.com/timothyvh"}
NAV_ALLOW_PREFIX = ("https://www.tvhahn.com/", "https://github.com/tvhahn")
SITE = "https://www.tvhahn.com/matplotlib-demo/"
# Root-relative references the page copies from the blog's head (BaseLayout.astro at
# BLOG_COMMIT): the blog's favicons, feed and LLM files. On tvhahn.com they are the
# blog's own files; the local preview serves only /matplotlib-demo/, so there they 404
# (G5 tolerates exactly these). Any other root-relative reference fails.
BLOG_ROOT = {"/favicon.svg", "/favicon-32.png", "/favicon-16.png", "/apple-touch-icon.png",
             "/rss.xml", "/llms.txt", "/llms-full.txt"}
# Binary files are allowed only with these extensions, and only under these folders.
BINARY_EXT = (".woff2", ".ttf", ".png", ".jpg", ".webp", ".npz", ".gz")
BINARY_DIRS = ("fonts/", "img/", "data/")
# The self-hosted fonts (same pins as demo/build.py FONTS, kept separately on purpose).
FONTS = {
    "fonts/inter-latin-wght-normal.woff2":
        "3100e775e8616cd2611beecfa23a4263d7037586789b43f035236a2e6fbd4c62",
    "fonts/jetbrains-mono-latin-wght-normal.woff2":
        "18be452724bfdc236c074ca94a249a7f41a86752c7d04ab258ce9ed5651f6a7e",
    "fonts/inter-OFL.txt": "3b0a5fca3d17942cde889069889dedbbbd075e9b599968c82a95f4d944e9b345",
    "fonts/jetbrains-mono-OFL.txt":
        "403581b69dac5cff4079205e01c6b467e56af449ecbd7247693ddb1baafa005b",
}
# The blog's theme tokens, recorded from feelit_tim origin/master at BLOG_COMMIT
# (astro/src/styles/global.css, @theme and :root). theme.css must name the same commit
# and define each token with exactly this value. A blog theme change: update both.
BLOG_COMMIT = "2d59bc119fdd1720c3de7ab6f920f798276860fe"
BLOG_TOKENS = {
    "--color-steel-50": "#f8fafc", "--color-steel-100": "#f1f5f9",
    "--color-steel-200": "#e2e8f0", "--color-steel-300": "#cbd5e1",
    "--color-steel-400": "#94a3b8", "--color-steel-500": "#64748b",
    "--color-steel-600": "#475569", "--color-steel-700": "#334155",
    "--color-steel-800": "#1c2536", "--color-steel-900": "#0f172a",
    "--color-steel-950": "#111827",
    "--color-forge-400": "#fb923c", "--color-forge-500": "#ff6b35",
    "--color-forge-600": "#e85d2c", "--color-forge-700": "#c2410c",
    "--color-industrial-400": "#38bdf8", "--color-industrial-500": "#0ea5e9",
    "--color-industrial-600": "#0284c7",
    "--color-inlet": "#0e151d",
    "--color-lamp": "#f2ac7e",
    "--font-sans": "'Inter Variable', 'Inter Fallback', ui-sans-serif, system-ui, sans-serif",
    "--font-heading": "'Inter Variable', 'Inter Fallback', system-ui, sans-serif",
    "--font-mono": "'JetBrains Mono Variable', 'JetBrains Mono Fallback', "
                   "'JetBrains Mono Fallback Consolas', 'JetBrains Mono Fallback Courier', "
                   "ui-monospace, monospace",
    "--ps-hairline": "rgb(51 65 85 / 0.7)",
    "--ps-hairline-soft": "rgb(51 65 85 / 0.55)",
}
# Manifest keys whose string values are paths inside the shipped folder.
MANIFEST_PATH_KEYS = {"data", "script", "prerender", "path", "img", "clean_img", "tile", "src",
                      "url", "thumb"}
# Budgets (bytes). Measured on the plates build of Dec 22, 2026 (docs/specs/
# 2026-12-22-playground-v3/README.md, "Foundation"):
#   first view   unchanged at 600 KB. It is the page, CSS, scripts, two web fonts, the
#                open chart's static picture (for a plate a WebP made from the build's
#                native PNG of it, buildlib.plates.picture; it was the skill's own
#                atlas/<slug>.jpg until Dec 23, 2026) and the STRIP_EAGER thumbnails the
#                page loads eagerly (WebP for plates).
#   data file    a pattern's data (data/<entry>/) stays at 200 KB. A plate's data
#                (data/raw/...) is the file the plate reads, as the skill ships it: up to
#                1.7 MB (paper-composite's femto_results_summary_all.csv.gz, 1.6 MB).
#   per plate    what opening and drawing one plate fetches (its picture and its data;
#                fonts and scipy are shared, counted below): 1.5 MB, except
#                PLATE_LAZY_EXCEPT (with the reason).
#   total        24 MB: about 5.7 MB before plates, plus the plates' pictures (about
#                4.5 MB), data (about 8.5 MB, 3.5 MB of it paper-composite's) and the
#                skill's fonts (3.6 MB). Only the first view and what a visitor opens
#                is fetched; the service worker precaches the fonts, not plate data.
BUDGET_FIRST_VIEW = 600 * 1024
BUDGET_DATA_FILE = 200 * 1024
BUDGET_PLATE_DATA_FILE = 1700 * 1024
BUDGET_PLATE_LAZY = 1536 * 1024
PLATE_LAZY_EXCEPT = {
    # The composite reads all runs of both experiments (two .csv.gz) to draw its result
    # panel; the skill ships them so; the browser fetches them only when it is opened.
    "paper-composite": 4 * 1024 * 1024,
}
BUDGET_TOTAL = 24 * 1024 * 1024

results = []


def check(name, ok, detail=""):
    results.append({"check": name, "status": "PASS" if ok else "FAIL", "detail": detail})


def skip(name, reason):
    results.append({"check": name, "status": "SKIP", "detail": reason})


VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta",
        "source", "track", "wbr"}


class Refs(HTMLParser):
    def __init__(self):
        super().__init__()
        self.resources, self.nav, self.meta, self.title = [], [], {}, None
        self.refs = []      # (tag, attribute, value) of every href, src and srcset URL
        self.ids = set()
        self.titles = 0
        self.canonicals = []
        self.descriptions = 0
        self.imgs = []  # (attrs, inside section#playground)
        self.preload = []
        self._in_title = False
        self._stack = []  # open elements: (tag, id)

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if a.get("id"):
            self.ids.add(a["id"])
        for k in ("href", "src"):
            if a.get(k) is not None:
                self.refs.append((tag, k, a[k]))
        if a.get("srcset"):
            for part in a["srcset"].split(","):
                if part.strip():
                    self.refs.append((tag, "srcset", part.split()[0]))
        if tag == "title":
            self.titles += 1
        if tag == "link" and "canonical" in (a.get("rel") or "").split():
            self.canonicals.append(a.get("href"))
        if tag == "meta" and a.get("name") == "description":
            self.descriptions += 1
        if tag in ("img", "script") and a.get("src"):
            self.resources.append(a["src"])
        if tag == "img":
            self.imgs.append((a, any(t == "section" and i == "playground" for t, i in self._stack)))
        if tag == "link" and a.get("href") not in BLOG_ROOT:
            (self.nav if a.get("rel") == "canonical" else self.resources).append(a.get("href"))
            if a.get("rel") == "preload":
                self.preload.append(a)
        if tag == "a" and a.get("href"):
            self.nav.append(a["href"])
        if tag not in VOID:
            self._stack.append((tag, a.get("id")))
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
        for k in range(len(self._stack) - 1, -1, -1):
            if self._stack[k][0] == tag:
                del self._stack[k:]
                break


def nav_allowed(ref):
    return ref in NAV_ALLOW or ref.startswith(NAV_ALLOW_PREFIX)


def is_binary(rel_path):
    return rel_path.endswith(BINARY_EXT) and rel_path.startswith(BINARY_DIRS)


def manifest_paths(node, key=None):
    """(key, value) for every string under a MANIFEST_PATH_KEYS key, anywhere in the manifest."""
    if isinstance(node, dict):
        for k, v in node.items():
            if k != "files":
                yield from manifest_paths(v, k)
    elif isinstance(node, list):
        for v in node:
            yield from manifest_paths(v, key)
    elif isinstance(node, str) and key in MANIFEST_PATH_KEYS and "://" not in node:
        yield key, node


def css_custom_props(css):
    """{--name: value} from every :root { ... } block in the stylesheet (last one wins)."""
    props = {}
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    for block in re.findall(r"(?:^|\})\s*:root\s*\{([^}]*)\}", css):
        for name, value in re.findall(r"(--[\w-]+)\s*:\s*([^;]+);", block):
            props[name] = " ".join(value.split())
    return props


def inside(rel_from, ref):
    """Resolve a relative reference against a shipped file; return the target Path or None."""
    url = urljoin(f"https://x/{SHIP.name}/{rel_from}", ref)
    path = urlparse(url).path
    prefix = f"/{SHIP.name}/"
    if not path.startswith(prefix):
        return None
    return SHIP / path[len(prefix):]


def main():
    global DIST, SHIP
    ap = argparse.ArgumentParser()
    ap.add_argument("--dist", type=Path, default=DIST,
                    help="build output dir to check (default demo/dist)")
    args = ap.parse_args()
    DIST = args.dist.resolve()
    SHIP = DIST / "matplotlib-demo"
    files = sorted(p for p in SHIP.rglob("*") if p.is_file())
    rel = {p: p.relative_to(SHIP).as_posix() for p in files}
    manifest = json.loads((SHIP / "manifest.json").read_text())
    catalog = yaml.safe_load((DEMO / "catalog.yaml").read_text())

    # --- every file is UTF-8 text, except allowlisted binaries (plan section 3)
    bad = []
    for p in files:
        if is_binary(rel[p]):
            continue
        try:
            p.read_bytes().decode("utf-8")
        except UnicodeDecodeError:
            bad.append(rel[p])
    check(f"shipped files are UTF-8 text, or {'/'.join(BINARY_EXT)} under "
          f"{', '.join(BINARY_DIRS)}", not bad, ", ".join(bad))
    text_files = [p for p in files if not is_binary(rel[p])]

    # --- HTML references
    page = (SHIP / "index.html").read_text()
    refs = Refs()
    refs.feed(page)
    missing = [r for r in refs.resources if not r.startswith(("data:", "blob:"))
               and not (inside("index.html", r) or Path("/nonexistent")).is_file()]
    check("every HTML resource reference resolves inside the shipped folder", not missing, ", ".join(missing))
    nav_out = [r for r in refs.nav if inside("index.html", r) is None and not nav_allowed(r)]
    check("navigation links leaving the folder are on the allowlist", not nav_out, ", ".join(nav_out))
    nav_in = [r for r in refs.nav if inside("index.html", r) and not nav_allowed(r)
              and not inside("index.html", r.split("#")[0] or "index.html").exists()]
    check("in-folder navigation links resolve", not nav_in, ", ".join(nav_in))

    # --- JS references: fetch(...) literals and manifest-driven paths
    js_refs = []
    for name in ("app.js", "worker.js"):
        js_refs += [(name, m) for m in re.findall(r"""fetch\(\s*["']([^"']+)["']""", (SHIP / name).read_text())]
    # A script loaded on demand from another (proof.js loads proof-sheet.js: s.src = "...").
    for p in sorted(SHIP.glob("*.js")):
        js_refs += [(p.name, m) for m in re.findall(r"""\.src\s*=\s*["']([^"'/]+\.js)["']""", p.read_text())]
    # share.js registers the service worker, sw.js?b=..., at the folder root.
    if (SHIP / "share.js").is_file():
        js_refs += [("share.js", m) for m in re.findall(
            r"""serviceWorker\.register\(\s*["'`]([^"'`?$]+)""", (SHIP / "share.js").read_text())]
    js_refs += [(f"manifest.{k}", v) for k, v in manifest_paths(manifest)]
    js_refs += [("manifest", manifest["seaborn_bundle"]["path"]), ("worker", "py/runtime.py"),
                ("worker", "py/check_figure.py")]
    missing = [f"{src}:{r}" for src, r in js_refs if not (SHIP / r).is_file()]
    check("every script/manifest path resolves inside the shipped folder", not missing, ", ".join(missing))

    # --- external hosts actually requested by the page: resource references in the HTML
    # (script/img src, non-canonical link href), and every URL literal in JS and CSS.
    # Link targets and URLs in the page's text are navigation, checked above.
    hosts = {r for r in refs.resources if r and re.match(r"https?://", r)}
    for p in text_files:
        if p.suffix in (".js", ".css"):
            hosts.update(re.findall(r"https?://[^\s\"'<>)`;]+", p.read_text()))
    fetched = {u for u in hosts if not u.startswith("https://cdn.jsdelivr.net")}
    cdn = {u for u in hosts if u.startswith("https://cdn.jsdelivr.net")}
    cdn_bad = {u for u in cdn if not (u.startswith(CDN_PREFIX) or u == "https://cdn.jsdelivr.net")}
    check("the only fetched external host is cdn.jsdelivr.net/pyodide/v314.0.8/",
          not fetched and not cdn_bad, ", ".join(sorted(fetched | cdn_bad)))
    check("manifest Pyodide CDN is the pinned version", manifest["pyodide_cdn"] == CDN_PREFIX)

    # --- no Google Fonts anywhere
    gf = [rel[p] for p in text_files if re.search(r"fonts\.(googleapis|gstatic)\.com", p.read_text())]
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
    check("theme-color is steel-950", refs.meta.get("theme-color") == "#111827",
          refs.meta.get("theme-color") or "missing")
    check("og:title, og:description, og:url present",
          all(refs.meta.get(k) for k in ("og:title", "og:description", "og:url"))
          and refs.meta.get("og:url") == SITE)
    og = refs.meta.get("og:image")
    if og:
        ok = og.startswith(SITE) and (SHIP / og[len(SITE):]).is_file()
        check("og:image is absolute on the site and its file ships", ok, og)
    else:
        skip("og:image present", "no img/og.png shipped (optional, Packet 3); the build emits "
             "the og:image tags only when it is")
    # --- the blog's rules for a page it ships (R1, answered: docs/site-recon.md)
    bad = []
    for tag, attr, ref in refs.refs:
        if ref.startswith(("data:", "blob:", "mailto:")):
            continue
        if re.match(r"https?://", ref):
            if attr != "href" or not nav_allowed(ref):
                bad.append(f"{tag} {attr}={ref} (external)")
        elif ref.startswith("#"):
            if ref[1:] and ref[1:] not in refs.ids:
                bad.append(f"{tag} {attr}={ref} (no such id)")
        elif ref.startswith("/"):
            if ref not in BLOG_ROOT:
                bad.append(f"{tag} {attr}={ref} (root-relative, not one of the blog's)")
        else:
            target = inside("index.html", ref.split("#")[0] or "index.html")
            if target is None or not target.is_file():
                bad.append(f"{tag} {attr}={ref} (not shipped)")
            frag = ref.split("#", 1)[1] if "#" in ref else ""
            if frag and ref.split("#")[0] in ("", "index.html", "./") and frag not in refs.ids:
                bad.append(f"{tag} {attr}={ref} (no such id)")
    check("R1: every href, src and srcset resolves (shipped file, #id, allowed link or "
          f"one of the blog's {len(BLOG_ROOT)} root files)", not bad, "; ".join(bad))
    used_root = {r for _, _, r in refs.refs if r in BLOG_ROOT}
    check("R1: the blog's root files the page names are exactly the known set",
          used_root == BLOG_ROOT, ", ".join(sorted(BLOG_ROOT ^ used_root)))
    check("R1: exactly one <title>, one meta description, one canonical (this page)",
          refs.titles == 1 and refs.descriptions == 1 and refs.canonicals == [SITE],
          f"titles {refs.titles}, descriptions {refs.descriptions}, canonicals {refs.canonicals}")
    raster = []
    for key in ("og:image", "twitter:image"):
        url = refs.meta.get(key) or ""
        f = SHIP / url[len(SITE):] if url.startswith(SITE) else None
        if not (f and f.is_file() and f.suffix in (".png", ".jpg", ".webp")
                and f.read_bytes()[:4] in (b"\x89PNG", b"\xff\xd8\xff\xe0", b"\xff\xd8\xff\xe1", b"RIFF")):
            raster.append(f"{key}={url or 'missing'}")
    check("R1: og:image and twitter:image are shipped raster files", not raster, ", ".join(raster))
    alts = [k for k in ("og:image:alt", "twitter:image:alt", "twitter:title", "twitter:description")
            if not refs.meta.get(k)]
    check("R1: the blog's share tags (image alt, twitter title and description) present",
          not alts, ", ".join(alts))
    # --- the install band says what the skill's public README says (its Install section)
    readme = (DEMO.parent / "README.md").read_text()
    sect = readme.split("## Install", 1)[1].split("\n## ", 1)[0] if "## Install" in readme else ""
    blocks = re.findall(r"```(?:bash)?\n(.*?)```", sect, re.S)
    want = [ln.strip() for b in blocks for ln in b.splitlines() if ln.strip() and not ln.startswith("#")]
    m = re.search(r'<pre id="install-cmds"[^>]*><code>(.*?)</code></pre>', page, re.S)
    band = html.unescape(m.group(1)) if m else ""
    band_lines = [ln.strip().lstrip("# ").strip() for ln in band.splitlines()]
    lost = [w for w in want if w not in band_lines]
    check("the install band carries every command of the README's Install section",
          bool(want) and not lost, "; ".join(lost) or ("no commands found" if not want else ""))
    css_gf = [rel[p] for p in files if p.suffix in (".html", ".css")
              and re.search(r"fonts\.(googleapis|gstatic)\.com", p.read_text())]
    check("R1: no Google Fonts in HTML or CSS", not css_gf, ", ".join(css_gf))

    # --- theme: tokens equal to the blog's, from the recorded commit
    theme_src = (DEMO / "src" / "css" / "theme.css").read_text()
    check(f"theme.css records the blog commit it copies ({BLOG_COMMIT[:7]})",
          f"feelit_tim origin/master {BLOG_COMMIT}" in theme_src)
    props = css_custom_props((SHIP / "site.css").read_text())
    wrong = [f"{k}={props.get(k)!r}" for k, v in BLOG_TOKENS.items() if props.get(k) != v]
    check(f"site.css defines the blog's {len(BLOG_TOKENS)} theme tokens with its values",
          not wrong, ", ".join(wrong))

    # --- fonts: present, pinned, preloaded, same-origin
    bad = [f for f, pin in FONTS.items()
           if not (SHIP / f).is_file() or hashlib.sha256((SHIP / f).read_bytes()).hexdigest() != pin]
    check("self-hosted fonts and licences present with pinned sha256", not bad, ", ".join(bad))
    pre = [a for a in refs.preload if a.get("as") == "font"]
    check("Inter is preloaded (as=font, type=font/woff2, crossorigin)",
          any(a.get("href") == "fonts/inter-latin-wght-normal.woff2"
              and a.get("type") == "font/woff2" and "crossorigin" in a for a in pre))
    css_urls = re.findall(r"url\(\s*['\"]?([^'\")]+)", (SHIP / "site.css").read_text())
    missing = [u for u in css_urls if not u.startswith("data:")
               and not (inside("site.css", u) or Path("/nonexistent")).is_file()]
    check("every url() in site.css resolves inside the shipped folder", not missing, ", ".join(missing))

    # --- images: explicit size everywhere; only the playground's (the first view) load eagerly
    nosize = [a.get("src") or a.get("id") or "?" for a, _ in refs.imgs
              if not (a.get("width") and a.get("height"))]
    check("every <img> has width and height attributes", not nosize, ", ".join(nosize))
    eager_low = [a.get("src") or a.get("id") for a, top in refs.imgs
                 if a.get("loading") != "lazy" and not top
                 and a.get("src") and not a["src"].startswith(("data:", "blob:"))]
    check('every <img> with a file src outside section#playground has loading="lazy"', not eager_low, ", ".join(eager_low))

    # --- authored copy: no em-dash in partials, index.html or the demo's yaml files
    # (text the build inserts from skills/, such as checker messages, is exempt)
    authored = [*sorted((DEMO / "src" / "partials").glob("*.html")), DEMO / "src" / "index.html",
                *sorted(DEMO.glob("*.yaml"))]
    dashes = [f"{p.relative_to(DEMO)}:{n}" for p in authored
              for n, line in enumerate(p.read_text().splitlines(), 1) if "\u2014" in line]
    check("no em-dash in authored partials and yaml", not dashes, ", ".join(dashes[:12]))

    # --- payload budgets
    # First view: the page, its stylesheet and every <script src> (deferred scripts
    # included), both fonts, and every <img> that is not lazy (the chart and the strip
    # thumbnails, in section#playground). manifest.json is not in it: app.js fetches it
    # after first paint, when Python starts or a control needs it.
    page_assets = [r for r in refs.resources if r and inside("index.html", r)
                   and r.endswith((".css", ".js"))]
    eager = [a["src"] for a, _ in refs.imgs if a.get("src") and a.get("loading") != "lazy"
             and inside("index.html", a["src"])]
    fonts = [f for f in FONTS if f.endswith(".woff2")]
    first_view = list(dict.fromkeys(["index.html", *page_assets, *fonts, *eager]))
    fv = sum((SHIP / f).stat().st_size for f in first_view if (SHIP / f).is_file())
    check(f"first view ≤ 600 KB ({fv / 1024:.0f} KB: {', '.join(first_view)})", fv <= BUDGET_FIRST_VIEW)
    big = [f"{rel[p]} {p.stat().st_size // 1024} KB" for p in files
           if rel[p].startswith("data/") and not rel[p].startswith("data/raw/")
           and p.stat().st_size > BUDGET_DATA_FILE]
    check("each pattern data file ≤ 200 KB", not big, ", ".join(big))
    big = [f"{rel[p]} {p.stat().st_size // 1024} KB" for p in files
           if rel[p].startswith("data/raw/") and p.stat().st_size > BUDGET_PLATE_DATA_FILE]
    check("each plate data file ≤ 1.7 MB", not big, ", ".join(big))
    plates = [e for e in manifest["entries"] if e.get("kind") == "plate"]
    lazy = {e["id"]: sum((SHIP / u).stat().st_size for u in
                         {e["variants"]["skill"]["prerender"], *(f["url"] for f in e["data_files"])})
            for e in plates}
    over = [f"{k} {v // 1024} KB" for k, v in lazy.items()
            if v > PLATE_LAZY_EXCEPT.get(k, BUDGET_PLATE_LAZY)]
    worst = max(lazy.items(), key=lambda kv: kv[1]) if lazy else ("-", 0)
    check(f"each plate's lazy cost (picture + data) ≤ 1.5 MB, paper-composite ≤ 4 MB "
          f"(largest {worst[0]} {worst[1] // 1024} KB)", not over, ", ".join(over))
    fonts_dir = [f for f in rel.values() if f.startswith("fonts/skill/")]
    font_bytes = sum((SHIP / f).stat().st_size for f in fonts_dir)
    check(f"the skill's fonts and their two OFL licences ship under fonts/skill/ "
          f"({len([f for f in fonts_dir if f.endswith('.ttf')])} TTFs, {font_bytes // 1024} KB)",
          sum(f.endswith(".ttf") for f in fonts_dir) >= 1
          and sum(f.endswith(".md") and "OFL" in f for f in fonts_dir) == 2)
    total = sum(p.stat().st_size for p in files)
    check(f"total shipped ≤ 24 MB ({total / 1024:.0f} KB, {len(files)} files)", total <= BUDGET_TOTAL)

    # --- nothing ships that the page does not use
    scripts = {r for r in refs.resources if r and r.endswith(".js")}
    fetched_js = {r for _, r in js_refs if r.endswith(".js")}
    unused_js = [rel[p] for p in files if p.suffix == ".js" and rel[p] not in scripts | fetched_js]
    check("every shipped .js is a <script> of the page or fetched by app.js", not unused_js,
          ", ".join(unused_js))
    css_text = re.sub(r"/\*.*?\*/", "", (SHIP / "site.css").read_text(), flags=re.S)
    css_ids = set(re.findall(r"#([A-Za-z][\w-]*)(?=[^{}]*\{)", css_text))
    page_ids = set(re.findall(r'\bid="([^"]+)"', page))
    dead = sorted(css_ids - page_ids)
    check("every #id in a site.css selector is an element of the page", not dead, ", ".join(dead))

    # --- paths, pins, hub placement
    under = [rel[p] for p in files if any(part.startswith("_") for part in Path(rel[p]).parts)]
    check("no leading-underscore paths", not under, ", ".join(under))
    bundle = json.loads((SHIP / manifest["seaborn_bundle"]["path"]).read_text())
    pin = catalog["seaborn_wheel"]["sha256"]
    check("seaborn wheel sha256 pinned (catalog = manifest = bundle)",
          pin == manifest["seaborn_bundle"]["wheel_sha256"] == bundle["wheel_sha256"], pin)
    check("hub is outside the shipped folder", (DIST / "index.html").is_file()
          and "Preview hub" not in page and not (SHIP / "review").exists())
    # index.html carries the manifest's own digest (sw.js trust), so its hash in the
    # manifest is of its blank form: that meta's content emptied.
    def file_hash(r):
        data = (SHIP / r).read_bytes()
        if r == "index.html":
            data = re.sub(rb'(<meta name="files-digest" content=")[0-9a-f]{64}(">)', rb"\1\2", data, count=1)
        return hashlib.sha256(data).hexdigest()
    sums = {r: file_hash(r) for r in manifest["files"]}
    check("manifest sha256 matches every shipped file", sums == manifest["files"]
          and set(manifest["files"]) == set(rel.values()) - {"manifest.json"})

    width = max(len(r["check"]) for r in results)
    for r in results:
        print(f"{r['status']:<5} {r['check']:<{width}}  {r['detail']}".rstrip())
    fails = [r for r in results if r["status"] == "FAIL"]
    (DEMO / ".cache").mkdir(exist_ok=True)
    out_name = "g4.json" if DIST == (DEMO / "dist").resolve() else \
        f"g4-{hashlib.sha256(str(DIST).encode()).hexdigest()[:12]}.json"
    (DEMO / ".cache" / out_name).write_text(json.dumps({"results": results, "pass": not fails}, indent=1))
    print("G4 FAIL" if fails else "G4 PASS (with SKIPs listed above)" if any(
        r["status"] == "SKIP" for r in results) else "G4 PASS")
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
