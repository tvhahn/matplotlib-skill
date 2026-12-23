"""Atlas plates: every skills/matplotlib/atlas/<slug>.py becomes a playground entry.

build(ctx) returns {"manifest": {"fonts": ..., "entries": [plate records]}}. The
orchestrator puts the plate records before the pattern entries in manifest["entries"]
(the strip shows plates first) and stores "fonts" as manifest["plate_fonts"].

Plates are discovered at build time (no list anywhere): a new plate file appears on the
page with no page change. Per-plate settings live in catalog.yaml `plates:` (all
optional); a plate without one gets DEFAULT_POLICY (or DEFAULT_POLICY_SCIPY).

What the build does per plate (contract in demo/README.md, "Plate entries"):
  * reads the docstring the way scripts/build_atlas.py does (title: claim, then the
    fields Use when, Avoid when, Technique, Adapt);
  * finds the data files by reading the source (data_paths: paths built from ROOT,
    names bound to such paths, f-strings as globs), then runs the plate natively in a
    mirror of the repo that holds only those files, under an audit hook: a plate that
    opens a data file the reading missed fails the build, and so does one that does not
    open a file the reading found;
  * ships the script byte for byte (py/atlas/<slug>.py; asserted), its data once under
    data/raw/... (or the path an identical file already ships under), and the static
    picture, the strip thumbnail and the panel's ground, all made from the PNG the
    script saved in this build's own native run (Pyodide's package versions; G3 holds
    Pyodide's draw to it), not from the skill's atlas/<slug>.jpg, which build_atlas.py
    makes with whatever matplotlib uv resolves (3.11.2 on Dec 22, 2026: other line
    spacing), so the picture would change when Python goes live;
  * records the native checker result (free look, as proof.py), the script's own PNG
    size, the fonts the figure is drawn with, and adapt_line (adapt_line(): the line the
    docstring's "Adapt:" paragraph points at);
  * checks and renders its "Try" chips (catalog plates.<slug>.presets, plate_presets):
    exact edits matching once each, run natively with no exception and no checker
    ERROR, their counts recorded as for pattern presets.
  * checks the scrub bounds of its constants (catalog plates.<slug>.clamp, clamp_of)
    against the plate's source and carries them to the manifest for scrub.js.
"""

import ast
import atexit
import io
import json
import re
import shutil
import sys
import tempfile
from pathlib import Path, PurePosixPath

from buildlib import (
    REPO, SKILL, BuildError, atomic_write, cache_get, cache_put, render_key, runtime,
)

