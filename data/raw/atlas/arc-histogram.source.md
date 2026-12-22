# arc-histogram.csv

- **What:** noise complaints to New York City's 311 service in 2025 with the descriptor "Loud Music/Party", counted by the minute of the day they were opened. 10,080 rows (7 weekdays by 1,440 minutes), 494,490 complaints. `dow` is 0 for Sunday, `minute` counts from midnight, local time.
- **Source:** NYC Open Data, "311 Service Requests from 2020 to Present", https://data.cityofnewyork.us/resource/erm2-nwe9 (Socrata API).
- **Query:** `$select=complaint_type, descriptor, date_extract_dow(created_date), date_extract_hh(created_date), date_extract_mm(created_date), count(*)`, `created_date >= '2025-01-01' and created_date < '2026-01-01' and complaint_type like 'Noise%' and complaint_type != 'Noise - Helicopter'`, grouped by the first five fields.
- **Kept:** descriptor "Loud Music/Party" under every noise type (residential 300,120; street or sidewalk 135,318; commercial 50,353; park 8,015; house of worship 684), summed over type.
- **Licence:** NYC Open Data terms of use, free to use, no licence attached to the dataset.
- **Fetched:** 2026-12-21. The city revises old records, so a later pull can differ slightly.
- **Reading it:** the hour is when somebody complained, not when the music started, and one loud party can bring many complaints.
- **Night noise limits at 10 pm:** New York City DEP, "A Guide to New York City's Noise Code", https://www.nyc.gov/assets/dep/downloads/pdf/air/noise/noise-code-guide-summary.pdf (read 2026-12-21). It sets a stricter limit for music from commercial premises "between 10:00 pm and 7:00 am" and for animal noise from 10 pm to 7 am. The plate says the jump comes when these limits begin; the data does not prove that they cause it.
