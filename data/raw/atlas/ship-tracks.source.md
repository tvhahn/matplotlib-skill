# Daily positions from ships' logbooks, 1662 to 1855

- **Source:** CLIWOC 2.1, the Climatological Database for the World's Oceans (García-Herrera, Können, Wheeler, Prieto, Jones and Koek; funded by the European Union, EVK2-CT-2000-00090), in the reduced version by Dani Arribas-Bel, https://figshare.com/articles/dataset/11941224 (`cliwoc_slim`).
- **Licence:** none stated on the download page.
- **Fetched:** 2026-12-22
- **Rows:** 259,277 positions from 1,966 logbook series; 621 positions are from before 1750
- **What was changed:** Kept Dutch, British, Spanish and French ships, which leaves out seven logbook series from four other countries. Dropped positions at exactly 0, 0 and rows without a valid date, and kept the first position of each day. Rounded to 0.02 degree. Stored as steps from the row before, so that the file stays small: a cumulative sum gives the positions back. `days_since_last` is 0 where a new series starts and 255 for 255 days or more.
- **Checks:** The author of the reduced version says that it is meant for pictures and teaching, not for climate or history research. Of the pairs of neighbouring days in one series, the plate leaves out those that are more than three days or an impossible distance apart.