ATLAS = SKILL / "atlas"
FONTS = SKILL / "fonts"
FIELDS = ("Use when", "Avoid when", "Technique", "Adapt")
DATA_EXT = (".csv", ".npz", ".json", ".gz", ".tsv", ".txt", ".npy", ".parquet")
TEXT_EXT = (".csv", ".tsv", ".txt", ".json")
# The data tab shows a plate's main data file (the first one it reads) when it is text
# and at most this big; a bigger text file gets no data tab (a head would not be the
# file the script reads, so editing it could not mean what it says). .npz: a read-only
# listing, as for the patterns.
DATA_TAB_MAX = 300 * 1024
# Live policy for a plate that catalog.yaml `plates:` does not set (a new plate, not
# yet measured): redraw on a pause; Run only when it needs scipy.
DEFAULT_POLICY = {"live": "pause", "watchdog_ms": 30000}
DEFAULT_POLICY_SCIPY = {"live": "run", "watchdog_ms": 120000}
LIVE_VALUES = ("type", "pause", "run")
PLATE_KEYS = {"live", "watchdog_ms", "strip", "draw_ms", "note", "presets", "clamp"}
# A clamped constant's line (catalog plates.<slug>.clamp): at column 0, names assigned to
# number literals only, one literal per name ("RAIL = 1.20", "W, H = 12.0, 9.0"). scrub.js
# maps a number to its constant by the same pattern (CLAMP_LINE there), so keep the two
# equal.
NUM = r"-?(?:\d+(?:\.\d*)?|\.\d+)"
CLAMP_LINE = re.compile(
    rf"^([A-Za-z_]\w*(?:\s*,\s*[A-Za-z_]\w*)*)\s*=\s*\(?\s*({NUM}(?:\s*,\s*{NUM})*)\s*,?\s*\)?\s*(?:#.*)?$"
)
PRESET_KEYS = {"id", "label", "hint", "edits"}
PRESET_WORDS = (2, 4)  # a "Try" chip's label, in words
NEEDS = ("scipy",)  # Pyodide packages loaded on demand, by import name
STRIP_MAX = 16       # characters; a longer form name is shortened (see strip_label)
THUMB_BOX = (176, 112)  # px; shown 4rem (3.5rem on a phone) tall at its own width
# The static picture (img/prerender/<slug>.webp): the native PNG, LANCZOS to at most
# PICTURE_W wide (never up), WebP at PICTURE_Q. The panel shows it at most about 600 CSS
# px wide (1200 device px at 2x) and the full view at its own pixels before Python.
# Measured Dec 23, 2026 on the 29 plates at 1100 px (KB: all 29 / climate-poster, the
# first view's): JPEG q80 3838/161, q86 4527/187 (the skill's own jpgs: same width and
# quality), q90 5228/214; WebP q75 2052/58, q80 2376/66, q85 2769/78, q90 3366/91; at
# 1200 px JPEG q86 5125/210, WebP q85 3085/84. WebP q85 is 61 % of JPEG q86's bytes with
# less error: worst share of pixels off by more than 32 (0-255) against the resized PNG
# 0.50 % (JPEG q86 0.75 %), worst mean difference 2.62 (2.98). Chromium and Pyodide's
# Pillow decode it.
PICTURE_W = 1100
PICTURE_Q = 85
# Thumbnails: WebP q80. The 14 eager ones (the first view) are 35.2 KB, under JPEG q70's
# 40.2 KB (what shipped before) at a higher setting; WebP q70 is 28.0 KB, q85 42.1 KB. At
# 112 px tall q70 and q80 look alike; q80 keeps a margin for thin lines.
THUMB_Q = 80
GROUND_SPREAD = 12       # channel std dev (0-255) under which an edge row is one ground
GROUND_NONE = "#0e151d"  # the page's inlet, for a picture with no plain edge
# SVG download for a plate: offered when it costs one more draw of a plate that redraws
# live (not "run") and the file is at most this big (horizon's is 20 MB, quake-globe's
# 13 MB: every point and band is a path). The size is measured natively at build time.
PLATE_SVG_MAX = 4 * 1024 * 1024


# --------------------------------------------------------------------------- reading

def plates():
    return sorted(ATLAS.glob("*.py"))


def _assigned(node):
    """Names a module-level statement assigns (a = ..., a, b = ..., a: int = ..., a += ...)."""
    if isinstance(node, ast.Assign):
        targets = node.targets
    elif isinstance(node, (ast.AnnAssign, ast.AugAssign)):
        targets = [node.target]
    else:
        return []
    return [n.id for t in targets for n in ast.walk(t) if isinstance(n, ast.Name)]


def adapt_line(code):
    """The first line worth changing, 1-based: where the editor puts the reader.

    The docstring's "Adapt:" paragraph names what to change first. When it names, in
    backticks, names that a module-level statement assigns (`FIRST`, `TOP`), this is the
    line of the earliest such assignment (any of them, not the first one named); a bare
    word in capitals that a module-level statement assigns (WINDOW) counts too. Otherwise
    it is the first module-level statement after the docstring that is not an import nor
    the one that finds the repo from `__file__` (`ROOT = Path(__file__)...`), an
    assignment when there is one (not the loop that registers the fonts). A def or class does not count
    as an assignment; a statement over several lines counts from its first line.
    """
    tree = ast.parse(code)
    adapt = describe(code)["Adapt"]
    # Named in backticks (`FIRST`), or as a bare constant in capitals (WINDOW, BANDWIDTH).
    names = re.findall(r"`([A-Za-z_]\w*)`", adapt) + re.findall(r"\b([A-Z][A-Z0-9_]+)\b", adapt)
    first = {}
    for node in tree.body:
        for name in _assigned(node):
            first.setdefault(name, node.lineno)
    named = [first[n] for n in names if n in first]
    if named:
        return min(named)
    body = tree.body[1:] if ast.get_docstring(tree) is not None else tree.body
    # Not an import, and not the line that finds the repo from __file__ (its number is a
    # scrub handle that only breaks the plate: parents[3]).
    rest = [n for n in body if not isinstance(n, (ast.Import, ast.ImportFrom))
            and "__file__" not in ast.unparse(n)]
    # A constant first (an assignment), before a loop that registers the fonts.
    rest = [n for n in rest if isinstance(n, (ast.Assign, ast.AnnAssign))] or rest
    if not rest:
        raise BuildError("a plate with nothing but imports after its docstring")
    return rest[0].lineno


