"""Independent verification of the JACKETEK S / M / L / XL graded pattern sets (run after the size builds).

    python scripts/jacketek-grading/verify_grading.py

Reads only generated files (per size: factory-master-data.json, engineering-pattern.json, placement-original-base.json, the supplier
DXF / 1:1 sheets / inventory, the A0 verification) and compares every size with the base size M. Writes
garment-spec/JACKETEK_FACTORY_MASTER_ORIG_R2/traceability/sizing/grading-verification.json. Exit code 1 if any check fails.
"""
import hashlib
import json
import math
import sys
from pathlib import Path

import ezdxf
import pymupdf

REPO = Path(__file__).resolve().parents[2]
GS = REPO / "garment-spec"
FM = GS / "JACKETEK_FACTORY_MASTER_ORIG_R2"
PKG = GS / "JACKETEK_SUPPLIER_PACKAGE_R2" / "02_PATTERNS" / "SIZES"
A0 = GS / "JACKETEK_R2_A0_PRINT_READY" / "SIZES"
OUT = FM / "traceability" / "sizing"
SIZES = ["S", "M", "L", "XL"]
STEP = {"S": -1, "M": 0, "L": 1, "XL": 2}
sys.stdout.reconfigure(encoding="utf-8")
sys.path.insert(0, str(REPO / "scripts" / "jacketek-r2"))
import r2_grade as G  # noqa: E402

RULE = {k: v / 10 for k, v in G.RULES_MM.items()}


def tr(s):
    return FM / "traceability" if s == "M" else FM / "sizes" / s / "traceability"


def j(p):
    return json.loads(p.read_text(encoding="utf-8"))


D = {s: j(tr(s) / "factory-master-data.json") for s in SIZES}
E = {s: j(tr(s) / "engineering-pattern.json") for s in SIZES}
PL = {s: j(tr(s) / "placement-original-base.json") for s in SIZES}
POM = {s: {p["id"]: p["patternCm"] for p in D[s]["poms"]} for s in SIZES}
RES = []
GR = {}


def chk(size, name, ok, detail):
    RES.append({"size": size, "check": name, "result": "PASS" if ok else "FAIL", "detail": detail})
    print(f"{'PASS' if ok else 'FAIL'}  [{size}] {name} — {detail}")


def num(v):
    return isinstance(v, (int, float))


# ------------------------------------------------------------------ per size
GRADED = {"B01-C": "chestCircumference", "B09": "acrossShoulder", "B07": "hpsLength", "B06": "hpsLength", "B08": "hpsLength", "B14": "armholeDepth",
          "S02": "sleeveLength", "S02-E": "sleeveLength", "S10": "capHeight", "C05": "neckWidth"}
