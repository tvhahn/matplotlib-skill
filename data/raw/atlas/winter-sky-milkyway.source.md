# Outline of the Milky Way in five brightness levels

- **Source:** https://github.com/ofrohn/d3-celestial (data/mw.json)
- **Licence:** BSD 3-clause style licence, copyright (c) 2015 Olaf Frohn.
- **Fetched:** 2026-12-21
- **Rows:** a grid of 360 by 720 cells of 0.5 degree
- **What was changed:** The five nested outlines were turned into a grid: each cell holds the number of outlines around it, 0 to 5. Column 0 is right ascension 0.25 degrees, row 0 is declination -89.75. The levels are drawn outlines, not measured brightness; the plate blurs their edges.
