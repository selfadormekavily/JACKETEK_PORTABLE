# JACKETEK JKT-VJ-01 — size grading S / M / L / XL (2026-12-09)

Status: **PROPOSED**. The digital patterns of all four sizes are generated and verified (97 checks). No size has been fit-sampled or factory-approved. All patterns are the sew line only (seam allowance FC-01 is open), and the rib knit is not validated (FC-10). Not approved for bulk cutting.

## 1. Base size

M is **R2-CHG07**: the CHG-05 baseline plus the controlled chest enlargement. Its key measurements are chest 119.00 cm, shoulder 51.00 cm, HPS length 68.71 cm and sleeve 61.0 cm. The base size is never changed by grading. S, L and XL are M plus one displacement field, `scripts/jacketek-r2/r2_grade.py`. That field is composed after CHG-07 in the same build (`r2_build.py --size S|L|XL`), so the following move together:
- outlines
- notches
- internal marks
- snaps
- the website artwork zone anchors

## 2. Grade rules per size step

| Measurement | Grade / step | S | M | L | XL | Why |
|---|---|---|---|---|---|---|
| Chest circumference B01-C | 6.0 cm | 113.0 | 119.0 | 125.0 | 131.0 | Image 3 S→XL averages +3 cm flat (= 6 cm round) per size; its S, L and XL (112 / 124 / 130) lie within 1 cm of this grade. 6 cm is within the 5–8 cm of common men's jacket grades (2–3 in). |
| Shoulder width B09 | 1.5 cm | 49.5 | 51.0 | 52.5 | 54.0 | About one quarter of the chest grade (the usual proportion of shoulder to chest growth). Image 3 averages 2 cm with an irregular M→L step of 0. |
| Neck width C05 (HPS–HPS) | 0.5 cm | 19.09 | 19.59 | 20.09 | 20.59 | A small neck grade keeps the collar proportion. The collar rib follows the neck seam at the M ratio. |
| Armhole depth B14 | 0.7 cm | 29.58 | 30.28 | 30.98 | 31.68 | Moves the underarm down with the body size. The cap is re-solved (see below). |
| Back length from HPS B07 | 2.5 cm | 66.21 | 68.71 | 71.21 | 73.71 | Image 3 averages 3 cm per size; common jacket length grades are 1.5–2.5 cm. 2.5 cm keeps the short varsity proportion. |
| Sleeve SP→cuff edge S02-E | 1.0 cm | 60.0 | 61.0 | 62.0 | 63.0 | Image 3 grades its sleeve exactly 1 cm per size. Arm reach grows about 0.45 cm per cm of height (ANSUR II). |
| CB→cuff S01 (sleeve + ½ shoulder) | 1.75 cm | 84.75 | 86.5 | 88.25 | 90.0 | Result of the two rules above, matching a height step of about 3.9 cm per size. |
| Sleeve cap height S10 | 0.4 cm | 9.71 | 10.11 | 10.51 | 10.91 | |
| Sleeve width at cuff seam (round) | 1.0 cm | 28.96 | 29.96 | 30.96 | 31.96 | |
| Cap halves | solved | | | | | Cap − armhole is kept at the M value on all 4 armhole seams (front −2.99 mm, back −0.36 mm). The bicep follows: 47.0 / 48.7 / 50.3 / 52.0 cm. |
| Chest-patch centre below HPS | 0.5 cm | 19.5 | 20.0 | 20.5 | 21.0 | About the armhole-depth proportion. Across the chest, the patch moves with the field, proportional to its distance from CF. Patch sizes are unchanged. |

How the field distributes the grade:
- **Width:** below the underarm, each side seam edge moves out by ¼ of the chest grade, proportional to the distance from CB / CF. As a result, the hem grows by its own proportion (B03 +2.76 cm flat per size) and the grain lines stay parallel. Above the underarm, the width blends to the shoulder rule at the shoulder point and to the neck rule at the HPS.
- **Length:** everything above the underarm level rises by the armhole-depth grade. Below the underarm, the extra length is distributed linearly down to the hem.
- **Fixed parts:** pocket welt boxes move rigidly with the field at their centre. The CF extension and front edge do not grade sideways.

