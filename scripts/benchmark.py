# /// script
# requires-python = ">=3.11"
# dependencies = [
#     "pyyaml>=6.0",
# ]
# ///
"""Docker-free, multi-model benchmark for the matplotlib skill.

Runs each prompt in an isolated clean-room directory with headless
``claude -p``. The clean room contains only the skill under test, a symlink
to ``data/``, and a two-line CLAUDE.md. A fresh CLAUDE_CONFIG_DIR and
``CLAUDE_CODE_DISABLE_BUNDLED_SKILLS=1`` keep user-level and bundled skills
(e.g. a generic ``dataviz`` skill) from competing with the skill under test.

For every run it records cost, turns, wall time, which skill files were read,
the generated scripts and figures, and the output of ``check_figure.py``.

Usage:
    uv run scripts/benchmark.py --label baseline --skill-dir skills/matplotlib
    uv run scripts/benchmark.py --label v2 --models claude-sonnet-5-5 --only p1-titanic
    uv run scripts/benchmark.py --label noskill --no-skill
    uv run scripts/benchmark.py --summarize logs/bench/baseline
    uv run scripts/benchmark.py --recheck logs/bench/baseline  # re-score

A model id with a slash (deepseek/deepseek-v4.1-flash) runs through OpenRouter with
OPENROUTER_API_KEY, in the same CLI, inside a Docker container.

Results go to logs/bench/<label>/<model>/<prompt-id>/.
"""

import argparse
import json
import os
import shutil
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

import yaml

REPO = Path(__file__).resolve().parent.parent
DEFAULT_MODELS = ["claude-opus-5-6", "claude-sonnet-5-6", "claude-haiku-5-5"]
CHECKER = REPO / "skills" / "matplotlib" / "scripts" / "check_figure.py"
WORK_ROOT = Path("/tmp/matplotlib-skill-bench")
BENCH_IMAGE = "matplotlib-skill-bench"

# Host-integration variables that would leak the parent session's skills,
# artifacts, or messaging channel into the child run.
_LEAKY_PREFIXES = (
    "CLAUDE_CODE_SYNC_SKILLS",
    "CLAUDE_CODE_ARTIFACT",
    "CLAUDE_CODE_REMOTE",
    "CLAUDE_CODE_SESSION_ID",
    "CLAUDE_CODE_CHILD_SESSION",
    "CLAUDE_CODE_ADDITIONAL_DIRECTORIES",
    "CLAUDE_CODE_MESSAGING",
    "CLAUDE_ADDITIONAL_DIRECTORIES",
    "CLAUDECODE",
)


def child_env(config_dir=None):
    """Environment for a clean child run.

    With no ``config_dir`` the CLI keeps its own sign-in; ``--setting-sources
    project`` still leaves out the user's skills, settings and CLAUDE.md.
    """
    env = {k: v for k, v in os.environ.items() if not k.startswith(_LEAKY_PREFIXES)}
    if config_dir is not None:
        env["CLAUDE_CONFIG_DIR"] = str(config_dir)
    env["CLAUDE_CODE_DISABLE_BUNDLED_SKILLS"] = "1"
    env["CLAUDE_CODE_DISABLE_POLICY_SKILLS"] = "1"
    env.pop("OPENROUTER_API_KEY", None)
    return env


def in_container(cmd, room, name):
    """Wrap a run for another provider's model: Docker, and only the room is mounted.

    Auto mode checks each command with an Anthropic model, which such a run lacks, so
    it runs with permissions off and must not see the host. The container gets the
    OpenRouter key and no Anthropic credential.
    """
    key = os.environ.get("OPENROUTER_API_KEY") or sys.exit("set OPENROUTER_API_KEY")
    env = {
        "ANTHROPIC_BASE_URL": "https://openrouter.ai/api",
        "ANTHROPIC_API_KEY": "",
        "CLAUDE_CODE_DISABLE_BUNDLED_SKILLS": "1",
        "CLAUDE_CODE_DISABLE_POLICY_SKILLS": "1",
        "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC": "1",
        "DISABLE_AUTOUPDATER": "1",
    }
    claude = Path(shutil.which("claude")).resolve()
    args = ["docker", "run", "--rm", "--name", name, "--memory", "6g", "--cpus", "4"]
    args += ["--cap-drop", "ALL", "--security-opt", "no-new-privileges"]
    args += ["-v", f"{room}:/workspace", "-v", f"{claude}:/usr/local/bin/claude:ro"]
    for k, v in env.items():
        args += ["-e", f"{k}={v}"]
    args += ["-e", "ANTHROPIC_AUTH_TOKEN", BENCH_IMAGE, *cmd]
    return args, {**child_env(), "ANTHROPIC_AUTH_TOKEN": key}


