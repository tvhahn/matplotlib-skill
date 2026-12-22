<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/banner-dark.jpg">
    <img src="docs/readme/banner-light.jpg" width="100%" alt="A matplotlib skill for coding agents">
  </picture>
</h1>

<img src="docs/readme/film.webp" width="100%" alt="Seven charts drawing themselves: a relief map of Mount Baker, pulsar pulses, girls' names, UK electricity, global temperature, earthquakes and the winter sky" />

<sub>Seven of the skill's 29 example figures, animated. Every frame is plain matplotlib.</sub>

You type one line to Claude Code, Codex or another agent that reads skills, and point at a file. You get a finished figure for a wall, a paper or a slide, drawn in plain matplotlib, with the script that made it.

<table>
<tr>
<td width="25%" valign="top"><img src="docs/readme/kittens.jpg" width="100%" alt="Kittens arriving at an animal shelter through the year, drawn so that the curve is a sitting cat" /><br/><sub>“something fun for our shelter's instagram about kitten season, when we fill up every year”</sub></td>
<td width="25%" valign="top"><img src="docs/readme/blossom.jpg" width="100%" alt="Twelve hundred years of cherry blossom dates in Kyoto, drawn as a tree" /><br/><sub>“I'd like a big print for our living room made from 1,200 years of cherry blossom dates in Kyoto”</sub></td>
<td width="25%" valign="top"><img src="docs/readme/amphitheatres.jpg" width="100%" alt="Every known Roman amphitheatre drawn to one scale and packed into the shape of an amphitheatre" /><br/><sub>“poster for the classics department corridor showing every roman amphitheatre we know of”</sub></td>
<td width="25%" valign="top"><img src="docs/readme/refugees.jpg" width="100%" alt="Map of where refugees come from and where they live, titled Most refugees live next door to home" /><br/><sub>“we need a cover image for our annual report: where the world's refugees come from and where they've ended up”</sub></td>
</tr>
</table>

<table>
<tr>
<td width="33%" valign="top"><img src="docs/readme/uk-election.jpg" width="100%" alt="UK 2024 election: share of votes flowing into share of seats" /><br/><sub>“make me a chart from [the 2024 UK election file]”</sub></td>
<td width="33%" valign="top"><img src="docs/readme/eggs.jpg" width="100%" alt="US egg prices since 1980, adjusted for inflation" /><br/><sub>“are eggs still expensive?”</sub></td>
<td width="33%" valign="top"><img src="docs/readme/famine.jpg" width="100%" alt="Population of 26 Irish counties before and after the famine" /><br/><sub>“I'm opening my talk on the irish famine with one picture: every county before (1841) and after (1851). make it hit hard.”</sub></td>
</tr>
</table>

Each picture is what Claude Opus 5.6 made with this skill from the request under it and one CSV file, in one go. (For the refugee map it also downloaded a public domain world map.) Nobody edited them. The requests and data came from an agent that had not read the skill, and these are seven favourites out of 12.

## Why use it, when the model is already good?

Fair question. Opus 5.6 makes good charts with no help. The old version of this skill told it which colours and spines to use, and that made things worse: on 12 open requests, plain Opus 5.6 won 11 and tied one.

So version 3 was rebuilt for frontier models. It gives them pictures in place of rules. The model looks at a sheet of 29 finished figures before it picks a form, puts a finding in the title, and then proofs its own work: phone size, greyscale, colour-blind, collisions, and a list of every number it printed.

### Does it help?

28 requests, written by an agent that had not read the skill, each drawn once with the skill and once without it. Two judges compared each pair blind.

| | With the skill | Without | Tied |
|---|---|---|---|
| **Opus 5.6** | **23** | 3 | 2 |
| **Sonnet 5.6** | **22** | 4 | 2 |

A few things to know before you install it:

