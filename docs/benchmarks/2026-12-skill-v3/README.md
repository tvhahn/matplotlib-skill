# Skill v3 benchmark, December 2026

Question: does the skill still help the current top model, and does version 3 help more? Compared here: no skill, the skill as it stood on `skill/next-patterns` (13 patterns, called v2 below), and v3.

![Three requests drawn three ways](three-ways.jpg)

## Result

Cases won, by majority of four blind judgements per case:

| Requests | v2 against no skill | v3 against no skill | v3 against v2 |
|---|---|---|---|
| Open and showpiece (12) | 0 won, 11 lost, 1 tie | **9 won, 2 lost, 1 tie** | **12 won, 0 lost** |
| Everyday charts (8) | 6 won, 1 lost, 1 tie | **8 won, 0 lost** | **8 won, 0 lost** |

Mean score out of 10, from the same judgements (a score depends on what the chart was paired with):

| Requests | v2 / no skill | v3 / no skill | v3 / v2 |
|---|---|---|---|
| Open and showpiece | 6.1 / 8.2 | 7.9 / 7.3 | 8.3 / 5.9 |
| Everyday charts | 7.7 / 7.3 | 8.8 / 6.7 | 8.6 / 6.8 |

Cost and time per chart: open requests $0.44 (no skill), $0.54 (v2), $0.72 and 102 s (v3); everyday charts $0.20, $0.32, $0.35 and 37 s (v3).

The two open requests v3 lost were `a-bearings` (a clipped axis with unexplained markers) and `s-disasters` (a flatter headline than the rival's). `o-health` split the judges.

## Setup

- **Author:** one Opus 5.6 run per request, in a clean room outside the repo (`scripts/benchmark.py`).
- **Requests:** `scripts/benchmark_prompts_ambitious.yaml` (12) and eight from `scripts/benchmark_prompts.yaml`.
- **Judges:** Fable 5.2 and Opus 5.6 through `scripts/judge_pairs.py`, in a neutral folder with no project files or skills. Each judged every pair twice with the sides swapped. All 160 judgements of v3 came back.
- **Leakage:** ten atlas plates use the same data as a request. They were removed from the copy of v3 that was tested, which left 17.

## Read it with care

- One run per request. A draft of v3 that differed only in wording and plate revisions (`v3b` in `judgements/`) won 11 to 1 against no skill on the open requests, so 9 to 2 is one draw from a noisy process.
- The skill text was revised after looking at earlier results on these same requests, so they are not a fresh test set.
- The judges are models. One of them is also the author model.
- Only one author model was tested.

Raw judgements are in `judgements/`; in each file `x` is the first name and `y` the second.
