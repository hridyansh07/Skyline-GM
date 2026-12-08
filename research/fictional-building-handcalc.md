# Fictional building: hand calculation (blind test of the พ.3 engine)

Written by hand in the Claude Code session on 2026-12-08, before the engine's derived-road version (Q3) existed. The parameters come from the law text quoted in the rule bundle, not from engine code. All numbers are worked here first; the engine run is compared against them afterwards.

## Inputs

**Plot:** zone พ.3-27 (any พ.3 area; FAR and OSR are the same for all), 80 m × 80 m, **land 6,400 m²**.

| Road | ROW | Public | Plot side on it | Building to road boundary | Connects to |
|---|---|---|---|---|---|
| R1 Main Road (south side) | 24.00 m | yes | 80 m | 28.00 m | a 30 m road |
| R2 Side Soi (east side) | 8.00 m | yes | 80 m | 8.00 m | R1 (24 m) |

- R1 and R2 meet at the plot's south-east corner: a corner of two unequal public roads.
- Nearest mass-transit platform edge: **420 m**.

**Building:**

| Item | Value |
|---|---|
| Use | condominium |
| Total floor area | 50,000 m² |
| Height (ground to roof deck) | 100.00 m, 32 floors |
| Tower footprint | 57.50 m (along R1) × 45.00 m (along R2) = 2,587.50 m²; perimeter 205.00 m |
| Setbacks | south 28.00 (R1), east 8.00 (R2), west 80 − 8 − 57.5 = 14.50, north 80 − 28 − 45 = 7.00. **Minimum 7.00** |
| Length along the narrower road (R2) | 45.00 m |
| Open space | 6,400 − 2,587.5 = 3,812.50 m² |
| Permeable green area | 1,200 m² |
| Rainwater retention | 300 m³ |
| Front open space (on R1) | 12 m wide, 40 m long |
| Rooftop structures | none |

## Expected results (default options: green area on actual floor area)

| # | Rule | Working | Limit | Provided | Result |
|---|---|---|---|---|---|
| 1 | Plan cl.20 para 2 (9), condo size tier | 50,000 > 10,000 → needs ROW ≥ 30 m (best road is 24 ✗) **or** within 500 m of a station (420 ✓) | — | station 420 m | PASS (station route) |
| 2 | Plan cl.36 | applies to the road route only; the use qualifies by the station route | — | — | no fail |
| 3 | Plan cl.20 para 3 (1), base floor area | 6,400 × 7 | **44,800.00** | — | — |
| 4 | Plan cl.55, retention bonus | 1 m³ per 50 m² of land = 128 m³ per 5%. Bonus = 300 / 128 × 5 | **11.71875 %** | — | — |
| 5 | cl.55, max floor area with the provided bonus | 44,800 × 1.1171875 | **50,050.00** | 50,000 | PASS |
| 6 | cl.55/57, max floor area with the full bonus | 44,800 × 1.20; needs 4 × 128 = **512 m³** | **53,760.00** | — | — |
| 7 | cl.55, bonus needed for the design | (50,000 / 44,800 − 1) × 100 | **11.6071 %** | — | — |
| 8 | cl.55, retention needed for the design | 11.6071 / 5 × 128 | **297.1429 m³** | 300 | PASS |
| 9 | MR 33 cl.5, FAR ≤ 10 | 50,000 / 6,400 | 10 | **7.8125** | PASS |
| 10 | Plan cl.20 para 3 (2), OSR 4.5% | 0.045 × 50,000 | **2,250.00** | 3,812.50 | PASS |
| 11 | Plan cl.20 para 3 (2), green area, actual basis | 0.5 × 2,250 | **1,125.00** | 1,200 | PASS |
| 11b | same, base basis (option) | 0.5 × 0.045 × min(50,000, 44,800) | **1,008.00** | 1,200 | PASS |
| 12 | MR 33 cl.6 / BMA cl.52(1), 30% of land | 0.30 × 6,400 | **1,920.00** | 3,812.50 | PASS |
| 13 | MR 33 cl.1, scope | high-rise (100 ≥ 23 m) and extra-large (≥ 10,000 m²) | — | — | MR 33 applies |
| 14 | MR 33 cl.2, frontage | > 30,000 m² → side ≥ 12 m on a road ≥ 18 m, connecting to a road ≥ 18 m | 12 / 18 / 18 | R1: 80 / 24 / 30 | PASS |
| 15 | MR 33 cl.4, boundary setback | — | 6.00 | 7.00 | PASS |
| 16 | BMA cl.50, R1 (24 m > 20 m) | ≥ 2 m from the boundary | 2.00 | 28.00 | PASS |
| 17 | BMA cl.50, R2 (8 m < 10 m; para 1 n/a since ≥ 6 m) | ≥ 6 m from the centre line = 6 − 8/2 | 2.00 from the boundary | 8.00 | PASS |
| 18 | BMA cl.52(6), front open space | > 3 floors → width ≥ 12; length ≥ 205 / 6 | 12 / **34.1667** | 12 / 40 | PASS |
| 19 | Governing road for the height plane | Nearest public road = R2 (8 < 28). Corner of unequal roads; length along R2 45 ≤ 60 → MR 55 cl.46 → **R1 governs** (also for BMA cl.49, read subject to MR 55 under BCA s.10(1)) | — | — | R1, reason cl.46 |
| 20 | MR 55 cl.44 / BMA cl.49, height at the wall nearest R1 | 2 × (24 + 28) | **104.00** | 100.00 | PASS |
| 21 | Binding constraint (highest utilisation) | floor area 50,000 / 50,050 = 99.90%; height 100 / 104 = 96.15%; green 1,125 / 1,200 = 93.75%; OSR 2,250 / 3,812.5 = 59.0%. **Missed by hand:** the fire-access strip (12 / 12) and the front open space width (12 / 12) are exactly at their minimums, 100% | — | — | **MR 33 cl.2 at 100%** (hand calc originally said the floor-area bonus; corrected after the engine run) |

