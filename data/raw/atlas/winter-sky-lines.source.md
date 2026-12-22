# Constellation lines, constellation name positions, and Moon and planet positions

- **Source:** Lines and names: https://github.com/ofrohn/d3-celestial (data/constellations.lines.json, data/constellations.json). Moon and planets: JPL Horizons, https://ssd.jpl.nasa.gov/api/horizons.api, for 49.28 N, 123.12 W at 2026-12-22 05:00 UTC.
- **Licence:** d3-celestial: BSD 3-clause style licence, copyright (c) 2015 Olaf Frohn. JPL Horizons: NASA/JPL, free to use with credit.
- **Fetched:** 2026-12-21
- **Rows:** 985
- **What was changed:** Longitudes converted to right ascension from 0 to 360 degrees. No position was altered. For the Moon and planets the file also holds the magnitude and the lit share of the disc (percent) that Horizons gives; both are empty for the other rows. These four rows were fetched again on 2026-12-22 for Vancouver.
