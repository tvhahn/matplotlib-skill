# Sources for data/raw/fresh

All files were fetched on 2026-12-22 from the URLs below. Row counts exclude the header. No values were invented and no errors were added; every oddity listed is in the source unless it says otherwise. "Licence not confirmed" means I did not find an explicit statement on the pages I fetched.

`ping_nairobi_amsterdam.csv` and `puromycin_kinetics.csv` are not in the repository, because their licence is unconfirmed or does not suit it. Download them from the source below and trim them as described to run those requests.

| File | Rows | Source | Licence |
|---|---|---|---|
| online_shop_daily.csv | 305 | UCI Online Retail, https://archive.ics.uci.edu/dataset/352/online+retail | CC BY 4.0 |
| movie_budgets.csv | 1,794 | FiveThirtyEight, https://raw.githubusercontent.com/fivethirtyeight/data/master/bechdel/movies.csv | CC BY 4.0 (repo) |
| fremont_bridge_bikes_2024.csv | 8,784 | Seattle Open Data, https://data.seattle.gov/resource/65db-xm6k.csv | Public domain |
| us_population_age_sex.csv | 306 | US Census Bureau, https://www2.census.gov/programs-surveys/popest/datasets/2020-2024/national/asrh/nc-est2024-agesex-res.csv | US government work, public domain |
| ping_nairobi_amsterdam.csv | 5,032 | RIPE Atlas API, measurement 9333345, probe 6882, https://atlas.ripe.net/api/v2/measurements/9333345/results/ | Public API; licence not confirmed, credit RIPE NCC |
| wikipedia_sky_pageviews.csv | 1,650 | Wikimedia Pageviews API, https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/all-access/user/Solar_eclipse/daily/20230701/20241231 (also Lunar_eclipse, Aurora) | CC0 |
| us_money_supply.csv | 262 | Federal Reserve H.6 via FRED, https://fred.stlouisfed.org/graph/fredgraph.csv?id=M1SL,M2SL | US government work, public domain, citation requested |
| airplane_etiquette_survey.csv | 1,040 | FiveThirtyEight, https://raw.githubusercontent.com/fivethirtyeight/data/master/flying-etiquette-survey/flying-etiquette.csv | CC BY 4.0 (repo) |
| city_311_tickets.csv | 2,320 | NYC Open Data, https://data.cityofnewyork.us/resource/erm2-nwe9.csv | NYC Open Data terms, free to reuse |
| premier_league_2023_24.csv | 380 | openfootball, https://raw.githubusercontent.com/openfootball/football.json/master/2023-24/en.1.json | Public domain |
| cedar_key_water_level.csv | 1,440 | NOAA CO-OPS API, station 8727520, https://api.tidesandcurrents.noaa.gov/api/prod/datagetter | US government work, public domain |
| tornadoes_2011.csv | 1,777 | NOAA Storm Prediction Center, https://www.spc.noaa.gov/wcm/data/2011_torn.csv | US government work, public domain |
| us_federal_budget_fy2025.csv | 33 | US Treasury Monthly Treasury Statement, table 9, September 2025, https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v1/accounting/mts/mts_table_9 | US government work, public domain |
| gravitational_wave_gw150914.csv | 3,441 | GWOSC, https://gwosc.org/s/events/GW150914/P150914/fig1-observed-H.txt and fig1-observed-L.txt | CC BY 4.0 |
| puromycin_kinetics.csv | 23 | R `datasets::Puromycin` (Treloar 1974; Bates and Watts 1988), https://vincentarelbundock.github.io/Rdatasets/csv/datasets/Puromycin.csv | GPL, as part of R |
| language_model_checkpoints.csv | 1,080 | EleutherAI Pythia, https://github.com/EleutherAI/pythia/tree/main/evals/pythia-v1 | Apache 2.0 |

## What was trimmed, and what is messy

- **online_shop_daily.csv** — a well-known open sample dataset (a UK online gift shop), not a live business feed. I added up 541,909 invoice lines by day. Sales are lines with positive quantity and price; cancellations are invoices starting with "C". The data ends on 9 December 2011, so the last month is partial. A £168,470 order on that day and a £77,184 order on 18 January 2011 were each cancelled within minutes. Six days have no cancellations and are blank there.
- **movie_budgets.csv** — kept 8 of 15 columns, dropping the Bechdel-test fields. `intgross` is the worldwide gross. Missing values are written `#N/A`. Some titles hold HTML entities such as `&amp;`. The 1971 budget for Shaft (~$53M nominal, ~$305M in 2013 dollars) looks like an error in the source.
- **fremont_bridge_bikes_2024.csv** — calendar 2024 only. Columns renamed from `fremont_bridge`, `_nb`, `_sb`. The counter includes scooters. One hour is blank: 10 March 02:00, when the clocks went forward.
- **us_population_age_sex.csv** — kept the 2020 and 2024 estimates. SEX is 0 both, 1 male, 2 female. AGE 999 is the total row and AGE 100 is 100 and over.
- **ping_nairobi_amsterdam.csv** — one probe in Nairobi pinging a RIPE NCC server in Amsterdam about every 4 minutes, 4–17 March 2024. Times rounded to 0.01 ms. -1 means no reply (10 rows); 240 rows lost at least one of three packets.
- **wikipedia_sky_pageviews.csv** — English Wikipedia, human readers only, 1 July 2023 to 31 December 2024.
- **us_money_supply.csv** — January 2005 to October 2026, billions of dollars, seasonally adjusted. M1 has a series break in May 2020, when savings deposits (about $11.2 trillion) were added: https://www.federalreserve.gov/releases/h6/h6_technical_qa.htm
- **airplane_etiquette_survey.csv** — kept 13 of 27 columns: flying frequency, reclining habit, nine "is it rude" questions, gender and age. Question text is as published, typos included ("itrude"). "Not rude" is worded two ways. People who never fly have blanks.
- **city_311_tickets.csv** — Staten Island tickets created 4–10 March 2024. Kept 5 columns. 37 have no closing date, 94 closed at the same second they opened, and complaint types mix upper and title case.
- **premier_league_2023_24.csv** — full-time scores only. Postponed matches keep their original matchday. Everton (8) and Nottingham Forest (4) were docked points, so a table built from results differs from the official one for those two. Dates and goal totals agree with football-data.co.uk.
- **cedar_key_water_level.csv** — 24–29 September 2024, every 6 minutes, metres above mean lower low water, UTC. Observed and predicted series joined on time.
- **tornadoes_2011.csv** — kept 16 of 29 columns. `sg` is 1 for a whole track, 2 for one state's part of a multi-state track, -9 for extra county rows (coordinates 0, 0 in 10 of 11). Lengths are miles, widths yards. One Hawaii and one Puerto Rico row.
- **us_federal_budget_fy2025.csv** — kept 5 of 21 fields, dollars, fiscal year to date for September 2025 (the full year) and the year before. Holds header rows with `null`, two rows called "Total", a subtotal heading with three children, and negative outlays.
- **gravitational_wave_gw150914.csv** — the two observed traces from Figure 1 of the discovery paper, already filtered by the authors, in units of 1e-21. Rounded to 5 decimals.
- **puromycin_kinetics.csv** — complete; only the row-number column was dropped.
- **language_model_checkpoints.csv** — the eight "deduped" Pythia models, zero-shot, five tasks out of the full evaluation set. Accuracy (`acc`) and its standard error, rounded to 5 decimals.