**Overall: PASS, no warnings.**

## Variants (one change each from the base case)

| Variant | Change | Hand result |
|---|---|---|
| V1 | length along R2 = 60.01 m | cl.46 is not available, so R2 (nearest public) governs: limit 2 × (8 + 8) = **32.00** < 100 → **FAIL** MR 55 cl.44 (and BMA cl.49) |
| V2 | green area = 1,100 m² | actual basis: needs 1,125 → **FAIL** green. With `greenAreaBasis: base-floor-area`: needs 1,008 → PASS |
| V3 | retention = 297 m³ | bonus 297 / 128 × 5 = 11.6015625% → max 44,800 × 1.116015625 = **49,997.50** < 50,000 → **FAIL** cl.55 / FAR |
| V4 | station at 500.01 m | > 500 m and R1 is 24 < 30 → **FAIL** plan cl.20 (9) |
| V5 | R2 public = false, length along R2 = 70 m | R2 is ignored; R1 is the nearest public road → limit **104.00** → PASS |
| V6 | R2 public = "unknown", length along R2 = 70 m | as public: R2 governs, 32.00 → fail; as non-public: R1 governs, 104.00 → pass → **WARNING** |

## Engine run (2026-12-08, engine at 15daf16, bundle 1.2.0)

Encoded as `packages/engine/golden/fict-*.json` (8 fixtures). `pnpm golden`: 34 fixtures, 101 pass, 0 fail, 1 documented gap (the Knightsbridge BMA letter, pre-existing).

- **Matches:** every hand value matches the engine: 20 limits and 2 governing roads on the base case, plus every variant's outcome and value.
- **Difference 1 (hand-calc error):** the binding constraint is MR 33 cl.2 at 100% (the 12 m access strip is exactly at minimum), not the floor-area bonus.
- **Difference 2 (extra, consistent):** V4 also fails plan cl.36. With the station route gone, the road route is evaluated, and Main Road (24 m) is below the 30 m band.
