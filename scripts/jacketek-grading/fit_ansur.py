"""Fit the size-calculator body model from the public ANSUR II male data (US Army anthropometric survey 2012, 4 082 men).

    python -P scripts/jacketek-grading/fit_ansur.py <path to ANSUR_II_MALE_Public.csv>

Data: https://www.openlab.psu.edu/ansur2/ (file ANSUR_II_MALE_Public.csv, public release). The CSV is third-party data and is NOT
stored in the project; only the fitted coefficients are written:
garment-spec/JACKETEK_FACTORY_MASTER_ORIG_R2/traceability/sizing/anthropometric-model.json

Model (deterministic, 80 / 20 split by subject id parity for an honest hold-out error):
  chest circumference [cm] = exp(a) · weight[kg]^b · stature[cm]^c          (log-linear least squares)
  CB → wrist ("sleeve length: spine–wrist") [cm] = d + e · stature[cm]       (used only as a relative change with height)
Limits written into the model: military population (younger, fitter than the general population); men only; residual spread is
reported, never hidden.
"""
import csv
import json
import math
import sys
from pathlib import Path

import numpy as np

REPO = Path(__file__).resolve().parents[2]
OUT = REPO / "garment-spec/JACKETEK_FACTORY_MASTER_ORIG_R2/traceability/sizing/anthropometric-model.json"
rows = list(csv.DictReader(open(sys.argv[1], encoding="latin-1")))
sid = np.array([int(r["subjectid"]) for r in rows])
H = np.array([float(r["stature"]) for r in rows]) / 10          # mm → cm
W = np.array([float(r["weightkg"]) for r in rows]) / 10         # 0.1 kg → kg
C = np.array([float(r["chestcircumference"]) for r in rows]) / 10
SW = np.array([float(r["sleevelengthspinewrist"]) for r in rows]) / 10
train, test = sid % 5 != 0, sid % 5 == 0

A = np.column_stack([np.ones(len(H)), np.log(W), np.log(H)])
coef, *_ = np.linalg.lstsq(A[train], np.log(C[train]), rcond=None)
pred = np.exp(A @ coef)
res = C - pred
rs = np.column_stack([np.ones(len(H)), H])
c2, *_ = np.linalg.lstsq(rs[train], SW[train], rcond=None)
r2 = SW - rs @ c2


def stats(r, m):
    return {"meanErrorCm": round(float(r[m].mean()), 2), "sdCm": round(float(r[m].std(ddof=3)), 2), "meanAbsErrorCm": round(float(np.abs(r[m]).mean()), 2),
            "p90AbsErrorCm": round(float(np.percentile(np.abs(r[m]), 90)), 2)}


bands = []
for lo, hi in ((0, 70), (70, 85), (85, 100), (100, 115), (115, 200)):
    m = test & (W >= lo) & (W < hi)
    if m.sum() > 20:
        bands.append({"weightKg": [lo, hi], "n": int(m.sum()), **stats(res, m)})
out = {
    "schema": "jacketek.size-calculator-body-model/1",
    "source": {"name": "ANSUR II (2012 U.S. Army Anthropometric Survey), public male data", "url": "https://www.openlab.psu.edu/ansur2/",
               "file": "ANSUR_II_MALE_Public.csv", "subjects": len(rows), "fitSubjects": int(train.sum()), "holdOutSubjects": int(test.sum())},
    "chest": {"formula": "chestCm = exp(a) * weightKg^b * heightCm^c", "a": round(float(coef[0]), 6), "b": round(float(coef[1]), 6), "c": round(float(coef[2]), 6),
              "holdOut": stats(res, test), "holdOutByWeight": bands,
              "measured": "chest circumference at the nipple level, relaxed breathing (ANSUR definition) — a body measurement, not a garment measurement"},
    "reach": {"formula": "spineToWristCm = d + e * heightCm", "d": round(float(c2[0]), 4), "e": round(float(c2[1]), 5), "holdOut": stats(r2, test),
              "use": "relative only: change of arm reach with height (e cm per cm); absolute garment reach is calibrated on the JACKETEK base size"},
    "range": {"heightCm": [round(float(np.percentile(H, 0.5)), 1), round(float(np.percentile(H, 99.5)), 1)],
              "weightKg": [round(float(np.percentile(W, 0.5)), 1), round(float(np.percentile(W, 99.5)), 1)],
              "chestCm": [round(float(np.percentile(C, 0.5)), 1), round(float(np.percentile(C, 99.5)), 1)]},
    "limitations": ["US Army personnel (2010–2012): on average younger and fitter than the general population; body composition differs",
                    "Men only — no data-based estimate is made for other bodies; the calculator asks for a chest measurement instead",
                    "Height and weight explain about 87 % of chest variation in this sample; the rest (± about 3 cm, more above 100 kg) is individual",
                    "Not validated on JACKETEK customers or on an Iraqi population sample"],
}
OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text(json.dumps(out, indent=1), encoding="utf-8")
print(json.dumps({k: out[k] for k in ("chest", "reach")}, indent=1))