FIXED = ["R01", "S09", "C01", "C02", "P01", "P02", "P05", "F02", "F03", "F05", "F07", "B11", "C07"]
for s in ["M", "S", "L", "XL"]:
    n = STEP[s]
    M, X = POM["M"], POM[s]
    # 1 build checks of the size itself
    fails = [c["check"] for c in D[s]["checks"] if c.get("result") == "FAIL"]
    chk(s, "engineering build checks (orig_data) all pass", not fails, f"{len(D[s]['checks'])} checks; failing: {fails or 'none'}")
    # 2 grade rules
    dev = {k: round(X[k] - (M[k] + n * RULE[r]), 3) for k, r in GRADED.items()}
    tol = {k: (0.10 if k == "C05" else 0.05) for k in GRADED}
    chk(s, "graded POMs = M + step × grade rule", all(abs(dev[k]) <= tol[k] for k in dev), ", ".join(f"{k} {X[k]} ({dev[k]:+.3f})" for k in dev))
    chk(s, "S01 CB→cuff reach = M + step × (sleeve + shoulder / 2)", abs(X["S01"] - (M["S01"] + n * (RULE["sleeveLength"] + RULE["acrossShoulder"] / 2))) <= 0.05,
        f"S01 {X['S01']} (M {M['S01']})")
    chk(s, "flat chest width B01 = half of B01-C on the same line", abs(2 * X["B01"] - X["B01-C"]) <= 0.011, f"B01 {X['B01']} × 2 = {2 * X['B01']:.2f} / B01-C {X['B01-C']}")
    same = {k: (X[k], M[k]) for k in FIXED if num(X.get(k)) and num(M.get(k))}
    chk(s, "fixed POMs unchanged (rib height, collar height, pocket, front extension, snaps, shoulder drop, back neck drop)",
        all(abs(a - b) <= 0.02 for a, b in same.values()), ", ".join(f"{k} {a}" for k, (a, b) in same.items()))
    # 3 pieces complete
    pm = {p["piece"]: p for p in D["M"]["inventory"]}
    px = {p["piece"]: p for p in D[s]["inventory"]}
    sig = lambda p: (p["qty"], p["notches"], p["internalLines"], p["snaps"], p["edges"], p["mirrorOf"])
    chk(s, "cutting inventory complete (same pieces, notches, internal marks, snaps, edges as M)",
        set(pm) == set(px) and all(sig(pm[k]) == sig(px[k]) for k in pm), f"{len(px)} pieces")
    # 4 every seam: length difference (ease) = M
    sm = {(x["kind"], x.get("a"), x.get("b"), tuple(x.get("aEdges") or ()), tuple(x.get("bEdges") or ()), x.get("group")): x for x in D["M"]["seams"]}
    sx = {(x["kind"], x.get("a"), x.get("b"), tuple(x.get("aEdges") or ()), tuple(x.get("bEdges") or ()), x.get("group")): x for x in D[s]["seams"]}
    rib = lambda k: "_RIB_" in str(k[1]) or "_RIB_" in str(k[2])        # CLO rib strips: gathered by ratio → compared as a ratio below
    dd = {k: (sx[k]["diffMm"] - sm[k]["diffMm"]) for k in sm if not rib(k) and k in sx and num(sm[k].get("diffMm")) and num(sx[k].get("diffMm"))}
    rr = {k: (sx[k]["aCm"] / sx[k]["bCm"]) / (sm[k]["aCm"] / sm[k]["bCm"]) - 1 for k in sm if rib(k) and k in sx and num(sm[k].get("aCm")) and sm[k].get("bCm")}
    rbad = {k: v for k, v in rr.items() if abs(v) > 0.005 and abs(sx[k]["diffMm"] - sm[k]["diffMm"]) > 1.0}   # short segments: ≤ 1 mm absolute
    big = {f"{k[0]} {k[1]}/{k[2]}": round(v, 2) for k, v in dd.items() if abs(v) > 1.0}
    chk(s, "every sewn shell seam: length difference within 1.0 mm of M (no new mismatch)", set(sm) == set(sx) and not big,
        f"{len(dd)} seams compared, max |Δ| {max(abs(v) for v in dd.values()):.2f} mm" + (f"; over: {big}" if big else ""))
    chk(s, "every rib-strip seam (CLO collar / cuff / waistband strips): gathering ratio kept", not rbad,
        f"{len(rr)} seams; ratio within 0.5 % or |Δ| ≤ 1 mm (short collar-end segments); worst ratio change "
        f"{100 * max(abs(v) for v in rr.values()):.2f} % on a {min(sm[k]['aCm'] for k in rr):.2f} cm segment; outside: {len(rbad)}")
    cm = {(c["body"], c["sleeve"]): c for c in D["M"]["armholeCap"]}
    cx = {(c["body"], c["sleeve"]): c for c in D[s]["armholeCap"]}
    chk(s, "sleeve cap − armhole = M on all 4 armhole seams (±0.06 mm)", all(abs(cx[k]["capMinusArmholeMm"] - cm[k]["capMinusArmholeMm"]) <= 0.06 for k in cm),
        "; ".join(f"{k[0][4:-2]}/{k[1][4:-2]} arm {cx[k]['bodyMm'] / 10:.2f} cap {cx[k]['capMm'] / 10:.2f} ({cx[k]['capMinusArmholeMm']:+.2f} mm)" for k in cm))
    chk(s, "armhole notch alignment (body ↔ cap notch mismatch ≤ 3 mm)", all(abs(v) <= 3.0 for c in D[s]["armholeCap"] for v in c["notchMismatchMm"]),
        "mismatch mm " + ", ".join(str(v) for c in D[s]["armholeCap"] for v in c["notchMismatchMm"]))
    # 5 ribs
    pr = E[s]["productionRib"]
    w, c_, col = pr["waistband"], pr["cuff"], pr["collar"]
    chk(s, "rib : body ratios = M (waistband, cuff, collar ±0.003) and 5.5 cm visible height",
        abs(w["ribToBodyRatio"] - 0.8508) <= 0.003 and abs(c_["ribToBodyRatio"] - 0.7011) <= 0.003 and abs(col["ribToBodyRatio"] - 0.9132) <= 0.003
        and w["visibleHeightMm"] == 55.0 and c_["visibleHeightMm"] == 55.0,
        f"waistband {w['flatLengthMm'] / 10:.1f} / {w['bodyAttachLengthMm'] / 10:.2f} = {w['ribToBodyRatio']}; cuff {c_['flatLengthMm'] / 10:.1f} / "
        f"{c_['sleeveOpeningMm'] / 10:.2f} = {c_['ribToBodyRatio']}; collar {col['attachedLengthMm'] / 10:.1f} / {col['bodyAttachLengthMm'] / 10:.2f} = {col['ribToBodyRatio']}")
    # 6 symmetry and grain
    P = {p["jktId"]: p for p in E[s]["pieces"]}
    asym = []
    for p in E[s]["pieces"]:
        m = p.get("mirrorOf")
        if m and m in P:
            asym.append(abs(p["areaMm2"] - P[m]["areaMm2"]) / p["areaMm2"] * 100)
            asym.append(abs(p["perimeterMm"] - P[m]["perimeterMm"]) / p["perimeterMm"] * 100)
    chk(s, "left / right pieces symmetric (area and perimeter within 0.01 %)", max(asym) <= 0.01, f"{len(asym) // 2} pairs, max {max(asym):.5f} %")
    gr = [abs(math.degrees(math.atan2(p["grainLine"][1][0] - p["grainLine"][0][0], p["grainLine"][1][1] - p["grainLine"][0][1])) % 90)
          for p in E[s]["pieces"] if p.get("grainLine")]
    gr = [min(a, 90 - a) for a in gr]
    GR[s] = gr
    chk(s, "grain lines: same direction as M (≤ 0.01° change; shell pieces exactly parallel to CB / CF / sleeve centre)",
        max(abs(a - b) for a, b in zip(gr, GR["M"])) <= 0.01 and max(gr) <= 0.07, f"{len(gr)} pieces, max {max(gr):.4f}° (M {max(GR['M']):.4f}°)")
    # 7 artwork: size fixed, inside the piece, status OK, clearances
    am = {a["artworkId"]: a for a in PL["M"]["artwork"]}
    ax_ = {a["artworkId"]: a for a in PL[s]["artwork"]}
    sz = all(abs(ax_[k]["physical"]["widthCm"] - am[k]["physical"]["widthCm"]) <= 0.011 and abs(ax_[k]["physical"]["heightCm"] - am[k]["physical"]["heightCm"]) <= 0.011 for k in am)
    chk(s, "artwork sizes identical to M (anchors move, artwork is not scaled)", set(am) == set(ax_) and sz, f"{len(ax_)} artworks")
    clr = {k: min(c["distanceCm"] for c in a["clearance"]) for k, a in ax_.items()}
    clr_m = {k: min(c["distanceCm"] for c in a["clearance"]) for k, a in am.items()}
    rule = PL[s].get("clearanceRuleCm") or 2.0
    chk(s, f"artwork inside its piece, status OK, every seam clearance ≥ the {rule} cm rule (fixed-size artwork: clearance follows the size)",
        all(a["insidePiece"] and a["status"] == "OK" for a in ax_.values()) and all(v >= rule for v in clr.values()),
        ", ".join(f"{k[:6]} {clr[k]:.2f} (M {clr_m[k]:.2f})" for k in clr))
    chest = [a for a in ax_.values() if a["zone"] in ("leftChest", "rightChest")]
    want = (G.C7.TARGETS["patchCentreBelowHpsMm"] + n * G.RULES_MM["patchBelowHps"]) / 10
    chk(s, f"chest patches {want:.2f} cm below the front HPS, mirrored about CF within 0.5 cm",
        len(chest) == 2 and all(abs(a["physical"]["centreCm"]["y"] - want) < 0.006 for a in chest)
        and abs(abs(chest[0]["physical"]["centreCm"]["x"]) - abs(chest[1]["physical"]["centreCm"]["x"])) <= 0.5,
        "; ".join(f"{a['artworkId'][:6]} x {a['physical']['centreCm']['x']:.2f} y {a['physical']['centreCm']['y']:.2f}" for a in chest))
    # 8 supplier DXF: geometry = engineering pattern, size label, rib blocks
    tag = f"SIZE-{s}"
    dxf = PKG / s / f"JACKETEK_JKT-VJ-01_R2_{tag}_Production_Pattern.dxf"
    doc = ezdxf.readfile(dxf)
    worst, labels, nblk = 0.0, set(), 0
    for blk in doc.blocks:
        if blk.name.startswith("*"):
            continue
        nblk += 1
        jid = blk.name + "_M"
        for e in blk:
            if e.dxftype() == "TEXT" and e.dxf.text.startswith("SIZE:"):
                labels.add(e.dxf.text)
        if jid in P:
            poly = [e for e in blk if e.dxftype() == "POLYLINE" and e.dxf.layer == "14"][0]
            pts = [(v.dxf.location.x, v.dxf.location.y) for v in poly.vertices]
            ref = [tuple(q) for ed in P[jid]["edges"] for q in ed["points"][:-1]]
            worst = max(worst, max(math.dist(a, b) for a, b in zip(pts, ref)))
    chk(s, "supplier DXF: every cut-piece sew line = graded engineering geometry; every block labelled with this size",
        worst < 0.01 and labels == {f"SIZE: {s}"} and nblk == 12, f"{nblk} blocks (9 cut + 3 rib), max deviation {worst:.5f} mm, labels {sorted(labels)}")
    rb = {b.name: b for b in doc.blocks if b.name in ("JKT_WB_RIB", "JKT_CUFF_RIB", "JKT_COLLAR_RIB")}
    wlen = max(v.dxf.location.x for v in [e for e in rb["JKT_WB_RIB"] if e.dxftype() == "POLYLINE"][0].vertices) - \
        min(v.dxf.location.x for v in [e for e in rb["JKT_WB_RIB"] if e.dxftype() == "POLYLINE"][0].vertices)
    chk(s, "DXF waistband rib block length = size rib spec", abs(wlen - w["flatLengthMm"]) < 0.01, f"{wlen:.2f} mm (spec {w['flatLengthMm']})")
    sheets = PKG / s / f"JACKETEK_{tag}_Pattern_Sheets_1to1.pdf"
    txt = " ".join(pg.get_text() for pg in pymupdf.open(sheets))
    chk(s, "1:1 pattern sheets: 8 pages, this size printed, SEW LINE ONLY / NOT CUT-READY",
        len(pymupdf.open(sheets)) == 8 and f"SIZE {s}" in txt and "NOT CUT-READY" in txt and all(f"SIZE {o}" not in txt for o in SIZES if o != s),
        sheets.name)
    a0 = j(A0 / s / "a0-verification.json")
    chk(s, "A0 PDF + PLT verified at 1:1 against this size's DXF", a0["allPass"] and str(dxf.relative_to(REPO)).replace("\\", "/") ==
        j(A0 / s / "a0-layout.json")["dxf"].replace("\\", "/"), f"worst PDF {a0['worstPdfMm']} mm, PLT {a0['worstPltMm']} mm")

