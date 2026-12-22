# /// script
# requires-python = ">=3.11"
# dependencies = ["pillow"]
# ///
"""docs/readme/film.webp from the rendered frames: `film.py render`, then this.

GitHub plays an animated picture in a README by itself, but not a video file that
lives in the repo. A keyframe at least every six frames keeps the Milky Way in the
last scene from breaking into blocks.
"""

from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
STEP, SIZE = 2, (1200, 675)  # 15 frames a second

frames = sorted((HERE.parent / "work/frames").glob("*.png"))[::STEP]
ims = [Image.open(f).convert("RGB").resize(SIZE, Image.LANCZOS) for f in frames]
ends = [round(i * 1000 * STEP / 30) for i in range(len(ims) + 1)]
ims[0].save(
    HERE.parents[2] / "readme/film.webp",
    save_all=True,
    append_images=ims[1:],
    duration=[b - a for a, b in zip(ends, ends[1:])],
    loop=0,
    quality=76,
    method=6,
    kmin=4,
    kmax=6,
)
