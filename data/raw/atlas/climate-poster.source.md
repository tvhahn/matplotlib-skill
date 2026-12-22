# climate-poster

- Source: NASA GISTEMP v4, Land-Ocean Temperature Index, global means
- URL: https://data.giss.nasa.gov/gistemp/tabledata_v4/GLB.Ts+dSST.csv
- Licence: public domain (US government work); NASA GISS asks for a citation: GISTEMP Team, GISS Surface Temperature Analysis (GISTEMP), version 4
- Fetched: 2026-12-21
- Rows: 1,763 (monthly, January 1880 to November 2026)
- Baseline: 1951 to 1980 average for each month, in degrees C
- Changes: wide table turned to one row per month; the seasonal and annual columns and the missing December 2026 dropped. No smoothing. The script averages the months itself; a year with fewer than twelve is treated as partial.