# ------------------------------------------------------------------ across sizes
for k in ["B01-C", "B03", "B09", "B07", "B06", "B14", "B16", "S11", "S04", "S02-E", "S01", "B12", "B13", "C03", "S06", "S07"]:
    inc = [round(POM[b][k] - POM[a][k], 2) for a, b in zip(SIZES, SIZES[1:])]
    chk("S–XL", f"{k}: increases every size, smooth (increments within 0.15 cm)", all(i > 0 for i in inc) and max(inc) - min(inc) <= 0.15, f"increments {inc}")
hashes = {s: hashlib.sha256((PKG / s / f"JACKETEK_JKT-VJ-01_R2_SIZE-{s}_Production_Pattern.dxf").read_bytes()).hexdigest() for s in SIZES}
chk("S–XL", "four distinct size DXFs (no size reuses another size's file)", len(set(hashes.values())) == 4, ", ".join(f"{s} {h[:12]}" for s, h in hashes.items()))

OUT.mkdir(parents=True, exist_ok=True)
fail = [r for r in RES if r["result"] != "PASS"]
(OUT / "grading-verification.json").write_text(json.dumps({"allPass": not fail, "checks": len(RES), "failed": len(fail), "results": RES,
                                                           "dxfSha256": hashes}, indent=1, ensure_ascii=False), encoding="utf-8")
print(f"{len(RES)} checks · FAIL {len(fail)}")
sys.exit(1 if fail else 0)
