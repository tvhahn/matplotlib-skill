<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/banner-dark.jpg">
    <img src="docs/readme/banner-light.jpg" width="100%" alt="A matplotlib skill for coding agents">
  </picture>
</h1>

<img src="docs/readme/film.webp" width="100%" alt="Seven charts drawing themselves: a relief map of Mount Baker, pulsar pulses, girls' names, UK electricity, global temperature, earthquakes and the winter sky" />

<sub>Seven of the skill's 29 example figures, animated. Every frame is plain matplotlib.</sub>

Give your coding agent one line and a data file. It gives you a finished figure and the matplotlib script that drew it.

<table>
<tr>
<td width="25%" valign="top"><img src="docs/readme/kittens.jpg" width="100%" alt="Kittens arriving at an animal shelter through the year, drawn so that the curve is a sitting cat" /><br/><sub>“something fun for our shelter's instagram about kitten season…”</sub></td>
<td width="25%" valign="top"><img src="docs/readme/blossom.jpg" width="100%" alt="Twelve hundred years of cherry blossom dates in Kyoto, drawn as a tree" /><br/><sub>“I'd like a big print for our living room…”</sub></td>
<td width="25%" valign="top"><img src="docs/readme/amphitheatres.jpg" width="100%" alt="Every known Roman amphitheatre drawn to one scale and packed into the shape of an amphitheatre" /><br/><sub>“poster for the classics department corridor…”</sub></td>
<td width="25%" valign="top"><img src="docs/readme/refugees.jpg" width="100%" alt="Map of where refugees come from and where they live, titled Most refugees live next door to home" /><br/><sub>“we need a cover image for our annual report…”</sub></td>
</tr>
</table>

<table>
<tr>
<td width="33%" valign="top"><img src="docs/readme/uk-election.jpg" width="100%" alt="UK 2024 election: share of votes flowing into share of seats" /><br/><sub>“make me a chart from [the 2024 UK election file]”</sub></td>
<td width="33%" valign="top"><img src="docs/readme/eggs.jpg" width="100%" alt="US egg prices since 1980, adjusted for inflation" /><br/><sub>“are eggs still expensive?”</sub></td>
<td width="33%" valign="top"><img src="docs/readme/famine.jpg" width="100%" alt="Population of 26 Irish counties before and after the famine" /><br/><sub>“I'm opening my talk on the irish famine with one picture… make it hit hard.”</sub></td>
</tr>
</table>

Opus 5.6 drew each of these with the skill, from the request under it (some are shortened here) and one CSV file (plus a public domain world map it downloaded for the refugees). One try each, nobody edited them, and they're my favourites out of 12.

## Design philosophy

> *Above all else, show the data. Annotate the insight, not just the axis. Take the bold form, then make it easy to read.*

<details>
<summary><b>All nine principles</b></summary>

1. Above all else, show the data (Tufte)
2. The title is the claim, and the claim has to hold up
3. Annotate the insight, not just the axis (Cairo, Knaflic)
4. Grey is a colour, and one thing is loudest (Muth)
5. The reader should never do arithmetic (Cleveland)
6. Encode meaning twice, and never rely on colour alone (Wilke)
7. Take the bold form, then make it easy to read
8. Consistency across panels; variety across charts
9. When in doubt, remove (Tufte)

Most of these are from the first version. In [the skill](skills/matplotlib/SKILL.md) they're steps the model follows while it draws and checks a chart, so it doesn't get this list. "Prefer position over color, color over size" is gone, because some of the best example figures break it on purpose.

</details>

## Does it help?

I had an agent that hadn't read the skill write 28 requests. Each model drew them once with the skill and once without, and two judges compared the pairs blind.

| Model | Better with the skill | Better without | Tie |
|---|---|---|---|
| Opus 5.6 | **23** of 28 | 3 | 2 |
| Sonnet 5.6 | **22** of 28 | 4 | 2 |
| Haiku 5.5 | **17** of 20 | 3 | 0 |
| GPT-6 Luna, in Codex | **15** of 19 | 3 | 1 |
| DeepSeek V4.1 Flash | **10** of 13 | 2 | 1 |

The last three counts are smaller because I only compared pairs where both tries drew a chart, and my DeepSeek credit ran out after 16 requests.

Opus 5.6 is already good at charts, and my old fixed look and templates made it worse on open requests (plain Opus won 11 of 12). So version 3 shows the model 29 finished figures instead, then has it check its own work.