Fixed on every size:
- rib visible height (5.5 cm)
- collar height
- front extension, and the snap distance from the front edge
- pocket welt and pocket opening length
- the waistband front tabs
- every artwork size: artwork is not scaled, only its anchor moves

## 3. Ribs per size

Each size keeps the M rib-to-body ratios. They are applied to the graded attach lengths and rounded to 1 mm, because rib is knitted to size and the factory converts lengths to stitch counts.

| | S | M | L | XL |
|---|---|---|---|---|
| Waistband rib, relaxed (tab to tab) / shell attach | 82.6 / 97.07 | 87.0 / 102.25 | 91.4 / 107.44 | 95.8 / 112.63 |
| Waistband rib : body (attach stretch) | 0.8509 (17.5 %) | 0.8508 (17.5 %) | 0.8507 (17.6 %) | 0.8506 (17.6 %) |
| Cuff rib, relaxed ring (×2) / sleeve opening | 20.3 / 28.95 | 21.0 / 29.95 | 21.7 / 30.95 | 22.4 / 31.95 |
| Cuff stretch needed for a 26 cm hand passage | 28.1 % | 23.8 % | 19.8 % | 16.1 % |
| Collar rib attached edge / neck seam | 40.3 / 44.10 | 41.0 / 44.89 | 41.7 / 45.69 | 42.5 / 46.49 |
| Visible rib height (all) | 5.5 | 5.5 | 5.5 | 5.5 |

Exact values per size are in `garment-spec/JACKETEK_FACTORY_MASTER_ORIG_R2/traceability/sizing/size-system.json` → `ribs`. The knit stretch and recovery of every size depend on the FC-10 test.

## 4. Standards and references (what they do and do not say)

- **EN 13402-3 / ISO 8559-1 / ISO 8559-2 / ISO 8559-3** define how to measure the **body**, which body dimension designates a size (chest girth is the primary dimension for men's jackets), and how to build body tables and intervals statistically.
  - They do **not** prescribe finished-garment measurements or grade rules. No single international jacket size chart exists.
  - JACKETEK therefore designates sizes by body chest range (section 5) and documents its own garment grade (section 2).
- **ASTM D6240 / D6240M** gives men's body measurement tables as a design baseline. It says ease, fabric, style and fit must be added by the designer.
- **Image 3** (the owner's reference chart: XS–4XL; flat chest, shoulder, sleeve and jacket length; "measurements approximate, may vary 2–5 cm") is used for the size-to-size progression only.
  - Its M (flat 61, shoulder 50, length 68, sleeve 51) is not adopted: the JACKETEK M is the approved R2-CHG07 pattern.
  - Its sleeve value (51) uses a different measuring convention. It is about 10 cm shorter than SP→cuff, so it is probably measured from a dropped shoulder seam.
  - Its steps are irregular (M→L chest +1, shoulder 0, length +4), so they were averaged S→XL.
- **ANSUR II** (U.S. Army 2012, 4,082 men, public data) is used for the body model only (`fit_ansur.py` → `anthropometric-model.json`):
  - chest ≈ e^4.9488 · W^0.5102 · H^−0.4940; hold-out SD 3.2 cm, mean absolute error 2.5 cm
  - arm reach grows 0.453 cm per cm of height

## 5. Body (wearer) table — separate from the garment

The table is for the regular / relaxed fit at 20 cm ideal chest ease. The S lower limit and the XL upper limit are set where the ease leaves 14–26 cm.

| Size | Body chest (cm) | Height guidance (cm) | Typical weight at the ideal height (kg) |
|---|---|---|---|
| S | 87–96 | 169–180 | 57–70 |
| M | 96–102 | 172–184 | 71–80 |
| L | 102–108 | 176–187 | 82–91 |
| XL | 108–117 | 180–191 | 93–109 |

- Height guidance comes from sleeve reach (±2.5 cm absorbed by the knitted cuff).
- Weights are informative only: they are model values at the ideal height, not limits.
- Base-fit height of M = 178 cm. This is an assumption until the fit sample.

## 6. Open before production

1. Fit sample of at least S and XL (and M).
2. FC-01 seam allowance.
3. FC-10 rib stretch / recovery test.
4. Owner production approval of the graded set.
5. Strike-off of artwork on the S and XL panels: artwork is fixed-size, so its clearance changes with the size (all ≥ the 2.0 cm rule).
