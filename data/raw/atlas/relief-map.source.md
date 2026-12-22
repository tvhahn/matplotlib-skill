# Elevation around Mount Baker, Washington

- **Source:** https://s3.amazonaws.com/elevation-tiles-prod/terrarium/13/{x}/{y}.png (Terrain Tiles on AWS, zoom 13). Summit height: https://www.usgs.gov/volcanoes/mount-baker (3,286 m).
- **Licence:** Open data. Terrain Tiles credit for this area: 3DEP data courtesy of the US Geological Survey (public domain).
- **Fetched:** 2026-12-21
- **Rows:** a grid of 556 by 560 cells, elevation in whole metres
- **What was changed:** Tiles decoded to metres, joined, cropped, and averaged 3 by 3 cells, which gives cells of 37.8 m on the ground. Baker Lake is drawn where the grid is below 218 m, which on this map is only the flat lake surface (214 to 217 m). The summit marker uses the GNIS position of Grant Peak, because the highest averaged cell lies about 450 m west of it. The averaging lowers the summit in the grid to 3,283 m; the label uses the published 3,286 m. The plate smooths the grid again, lightly, so that the paper edges are clean.
