# Where the medicine data comes from

## Main list

Common Drug Codes for India, Flat Files Package, release of 15 December 2026.
Made by the National Resource Centre for EHR Standards (NRCeS) at the Centre for Development of Advanced Computing (C-DAC), Pune.
Copyright (c) 2019, C-DAC, Pune.
Licence: Creative Commons Attribution 4.0 International, https://creativecommons.org/licenses/by/4.0/

What we changed:

- We kept the brand, ingredients, strengths, form and maker, in one compact table.
- We folded the route into the form, such as eye drops or injection.
- We removed every identifier, including all SNOMED CT codes.
- We used the names common in India, such as paracetamol for acetaminophen, and dropped salt names such as hydrochloride.
- We dropped 300 rows whose composition could not be read safely.

What the licence file also says:

- The package may be redistributed, and products made from it, **within India**.
- SNOMED CT identifiers and terms in it fall under the separate SNOMED CT affiliate licence.
- Brand names belong to their owners.
- C-DAC does not warrant that the content is accurate, complete or up to date.

So "in the list" means only that.
It never means "verified safe".

## Second layer

`medicines/brands-1.txt` and `medicines/brands-2.txt` are typed by hand for gaps, name clashes and the brands a general physician uses most.
`medicines/sources.csv` gives the source and the source's own words for every row, and marks the ones we could not confirm.

| Source | Used for |
|---|---|
| Makers' product pages: Abbott India, Sanofi India, Intas, Aristo, Alkem, Mankind, Zydus | Ingredients and strengths |
| Makers' price lists of 22 September 2025: Alembic, Alkem, Glenmark, GSK, Indoco, Ipca, Pfizer | Which strengths a brand comes in |
| Makers' price lists kept by Netmeds for the price regulator: Sun, Cipla, USV, Abbott, Macleods, Emcure, Zydus, Sanofi | Which strengths a brand comes in |
| National Pharmaceutical Pricing Authority worksheets | Ingredients |
| National Human Rights Commission press release, 2024 | Linamac and Medzole name clashes |
| The Lancet Regional Health Southeast Asia, 2024, marked not confirmed because the page would not open for us | Medzole as metronidazole, Medzol as pantoprazole |
| Two pharmacy listings, marked not confirmed | Olmez and Biopride, which always ask |

We used no scraped pharmacy dataset.

## Other sources

- National List of Essential Medicines 2022, Ministry of Health and Family Welfare, https://cdsco.gov.in/opencms/resources/UploadCDSCOWeb/2018/UploadConsumer/nlem2022.pdf
- US medicine labels through openFDA, public domain, for limits, allergy groups and pregnancy warnings. `rules/limits.json` and `rules/facts.json` hold each label's id and words.
- Indian Academy of Pediatrics, Fever: Friend or Foe, for children's paracetamol.
- Institute of Medicine, 2011, for the vitamin D upper limit.

## Rebuilding

```
python -I data/tools/national.py <C-DAC package folder> data/medicines/national.json
python -I data/tools/build.py data <corpus.jsonl> <nlem-rows.json>
python -I data/tools/limits.py data/rules/limits.txt data/rules/limits.json
```

Keep the raw package and downloads outside this repo.