def build_clean_room(room, skill_dir):
    # The room must live OUTSIDE this repo: Claude Code discovers skills in
    # ancestor directories, so a room under the repo would see the repo's own
    # .claude/skills/matplotlib. Data is copied, not symlinked, for the same
    # reason (a symlink lets `ls data/..` walk back into the repo).
    if room.exists():
        shutil.rmtree(room)
    (room / ".claude" / "skills").mkdir(parents=True)
    if skill_dir is not None:
        shutil.copytree(
            skill_dir, room / ".claude" / "skills" / "matplotlib", symlinks=False
        )
    # Source notes give away the traps in a file, and atlas data belongs to the skill.
    shutil.copytree(
        REPO / "data" / "raw",
        room / "data" / "raw",
        ignore=shutil.ignore_patterns("atlas", "SOURCES.md", "*.source.md"),
    )
    shutil.copytree(REPO / "scripts" / "fixtures", room / "scripts" / "fixtures")
    (room / "CLAUDE.md").write_text(
        "# matplotlib-skill\n\n"
        "Datasets are in `data/raw/`. Save charts to `./figures/`.\n"
    )
    cfg = room.parent / "claude-config"
    cfg.mkdir(exist_ok=True)
    (cfg / ".claude.json").write_text('{"hasCompletedOnboarding": true}')
    return cfg


def parse_transcript(lines):
    """Pull the result record and skill-file reads out of stream-json output."""
    result, reads, skills_invoked, tools = {}, [], [], {}
    for line in lines:
        try:
            ev = json.loads(line)
        except json.JSONDecodeError:
            continue
        if ev.get("type") == "result":
            result = ev
        if ev.get("type") != "assistant":
            continue
        for block in ev.get("message", {}).get("content", []) or []:
            if block.get("type") != "tool_use":
                continue
            name = block.get("name", "")
            tools[name] = tools.get(name, 0) + 1
            inp = block.get("input", {}) or {}
            if name == "Skill":
                skills_invoked.append(inp.get("skill") or inp.get("command"))
            if name == "Read" and "skills/matplotlib" in str(inp.get("file_path", "")):
                reads.append(str(inp["file_path"]).split("skills/matplotlib/")[-1])
            if name == "Bash" and "skills/matplotlib" in str(inp.get("command", "")):
                reads.append("bash: " + str(inp["command"])[:120])
    return result, reads, skills_invoked, tools


def run_checker(room):
    """Run check_figure.py on each generated chart script, in the clean room."""
    if not CHECKER.exists():
        return None
    room = Path(room).resolve()
    reports = {}
    linked = False
    if not (room / "data").exists():  # archived workspaces drop data/
        (room / "data").symlink_to(REPO / "data")
        linked = True
    scripts = [
        p
        for p in room.rglob("*.py")
        if not {"data", ".claude", ".venv", "fixtures"} & set(p.relative_to(room).parts)
    ]
    for script in sorted(scripts):
        proc = subprocess.run(
            [
                "uv",
                "run",
                "--quiet",
                "--with",
                "matplotlib",
                "--with",
                "seaborn",
                "--with",
                "pandas",
                "--with",
                "numpy",
                "python",
                str(CHECKER),
                "--json",
                str(script),
            ],
            cwd=room,
            capture_output=True,
            text=True,
            timeout=300,
        )
        try:
            reports[script.name] = json.loads(proc.stdout)
        except json.JSONDecodeError:
            reports[script.name] = {"error": (proc.stdout + proc.stderr)[-2000:]}
    if linked:
        (room / "data").unlink()
    return reports