def describe(code):
    """Title, claim and the four fields, as scripts/build_atlas.py's describe() reads them."""
    doc = ast.get_docstring(ast.parse(code)) or ""
    head, _, rest = doc.partition("\n\n")
    title, _, claim = " ".join(head.split()).partition(": ")
    info = {"title": title, "claim": claim}
    for name in FIELDS:
        m = re.search(rf"^{name}:\s*(.+?)(?=^\w[\w ]*:|\Z)", rest, re.S | re.M)
        info[name] = " ".join(m.group(1).split()) if m else ""
    return info


def strip_label(form):
    """A short label under the strip thumbnail: the form name without its parenthesis
    and without what follows " with ", " at " or " of "; still too long, its first
    words go until it fits ("Cut-paper relief map" -> "Relief map")."""
    s = re.sub(r"\s*\(.*?\)", "", form).strip()
    s = re.split(r" (?:with|at|of) ", s)[0]
    words = s.split()
    while len(" ".join(words)) > STRIP_MAX and len(words) > 1:
        words = words[1:]
    s = " ".join(words)
    return s[:1].upper() + s[1:]


class _Paths(ast.NodeVisitor):
    """Evaluate the path expressions of a plate, relative to the repo root.

    ROOT is any expression ending in Path(__file__).resolve().parents[n] (n counts up
    from skills/matplotlib/atlas/<slug>.py); a name assigned a path expression stands
    for it; "/" joins; an f-string's fields become "*" (a glob).
    """

    def __init__(self, tree, rel):
        self.rel = PurePosixPath(rel)
        self.names = {}
        for node in ast.walk(tree):
            if isinstance(node, ast.Assign) and len(node.targets) == 1 \
                    and isinstance(node.targets[0], ast.Name):
                self.names.setdefault(node.targets[0].id, node.value)
        self.found = []
        self._busy = set()
        self.visit(tree)

    def value(self, node):
        if isinstance(node, ast.Constant) and isinstance(node.value, str):
            return node.value
        if isinstance(node, ast.JoinedStr):
            parts = []
            for v in node.values:
                parts.append(v.value if isinstance(v, ast.Constant) else "*")
            return "".join(parts)
        if isinstance(node, ast.Name) and node.id in self.names and node.id not in self._busy:
            self._busy.add(node.id)
            try:
                return self.value(self.names[node.id])
            finally:
                self._busy.discard(node.id)
        if isinstance(node, ast.Subscript) and isinstance(node.value, ast.Attribute) \
                and node.value.attr == "parents" and isinstance(node.slice, ast.Constant):
            parents = list(self.rel.parents)
            return parents[node.slice.value].as_posix().lstrip(".")
        if isinstance(node, ast.BinOp) and isinstance(node.op, ast.Div):
            a, b = self.value(node.left), self.value(node.right)
            if a is None or b is None:
                return None
            return (PurePosixPath(a) / b).as_posix() if a else b
        return None

    def visit_BinOp(self, node):
        if isinstance(node.op, ast.Div):
            p = self.value(node)
            if p and p.startswith("data/") and p.endswith(DATA_EXT):
                self.found.append(p)
        self.generic_visit(node)


def data_paths(code, rel):
    """Repo-relative data files a plate reads, in the order its source names them."""
    found = _Paths(ast.parse(code), rel).found
    out = []
    for p in found:
        hits = sorted(q.relative_to(REPO).as_posix() for q in REPO.glob(p)) if "*" in p else [p]
        if not hits:
            raise BuildError(f"{rel}: data path {p!r} matches no file in the repo")
        for h in hits:
            if not (REPO / h).is_file():
                raise BuildError(f"{rel}: data file {h} does not exist")
            if h not in out:
                out.append(h)
    return out


