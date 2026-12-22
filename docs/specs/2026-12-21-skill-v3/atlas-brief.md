# Atlas brief: what each plate has to be

The atlas is the new half of the skill. `patterns/` holds fill-in templates for everyday charts. `atlas/` holds finished figures on real data, each one a runnable script plus its picture, so that a model that can see and read code learns from the real thing. A plate teaches one chart form or one technique that a competent model would not reach for by itself.

The bar: a figure someone stops scrolling for, that is still honest and quick to read. Think of the best plate in Nicolas Rougier's *Scientific Visualization: Python + Matplotlib* (a local copy is in the reference folder named in your task; BSD code, credit it in the docstring if you borrow a technique), the Financial Times visual desk, or a National Geographic insert. A competent default chart with a nicer palette fails the brief.

## Rules

1. **Real data only.** Fetch from the primary public source, save a small tidy extract to `data/raw/atlas/<slug>.csv` (or .npz; under 800 KB), and write `data/raw/atlas/<slug>.source.md` with source, URL, licence, date fetched, row count and what you changed. Never invent or smooth numbers silently. Values computed from a formula (sun position, a mathematical function) are fine; say so.
2. **One claim.** The figure says one thing, in words, in the title or the line under it. Every number printed is computed in the script from the data. Recompute each one a second way before you finish.
3. **One self-contained script**, `skills/matplotlib/atlas/<slug>.py`, with a PEP 723 header, run from the repo root as `uv run skills/matplotlib/atlas/<slug>.py`. It reads `data/raw/atlas/<slug>.csv` and saves `figures/<slug>.png` and `.pdf` at 150 dpi. Only matplotlib, seaborn, numpy, pandas (scipy if you truly need it). Aim for under 200 lines. Clear code: this is teaching material. Comments say why, not what.
4. **Docstring** in this shape, so that the skill can index it:

   ```
   """<Form name>: <the claim, one line>

   Use when: <the question and data shape this form answers>
   Avoid when: <when it misleads or a plainer chart wins>
   Technique: <the two or three matplotlib techniques worth stealing>
   Adapt: <what to change first for other data>
   """
   ```
5. **Type.** Fonts are in `skills/matplotlib/fonts` (Source Sans 3 Light/Regular/Semibold/Bold/It; Source Serif 4 Regular/Semibold/It and its Display cut, family "Source Serif 4 Display"). Load them with `font_manager.fontManager.addfont`, and list "DejaVu Sans" as the fallback. Real hierarchy: a confident title, a quiet subtitle, small labels that are still at least 7 pt at final size.
6. **Colour comes from the subject**, not from a house palette. Vary the ground: white, pale grey, a tint, or a dark ground when the data is light or night. Do not use cream paper with terracotta accents, purple-blue gradients, or neon on black; they read as generated. It must survive greyscale and deuteranopia.
7. **Label directly.** Prefer words on the data to legends. Annotations sit at the data they describe. A small "how to read" key is welcome for an unusual form.
8. **Credit line**, small, at the bottom: the data source.
9. No em dashes in any figure text. Sentence case.

## How to work

Sketch two different compositions in your head and take the bolder one that still reads. Then loop: run

    uv run skills/matplotlib/scripts/proof.py skills/matplotlib/atlas/<slug>.py --look free --out <your scratch dir>

and Read the proof sheet it names. It lints for collisions and shows the figure whole, at phone width, in greyscale, in deuteranopia, and its busiest regions at full size. Fix, and look again. Do at least three rounds per plate. At each round name the weakest thing in the picture and fix that. Ask: would a designer at the FT print this? Is the empty space deliberate? Does the eye land on the claim first? Is anything there only because matplotlib put it there?

Do not commit, do not touch git, and do not edit files that are not yours. When finished, reply with one short paragraph per plate: the claim, what you are least happy with, and the final PNG path. No long reports.
