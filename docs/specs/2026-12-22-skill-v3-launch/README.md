# Skill v3 launch: is it worth recommending, and how to say so

Asked for by Tim on 2026-12-22 after he approved all 27 plates: a Fable review that asks why anyone should use the skill at all, more no-skill examples with repeats, sweeps on Sonnet 5.6, a few low-cost DeepSeek V4.1 runs, a README with the best images, and a tweet.

## Experiments

| Label in `logs/bench/` | Question |
|---|---|
| `var-noskill`, `var-v3` | How much do repeated runs of one request vary, with and without the skill? 6 requests, 8 runs each, Opus 5.6 |
| `fresh-*` | Does v3 still win on 16 new requests with data the skill was never tuned on? Written by an agent that had not read the skill |
| `fresh-para` | Control: does one paragraph of advice do as well as the skill? (`--append`) |
| `fresh-noatlas` | Which part does the work? v3 without the atlas |
| `fresh2-*` | A second unseen set of 12, half of them posters |
| `*-v31`, `*-v32` | Later builds; `v32` is the final skill |
| `*-sonnet` | The same on Sonnet 5.6 |
| `ds-*` | DeepSeek V4.1 Flash through OpenRouter, in Docker |

Clean room: Claude runs use a folder outside the repo with no user settings, skills or MCP servers. An audit of the December transcripts found no run that read a file of ours outside it. Docker adds nothing there. It is used for models from other providers, because they run without auto mode's safety check.

## Results

The table is in [`docs/benchmarks/2026-12-skill-v3/`](../../benchmarks/2026-12-skill-v3/README.md). In short: the final skill won 23 of 28 unseen requests with Opus 5.6 and 22 of 28 with Sonnet 5.6. One paragraph of advice gets much of that gain (9 to 6 for the skill). It gave DeepSeek V4.1 Flash no real help. The OpenRouter runs cost $2.22.

## What the review changed

- Fable's verdict: install it for consistent, more finished charts and the proof step, not to make a frontier model smarter. It named clutter, one look for everything, formulaic titles and a missing prompt-only control.
- `SKILL.md`: two or three candidate claims, plain facts stay findable, a poster row in the effort table, and a "take things away" step.
- `style-reference.md`: a Posters section, and the ground, ink and type of a showpiece come from its subject.
- The poster advice was rewritten three times against the climate request and still loses it (1 won, 6 lost, 1 tied). A version that asked for simplicity made posters alike and worse, and was dropped.

## Open

- The skill does not start on a plain question about a file ("what's the rudest thing you can do on a plane"), so the answer comes in words.
- The skill has its own ruts: seven of eight air passenger posters are the same ridge.

## Launch film

`film/film.py` draws the 28-second film of the atlas figures, and `film/readme_webp.py` makes the copy at the top of the README. If the film is posted, credit the pulsar data (CC BY-NC-SA), the HYG star catalogue (CC BY-SA) and Our World in Data for UK electricity (CC BY).
