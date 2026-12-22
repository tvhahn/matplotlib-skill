# US girls' names that have ever ranked first, 1880 to 2024

- Source: US Social Security Administration, national baby names (names.zip, one file per year)
- URL: https://www.ssa.gov/oact/babynames/names.zip. The site refused a scripted download (HTTP 403), so the same file was read from the Internet Archive copy: https://web.archive.org/web/20260101053333id_/https://www.ssa.gov/oact/babynames/names.zip
- Licence: public domain (US government work)
- Fetched: 2026-12-21
- Rows: 1473. Columns: `year`, `name`, `girls` (girls given that name), `all_girls` (all girls in that year's file).
- Changed: kept the 11 names that rank first among girls in at least one year. No smoothing. A name is missing from a year when fewer than 5 girls had it, because the SSA withholds those counts.
- `all_girls` counts only names given to 5 or more girls, so it is a little below all births. Before 1937 many people never applied for a card, so early years are a sample.
- Checked against the `babynames` R package (TidyTuesday copy, 1880 to 2017): 95% of all girls' name counts are identical and the rest differ slightly because the SSA revises old years.