One good paragraph of advice gets Opus much of the way (the skill still won, 9 to 6 with a tie), and [you can copy that paragraph](docs/benchmarks/2026-12-skill-v3/README.md#one-paragraph). A chart costs about 1.5 times as much, and the numbers on it are no more accurate. The judges are models too. The rest is in the [benchmark notes](docs/benchmarks/2026-12-skill-v3/README.md).

## Other models: Haiku, GPT-6 Luna and DeepSeek

I wrote the skill for Opus 5.6, but it helped other models a lot too. They won about four pairs in five with it. The judges' average score out of 10 went from 5.9 to 7.4 for Haiku 5.5, from 5.1 to 6.5 for GPT-6 Luna and from 5.8 to 7.2 for DeepSeek V4.1 Flash.

One pair the skill won from each:

<img src="docs/readme/models.jpg" width="100%" alt="Three pairs of charts without and with the skill: a bike heatmap by DeepSeek V4.1 Flash, monthly sales by GPT-6 Luna and the 2024 UK election by Haiku 5.5" />

<details>
<summary><b>Three more pairs</b>: plane etiquette, a report cover and a hummingbird print</summary>

<img src="docs/readme/models-more.jpg" width="100%" alt="Three more pairs without and with the skill: plane etiquette by DeepSeek V4.1 Flash, a refugee report cover by GPT-6 Luna and a hummingbird print by Haiku 5.5" />

</details>

It does take them longer: about twice as long per request for Haiku and Luna, and about three and a half times for DeepSeek.

## One poster request, eight times

I sent one climate poster request to Opus 5.6 eight times each way. The judges liked most of the plain ones better, one against one. They're good posters! You just get the same one every time.

<img src="docs/readme/eight-times.jpg" width="100%" alt="One climate poster request drawn sixteen times: dark bar charts without the skill, and line, bar and circular posters with it" />

## Install

```bash
git clone https://github.com/tvhahn/matplotlib-skill.git

# Codex, and most agents that read ~/.agents/skills
mkdir -p ~/.agents/skills && ln -s "$PWD/matplotlib-skill/skills/matplotlib" ~/.agents/skills/matplotlib

# Claude Code
mkdir -p ~/.claude/skills && ln -s "$PWD/matplotlib-skill/skills/matplotlib" ~/.claude/skills/matplotlib
```

In Claude Code you can install it as a plugin instead:

```
/plugin marketplace add tvhahn/matplotlib-skill
/plugin install matplotlib@matplotlib-skill
```

It needs Python and works best with [uv](https://docs.astral.sh/uv/). It's one folder in the open [Agent Skills](https://agentskills.io) format, so for any other agent, put `skills/matplotlib` where that agent looks for skills.

## Use

```
> what's the story in births.csv?
> make a poster of the climate record
> quick histogram of latency_ms
> Figure 1 for the paper, Nature column width
```

You get a PDF, a PNG and the script. Say "quick" to skip the polish.

## What's in it

The [atlas](skills/matplotlib/atlas/index.md): 29 figures on real data, each a picture and the script that drew it.

<a href="skills/matplotlib/atlas/index.md"><img src="skills/matplotlib/atlas/index.jpg" width="100%" alt="All 29 atlas figures" /></a>

There's also a [style reference](skills/matplotlib/style-reference.md), a [proof script](skills/matplotlib/scripts/proof.py) that shows the chart at phone size, in greyscale and to a colour-blind reader and lists every number on it, and 13 templates for everyday charts.

The atlas owes its idea and several techniques to Nicolas P. Rougier's [Scientific Visualization: Python + Matplotlib](https://github.com/rougier/scientific-visualization-book).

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

There are short templates for line, scatter, histogram and grouped bar charts too, in `patterns/other-charts.md`.

</details>

<details>
<summary><b>How it was built</b></summary>

The first version came out of 50 rounds of automated evaluation, and [the story is on my blog](https://www.tvhahn.com/posts/building-a-claude-code-skill/). Version 3 started when I found that the first one was holding newer models back.

</details>

<details>
<summary><b>Data, tests and benchmarks</b></summary>

The repo has 41 datasets for testing ([manifest](data/datasets.yaml)), plus the atlas data in `data/raw/atlas/`, each with a note on its source and licence.

```bash
# Multi-model benchmark in isolated clean rooms (no Docker; needs the claude CLI)
uv run scripts/benchmark.py --label mytest --models claude-opus-5-6
uv run scripts/judge_pairs.py logs/bench/mytest logs/bench/other   # blind A/B between two runs
uv run scripts/audit_numbers.py logs/bench/mytest                  # recompute every printed number

# Every pattern template runs on real data and passes the checker; checker rule tests
uv run --no-project --with pytest --with matplotlib --with seaborn --with pandas --with numpy --with scipy --with pyyaml --with pillow \
    pytest tests/ -q
```

</details>

## Contributing

New atlas figures, patterns and datasets are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE) for the code. The stars in the banner are from the [HYG star database](https://codeberg.org/astronexus/hyg) by David Nash (CC BY-SA 4.0), and its Milky Way outline is from [d3-celestial](https://github.com/ofrohn/d3-celestial) by Olaf Frohn (BSD). The film at the top shows data under other licences: pulsar traces (CC BY-NC-SA 4.0, so not for commercial use), the same star database and UK electricity from Our World in Data (CC BY 4.0). The fonts in `skills/matplotlib/fonts/` are under the SIL Open Font License. Atlas data keeps its own licence, stated beside each file in `data/raw/atlas/`; the star positions in `winter-sky.csv` (HYG database) are CC BY-SA 4.0, the pulsar traces in `pulsar-ridges.csv` are CC BY-NC-SA 4.0 (not for commercial use), and the New York 311 counts and the ships' logbook positions in `ship-tracks.npz` carry no stated licence.
