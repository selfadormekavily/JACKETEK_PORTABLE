"""JACKETEK S / M / L / XL size system — the ONE authoritative sizing registry (2026-12-09).

    python scripts/jacketek-grading/build_size_system.py        (after the size builds + verify_grading.py)

Writes
  garment-spec/JACKETEK_FACTORY_MASTER_ORIG_R2/traceability/sizing/size-system.json   engineering registry: grade rules, finished-garment
        tables, body (wearer) table, ribs, artwork anchors, pattern files + SHA-256 per size, verification summary
  src/features/sizing/sizeSystem.generated.json   the website's subset (size chart + calculator model), generated from the registry —
        never edited by hand; scripts/techpack/size-system.test.mjs checks it equals the registry
Every number comes from the per-size engineering data (factory-master-data.json / engineering-pattern.json / placement), the grade rules
(scripts/jacketek-r2/r2_grade.py) or the fitted body model (anthropometric-model.json). Fit-profile constants are JACKETEK decisions,
listed in FIT below with their rationale.
"""
import hashlib
import json
import math
import sys
from datetime import date
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
GS = REPO / "garment-spec"
FM = GS / "JACKETEK_FACTORY_MASTER_ORIG_R2"
SZ_DIR = FM / "traceability" / "sizing"
PKG = GS / "JACKETEK_SUPPLIER_PACKAGE_R2" / "02_PATTERNS" / "SIZES"
A0 = GS / "JACKETEK_R2_A0_PRINT_READY" / "SIZES"
WEB = REPO / "src" / "features" / "sizing" / "sizeSystem.generated.json"
SIZES = ["S", "M", "L", "XL"]
sys.path.insert(0, str(REPO / "scripts" / "jacketek-r2"))
import r2_grade as G  # noqa: E402


def rel(p):
    return str(p.relative_to(REPO)).replace("\\", "/")


