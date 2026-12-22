# Skill v3 benchmark, December 2026

Two rounds. The launch round (first below) tested the finished skill on requests it was not written against. The build round compared v3 with the old skill while v3 was being made.

# Launch round

## Result

Pairs won by majority of four blind judgements (two judges, sides swapped). "Final" is the skill as released; "earlier" is a build from the day before, with a shorter poster section and no "take things away" step.

| Author | Build | Against | Requests | Won | Lost | Tied | Mean score |
|---|---|---|---|---|---|---|---|
| Opus 5.6 | final | no skill | set one, 16 | **13** | 2 | 1 | 7.9 / 7.1 |
| Opus 5.6 | final | no skill | set two, 12 | **10** | 1 | 1 | 8.0 / 7.1 |
| Sonnet 5.6 | final | no skill | set one, 16 | **14** | 0 | 2 | 7.9 / 6.2 |
| Sonnet 5.6 | final | no skill | set two, 12 | **8** | 4 | 0 | 7.7 / 7.0 |
| Opus 5.6 | final | one paragraph of advice | set one, 16 | **9** | 6 | 1 | 7.4 / 7.6 |
| Opus 5.6 | earlier | one paragraph of advice | set one, 16 | **9** | 3 | 4 | 7.9 / 7.5 |
| Opus 5.6 | earlier | no skill | set one, 16 | **13** | 3 | 0 | 8.3 / 7.0 |
| Opus 5.6 | earlier | no skill, judged by GLM-5.4 | set one, 16 | **13** | 1 | 2 | 8.4 / 7.0 |
| Opus 5.6 | earlier | old skill (v2) | set one, 16 | **14** | 0 | 2 | 8.5 / 6.4 |
| Opus 5.6 | earlier | v3 without the atlas | set one, 16 | **10** | 6 | 0 | 7.9 / 7.6 |
| DeepSeek V4.1 Flash | earlier | no skill | build round, 12 | **8** | 4 | 0 | 6.0 / 5.8 |
| Haiku 5.5 | final | no skill | both sets, 20 with a chart on both sides | **17** | 3 | 0 | 7.4 / 5.9 |
| GPT-6 Luna, in Codex | final | no skill | both sets, 19 with a chart on both sides | **15** | 3 | 1 | 6.5 / 5.1 |
| DeepSeek V4.1 Flash | final | no skill | set one, 13 with a chart on both sides | **10** | 2 | 1 | 7.2 / 5.8 |

Sonnet 5.6 with the skill against Opus 5.6 without it: 11 won, 4 lost, 1 tied on set one, and 2 won, 9 lost, 1 tied on set two, where half the requests are posters.

One pair in set one has no chart to judge: asked for the rudest thing you can do on a plane, both models answered in words when they had the skill, and Opus drew a chart when it did not. It counts as a loss.

## The same request eight times

Opus 5.6 only. Each try was judged against the try with the same number.

| Request | Build | Won | Lost | Tied | What the eight look like |
|---|---|---|---|---|---|
| Climate poster | final | 1 | **6** | 1 | Without: the same dark bar chart. With: line, bar and circular forms |
| Air passengers | final | **8** | 0 | 0 | Without: spirals and ridges. With: seven near-identical ridges |

The climate poster is the skill's weakest known request. Three versions of the poster advice were tried on it, and none beat plain Opus 5.6.

## Cost

| | No skill | Final v3 | One paragraph |
|---|---|---|---|
| Opus 5.6, set one | $0.34, 51 s | $0.55, 70 s | $0.59, 93 s |
| Opus 5.6, set two | $0.56, 102 s | $0.81, 145 s | |
| Sonnet 5.6, set one | $0.21, 34 s | $0.33, 56 s | |
| Sonnet 5.6, set two | $0.19, 65 s | $0.34, 87 s | |

In the earlier round DeepSeek V4.1 Flash cost about 5 cents a chart. With the skill it hit the 40-turn limit in 11 of 12 runs, so many of its charts are unfinished.

## Smaller models

Run on 2026-12-22 with the final skill, one try per request, up to 100 turns. Haiku 5.5 and DeepSeek V4.1 Flash (through OpenRouter) ran in Claude Code. GPT-6 Luna ran in Codex 0.163.0 with the skill in `.agents/skills`. GPT-6.3 Astra was not available on the login used.

- **Only pairs with a chart on both sides were judged.** Haiku and Luna got all 28 requests. Haiku drew a chart for 21 without the skill and 20 with it, and Luna for 19 and 24. For the rest they mostly answered in words. One Luna chart without the skill was saved in the data folder, where the harness does not look, so that pair is left out too.
- **DeepSeek got set one only.** The OpenRouter credit ran out partway, so set two never started. Two of its skill runs stopped before drawing anything and are left out. Its tornado poster is left out as well (the skill won it), because the run without the skill was cut off while still drafting. Five more skill runs were cut off after they had drawn a chart, and those count as they were, including the budget slide, which lost.
- **It takes longer.** Mean time per request without and with the skill: Haiku 38 s and 77 s, Luna 45 s and 85 s, DeepSeek 62 s and 220 s (the 8 requests that finished on both sides).

## Are the numbers right?

`scripts/audit_numbers.py` recomputes every number printed on a chart from the data file. The skill makes no difference: serious errors are rare either way (none in 260 numbers with the earlier build and none in 379 without the skill on set one).

## One paragraph

The control was this text, added to the request:

> Make it excellent, not just correct. Find the main finding first and state it as the title. Pick the chart form that shows that finding best, even if it is not the usual one. Label the data directly instead of using a legend, use few colours with one that stands out, and add the one or two notes a reader would want. Check every number you print against the file. Then look at the rendered image, fix what is weakest, and repeat until nothing is.

## Read it with care

- The requests were written by an agent that had not read the skill, on data the skill was not tuned on. The skill text was still edited after earlier builds had been run on both sets, so they are less fresh for the final build than for the first.
- One run per request, except for the eight-times test.
- The judges are models, and one of them is also an author model.
- The Claude clean rooms sit outside the repo with no user settings or other skills. The atlas's own source notes (`data/raw/atlas/`) were in the clean room for the build round and for set one of the earlier build; they are left out now.
- Five data files in set two and two in set one are not in the repository for licence reasons. Each folder's `SOURCES.md` says where they come from.

In the eight-times judgements, `var-v32` is the final build and `var-final` is the build just before it.

Requests: `scripts/benchmark_prompts_fresh.yaml` (set one) and `scripts/benchmark_prompts_fresh2.yaml` (set two). Judgements: `judgements/launch/`.

# Build round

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
