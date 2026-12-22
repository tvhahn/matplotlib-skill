# Elevation of Mount St. Helens before and after 18 May 1980

- **Source, before:** Bard and Phillips-Netherton, 2024, US Geological Survey data release, https://doi.org/10.5066/P91W7C1L (a 10 m grid made from the contours of 1950s topographic maps).
- **Source, after:** the US Geological Survey elevation grid of 6 September 1980 (30 m), from the copy that ships with the PyVista example data. It covers the mountain but stops partway down the valley to the north. Beyond it the grid is Terrain Tiles on AWS (https://registry.opendata.aws/terrain-tiles/), which use later US Geological Survey elevation.
- **Source, summit heights:** https://www.usgs.gov/faqs/how-high-was-mount-st-helens-may-18-1980-eruption-how-high-was-it-after (2,950 m and 2,550 m).
- **Licence:** US Geological Survey, public domain; the 2024 data release is CC0.
- **Fetched:** 2026-12-22
- **Rows:** two grids of 560 by 500 cells of 30 m, elevation in whole metres, UTM zone 10 (NAD83)
- **What was changed:** Both sources were warped to one 20 m grid, joined with a soft edge where the 1980 grid ends, cropped, averaged to 30 m and rounded. The plate smooths them again, lightly.
- **Checks:** On the south flank, which the eruption left alone, the two grids differ by 3.2 m in the median with a spread of 7.3 m, so the plate counts only changes above 20 m. The cone lost 2.7 cubic kilometres in these grids; the US Geological Survey gives 0.63 cubic miles, which is 2.6. The lakes in the second panel have their later shores, not those of 1980.
