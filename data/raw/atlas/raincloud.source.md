# raincloud (no extract; reads data/raw/public/penguins.csv in place)

- **What:** body mass of 333 penguins of three species, near Palmer Station, Antarctica, 2007 to 2009. The file has 344 rows; two have no body mass and nine more have no recorded sex. All eleven are left out.
- **Source:** Gorman KB, Williams TD, Fraser WR (2014), PLoS ONE 9(3): e90081, through the `palmerpenguins` package, https://github.com/allisonhorst/palmerpenguins.
- **Licence:** CC0.
- **Changed:** nothing. Grams are shown as kilograms.
- **"Male heavier in 98% of random pairs":** every male of a species is compared with every female of it; ties count as not heavier. It uses no smoothing, so it does not depend on the bandwidth of the clouds.