def needs_of(code):
    """Pyodide packages a plate imports that the worker does not load at start."""
    mods = set()
    for node in ast.walk(ast.parse(code)):
        if isinstance(node, ast.Import):
            mods.update(a.name.split(".")[0] for a in node.names)
        elif isinstance(node, ast.ImportFrom) and node.module and not node.level:
            mods.add(node.module.split(".")[0])
    return [n for n in NEEDS if n in mods]


# --------------------------------------------------------------------------- native run

_opened = None  # set to a list while a plate runs natively: files it opened


def _audit(event, args):
    if _opened is not None and event == "open" and args and isinstance(args[0], (str, bytes)):
        _opened.append(args[0] if isinstance(args[0], str) else args[0].decode(errors="replace"))


_hooked = False
_mirror = None


def mirror_root():
    """One mirror of the repo per process, at a fixed path, as /repo is in the browser.

    The path must not change between plates: the plates add the fonts to matplotlib's
    font manager on every run, and a font registered from a folder that is later
    deleted makes findfont rebuild its list and fall back to DejaVu on the next run.
    """
    global _mirror
    if _mirror is None:
        tmp = Path(tempfile.mkdtemp(prefix="plates-"))
        atexit.register(shutil.rmtree, tmp, True)
        _mirror = tmp / "repo"
        (_mirror / "skills/matplotlib").mkdir(parents=True)
        (_mirror / "skills/matplotlib/fonts").symlink_to(FONTS, target_is_directory=True)
    return _mirror


def render_native(slug, code, rel, data, formats=("png",), png=False):
    """What the build uses of a plate's native run (_run_native), cached by content.

    Returns {"opened", "counts", "issues", "alt", "size_px", "fonts", "svg_bytes" (the
    SVG's length, or None), "png" (the script's PNG when png=True, else None)}. The key
    (buildlib.render_key) covers the code, rel, formats, png, each data file's path and
    bytes, and the environment (runtime.py, the skill's scripts and fonts, buildlib's
    __init__.py and this file, Python and package versions). A hit and a fresh run give
    equal values: a fresh result goes through the same JSON round trip. Failures are
    never cached.
    """
    parts = [code, rel, ",".join(formats), str(png)]
    for p in data:
        parts += [p, (REPO / p).read_bytes()]
    key = render_key(*parts)
    hit = cache_get(key)
    if hit is not None:
        return hit
    r = _run_native(slug, code, rel, data, formats)
    out = {"opened": r["opened"], "counts": r["counts"], "issues": r["issues"],
           "alt": r["alt"], "size_px": r["size_px"], "fonts": r["fonts"],
           "svg_bytes": len(r["files"]["svg"]) if "svg" in r["files"] else None}
    out = json.loads(json.dumps(out))
    out["png"] = r["files"]["png"] if png else None
    cache_put(key, out)
    return out




def _run_native(slug, code, rel, data, formats):
    """Run a plate in the mirror of the repo, holding only the fonts and `data`.

    Returns runtime.render_plate's result plus "opened" (repo-relative data files the
    plate opened). A failure is a BuildError with the plate's traceback.
    """
    global _opened, _hooked
    if not _hooked:
        sys.addaudithook(_audit)
        _hooked = True
    rt = runtime()
    root = mirror_root()
    # Only this plate's data: a file the reading missed is not there to be opened.
    shutil.rmtree(root / "data", ignore_errors=True)
    shutil.rmtree(root / "figures", ignore_errors=True)
    (root / "figures").mkdir()  # the repo has it; some plates save without mkdir
    for p in data:
        (root / p).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(REPO / p, root / p)
    _opened = []
    try:
        r = rt.render_plate(code, str(root), rel, formats=formats)
    finally:
        opened, _opened = _opened, None
    if not r["ok"]:
        raise BuildError(f"plate {slug} failed natively: {r['error']['message']}\n"
                         f"{r['error']['traceback']}")
    prefix = str(root) + "/"
    r["opened"] = sorted({o[len(prefix):] for o in opened
                          if o.startswith(prefix + "data/")})
    return r


# --------------------------------------------------------------------------- pictures

def _rgb(png):
    from PIL import Image

    return Image.open(io.BytesIO(png)).convert("RGB")


