# Titanic passengers

- File used: `data/raw/public/titanic.csv` (already in this repo, so not copied here)
- Source: seaborn-data, https://github.com/mwaskom/seaborn-data/blob/master/titanic.csv (BSD), itself the well-known 891-passenger sample of the passenger list
- Read: 2026-12-21
- Rows: 891 passengers, one row each, out of about 1,300 passengers aboard. No crew.
- Changed: nothing. The script counts rows by class, sex, age and survival. "Women" and "men" are the `sex` column, so they include children. Age is missing for 177 people; where age is used they are drawn in their own block, not dropped.
