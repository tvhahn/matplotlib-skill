"""Shared pieces of the demo build: paths, errors, the build context, templating.

Every section module in this package exposes one function. build.py runs entries and
playground; evidence, steps, critic and gallery made the 10x page's other sections and
are kept as source, not run:

    def build(ctx: Ctx) -> dict

The returned dict may hold two keys, both optional ({} is valid):

    "values":   {"UPPER_CASE_KEY": str | int, ...}  merged into the {{KEY}} values
                that fill demo/src/index.html and its partials. A key that another
                module or the orchestrator already set is a BuildError.
    "manifest": any JSON-serialisable value, stored as manifest[<module name>].

Modules write shipped files only through ctx.ship(), and native-only artefacts (not
shipped) only under ctx.native_dir. Nothing else may write outside ctx.out.
"""

import base64
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from dataclasses import dataclass, field
from pathlib import Path

DEMO = Path(__file__).resolve().parent.parent
REPO = DEMO.parent
SKILL = REPO / "skills" / "matplotlib"
SRC = DEMO / "src"
CACHE = DEMO / ".cache"
SHIP = "matplotlib-demo"


class BuildError(Exception):
    pass


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def git(*args):
    return subprocess.run(["git", "-C", str(REPO), *args], capture_output=True, text=True,
                          check=True).stdout.strip()


def atomic_write(path, data):
    """Write bytes via a temp file + rename, so concurrent builds never see half a file."""
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=f".{path.name}.", suffix=".tmp")
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(data)
        os.replace(tmp, path)
    except BaseException:
        Path(tmp).unlink(missing_ok=True)
        raise


@dataclass
class Ctx:
    """What every section module gets.

    out         the build root (demo/dist by default; --out DIR otherwise)
    ship_dir    out / "matplotlib-demo", the only folder that ships
    native_dir  where native-only renders go (G3 reads demo/.cache/native for the default build)
    catalog     parsed demo/catalog.yaml
    datasets    data/datasets.yaml as {name: record}
    skill_commit  the pinned skills/ commit (full sha)
    entries     the manifest entry records, set after buildlib.entries has run
    """

    out: Path
    native_dir: Path
    catalog: dict
    datasets: dict
    skill_commit: str
    entries: list = field(default_factory=list)
    _shipped: dict = field(default_factory=dict)  # rel -> sha256
    _by_hash: dict = field(default_factory=dict)  # sha256 -> first rel

    demo = DEMO
    repo = REPO
    skill = SKILL
    src = SRC
    cache = CACHE

    @property
    def ship_dir(self):
        return self.out / SHIP

    def ship(self, rel_path, data, dedupe=False):
        """Write `data` (bytes or str) to ship_dir/rel_path and return the path used.

        Shipping the same bytes to the same path twice is a no-op; different bytes to a
        path already shipped is a BuildError. With dedupe=True, bytes already shipped
        under another path are not written again and that earlier path is returned, so
        each distinct file ships once: always use the returned path in the page.
        """
        if isinstance(data, str):
            data = data.encode("utf-8")
        rel = Path(rel_path).as_posix()
        if rel.startswith("/") or ".." in Path(rel).parts:
            raise BuildError(f"ship: {rel_path!r} must be a relative path inside the shipped folder")
        digest = sha256(data)
        if rel in self._shipped:
            if self._shipped[rel] != digest:
                raise BuildError(f"ship: {rel} shipped twice with different bytes")
            return rel
        if dedupe and digest in self._by_hash:
            return self._by_hash[digest]
        target = self.ship_dir / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
        self._shipped[rel] = digest
        self._by_hash.setdefault(digest, rel)
        return rel


# --------------------------------------------------------------------------- native render

def runtime():
    """The shipped runtime.py, imported natively (pinned to Pyodide's package versions),
    with matplotlib's font list cut to the fonts Pyodide has (bundled_fonts_only)."""
    for p in (str(SRC), str(SKILL / "scripts")):
        if p not in sys.path:
            sys.path.insert(0, p)
    import runtime as rt
    bundled_fonts_only()
    return rt


def bundled_fonts_only():
    """Forget the machine's own fonts: keep only those matplotlib ships, as in Pyodide.

    A plate that asks for a font the machine has (paper-composite asks for Arial, then
    Liberation Sans, then Source Sans 3) would otherwise draw natively with it and in the
    browser with Source Sans 3: other widths, another layout, other checker findings.
    The fonts a plate registers itself (the skill's) are added after this, as in Pyodide.
    """
    import matplotlib
    from matplotlib import font_manager as fm

    data = str(Path(matplotlib.get_data_path()).resolve())
    keep = [f for f in fm.fontManager.ttflist if str(Path(f.fname).resolve()).startswith(data)]
    if len(keep) != len(fm.fontManager.ttflist):
        fm.fontManager.ttflist = keep
        fm.fontManager.afmlist = [f for f in fm.fontManager.afmlist
                                  if str(Path(f.fname).resolve()).startswith(data)]
        fm.fontManager._findfont_cached.cache_clear()


# Native render cache (plates and plate presets; buildlib.plates.render_native): one JSON
# file per render under RENDER_CACHE, named by a sha256 over every input that decides the
# result. build.py turns it off (no read, no write) for --check and --no-cache, so --check
# compares dist/ with renders made in that run. Nothing prunes it: rm -r demo/.cache/renders.
RENDER_CACHE = CACHE / "renders"
RENDER_SCHEMA = "plates-1"
render_cache = True
_env_key = None