def picture(png):
    """(bytes, (w, h)): the static picture of a plate, made from the PNG its script saved
    in this build's native run: at most PICTURE_W wide (LANCZOS, never enlarged), WebP at
    PICTURE_Q. Deterministic for one Pillow (libwebp) version: the build pins Pillow."""
    from PIL import Image

    im = _rgb(png)
    if im.width > PICTURE_W:
        im = im.resize((PICTURE_W, round(im.height * PICTURE_W / im.width)),
                       Image.Resampling.LANCZOS)
    out = io.BytesIO()
    im.save(out, format="WEBP", quality=PICTURE_Q, method=6)
    return out.getvalue(), im.size


def thumb(png):
    """A strip thumbnail of the plate's native PNG, fitted inside THUMB_BOX, WebP at
    THUMB_Q. Deterministic."""
    from PIL import Image

    im = _rgb(png)
    im.thumbnail(THUMB_BOX, Image.Resampling.LANCZOS)
    out = io.BytesIO()
    im.save(out, format="WEBP", quality=THUMB_Q, method=6)
    return out.getvalue(), im.size


def ground_of(png):
    """[top, bottom]: the native PNG's ground at its top and bottom edges, as hex. The page
    fills the chart panel around a plate with it (a vertical gradient), so a tall or wide
    page sits on its own ground, not on a mat. An edge is ground when its row of pixels is
    one colour (no channel's spread over GROUND_SPREAD); a picture that runs to an edge
    (phase-field's bottom) takes the other edge's ground there, and one that runs to both
    (relief-map) the page's inlet. atlas.js reads a live draw the same way."""
    from PIL import ImageStat

    im = _rgb(png)
    w, h = im.size
    edges = []
    for row in (im.crop((0, 0, w, 3)), im.crop((0, h - 3, w, h))):
        st = ImageStat.Stat(row)
        flat = max(st.stddev) <= GROUND_SPREAD
        edges.append("#%02x%02x%02x" % tuple(round(c) for c in st.mean) if flat else None)
    top, bottom = edges
    if not top and not bottom:
        return [GROUND_NONE, GROUND_NONE]
    return [top or bottom, bottom or top]


def npz_listing(path):
    import numpy as np

    with np.load(path, allow_pickle=False) as d:
        return [{"name": k, "dtype": d[k].dtype.str, "shape": list(d[k].shape)} for k in d.files]


# --------------------------------------------------------------------------- build

def plate_presets(slug, code, rel, data, conf):
    """The plate's "Try" chips (catalog plates.<slug>.presets): each edit's `old` must
    match exactly once (count: 1; the browser replaces the first match), edits apply in
    order, and the edited plate must run natively without an exception or a checker
    ERROR. Its counts are recorded, as for pattern presets."""
    from buildlib.entries import apply_edits

    out = []
    for pr in conf.get("presets") or []:
        where = f"catalog plates.{slug} preset {pr.get('id')!r}"
        if set(pr) != PRESET_KEYS:
            raise BuildError(f"{where}: keys must be {sorted(PRESET_KEYS)}")
        if not re.fullmatch(r"[a-z0-9-]+", pr["id"]) or pr["id"] in {p["id"] for p in out}:
            raise BuildError(f"{where}: ids are unique lower-case letters, digits, dashes")
        n = len(pr["label"].split())
        if not PRESET_WORDS[0] <= n <= PRESET_WORDS[1]:
            raise BuildError(f"{where}: label {pr['label']!r} has {n} words, "
                             f"not {PRESET_WORDS[0]} to {PRESET_WORDS[1]}")
        if any(ed.get("count") != 1 for ed in pr["edits"]) or not pr["edits"]:
            raise BuildError(f"{where}: every edit needs count: 1 (the page replaces the first match)")
        edited = apply_edits(code, pr["edits"], where)
        try:
            r = render_native(slug, edited, rel, data)
        except BuildError as err:
            raise BuildError(f"{where}: {err}") from None
        if r["counts"]["ERROR"]:
            raise BuildError(f"{where}: checker ERRORs: " + "; ".join(
                i["message"] for i in r["issues"] if i["severity"] == "ERROR"))
        out.append({"id": pr["id"], "label": pr["label"], "hint": pr["hint"],
                    "edits": [{"old": x["old"], "new": x["new"]} for x in pr["edits"]],
                    "counts": r["counts"]})
    return out


