# beeswarm.csv

- **What:** planets seen crossing their star that have a measured radius. 4,825 rows. Columns as named by the archive: `pl_name`, `pl_rade` (radius, Earth = 1), `pl_radeerr1` and `pl_radeerr2` (upper and lower uncertainty), `pl_orbper` (orbital period, days), `disc_year`.
- **Source:** NASA Exoplanet Archive, Planetary Systems Composite Parameters table (`pscomppars`), through the TAP service: https://exoplanetarchive.ipac.caltech.edu/TAP/sync. The archive asks for this credit: "This research has made use of the NASA Exoplanet Archive, which is operated by the California Institute of Technology, under contract with the National Aeronautics and Space Administration under the Exoplanet Exploration Program."
- **Licence:** public; no licence is stated in the file, only the credit above.
- **Fetched:** 2026-12-21, 6,488 planets in the full table.
- **Kept:** `tran_flag = 1` (4,833 planets), a radius that is not marked "Calculated Value" in `pl_rade_reflink`, and `pl_controv_flag = 0`. The archive fills missing radii from a mass-radius relation; those would draw the relation, not the planets. Sorted by radius. No value was changed.
- **Our own planets:** equatorial radii divided by Earth's 6,378.1 km, from the NASA planetary fact sheets, typed into the script.
- **Notes on named planets:** periods and radii are computed from the file. "Methane in its air" (K2-18 b) is Madhusudhan et al. 2023 (Webb). HD 209458 b was the first planet seen crossing its star, in 1999.
- **The radius valley:** B. J. Fulton et al. 2017, "The California-Kepler Survey. III. A Gap in the Radius Distribution of Small Planets", AJ 154, 109, https://arxiv.org/abs/1703.10375, reports a deficit of a factor of two or more between 1.5 and 2.0 Earth radii, after correcting for detection. In the raw counts here the dip is shallower and lowest near 1.8.
- **"Measured", not "known":** the 4,825 are the transiting planets with a measured radius, out of 6,488 confirmed planets in the table; 3,334 is 69% of the first and 51% of the second.
