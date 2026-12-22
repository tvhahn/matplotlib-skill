# /// script
# requires-python = ">=3.11"
# dependencies = ["pillow", "pyyaml"]
# ///
"""Blind pairwise judging with judges that know nothing about the skill.

A judge started inside this repo (or as a subagent) sees CLAUDE.md and the
skill's description, which describe one side's look. This copies the pairs to a
neutral folder outside the repo and starts each judge there with no project
files, user settings, skills or MCP servers.

Each pair is judged twice by each model with A and B swapped, so a preference
for the first image cancels out.

A model id with a slash (z-ai/glm-5.4) is a judge from another provider, asked through
OpenRouter with OPENROUTER_API_KEY. It sees the same prompt and pictures.

Usage:
    uv run scripts/judge_pairs.py DIR_X DIR_Y [--models claude-fable-5-2,claude-opus-5-6]

DIR_X and DIR_Y are benchmark result folders (logs/bench/<label>). Judgements go
to logs/bench/judged/<X>-vs-<Y>.json.
"""

import argparse
import base64
import json
import os
import re
import subprocess
import tempfile
import urllib.request
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from benchmark import child_env
from PIL import Image

PROMPT = """You are a demanding graphics editor. Someone made this request:

<request>{prompt}</request>

A correct answer should agree with these facts:
{checks}

Two designers answered. Read both images: {files}. {missing}
Decide which one you would publish for the person who made the request. Weigh, in this
order: right data and honest design; whether the form suits the question; whether the
eye lands on the point; type, hierarchy and colour; legibility at real size; and, where
the request asks for it, whether it is memorable.

Reply with one JSON object and nothing else:
{{"winner": "A" or "B" or "tie", "margin": "slight" or "clear" or "large",
"score_a": 1-10, "score_b": 1-10, "why": "one sentence",
"worst_flaw_a": "short", "worst_flaw_b": "short"}}"""


def first_png(run):
    pngs = sorted(run.glob("*.png"), key=lambda p: -p.stat().st_size)
    return pngs[0] if pngs else None


def ask_claude(text, model, cwd, files):
    cmd = ["claude", "-p", text, "--model", model, "--max-turns", "8"]
    cmd += ["--setting-sources", "project", "--strict-mcp-config"]
    cmd += ["--allowedTools", "Read", "--output-format", "json"]
    proc = subprocess.run(
        cmd, cwd=cwd, env=child_env(), capture_output=True, text=True, timeout=600
    )
    return json.loads(proc.stdout.strip().splitlines()[-1])["result"]


def ask_openrouter(text, model, cwd, files):
    content = [{"type": "text", "text": text}]
    for f in files:
        data = base64.b64encode((Path(cwd) / f).read_bytes()).decode()
        url = f"data:image/png;base64,{data}"
        content.append({"type": "text", "text": f"{f}:"})
        content.append({"type": "image_url", "image_url": {"url": url}})
    body = {
        "model": model,
        "messages": [{"role": "user", "content": content}],
        "max_tokens": 8000,  # without a cap, the whole context is held as credit
    }
    req = urllib.request.Request(
        "https://openrouter.ai/api/v1/chat/completions",
        data=json.dumps(body).encode(),
        headers={
            "Authorization": f"Bearer {os.environ['OPENROUTER_API_KEY']}",
            "Content-Type": "application/json",
        },
    )
    with urllib.request.urlopen(req, timeout=600) as resp:
        return json.load(resp)["choices"][0]["message"]["content"]


