# Sources for data/raw/fresh2

All files were fetched on 2026-12-22 from the URLs below. Row counts exclude the header. No values were invented and no errors were added; every oddity listed is in the source unless it says otherwise. "Licence not confirmed" means I did not find an explicit statement on the pages I fetched.

`kyoto_cherry_blossom.csv`, `hummingbirds.csv`, `ireland_census_counties.csv`, `desert_small_mammals.csv` and `crimean_war_deaths.csv` are not in the repository, because their licence is unconfirmed or does not suit it. Download them from the source below and trim them as described to run those requests.

| File | Rows | Source | Licence |
|---|---|---|---|
| kyoto_cherry_blossom.csv | 1,054 | Aono and Kazui (2008), Aono and Saito (2010), Katata (2026), via Our World in Data, https://ourworldindata.org/grapher/date-of-the-peak-cherry-tree-blossom-in-kyoto.csv | Licence not confirmed; credit the authors and Our World in Data |
| roman_amphitheatres.csv | 279 | Sebastian Heath, roman-amphitheaters, https://raw.githubusercontent.com/roman-amphitheaters/roman-amphitheaters/main/roman-amphitheaters.csv | Public domain (Unlicense, in the repo) |
| refugees_2025.csv | 6,007 | UNHCR Refugee Population Statistics Database, https://api.unhcr.org/population/v1/population/?limit=10000&yearFrom=2025&yearTo=2025&coo_all=true&coa_all=true | CC BY 4.0 |
| hummingbirds.csv | 366 | AVONET (Tobias et al. 2022, Ecology Letters), "AVONET Supplementary dataset 1.xlsx", https://ndownloader.figshare.com/files/34480856, doi 10.6084/m9.figshare.16586228 | Licence not confirmed (the figshare record leaves the field empty) |
| animal_shelter_intakes.csv | 4,230 | City of Austin, Austin Animal Center Intakes, https://data.austintexas.gov/resource/wter-evkm.csv | Public domain |
| ireland_census_counties.csv | 702 | Central Statistics Office Ireland, table FY001, https://ws.cso.ie/public/api.restful/PxStat.Data.Cube_API.ReadDataset/FY001/CSV/1.0/en | Copyright CSO, public open data API; exact licence not confirmed |
| bob_ross_paintings.csv | 403 | FiveThirtyEight, https://raw.githubusercontent.com/fivethirtyeight/data/master/bob-ross/elements-by-episode.csv | CC BY 4.0 (repo) |
| us_egg_prices.csv | 563 | US Bureau of Labor Statistics via FRED, https://fred.stlouisfed.org/graph/fredgraph.csv?id=APU0000708111,CPIAUCNS | US government work, public domain, citation requested |
| uk_election_2024_parties.csv | 97 | UK Parliament election results, https://electionresults.parliament.uk/general-elections/6/political-parties.csv | Open Parliament Licence |
| desert_small_mammals.csv | 8,136 | Portal Project Teaching Database, https://ndownloader.figshare.com/files/2292172 (surveys) and https://ndownloader.figshare.com/files/3299483 (species), figshare article 1314459 | Licence not confirmed (the figshare record leaves the field empty) |
| phone_subscriptions.csv | 396 | World Bank WDI, from ITU, https://api.worldbank.org/v2/country/USA;IND;KEN;BRA;JPN;FIN/indicator/IT.MLT.MAIN.P2?format=json&per_page=1000 (also IT.CEL.SETS.P2) | CC BY 4.0 |
| crimean_war_deaths.csv | 24 | Nightingale (1858), via R `HistData::Nightingale`, https://vincentarelbundock.github.io/Rdatasets/csv/HistData/Nightingale.csv | Original out of copyright; the R package's licence was not checked |

## What was trimmed, and what is messy

- **kyoto_cherry_blossom.csv** — messy as found. Dropped the country name and code. Day of the year of peak bloom, 812 to 2026. 216 years have a blank cell and 161 more have no row at all. The thirty-year average is Our World in Data's: the 30 years up to that row, only where at least ten have a date.
- **roman_amphitheatres.csv** — messy as found. Kept 16 of 25 columns, dropping identifiers and links. Capacity is blank for 124 sites and dimensions (metres) for many. 15 rows are other building types, such as practice arenas and Gallo-Roman ones. Periods in `chronogroup` overlap ("imperial", "second-century"). Scythopolis is at -121 m, which is right.
- **refugees_2025.csv** — messy as found. The number of people at the end of 2025, not movements during the year. Kept pairs of origin and asylum with at least one person in the three columns kept; dropped displaced people inside their own country, returnees and stateless totals. `oip` was renamed `others_needing_protection`, and holds "-" where there is nothing. Origins include "Unknown " (with a trailing space) and "Stateless". Palestine refugees under UNRWA are not in this database.
- **hummingbirds.csv** — the 366 species of the family Trochilidae in the BirdLife sheet; 17 of 37 columns. Species averages, lengths in mm, mass in g, range in km². Six species have some traits inferred from a relative, two of them with no specimen measured. Two have no location and one no habitat.
- **animal_shelter_intakes.csv** — I added up 173,813 intake records (39 exact repeats removed) by day, for cats, dogs and other animals. "Under 6 months" is an age in days, weeks or up to 5 months. Records with age "0 years" (1,268) or a negative age (10) are counted as age unknown. 1 October 2013 to 4 May 2025. Four dates have no intakes and no row: 14 and 15 February 2021, and 25 December 2021 and 2024.
- **ireland_census_counties.csv** — both sexes together; the male and female rows were dropped. 26 censuses, 1841 to 2022, for the 26 counties of the Republic plus the total row "State".
- **bob_ross_paintings.csv** — complete, messy as found. 67 yes/no columns that mix things painted, picture frames and guest painters. Titles are wrapped in extra quotation marks.
- **us_egg_prices.csv** — from January 1980, when the egg series starts, to November 2026. APU0000708111 is dollars per dozen grade A large eggs, US city average; CPIAUCNS is the consumer price index, 1982–84 = 100, not seasonally adjusted. October 2025 is blank in both.
- **uk_election_2024_parties.csv** — dropped the ID and link columns; vote share rounded to 4 decimals. Independents and the Speaker are not in the file, so it adds up to 643 of 650 seats and 97.95% of the vote.
- **desert_small_mammals.csv** — messy as found. Animals caught at a research site near Portal, Arizona. Kept 1998 to 2002 of 1977 to 2002, and 6 columns; species names and groups joined from the species table by code. 696 rows have no weight, 197 no species. Weight in grams.
- **phone_subscriptions.csv** — six countries chosen by me, 1960 to 2025, rounded to 4 decimals. Before 1975 the landline values are held flat for five years at a time and mobile is blank between those steps. Kenya has no landline value before 1965, the United States no mobile value for 1981–83, Japan neither for 2024. Japan's landline jump in 2009 is in the source.
- **crimean_war_deaths.csv** — complete; only the row-number column was dropped. Rates are annual, per 1,000 men.
