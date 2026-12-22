# paper-composite.npz

- Source: Tim von Hahn, weibull-knowledge-informed-ml (code and trained models for von Hahn and Mechefske, "Knowledge Informed Machine Learning using a Weibull-based Loss Function", JPHM 2022, arXiv 2201.01769). Bearing data: PRONOSTIA (FEMTO), NASA Prognostics Data Repository
- URL: https://github.com/tvhahn/weibull-knowledge-informed-ml
- Licence: MIT (Tim von Hahn)
- Fetched: 2026-12-21
- Rows: 1,800 samples, 10 s apart, of test bearing 1_3 (the processing drops two of the 1,802 recordings)
- The record is cut before failure. The repo reads the test bearings from the PHM 2012 challenge folder Test_set, not Full_Test_Set. Table of record lengths in PMC10803915 (recordings in the challenge file, recordings to the end of life): bearing 1_3 1,802 and 2,375; 2_3 1,202 and 1,955; 3_3 352 and 434. Bearing 1_3 had 5,730 s left, so the record covers 76% of its life. The array life_true therefore runs from 0 to 1 over the record, not over the life of the bearing. The same holds for the other two test bearings, and so for every test R2 in the results files
- Contents: spectrum (20 frequency bins, 0 to 6.4 kHz, scaled with the training minimum and maximum), age in days, target (share of the record elapsed), prediction by models/final/top_models_femto/2021_04_06_21:34:43_weibull_only_rmsle_5018061.pt, the three training failure times, eta and beta.
- Check: the same checkpoint gives a test R2 of 0.6229 over the three test bearings, the value in femto_results_filtered.csv.
- The script also reads data/raw/weibull/*_results_summary_all.csv.gz. It keeps only the networks that finished with all nine losses: 878 of 992 (PRONOSTIA) and 1,000 of 1,078 (IMS).