- **One good paragraph gets you a lot of the way.** On 16 of those requests the skill beat [this paragraph](docs/benchmarks/2026-12-skill-v3/README.md#one-paragraph) 9 to 6, with one tie. If you don't want to install anything, paste that.
- **Posters are the closest call.** With Opus 5.6 the skill won 5 of the 9 poster-type requests, lost 2 and tied 2. On the other 19 it won 18.
- **The numbers on the charts are no more accurate.** Opus 5.6 and Sonnet 5.6 rarely get one wrong either way.
- **A chart costs about one and a half times as much,** and takes about 100 seconds instead of 75 on Opus 5.6.
- **It isn't only for Claude, but Claude is where I tested it properly.** In Codex, GPT-6 Luna found the skill, used the atlas and ran the proof step on three of four requests (it answered the fourth in words). I haven't measured whether it helps there.
- **Small models may struggle.** DeepSeek V4.1 Flash mostly ran out of steps before it finished.
- **The judges are models too** (Fable 5.2 and Opus 5.6). On an earlier build a third one, GLM-5.4, agreed with them.

### It also gets you out of a rut

This is one request for a climate poster, sent eight times without the skill and eight times with it.

<img src="docs/readme/eight-times.jpg" width="100%" alt="One climate poster request drawn sixteen times: dark bar charts without the skill, and line, bar and circular posters with it" />

The judges liked most of the plain ones better, one against one! They are good posters. You just get the same one every time. (The skill has habits too: asked for a chart of air passengers, it drew nearly the same ridge seven times out of eight.)

The method, every judgement and the caveats are in [`docs/benchmarks/2026-12-skill-v3/`](docs/benchmarks/2026-12-skill-v3/README.md).

## Install

The skill is one folder, `skills/matplotlib`, in the open [Agent Skills](https://agentskills.io) format. Clone the repo, then link that folder to where your agent looks for skills:

```bash
git clone https://github.com/tvhahn/matplotlib-skill.git
```

| Agent | Link it for all your projects |
|---|---|
| Codex | `mkdir -p ~/.agents/skills && ln -s "$PWD/matplotlib-skill/skills/matplotlib" ~/.agents/skills/matplotlib` |
| Claude Code | `mkdir -p ~/.claude/skills && ln -s "$PWD/matplotlib-skill/skills/matplotlib" ~/.claude/skills/matplotlib` |
| Others | Link or copy the same folder to the place your agent's docs give for skills (often `~/.agents/skills`) |

It needs Python, and [uv](https://docs.astral.sh/uv/) makes it easier: the scripts list their own packages, so `uv run` installs them.

Claude Code can also install it as a plugin:

```
/plugin marketplace add tvhahn/matplotlib-skill
/plugin install matplotlib@matplotlib-skill
```

To try it there for one session only, with nothing installed: `claude --plugin-dir /path/to/matplotlib-skill`, then `/matplotlib:matplotlib`.

## Use

```
> what's the story in births.csv?
> make a poster of the climate record
> bar chart of collision rates by state
> quick histogram of latency_ms
> Figure 1 for the paper, Nature column width
```

It saves a PDF, a PNG and the script to your project. Say "quick" to skip the polish.

## What is in it

| Part | What it does |
|---|---|
| [`atlas/`](skills/matplotlib/atlas/index.md) | 29 finished figures on real data, made by hand over many rounds: pictures to choose a form from, scripts to take a technique from |
| [`style-reference.md`](skills/matplotlib/style-reference.md) | Type, colour, layout, posters, and true sizes for journals |
| `scripts/proof.py` | Runs the chart script, lists collisions and low contrast, prints every number a reader will take as fact, and builds a proof sheet |
| `patterns/` | 13 templates for everyday charts, with the traps handled |

<img src="skills/matplotlib/atlas/index.jpg" width="100%" alt="All 29 atlas figures" />

The atlas owes its idea and several techniques to Nicolas P. Rougier's [Scientific Visualization: Python + Matplotlib](https://github.com/rougier/scientific-visualization-book); each script names what it borrowed.

<details>
<summary><b>The 13 everyday patterns</b>, shown in the classic look (say "in the classic look" to get it)</summary>

<table>
<tr>
<td align="center"><img src="docs/gallery/comparisons/p1-skill_1.png" width="100%" /><br/><b>P1</b> Horizontal Bar</td>
<td align="center"><img src="docs/gallery/01-final-improvement/P2-vertical-bar.png" width="100%" /><br/><b>P2</b> Vertical Bar</td>
<td align="center"><img src="docs/gallery/comparisons/p3-skill_1.png" width="100%" /><br/><b>P3</b> Time Series</td>
</tr>
<tr>
<td align="center"><img src="docs/gallery/01-final-improvement/skill-p4.png" width="100%" /><br/><b>P4</b> Violin + Strip</td>
<td align="center"><img src="docs/gallery/01-final-improvement/P5-lollipop.png" width="100%" /><br/><b>P5</b> Lollipop</td>
<td align="center"><img src="docs/gallery/01-final-improvement/P6-decision-boundary.png" width="100%" /><br/><b>P6</b> Decision Boundary</td>
</tr>
<tr>
<td align="center"><img src="docs/gallery/01-final-improvement/P7-heatmap.png" width="100%" /><br/><b>P7</b> Heatmap</td>
<td align="center"><img src="docs/gallery/01-final-improvement/P8-multi-panel.png" width="100%" /><br/><b>P8</b> Multi-Panel</td>
<td align="center"><img src="docs/gallery/01-final-improvement/P9-pr-roc.png" width="100%" /><br/><b>P9</b> PR/ROC</td>
</tr>
<tr>
<td align="center"><img src="docs/gallery/51-next-patterns/P10-0-slope-healthexp-1980-2020.png" width="100%" /><br/><b>P10</b> Slope / Dumbbell</td>
<td align="center"><img src="docs/gallery/51-next-patterns/P11-0-stacked-seattle-weather.png" width="100%" /><br/><b>P11</b> Stacked Bar</td>
<td align="center"><img src="docs/gallery/51-next-patterns/P12-0-band-fmri.png" width="100%" /><br/><b>P12</b> Band / Area</td>
</tr>
<tr>
<td align="center"><img src="docs/gallery/51-next-patterns/P12-1-area-iowa.png" width="100%" /><br/><b>P12</b> Stacked Area</td>
<td align="center"><img src="docs/gallery/51-next-patterns/P13-0-confusion-penguins.png" width="100%" /><br/><b>P13</b> Confusion Matrix</td>
<td align="center"><img src="docs/gallery/51-next-patterns/P13-1-calibration-cancer-10bins.png" width="100%" /><br/><b>P13</b> Calibration</td>
</tr>
</table>

| Pattern | When to use |
|---------|-------------|
| P1 Horizontal Bar | Ranked percentages, category comparisons |
| P2 Vertical Bar | Comparisons across categories, ranked values |
| P3 Time Series | Time series with rolling average |
| P4 Violin + Strip | Distribution comparisons |
| P5 Lollipop | Min/max/avg ranges, model comparison |
| P6 Decision Boundary | Classification boundaries, probability maps |
| P7 Heatmap | Correlation matrices, spectrograms |
| P8 Multi-Panel | Multi-panel grid layouts (2x2, 3x2, 3x3) |
| P9 PR/ROC | PR/ROC classification evaluation curves |
| P10 Slope / Dumbbell | Change between two points per item: before/after, first/last year |
| P11 Stacked Bar | Parts of a whole per category or period; 100% stacked shares |
| P12 Band / Area | Lines with a confidence band; stacked area over time |
| P13 Confusion / Calibration | Confusion matrices; calibration (reliability) curves |
| Other charts | Line, scatter, histogram, grouped bar, fit line, dot and interval (`patterns/other-charts.md`) |

</details>

## How it was built

The first version came out of 50 rounds of automated evaluation, an AI refining its own visual taste: [the story is on my blog](https://www.tvhahn.com/posts/building-a-claude-code-skill/). Version 3 started from the finding that this first version had begun to hold newer models back.

> *Above all else, show the data. Annotate the insight, not just the axis. When in doubt, remove.*

<details>
<summary>Full principles</summary>

1. Above all else, show the data
2. Every element earns its ink
3. Prefer position over color, color over size
4. Grey is a color. White space is a feature.
5. Despine, degrid, then add back only what the reader needs
6. Annotate the insight, not just the axis
7. Encode meaning twice -- never rely on color alone
8. Consistency across panels; variety across charts
9. The reader should never do arithmetic
10. When in doubt, remove

</details>

## Datasets

Ships with 39 datasets for testing and demos, plus the atlas data in `data/raw/atlas/` (each with a `.source.md` that gives its source and licence):
- **10 source project datasets** from Tim's research (bearing RUL predictions, arxiv paper labels, classifier comparisons, tool wear)
- **29 public reference datasets** (penguins, gapminder, tips, iris, titanic, and more)

See [`data/datasets.yaml`](data/datasets.yaml) for the full manifest with attribution, licenses, and pattern mappings.

## Run the tests and benchmarks

```bash
# Multi-model benchmark in isolated clean rooms (no Docker; needs the claude CLI)
uv run scripts/benchmark.py --label mytest --models claude-opus-5-6
uv run scripts/judge_pairs.py logs/bench/mytest logs/bench/other   # blind A/B between two runs
uv run scripts/audit_numbers.py logs/bench/mytest                  # recompute every printed number

# Every pattern template runs on real data and passes the checker; checker rule tests
uv run --no-project --with pytest --with matplotlib --with seaborn --with pandas --with numpy --with scipy --with pyyaml --with pillow \
    pytest tests/ -q

# Generate charts in a Docker clean room (Docker required)
scripts/chart-test-container.sh --quick            # 5 prompts, random from pools
scripts/chart-test-container.sh                    # all 13 prompts, random from pools
scripts/chart-test-container.sh --fixed            # all 13 prompts, original defaults

# Static analysis (fast, no Docker)
uv run scripts/evaluate_skill.py --check-renders
```

## Contributing

Contributions are welcome, from a better pattern to an entirely new chart type. Some ideas to get started:

- **Improve a pattern:** Refine annotations, spacing, or palette choices in any of the 13 existing patterns
- **Add a new chart type:** Line, scatter, histogram, grouped bar, fit line and dot-and-interval have short templates in `other-charts.md`; a waterfall chart is the next candidate for a full pattern
- **Add an atlas plate:** One figure on real data that teaches a form the atlas lacks
- **Add datasets:** New public datasets that pair well with existing or new patterns

See [CONTRIBUTING.md](CONTRIBUTING.md) for guidelines on modifying patterns, adding new ones, and running tests.

## License

[MIT](LICENSE) for the code. The stars in the banner are from the [HYG star database](https://codeberg.org/astronexus/hyg) by David Nash (CC BY-SA 4.0), and its Milky Way outline is from [d3-celestial](https://github.com/ofrohn/d3-celestial) by Olaf Frohn (BSD). The film at the top shows data under other licences: pulsar traces (CC BY-NC-SA 4.0, so not for commercial use), the same star database and UK electricity from Our World in Data (CC BY 4.0). The fonts in `skills/matplotlib/fonts/` are under the SIL Open Font License. Atlas data keeps its own licence, stated beside each file in `data/raw/atlas/`; the star positions in `winter-sky.csv` (HYG database) are CC BY-SA 4.0, the pulsar traces in `pulsar-ridges.csv` are CC BY-NC-SA 4.0 (not for commercial use), and the New York 311 counts and the ships' logbook positions in `ship-tracks.npz` carry no stated licence.