def _env_digest():
    """sha256 of what decides every render besides its own code and data: runtime.py,
    the skill's scripts and fonts, this module and plates.py, Python and every installed
    package version (contourpy, kiwisolver and fonttools too, not just the pinned ones)."""
    global _env_key
    if _env_key is None:
        import importlib.metadata as md
        import platform

        h = hashlib.sha256(RENDER_SCHEMA.encode())
        files = [SRC / "runtime.py", Path(__file__), Path(__file__).with_name("plates.py"),
                 *sorted((SKILL / "scripts").glob("*.py")), *sorted((SKILL / "fonts").iterdir())]
        for p in files:
            if p.is_file():
                h.update(f"\0{p.relative_to(REPO).as_posix()}\0{sha256(p.read_bytes())}".encode())
        dists = sorted({f"{(d.metadata['Name'] or '').lower()}=={d.version}"
                        for d in md.distributions()})
        h.update("\0".join([sys.version, platform.machine(), *dists]).encode())
        _env_key = h.hexdigest()
    return _env_key


def render_key(*parts):
    """Cache key: the environment digest plus each part (str or bytes), length-prefixed."""
    h = hashlib.sha256(_env_digest().encode())
    for p in parts:
        b = p.encode() if isinstance(p, str) else p
        h.update(len(b).to_bytes(8, "big") + b)
    return h.hexdigest()


def cache_get(key):
    """The cached result for key, or None (cache off, missing, unreadable or not ours)."""
    if not render_cache:
        return None
    try:
        rec = json.loads((RENDER_CACHE / f"{key}.json").read_bytes())
        if rec["schema"] != RENDER_SCHEMA or rec["key"] != key:
            return None
        res = rec["result"]
        if res.get("png") is not None:
            res["png"] = base64.b64decode(res["png"], validate=True)
            if sha256(res["png"]) != rec["png_sha256"]:
                return None
        return res
    except Exception:
        return None


def cache_put(key, result):
    """Store a JSON-able result (bytes only under "png"); insertion order kept, since the
    result's dicts reach the manifest as they are. Atomic; same result, same bytes."""
    if not render_cache:
        return
    png = result.get("png")
    rec = {"schema": RENDER_SCHEMA, "key": key,
           "png_sha256": sha256(png) if png is not None else None,
           "result": dict(result, png=base64.b64encode(png).decode() if png is not None else None)}
    atomic_write(RENDER_CACHE / f"{key}.json",
                 json.dumps(rec, ensure_ascii=False, separators=(",", ":")).encode())


def render_native(code, data_src, data_as, name):
    rt = runtime()
    with tempfile.TemporaryDirectory() as tmp:
        shutil.copy(data_src, Path(tmp) / data_as)
        r = rt.render(code, tmp, name=name, formats=("png", "svg"))
    if not r["ok"]:
        raise BuildError(f"{name} failed natively: {r['error']['message']}\n{r['error']['traceback']}")
    return r


# --------------------------------------------------------------------------- templating

PARTIAL_RE = re.compile(r"\{\{>\s*([a-z0-9_-]+)\s*\}\}")
VALUE_RE = re.compile(r"\{\{([A-Z0-9_]+)\}\}")


def expand_partials(template, partials_dir, depth=0):
    """Replace each {{> name}} with partials_dir/name.html (its trailing newline dropped).

    Partials may include partials (up to 5 levels). Run before fill(), so values are
    never scanned for markers.
    """
    if depth > 5:
        raise BuildError("partials nested more than 5 levels deep")

    def rep(m):
        p = partials_dir / f"{m.group(1)}.html"
        if not p.is_file():
            raise BuildError(f"partial {{{{> {m.group(1)}}}}} has no file {p.relative_to(DEMO)}")
        return expand_partials(p.read_text().removesuffix("\n"), partials_dir, depth + 1)

    return PARTIAL_RE.sub(rep, template)


def fill(template, values):
    def rep(m):
        key = m.group(1)
        if key not in values:
            raise BuildError(f"template placeholder {{{{{key}}}}} has no value")
        return str(values[key])
    return VALUE_RE.sub(rep, template)


def badge_text(c, own=False):
    """The checker badge: "✓ clean" only when there is nothing at all; else the non-zero
    counts, with no tick beside a warning. A warning of shipped code is a note ("2
    notes", grey); of the visitor's own edits a warning ("2 warn", amber; app.js)."""
    if c["ERROR"] == 0 and c["STYLE"] == 0 and c["WARN"] == 0:
        return "✓ clean"
    parts = [f"{c['ERROR']} error{'s' * (c['ERROR'] != 1)}"] if c["ERROR"] else []
    parts += [f"{c['STYLE']} style"] if c["STYLE"] else []
    if c["WARN"]:
        parts.append(f"{c['WARN']} warn" if own else f"{c['WARN']} note{'s' * (c['WARN'] != 1)}")
    return " · ".join(parts)


def issues_html(issues):
    import html

    if not issues:
        return '<li class="none">No issues.</li>'
    return "\n".join(
        f'<li><span class="sev sev-{i["severity"].lower()}">{i["severity"]}</span> '
        f'{html.escape(i["message"])}</li>' for i in issues)