def clamp_of(slug, code, conf):
    """catalog plates.<slug>.clamp, checked against the plate: {NAME: [lo, hi]}.

    Each NAME is a module-level constant assigned once, on one line that CLAMP_LINE
    matches with one number literal per name; lo < hi, lo <= the literal <= hi, and a
    bound has no more decimals than the literal (a drag in the literal's steps lands on
    it). Returns the bounds as numbers, ints for an int literal.
    """
    where = f"catalog plates.{slug}.clamp"
    clamp = conf.get("clamp") or {}
    if not isinstance(clamp, dict):
        raise BuildError(f"{where} must map constant names to [lo, hi]")
    tree = ast.parse(code)
    lines = code.splitlines()
    stmts = {}
    for node in tree.body:
        for name in _assigned(node):
            stmts.setdefault(name, []).append(node)
    out = {}
    for name, bounds in clamp.items():
        w = f"{where}.{name}"
        if (not isinstance(bounds, list) or len(bounds) != 2
                or not all(isinstance(b, (int, float)) and not isinstance(b, bool) for b in bounds)
                or not bounds[0] < bounds[1]):
            raise BuildError(f"{w}: bounds must be [lo, hi] with lo < hi")
        nodes = stmts.get(name, [])
        if len(nodes) != 1:
            raise BuildError(f"{w}: assigned {len(nodes)} times at module level, not once")
        node = nodes[0]
        line = lines[node.lineno - 1]
        m = CLAMP_LINE.match(line)
        if node.end_lineno != node.lineno or not m:
            raise BuildError(f"{w}: line {node.lineno} is not one line of names = number literals")
        names = [n.strip() for n in m.group(1).split(",")]
        nums = re.findall(NUM, m.group(2))
        if len(names) != len(nums) or name not in names:
            raise BuildError(f"{w}: line {node.lineno} needs one number literal per name")
        text = nums[names.index(name)]
        dec = len(text.split(".")[1]) if "." in text else 0
        lo, hi = bounds
        if not lo <= float(text) <= hi:
            raise BuildError(f"{w}: the plate's value {text} is outside [{lo}, {hi}]")
        if any(abs(round(b, dec) - b) > 1e-9 for b in bounds):
            raise BuildError(f"{w}: a bound has more decimals than the literal {text}")
        out[name] = [int(lo), int(hi)] if "." not in text else [float(lo), float(hi)]
    return out


def policy(ctx, slug, needs):
    conf = (ctx.catalog.get("plates") or {}).get(slug) or {}
    unknown = set(conf) - PLATE_KEYS
    if unknown:
        raise BuildError(f"catalog plates.{slug}: unknown keys {sorted(unknown)}")
    base = DEFAULT_POLICY_SCIPY if needs else DEFAULT_POLICY
    out = {"live": conf.get("live", base["live"]),
           "watchdog_ms": int(conf.get("watchdog_ms", base["watchdog_ms"])),
           "measured": "live" in conf}
    if out["live"] not in LIVE_VALUES:
        raise BuildError(f"catalog plates.{slug}.live must be one of {LIVE_VALUES}")
    return out, conf


def ship_fonts(ctx):
    """The skill's fonts and their licences, shipped once under fonts/skill/."""
    files = []
    for p in sorted(FONTS.iterdir()):
        if p.suffix in (".ttf", ".md") and p.is_file():
            url = ctx.ship(f"fonts/skill/{p.name}", p.read_bytes())
            files.append({"url": url, "repo_path": p.relative_to(REPO).as_posix(),
                          "bytes": p.stat().st_size})
    if not any(f["repo_path"].endswith(".ttf") for f in files):
        raise BuildError("skills/matplotlib/fonts/ holds no .ttf")
    return {"dir": FONTS.relative_to(REPO).as_posix(), "files": files}


