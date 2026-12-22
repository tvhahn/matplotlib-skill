# /// script
# requires-python = ">=3.11"
# dependencies = ["pillow", "pyyaml"]
# ///
"""Check what each benchmark chart says against its data file.

A pairwise judge sees only pictures, so it cannot tell a right number from a wrong
one. Here an auditor gets one picture, the request, the data file and the facts a
correct chart must agree with, and recomputes every number and claim on the picture.
It does not get the script, the label or the model that drew the chart.

Usage:
    uv run scripts/audit_numbers.py logs/bench/LABEL [LABEL ...] [--author MODEL]

Results go to logs/bench/audited/<label>.json.
"""

import argparse
import json
import re
import shutil
import subprocess
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from benchmark import REPO, child_env
from judge_pairs import first_png
from PIL import Image

PROMPT = """chart.png was made for this request:

<request>{prompt}</request>

The data is in {data}. Audit the chart as a careful fact checker. Style is not your
subject. Recompute from the file with `uv run --no-project --with pandas python`.

1. For each numbered fact, decide: "ok" (the chart agrees with it, or handles the trap),
   "wrong" (the chart contradicts it or falls into the trap), or "silent" (the chart
   neither shows nor contradicts it, and a reader is not misled).
{checks}
2. Recompute every number printed on the chart that is a statement about the data (not
   axis ticks) and every claim in words. Allow normal rounding. List only real errors:
   a number that is wrong, or a sentence the file does not support.

Reply with one JSON object and nothing else:
{{"facts": ["ok" or "wrong" or "silent", one per fact in order],
"numbers_checked": integer,
"errors": [{{"text": "what the chart says", "truth": "what the file says",
"serious": true if a reader would be misled, false if it is a rounding slip}}]}}"""


def audit(run, model):
    meta = json.loads((run / "meta.json").read_text())
    png = first_png(run)
    if png is None:
        return {"case": run.name, "error": "no chart"}
    data = re.findall(r"data/raw/[\w./-]+\w", meta["prompt"])
    with tempfile.TemporaryDirectory(prefix="audit-") as tmp:
        img = Image.open(png).convert("RGB")
        img.thumbnail((2400, 2400), Image.LANCZOS)
        img.save(Path(tmp) / "chart.png")
        names = []
        for d in data:
            if (REPO / d).is_file():
                shutil.copy(REPO / d, tmp)
                names.append(Path(d).name)
        text = PROMPT.format(
            prompt=meta["prompt"],
            data=", ".join(names),
            checks="\n".join(f"   {i + 1}. {c}" for i, c in enumerate(meta["checks"])),
        )
        cmd = ["claude", "-p", text, "--model", model, "--max-turns", "40"]
        cmd += ["--setting-sources", "project", "--strict-mcp-config"]
        cmd += ["--allowedTools", "Read,Write,Bash(uv run:*)"]
        cmd += ["--permission-mode", "auto", "--output-format", "json"]
        try:
            proc = subprocess.run(
                cmd,
                cwd=tmp,
                env=child_env(),
                capture_output=True,
                text=True,
                timeout=900,
            )
            out = json.loads(proc.stdout.strip().splitlines()[-1])["result"]
            v = json.loads(re.search(r"\{.*\}", out, re.S).group(0))
        except Exception as e:  # keep the batch going; the count shows the loss
            return {"case": run.name, "error": repr(e)[:200]}
    return {"case": run.name, **v}


def main():
    ap = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    ap.add_argument("labels", type=Path, nargs="+")
    ap.add_argument("--author", default="claude-opus-5-6", help="model that drew them")
    ap.add_argument("--model", default="claude-opus-5-6", help="the auditor")
    ap.add_argument("--parallel", type=int, default=8)
    args = ap.parse_args()
    jobs = [
        (d, m.parent)
        for d in args.labels
        for m in sorted(d.glob(f"{args.author.replace('/', '--')}/*/meta.json"))
    ]
    with ThreadPoolExecutor(max_workers=args.parallel) as pool:
        rows = list(pool.map(lambda j: audit(j[1], args.model), jobs))
    out = args.labels[0].parent / "audited"
    out.mkdir(exist_ok=True)
    for d in args.labels:
        mine = [r for (lab, _), r in zip(jobs, rows) if lab == d]
        ok = [r for r in mine if "error" not in r]
        facts = [f for r in ok for f in r["facts"]]
        serious = [e for r in ok for e in r["errors"] if e.get("serious")]
        slips = sum(len(r["errors"]) for r in ok) - len(serious)
        print(
            f"{d.name:<22} charts {len(ok)}/{len(mine)}  facts ok {facts.count('ok')}"
            f" wrong {facts.count('wrong')} silent {facts.count('silent')}"
            f"  numbers {sum(r['numbers_checked'] for r in ok)}"
            f"  serious errors {len(serious)}  slips {slips}"
        )
        (out / f"{d.name}.json").write_text(json.dumps(mine, indent=2))


if __name__ == "__main__":
    main()
