"""Pull every table row out of the NLEM 2022 PDF. Usage: python -I nlem-tables.py <pdf> <out.json>"""
import json, sys
import pdfplumber

rows = []
with pdfplumber.open(sys.argv[1]) as pdf:
    for number, page in enumerate(pdf.pages, 1):
        for table in page.extract_tables():
            for row in table:
                rows.append({"page": number, "cells": [(c or "").strip() for c in row]})
json.dump(rows, open(sys.argv[2], "w"), ensure_ascii=False, indent=0)
print(len(rows))
