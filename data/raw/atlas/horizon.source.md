# horizon

- Source: ERA5 reanalysis, Copernicus Climate Change Service (ECMWF), through the Open-Meteo historical weather API
- URL: https://archive-api.open-meteo.com/v1/archive (parameters: daily=temperature_2m_mean, models=era5, timezone=UTC, 1991-01-01 to 2026-12-10, one call per city)
- Licence: CC BY 4.0 (Open-Meteo); contains modified Copernicus Climate Change Service information
- Fetched: 2026-12-21
- Rows: 6,150 (30 cities, 205 weeks from Monday 2 January 2023 to Sunday 6 December 2026)
- Columns: city, lat, week (the Monday it starts), temp_c, normal_c, anomaly_c
- Changes: daily means averaged to weeks. Normal is the city's own 1991 to 2020 mean for the day of the year, smoothed over 31 days (29 February uses 28 February), then averaged over the same week. Anomaly is the difference. ERA5 values describe a grid cell about 25 km wide, not a weather station.
