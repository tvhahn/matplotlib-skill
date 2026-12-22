# US births per day, 1994 to 2014

- **Source:** https://github.com/fivethirtyeight/data/tree/master/births (files US_births_1994-2003_CDC_NCHS.csv and US_births_2000-2014_SSA.csv)
- **Licence:** Repository data is offered under CC BY 4.0. The counts themselves come from the US National Center for Health Statistics and the US Social Security Administration.
- **Fetched:** 2026-12-21
- **Rows:** 7,670 (one per day; columns year, month, day, births, source)
- **What was changed:** The two files overlap in 2000 to 2003. The NCHS counts were kept for those years and the SSA counts dropped, so NCHS covers 1994 to 2003 and SSA 2004 to 2014. SSA counts run about 2% above NCHS counts in the overlap; the plate divides each day by the mean of its own weekday and year, which removes that step. No count was changed. The cause in the plate's text (caesareans are about half of the holiday dip, and births move to the surrounding days) is from Jacobson, Kogelnik and Royer, NBER working paper 27326 (2020), https://www.nber.org/papers/w27326, which studied California.