def run_one(
    case, model, skill_dir, out_root, max_turns, timeout, fresh_config, append=""
):
    slug = model.replace("/", "--")
    openrouter = "/" in model
    run_dir = out_root / slug / case["id"]
    if run_dir.exists():
        shutil.rmtree(run_dir)
    run_dir.mkdir(parents=True)
    room = WORK_ROOT / out_root.name / slug / case["id"] / "workspace"
    cfg = build_clean_room(room, skill_dir)
    cmd = [
        "claude",
        "-p",
        case["prompt"] + append,
        "--model",
        model,
        "--max-turns",
        str(max_turns),
        "--output-format",
        "stream-json",
        "--verbose",
        "--setting-sources",
        "project",
        "--strict-mcp-config",
        "--permission-mode",
        "bypassPermissions" if openrouter else "auto",
    ]
    env = child_env(cfg if fresh_config else None)
    name = f"bench-{out_root.name}-{slug}-{case['id']}".replace(".", "-")
    if openrouter:
        cmd, env = in_container(cmd, room, name)
    t0 = time.time()
    try:
        proc = subprocess.run(
            cmd,
            cwd=room,
            env=env,
            capture_output=True,
            text=True,
            timeout=timeout,
        )
        stdout, stderr, timed_out = proc.stdout, proc.stderr, False
    except subprocess.TimeoutExpired as e:
        stdout = (
            (e.stdout or b"").decode()
            if isinstance(e.stdout, bytes)
            else (e.stdout or "")
        )
        stderr, timed_out = "TIMEOUT", True
        if openrouter:
            subprocess.run(["docker", "kill", name], capture_output=True)
    wall = time.time() - t0
    (run_dir / "transcript.jsonl").write_text(stdout)
    if stderr.strip():
        (run_dir / "stderr.txt").write_text(stderr)

    result, reads, skills_invoked, tools = parse_transcript(stdout.splitlines())
    figs = (
        sorted(p.name for p in (room / "figures").glob("*"))
        if (room / "figures").exists()
        else []
    )
    for p in (room / "figures").glob("*.png") if figs else []:
        shutil.copy(p, run_dir / p.name)

    meta = {
        "id": case["id"],
        "kind": case["kind"],
        "pattern": case.get("pattern"),
        "prompt": case["prompt"],
        "checks": case.get("checks", []),
        "model": model,
        "append": append,
        "skill": str(skill_dir) if skill_dir else None,
        "cost_usd": result.get("total_cost_usd"),
        "turns": result.get("num_turns"),
        "duration_s": round(wall, 1),
        "is_error": result.get("is_error", True),
        "timed_out": timed_out,
        "figures": figs,
        "skill_invoked": skills_invoked,
        "skill_files_read": reads,
        "tool_counts": tools,
        "final_message": (result.get("result") or "")[-1500:],
    }
    # The checker executes the script, so an outside model's script is not checked.
    meta["checker"] = None if openrouter else run_checker(room)
    shutil.rmtree(cfg, ignore_errors=True)
    for junk in (room / ".venv", room / "__pycache__", room / "data"):
        shutil.rmtree(junk, ignore_errors=True)
    shutil.move(str(room), run_dir / "workspace")
    (run_dir / "meta.json").write_text(json.dumps(meta, indent=2))
    return meta


def summarize(out_root):
    rows = [json.loads(p.read_text()) for p in sorted(out_root.glob("*/*/meta.json"))]
    if not rows:
        print("no results")
        return
    print(
        f"{'model':<20} {'case':<22} {'png':>3} {'turns':>5} {'cost':>7} {'secs':>6}"
        "  skill-files-read / checker"
    )
    for r in rows:
        chk = r.get("checker") or {}
        issues = sum(
            len(v.get("issues", [])) for v in chk.values() if isinstance(v, dict)
        )
        pngs = sum(f.endswith(".png") for f in r["figures"])
        read = ",".join(x for x in r["skill_files_read"] if not x.startswith("bash"))[
            :60
        ]
        print(
            f"{r['model']:<20} {r['id']:<22} {pngs:>3} {r['turns'] or 0:>5} "
            f"{(r['cost_usd'] or 0):>7.3f} {r['duration_s']:>6.0f}"
            f"  [{read}] issues={issues}"
        )
    by_model = {}
    for r in rows:
        m = by_model.setdefault(
            r["model"], {"n": 0, "cost": 0.0, "secs": 0.0, "nopng": 0}
        )
        m["n"] += 1
        m["cost"] += r["cost_usd"] or 0
        m["secs"] += r["duration_s"]
        m["nopng"] += not any(f.endswith(".png") for f in r["figures"])
    print()
    for model, m in by_model.items():
        print(
            f"{model:<20} runs={m['n']} total_cost=${m['cost']:.2f} "
            f"mean_secs={m['secs'] / m['n']:.0f} no_png={m['nopng']}"
        )
    (out_root / "summary.json").write_text(json.dumps(rows, indent=2))


def make_pairs(dir_a, dir_b, seed=0):
    """Copy matching runs' PNGs into pairs/<model>__<case>/{A,B}.png in random order.

    The key mapping A/B back to the source dirs goes to pairs-key.json, which the
    judges must not read.
    """
    import random

    rng = random.Random(seed)
    out = dir_b.parent / f"pairs-{dir_a.name}-vs-{dir_b.name}"
    shutil.rmtree(out, ignore_errors=True)
    key = {}
    for meta in sorted(dir_a.glob("*/*/meta.json")):
        model, case = meta.parent.parent.name, meta.parent.name
        other = dir_b / model / case
        if not other.exists():
            continue
        sides = [dir_a / model / case, other]
        rng.shuffle(sides)
        pair = out / f"{model}__{case}"
        pair.mkdir(parents=True)
        for label, src in zip("AB", sides):
            pngs = sorted(src.glob("*.png"))
            for k, png in enumerate(pngs):
                shutil.copy(png, pair / f"{label}{'' if k == 0 else k + 1}.png")
            key[pair.name + "/" + label] = src.parent.parent.name
        m = json.loads(meta.read_text())
        (pair / "task.json").write_text(
            json.dumps({"prompt": m["prompt"], "checks": m["checks"]}, indent=2)
        )
    (dir_b.parent / f"pairs-key-{dir_a.name}-vs-{dir_b.name}.json").write_text(
        json.dumps(key, indent=2)
    )
    print(f"{len(key) // 2} pairs → {out}")


