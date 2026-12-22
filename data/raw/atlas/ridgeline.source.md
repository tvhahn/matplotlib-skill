# ridgeline (no extract; reads data/raw/public/gapminder.csv in place)

- **What:** life expectancy at birth and population by country. The plate uses the twelve five-yearly years from 1952 to 2007 and the 142 countries present in all of them (1,704 of the file's 3,313 rows). In 2007 those countries hold 95% of the population of all countries in the file.
- **Source:** Gapminder, https://www.gapminder.org/data/, as repackaged in the `gapminder` R data set (unfiltered version). See `data/datasets.yaml`.
- **Licence:** CC BY 4.0.
- **Changed:** nothing in the file. The script weights each country by its population and smooths with a 3.5-year Gaussian kernel. Each country enters as one national average, so the spread inside countries is not shown.
- **"China's famine":** the 1962 estimate for China falls to 44.5 years from 50.5 in 1957, after the famine of 1959 to 1961.