def sha(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()


def pin(p, role, external=False):
    return {"path": rel(p), "role": role, "bytes": p.stat().st_size, "sha256": sha(p), **({"external": True} if external else {})}


def j(p):
    return json.loads(p.read_text(encoding="utf-8"))


def tr(s):
    return FM / "traceability" if s == "M" else FM / "sizes" / s / "traceability"


VER = j(SZ_DIR / "grading-verification.json")
if not VER["allPass"]:
    sys.exit("grading-verification.json has failing checks — fix the size builds first")
BODY = j(SZ_DIR / "anthropometric-model.json")
D = {s: j(tr(s) / "factory-master-data.json") for s in SIZES}
E = {s: j(tr(s) / "engineering-pattern.json") for s in SIZES}
PL = {s: j(tr(s) / "placement-original-base.json") for s in SIZES}
POM = {s: {p["id"]: p for p in D[s]["poms"]} for s in SIZES}
v = lambda s, k: POM[s][k]["patternCm"]
r2 = lambda x: round(x, 2)

# ------------------------------------------------------------------ fit profile (JACKETEK decisions; rationale in GRADE_RULES.md)
FIT = {
    "profiles": {
        "regular": {"label": "Regular / relaxed (the JACKETEK varsity fit)", "idealEaseCm": 20.0, "acceptableEaseCm": [14.0, 26.0]},
        "roomy": {"label": "Roomier fit", "idealEaseCm": 25.0, "acceptableEaseCm": [19.0, 31.0]},
    },
    "easeBasis": "chest ease = finished garment chest circumference (B01-C) − wearer's body chest circumference. A classic varsity jacket is worn over "
                 "a T-shirt or hoodie: 20 cm ease (≈ 8 in) gives the relaxed varsity look of the base size M on its 99 cm design body; 14 cm is the "
                 "least that still leaves room for a sweatshirt layer, 26 cm the most before the shoulders and body look oversized for this cut.",
    "baseFitHeightCm": 178.0,
    "baseFitHeightBasis": "assumption to be checked on the fit sample: the base size M sleeve reach (S01 86.5 cm) is set for a 178 cm wearer "
                          "(the 178 cm fit avatar of the R2 3D model; typical M height band 175–181 cm)",
    "sleeveReachToleranceCm": {"good": 2.5, "acceptable": 4.0},
    "sleeveReachBasis": "the knitted cuff gathers the sleeve at the wrist: ±2.5 cm of reach is absorbed by the rib; beyond ±4 cm the sleeve is "
                        "visibly short (cuff above the wrist) or stacked",
    "chestSdCm": {"heightWeightOnly": 4.0, "measuredChest": 2.0},
    "chestSdBasis": "height + weight only: hold-out SD 3.2 cm on ANSUR II, widened to 4.0 cm because the customer population is not the military "
                    "sample; measured chest: 2.0 cm for a self-measured tape reading",
    "alternativeThreshold": 0.25,
    "alternativeBasis": "a second size is shown whenever its probability under the chest uncertainty is at least 25 %",
}

# ------------------------------------------------------------------ finished-garment table
CHART = [
    # key, POM, factor, label, definition, tolerance cm, knit-dependent
    ("chestCircumference", "B01-C", 1, "Chest circumference", "Full round of the jacket, closed, 2.54 cm below the underarm (= 2 × flat chest width).", 2.0, False),
    ("chestFlat", "B01", 1, "Chest width, flat", "Jacket closed and laid flat: side seam to side seam, 2.54 cm below the underarm.", 1.0, False),
    ("hemOpeningRelaxed", "B04", 2, "Hem opening, relaxed (rib)", "Round of the knitted waistband edge, jacket closed, rib relaxed (not stretched). "
     "Depends on the rib knit — confirmed by the FC-10 stretch / recovery test.", 2.0, True),
    ("hemShellFlat", "B03", 1, "Body width at the waistband seam, flat", "Shell fabric edge at the waistband seam, side to side, before the rib (flat).", 1.0, False),
    ("acrossShoulder", "B09", 1, "Shoulder width", "Straight, shoulder point to shoulder point across the back (shoulder seam ∩ armhole seam).", 1.0, False),
    ("hpsLength", "B07", 1, "Jacket length (from HPS)", "From the high point of the shoulder (neck side of the shoulder seam), vertically down to the "
     "finished waistband edge.", 1.0, False),
    ("cbLength", "B06", 1, "Centre-back length", "Centre back, collar seam to the finished waistband edge.", 1.0, False),
    ("sleeveLength", "S02-E", 1, "Sleeve length", "From the shoulder point (top of the sleeve seam) along the sleeve to the finished cuff edge.", 1.0, False),
    ("cbToCuff", "S01", 1, "Centre-back to cuff", "Half the shoulder width + sleeve length (centre back → finished cuff edge).", 1.5, False),
    ("bicepCircumference", "S04", 2, "Upper-arm (bicep) circumference", "Round of the sleeve 2.54 cm below the underarm.", 1.0, False),
    ("sleeveAtCuffSeam", "S06", 2, "Sleeve opening at the cuff seam", "Round of the leather sleeve at the cuff seam (before the rib).", 1.0, False),
    ("cuffOpeningRelaxed", "S07", 2, "Cuff opening, relaxed (rib)", "Round of the knitted cuff, relaxed. Depends on the rib knit (FC-10).", 0.5, True),
    ("ribHeight", "R01", 1, "Rib height (waistband and cuffs, visible)", "Visible height of the knitted waistband and cuffs (all sizes).", 0.3, False),
]
garment = {}
for s in SIZES:
    garment[s] = {k: {"cm": r2(v(s, pid) * f), "pom": pid} for k, pid, f, *_ in CHART}
definitions = [{"key": k, "pom": pid, "label": lab, "definition": d, "toleranceCm": t, "knitDependent": kd,
                "basis": "flat pattern on the sew line (net); the finished-garment value is confirmed on the physical sample of each size"}
               for k, pid, f, lab, d, t, kd in CHART]

# ------------------------------------------------------------------ body (wearer) table — never mixed with garment values
a, b, c = BODY["chest"]["a"], BODY["chest"]["b"], BODY["chest"]["c"]
e_reach = BODY["reach"]["e"]
reg = FIT["profiles"]["regular"]
gch = {s: garment[s]["chestCircumference"]["cm"] for s in SIZES}
ideal_body = {s: gch[s] - reg["idealEaseCm"] for s in SIZES}
bounds = [round((ideal_body[x] + ideal_body[y]) / 2, 1) for x, y in zip(SIZES, SIZES[1:])]
lo_all, hi_all = round(gch["S"] - reg["acceptableEaseCm"][1], 1), round(gch["XL"] - reg["acceptableEaseCm"][0], 1)
reach = {s: garment[s]["cbToCuff"]["cm"] for s in SIZES}
ideal_h = {s: round(FIT["baseFitHeightCm"] + (reach[s] - reach["M"]) / e_reach, 1) for s in SIZES}
dh = FIT["sleeveReachToleranceCm"]["good"] / e_reach
weight_at = lambda chest, h: (chest / (math.exp(a) * h ** c)) ** (1 / b)
body = {}
for i, s in enumerate(SIZES):
    lo = lo_all if i == 0 else bounds[i - 1]
    hi = hi_all if i == len(SIZES) - 1 else bounds[i]
    body[s] = {"chestCm": [lo, hi], "idealChestCm": r2(ideal_body[s]), "heightCm": [round(ideal_h[s] - dh), round(ideal_h[s] + dh)],
               "idealHeightCm": ideal_h[s], "typicalWeightKgAtIdealHeight": [round(weight_at(lo, ideal_h[s])), round(weight_at(hi, ideal_h[s]))],
               "chestEaseCm": {"atIdealChest": reg["idealEaseCm"], "atRangeLimits": [r2(gch[s] - hi), r2(gch[s] - lo)]},
               "sleeveReachCm": reach[s]}

# ------------------------------------------------------------------ ribs, artwork, files
ribs = {}
for s in SIZES:
    pr = E[s]["productionRib"]
    w, cf, col = pr["waistband"], pr["cuff"], pr["collar"]
    ribs[s] = {
        "waistband": {"relaxedLengthCm": w["flatLengthMm"] / 10, "shellAttachLengthCm": r2(w["bodyAttachLengthMm"] / 10), "ribToBody": w["ribToBodyRatio"],
                      "attachStretchPct": w.get("attachStretchPct"), "contractionPct": w.get("contractionPct"), "visibleHeightCm": w["visibleHeightMm"] / 10,
                      "knitHeight": "5.5 cm + attach seam allowance (FC-01)", "construction": "flat-knitted to size, single layer, tab to tab"},
        "cuff": {"relaxedLengthCm": cf["flatLengthMm"] / 10, "sleeveOpeningCm": r2(cf["sleeveOpeningMm"] / 10), "ribToBody": cf["ribToBodyRatio"],
                 "attachStretchPct": cf.get("attachStretchPct"), "handPassageStretchPct": r2(100 * (260 / cf["flatLengthMm"] - 1)),
                 "visibleHeightCm": cf["visibleHeightMm"] / 10, "knitHeight": "5.5 cm + attach seam allowance (FC-01)",
                 "knitLength": f"{cf['flatLengthMm'] / 10:.1f} cm relaxed + 2 × join seam allowance (FC-01)", "quantity": 2},
        "collar": {"attachedLengthCm": col["attachedLengthMm"] / 10, "outerEdgeCm": col["outerEdgeLengthMm"] / 10, "neckSeamCm": r2(col["bodyAttachLengthMm"] / 10),
                   "ribToBody": col["ribToBodyRatio"], "visibleHeightCm": col["visibleHeightMm"] / 10},
        "frontTabs": {"widthCm": r2(pr["tabs"]["widthMm"] / 10), "heightCm": pr["tabs"]["heightMm"] / 10},
        "status": "PROPOSED — knit stretch / recovery NOT validated until the factory FC-10 test passes",
    }
artwork = {}
for s in SIZES:
    artwork[s] = [{"artworkId": x["artworkId"], "zone": x["zone"], "piece": x["piece"].replace("_M", ""), "frame": x["physical"]["frame"],
                   "centreCm": x["physical"]["centreCm"], "sizeCm": [x["physical"]["widthCm"], x["physical"]["heightCm"]],
                   "rotationDeg": x["physical"]["rotationDeg"], "minSeamClearanceCm": min(cc["distanceCm"] for cc in x["clearance"])} for x in PL[s]["artwork"]]
zones = {s: [{"zoneId": z["zone"], "piece": z["piece"].replace("_M", ""), "frame": z["frame"], "centreCm": z["centreCm"], "boxCm": z["boxCm"]}
             for z in D[s]["placement"]["zones"]] for s in SIZES}
files = {}
for s in SIZES:
    tag = f"SIZE-{s}"
    eng = FM / "JACKETEK_ORIGINAL_Patterns_1to1.dxf" if s == "M" else FM / "sizes" / s / "JACKETEK_ORIGINAL_Patterns_1to1.dxf"
    files[s] = {
        "engineeringDxf": pin(eng, f"internal engineering DXF size {s}"),
        "engineeringData": pin(tr(s) / "factory-master-data.json", f"POMs and pattern data size {s}"),
        "supplierDxf": pin(PKG / s / f"JACKETEK_JKT-VJ-01_R2_{tag}_Production_Pattern.dxf", f"production DXF size {s} (sew line)", True),
        "patternSheets": pin(PKG / s / f"JACKETEK_{tag}_Pattern_Sheets_1to1.pdf", f"1:1 pattern sheets size {s}", True),
        "cuttingInventory": pin(PKG / s / f"JACKETEK_JKT-VJ-01_R2_{tag}_Cutting_and_Piece_Inventory.xlsx", f"cutting / piece inventory size {s}", True),
        "a0Pdf": pin(A0 / s / f"JACKETEK_R2_{s}_PATTERNS_A0_1TO1.pdf", f"A0 1:1 print file size {s}", True),
        "a0Plt": [pin(p, f"A0 HP-GL/2 plotter file size {s}", True) for p in sorted((A0 / s / "PLT").glob("*.plt"))],
    }
    assert garment[s]["chestCircumference"]["cm"] == round(D[s]["poms"][[p["id"] for p in D[s]["poms"]].index("B01-C")]["patternCm"], 2)
    assert D[s].get("sizeCode", "M") == s, (s, D[s].get("sizeCode"))

doc = {
    "schema": "jacketek.size-system/1",
    "generatedBy": "scripts/jacketek-grading/build_size_system.py",
    "generated": str(date.today()),
    "style": "JKT-VJ-01",
    "masterRevision": "R2-CHG07",
    "baseSize": "M",
    "sizes": SIZES,
    "status": "PROPOSED GRADED SIZE SET — digital patterns verified; NOT fit-sampled, NOT factory-approved; sew line only (seam allowance FC-01 open); "
              "rib stretch / recovery FC-10 open. Not approved for bulk cutting.",
    "gradeRules": {"perStepMm": G.RULES_MM, "engine": "scripts/jacketek-r2/r2_grade.py", "rationale": "scripts/jacketek-grading/GRADE_RULES.md",
                   "fixedOnAllSizes": ["rib visible height 5.5 cm", "collar height", "front extension and snap distance from the front edge",
                                       "pocket welt and pocket opening", "waistband front tab", "artwork sizes"],
                   "ribRule": "M rib-to-body ratio on the graded attach length (waistband 0.8508, cuff 0.7011, collar 0.9132), to 1 mm"},
    "measurementConvention": "Garment values are finished-garment targets measured on the flat pattern sew line (net). Body values are the wearer's "
                             "body. The two are never mixed: ease = garment − body.",
    "garmentDefinitions": definitions,
    "garment": garment,
    "fit": FIT,
    "body": body,
    "bodyModel": {"file": rel(SZ_DIR / "anthropometric-model.json"), "sha256": sha(SZ_DIR / "anthropometric-model.json"),
                  "chest": {k: BODY["chest"][k] for k in ("formula", "a", "b", "c")}, "chestHoldOut": BODY["chest"]["holdOut"],
                  "reachSlopeCmPerCmHeight": e_reach, "source": BODY["source"], "limitations": BODY["limitations"]},
    "ribs": ribs,
    "artwork": artwork,
    "zoneAnchors": zones,
    "files": files,
    "verification": {"file": rel(SZ_DIR / "grading-verification.json"), "sha256": sha(SZ_DIR / "grading-verification.json"), "checks": VER["checks"],
                     "failed": VER["failed"]},
    "openItems": ["Fit sample per size (at least S and XL) before production", "FC-01 seam allowance", "FC-10 rib stretch / recovery",
                  "Base-fit height 178 cm for M is an assumption until the fit sample", "Owner production approval of the graded set"],
}
doc["sha256OfContent"] = hashlib.sha256(json.dumps({**doc, "sha256OfContent": None}, sort_keys=True).encode()).hexdigest()
SZ_DIR.mkdir(parents=True, exist_ok=True)
(SZ_DIR / "size-system.json").write_text(json.dumps(doc, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")

web = {
    "_generated": "DO NOT EDIT — written by scripts/jacketek-grading/build_size_system.py from "
                  "garment-spec/JACKETEK_FACTORY_MASTER_ORIG_R2/traceability/sizing/size-system.json",
    "registrySha256OfContent": doc["sha256OfContent"],
    "masterRevision": doc["masterRevision"],
    "sizes": SIZES,
    "chart": {s: {k: garment[s][k]["cm"] for k in ("chestCircumference", "chestFlat", "acrossShoulder", "hpsLength", "sleeveLength", "cbToCuff")} for s in SIZES},
    "toleranceCm": {d["key"]: d["toleranceCm"] for d in definitions},
    "body": {s: {"chestCm": body[s]["chestCm"], "heightCm": body[s]["heightCm"]} for s in SIZES},
    "model": {"chest": {k: BODY["chest"][k] for k in ("a", "b", "c")}, "reachSlope": e_reach, "baseFitHeightCm": FIT["baseFitHeightCm"],
              "cbToCuff": reach, "profiles": FIT["profiles"], "chestSdCm": FIT["chestSdCm"], "sleeveReachToleranceCm": FIT["sleeveReachToleranceCm"],
              "alternativeThreshold": FIT["alternativeThreshold"],
              "inputRange": {"heightCm": [140, 215], "weightKg": [35, 200], "chestCm": [70, 160]}},
}
WEB.parent.mkdir(parents=True, exist_ok=True)
WEB.write_text(json.dumps(web, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
print("size-system.json + website subset written; sha", doc["sha256OfContent"][:12])
for s in SIZES:
    g = garment[s]
    print(s, {k: g[k]["cm"] for k in ("chestCircumference", "chestFlat", "acrossShoulder", "hpsLength", "sleeveLength", "cbToCuff", "bicepCircumference",
                                       "cuffOpeningRelaxed", "hemOpeningRelaxed")}, "body", body[s]["chestCm"], body[s]["heightCm"], body[s]["typicalWeightKgAtIdealHeight"])
