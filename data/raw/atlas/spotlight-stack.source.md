# UK electricity generation by source, 1985 to 2024

- Source: Our World in Data, energy dataset (compiled from Ember and the Energy Institute Statistical Review of World Energy)
- URL: https://raw.githubusercontent.com/owid/energy-data/master/owid-energy-data.csv (repo: https://github.com/owid/energy-data)
- Licence: CC BY 4.0
- Fetched: 2026-12-21
- Rows: 40, one per year. Columns are terawatt hours (TWh) by source, plus `total`, the published `electricity_generation`.
- Changed: kept `country == "United Kingdom"`, years 1985 to 2024, and the eight single-source `*_electricity` columns, renamed. Rounded to 3 decimals. Nothing smoothed or filled. 2025 is in the file but left out, because the story ends in 2024.
- Known gaps: biofuel is blank for 1985 to 1989, and in those five years the sources add up to at most 4.7 TWh less than the published total. From 1990 they add up exactly.
- The closing date of the last coal station (Ratcliffe-on-Soar, 30 September 2024) is from its owner: https://www.uniper.energy/united-kingdom/power-plants-united-kingdom/history-ratcliffe-soar-power-station