def judge(job):
    x, y, model, swap = job
    meta = json.loads((x / "meta.json").read_text())
    sides = (y, x) if swap else (x, y)
    with tempfile.TemporaryDirectory(prefix="pair-") as tmp:
        files, missing = [], []
        for label, run in zip("AB", sides):
            png = first_png(run)
            if png is None:
                missing.append(
                    f"Designer {label} delivered no chart, so {label} loses."
                )
                continue
            img = Image.open(png).convert("RGB")
            img.thumbnail((1800, 1800), Image.LANCZOS)  # equal terms, no metadata
            img.save(Path(tmp) / f"{label}.png")
            files.append(f"{label}.png")
        text = PROMPT.format(
            prompt=meta["prompt"],
            checks="\n".join(f"- {c}" for c in meta["checks"]) or "- (none)",
            files=" and ".join(files),
            missing=" ".join(missing),
        )
        try:
            ask = ask_openrouter if "/" in model else ask_claude
            out = ask(text, model, tmp, files)
            v = json.loads(re.search(r"\{.*\}", out, re.S).group(0))
        except Exception as e:  # keep the batch going; the count shows the loss
            err = repr(e)[:200]
            return {"case": x.name, "judge": model, "swap": swap, "error": err}
    a, b = ("y", "x") if swap else ("x", "y")
    return {
        "case": x.name,
        "judge": model,
        "swap": swap,
        "winner": {"A": a, "B": b}.get(v["winner"], "tie"),
        "margin": v.get("margin"),
        f"score_{a}": v["score_a"],
        f"score_{b}": v["score_b"],
        "why": v.get("why"),
        f"flaw_{a}": v.get("worst_flaw_a"),
        f"flaw_{b}": v.get("worst_flaw_b"),
    }


def main():
    ap = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    ap.add_argument("x", type=Path)
    ap.add_argument("y", type=Path)
    ap.add_argument("--models", default="claude-fable-5-2,claude-opus-5-6")
    ap.add_argument("--author", default="claude-opus-5-6", help="model that drew them")
    ap.add_argument("--author-y", help="model that drew Y, when it is not the same one")
    ap.add_argument("--tag", default="", help="added to the result file's name")
    ap.add_argument("--parallel", type=int, default=6)
    ap.add_argument(
        "--both",
        action="store_true",
        help="judge only the pairs where both sides drew a chart",
    )
    args = ap.parse_args()

    author = args.author.replace("/", "--")
    author_y = (args.author_y or args.author).replace("/", "--")
    xs = {p.parent.name: p.parent for p in args.x.glob(f"{author}/*/meta.json")}
    ys = {p.parent.name: p.parent for p in args.y.glob(f"{author_y}/*/meta.json")}
    cases = sorted(xs.keys() & ys.keys())
    if args.both:
        cases = [c for c in cases if first_png(xs[c]) and first_png(ys[c])]
    jobs = [
        (xs[c], ys[c], m, swap)
        for c in cases
        for m in args.models.split(",")
        for swap in (False, True)
    ]
    with ThreadPoolExecutor(max_workers=args.parallel) as pool:
        rows = list(pool.map(judge, jobs))

    names = {"x": args.x.name, "y": args.y.name}
    ok = [r for r in rows if "error" not in r]
    votes, scores = defaultdict(Counter), defaultdict(list)
    for r in ok:
        votes[r["case"]][r["winner"]] += 1
        for s in "xy":
            scores[s].append(r[f"score_{s}"])
    wins = Counter()
    for c in cases:
        v = votes[c]
        w = "x" if v["x"] > v["y"] else "y" if v["y"] > v["x"] else "tie"
        wins[w] += 1
        print(
            f"{c:<24} {names.get(w, 'tie'):<18} {names['x']} {v['x']} : {v['y']} {names['y']}"
        )
    print(
        f"\ncases: {names['x']} {wins['x']}, {names['y']} {wins['y']}, tie {wins['tie']}"
    )
    for s in "xy":
        if scores[s]:
            print(f"mean score {names[s]}: {sum(scores[s]) / len(scores[s]):.2f}")
    print(f"judgements: {len(ok)} of {len(rows)}")
    out = args.x.parent / "judged"
    out.mkdir(exist_ok=True)
    (out / f"{names['x']}-vs-{names['y']}{args.tag}.json").write_text(
        json.dumps({"names": names, "rows": rows}, indent=2)
    )


if __name__ == "__main__":
    main()