def main():
    ap = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    ap.add_argument("--label", help="results subdirectory under logs/bench/")
    ap.add_argument("--skill-dir", default=str(REPO / "skills" / "matplotlib"))
    ap.add_argument(
        "--no-skill", action="store_true", help="baseline run without the skill"
    )
    ap.add_argument("--models", default=",".join(DEFAULT_MODELS))
    ap.add_argument(
        "--prompts", default=str(REPO / "scripts" / "benchmark_prompts.yaml")
    )
    ap.add_argument("--only", help="comma-separated prompt ids")
    ap.add_argument(
        "--repeat", type=int, default=1, help="runs per prompt, stored as <id>.1, .2"
    )
    ap.add_argument(
        "--append", default="", help="text added to every prompt (hidden from judges)"
    )
    ap.add_argument("--parallel", type=int, default=6)
    ap.add_argument("--max-turns", type=int, default=40)
    ap.add_argument("--timeout", type=int, default=1200, help="seconds per run")
    ap.add_argument(
        "--fresh-config",
        action="store_true",
        help="use an empty CLAUDE_CONFIG_DIR (needs ANTHROPIC_API_KEY)",
    )
    ap.add_argument(
        "--summarize", help="print summary for an existing results dir and exit"
    )
    ap.add_argument(
        "--recheck", help="re-run check_figure.py on every run in a results dir"
    )
    ap.add_argument(
        "--pair",
        nargs=2,
        metavar=("DIR_A", "DIR_B"),
        help="build blinded A/B pairs of two results dirs for pairwise judging",
    )
    args = ap.parse_args()

    if args.pair:
        make_pairs(Path(args.pair[0]), Path(args.pair[1]))
        return

    if args.summarize:
        summarize(Path(args.summarize))
        return
    if args.recheck:
        metas = sorted(Path(args.recheck).resolve().glob("*/*/meta.json"))
        with ThreadPoolExecutor(max_workers=args.parallel) as pool:
            reports = pool.map(lambda p: run_checker(p.parent / "workspace"), metas)
            for path, rep in zip(metas, reports):
                meta = json.loads(path.read_text())
                meta["checker"] = rep
                path.write_text(json.dumps(meta, indent=2))
        summarize(Path(args.recheck))
        return
    if not args.label:
        sys.exit("--label is required")
    if shutil.which("claude") is None:
        sys.exit("claude CLI not found on PATH")

    cases = yaml.safe_load(Path(args.prompts).read_text())
    if args.only:
        wanted = set(args.only.split(","))
        cases = [c for c in cases if c["id"] in wanted]
    if args.repeat > 1:
        cases = [
            {**c, "id": f"{c['id']}.{k + 1}"} for c in cases for k in range(args.repeat)
        ]
    skill_dir = None if args.no_skill else Path(args.skill_dir).resolve()
    out_root = REPO / "logs" / "bench" / args.label
    out_root.mkdir(parents=True, exist_ok=True)
    models = args.models.split(",")
    if any("/" in m for m in models):
        dockerfile = REPO / "scripts" / "bench-container.Dockerfile"
        subprocess.run(
            ["docker", "build", "-q", "-t", BENCH_IMAGE, "-"],
            stdin=dockerfile.open(),
            check=True,
        )
    jobs = [(c, m) for m in models for c in cases]
    print(f"{len(jobs)} runs → {out_root}", flush=True)

    with ThreadPoolExecutor(max_workers=args.parallel) as pool:
        futs = {
            pool.submit(
                run_one,
                c,
                m,
                skill_dir,
                out_root,
                args.max_turns,
                args.timeout,
                args.fresh_config,
                args.append,
            ): (c, m)
            for c, m in jobs
        }
        for fut in as_completed(futs):
            c, m = futs[fut]
            try:
                meta = fut.result()
                print(
                    f"done {m} {c['id']}: {len(meta['figures'])} files, "
                    f"${meta['cost_usd'] or 0:.3f}, {meta['duration_s']:.0f}s",
                    flush=True,
                )
            except Exception as e:  # keep the batch going
                print(f"FAIL {m} {c['id']}: {e!r}", flush=True)
    summarize(out_root)


if __name__ == "__main__":
    main()