def build(ctx):
    known = {p.stem for p in plates()}
    for slug in ctx.catalog.get("plates") or {}:
        if slug not in known:
            raise BuildError(f"catalog plates.{slug}: no plate skills/matplotlib/atlas/{slug}.py")
    fonts = ship_fonts(ctx)
    entries = []
    for path in plates():
        slug = path.stem
        if not re.fullmatch(r"[a-z0-9-]+", slug):
            raise BuildError(f"atlas/{path.name}: plate slugs are lower-case letters, digits, dashes")
        raw = path.read_bytes()
        code = raw.decode("utf-8")
        rel = path.relative_to(REPO).as_posix()
        info = describe(code)
        if not info["title"]:
            raise BuildError(f"{rel}: the docstring has no 'Form: claim.' first line")
        needs = needs_of(code)
        pol, conf = policy(ctx, slug, needs)
        data = data_paths(code, rel)

        # Run as written, natively, in a mirror holding only what the reading found.
        r = render_native(slug, code, rel, data, formats=("png", "svg"), png=True)
        missed = sorted(set(r["opened"]) - set(data))
        unused = sorted(set(data) - set(r["opened"]))
        if missed or unused:
            raise BuildError(f"{rel}: data files read from the source {data} differ from "
                             f"the files it opened ({r['opened']})")
        if r["counts"]["ERROR"]:
            raise BuildError(f"{rel}: checker ERRORs: " + "; ".join(
                i["message"] for i in r["issues"] if i["severity"] == "ERROR"))
        atomic_write(ctx.native_dir / f"{slug}-skill.png", r["png"])

        # The script, byte for byte.
        script = ctx.ship(f"py/atlas/{slug}.py", raw)
        if (ctx.ship_dir / script).read_bytes() != raw:
            raise BuildError(f"py/atlas/{slug}.py is not the plate file byte for byte")

        files = []
        for p in data:
            url = ctx.ship(p, (REPO / p).read_bytes(), dedupe=True)
            files.append({"repo_path": p, "url": url, "bytes": (REPO / p).stat().st_size})
        main = files[0] if files else None
        suffix = PurePosixPath(main["repo_path"]).suffix if main else ""
        if not main:
            tab = "none"
        elif suffix == ".npz":
            tab = "listing"
        elif suffix in TEXT_EXT and main["bytes"] <= DATA_TAB_MAX:
            tab = "edit"
        else:
            tab = "none"

        # The static picture, thumbnail and ground: from this run's native PNG.
        pic, (w, h) = picture(r["png"])
        pre = ctx.ship(f"img/prerender/{slug}.webp", pic)
        tdata, tsize = thumb(r["png"])
        turl = ctx.ship(f"img/thumbs/{slug}.webp", tdata)

        rec = {
            "id": slug, "kind": "plate", "pattern": "atlas", "group": slug,
            "label": info["title"], "strip": conf.get("strip") or strip_label(info["title"]),
            "form": info["title"], "claim": info["claim"],
            "use_when": info["Use when"], "avoid_when": info["Avoid when"],
            "technique": info["Technique"], "adapt": info["Adapt"],
            "adapt_line": adapt_line(code),
            "hero": False, "featured": False, "playground": True, "gallery": False,
            "new": False,
            "run_path": rel,
            "data_files": files,
            "data": main["url"] if main else None,
            "data_as": main["repo_path"] if main else None,
            "data_kind": suffix.lstrip(".") or None,
            "data_tab": tab,
            "needs": needs,
            "live": pol["live"], "watchdog_ms": pol["watchdog_ms"], "draw_ms": conf.get("draw_ms"),
            "policy_measured": pol["measured"],
            "png": {"size_px": r["size_px"], "bytes": len(r["png"])},
            "svg": pol["live"] != "run" and r["svg_bytes"] <= PLATE_SVG_MAX,
            "svg_bytes": r["svg_bytes"],
            "fonts": r["fonts"],
            "thumb": turl, "thumb_size": list(tsize), "ground": ground_of(r["png"]),
            "variants": {"skill": {
                "script": script, "prerender": pre, "size_px": [w, h],
                "counts": r["counts"], "issues": r["issues"], "alt": r["alt"],
            }},
            "presets": plate_presets(slug, code, rel, data, conf),
            "clamp": clamp_of(slug, code, conf),
        }
        if tab == "listing":
            rec["npz_listing"] = npz_listing(REPO / main["repo_path"])
        entries.append(rec)
    return {"manifest": {"fonts": fonts, "entries": entries}}
