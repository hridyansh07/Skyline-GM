// Evaluates one plot and one building against a rule bundle. Pure and
// deterministic: no I/O, no dependencies, no LLM. Every layer applies and the
// strictest binds; each check names the rule it comes from.
import { CheckStatus, ConstraintKind, GoverningReason, GreenAreaBasis, MeasuredFrom, PublicStatus, PublicStatusCase, RuleId, Sense } from "./enums.ts";
import type { Binding, Building, Bundle, Check, Constraint, HeightPlaneCase, Limits, Options, Plot, Result, Road, Rule } from "./types.ts";

type Kind = Constraint["kind"];
type Of<K extends Kind> = Extract<Constraint, { kind: K }>;

// Areas and lengths in the law and the consultants' figures carry at most a
// few decimals; comparing at 1e-6 removes binary floating-point noise.
const EPS = 1e-6;
const r6 = (x: number) => Math.round(x * 1e6) / 1e6;
const le = (a: number, b: number) => a <= b + EPS;
const NO_PUBLIC_ROAD = "no public road";

export function isHighRiseOrExtraLarge(b: Building): boolean {
  // MR 33 cl.1: high-rise from 23.00 m; extra-large from 10,000 m² of floor area.
  return b.height >= 23 || b.floorArea >= 10000;
}

function applies(rule: Rule, b: Building): boolean {
  const a = rule.applies;
  if (a.uses && a.uses.indexOf(b.use) < 0) return false;
  if (a.highRiseOrExtraLarge && !isHighRiseOrExtraLarge(b)) return false;
  return true;
}

function find<K extends Kind>(rules: Rule[], kind: K): { rule: Rule; c: Of<K> }[] {
  return rules.filter((r) => r.constraint.kind === kind).map((r) => ({ rule: r, c: r.constraint as Of<K> }));
}

function one<K extends Kind>(rules: Rule[], kind: K): { rule: Rule; c: Of<K> } | undefined {
  return find(rules, kind)[0];
}

export function heightLimit(row: number, distance: number, slope = 2): number {
  return r6(slope * (row + distance));
}

// Retention bonus (plan cl.55): 1 m³ per `landAreaPerM3` m² of land earns
// `percentPerStep` %, proportionally above that, capped at `maxPercent`.
// Below one full step the clause grants nothing.
function retentionBonusPercent(c: Of<ConstraintKind.BonusRetention>, landArea: number, retentionM3: number): number {
  const steps = retentionM3 / (landArea / c.landAreaPerM3);
  if (steps + EPS < 1) return 0;
  return Math.min(c.maxPercent, steps * c.percentPerStep);
}

function retentionFor(c: Of<ConstraintKind.BonusRetention>, landArea: number, percent: number): number {
  if (percent <= EPS) return 0;
  return r6((Math.max(percent, c.percentPerStep) / c.percentPerStep) * (landArea / c.landAreaPerM3));
}

function roadSetbackRequired(c: Of<ConstraintKind.RoadSetback>, row: number): { required: number; from: MeasuredFrom } {
  // Para 1 (roads under 6 m: 3 m from the centre line) and para 2 bands both
  // apply; the larger centre-line distance governs.
  const band = c.bands.find((x) => (x.rowBelow === undefined || row < x.rowBelow) && (x.rowAtMost === undefined || row <= x.rowAtMost));
  if (!band) return { required: 0, from: MeasuredFrom.Boundary };
  if (band.fromCentre !== undefined) {
    const fromCentre = row < c.narrowRoadBelow ? Math.max(band.fromCentre, c.narrowFromCentre) : band.fromCentre;
    return { required: fromCentre, from: MeasuredFrom.Centre };
  }
  if (band.fractionOfRow !== undefined) return { required: r6(band.fractionOfRow * row), from: MeasuredFrom.Boundary };
  return { required: band.fromBoundary ?? 0, from: MeasuredFrom.Boundary };
}

export function evaluate(plot: Plot, b: Building, bundle: Bundle, options: Options): Result {
  const rules = bundle.rules.filter((r) => applies(r, b));
  const checks: Check[] = [];
  const add = (c: Check) => checks.push(c);
  const land = plot.landArea;
  const openSpace = b.openSpace;
  const frontRoads = plot.roads.filter((r) => r.frontage > 0);

  // ---- Zone: FAR, bonuses, OSR, green area ----
  const far = one(rules, ConstraintKind.FarBase);
  const base = far ? r6(land * far.c.ratio) : Infinity;
  const ret = one(rules, ConstraintKind.BonusRetention);
  const cap = one(rules, ConstraintKind.BonusCap);
  const capPct = cap?.c.maxPercent ?? 0;
  // Bonuses other than cl.55 need facts the inputs do not carry (affordable
  // units, public open space, park-and-ride bays, energy rating); they earn 0.
  const providedPct = Math.min(capPct, ret ? retentionBonusPercent(ret.c, land, b.retentionM3) : 0);
  const neededPct = far ? Math.max(0, (b.floorArea / base - 1) * 100) : 0;
  const maxProvided = r6(base * (1 + providedPct / 100));
  const maxFull = r6(base * (1 + capPct / 100));
  const fullRetention = ret ? retentionFor(ret.c, land, Math.min(ret.c.maxPercent, capPct)) : 0;
  const designRetention = ret ? retentionFor(ret.c, land, Math.min(neededPct, ret.c.maxPercent)) : 0;

  if (far) {
    add({
      ruleId: far.rule.id,
      status: le(b.floorArea, maxProvided) ? CheckStatus.Pass : CheckStatus.Fail,
      requirement: `floor area ≤ land × ${far.c.ratio} × (1 + bonus earned ${r6(providedPct)}%)`,
      required: maxProvided,
      actual: b.floorArea,
      sense: Sense.Max,
      detail: `base ${base} m²; FAR ${r6(b.floorArea / land)}`,
    });
  }
  if (ret && far && neededPct > EPS) {
    add({
      ruleId: ret.rule.id,
      status: le(designRetention, b.retentionM3) ? CheckStatus.Pass : CheckStatus.Fail,
      requirement: `retention ≥ 1 m³ per ${ret.c.landAreaPerM3} m² of land per ${ret.c.percentPerStep}% of bonus used (bonus used ${r6(neededPct)}%, at most ${ret.c.maxPercent}%)`,
      required: designRetention,
      actual: b.retentionM3,
      sense: Sense.Min,
      detail: `earns ${r6(providedPct)}%; full ${ret.c.maxPercent}% needs ${fullRetention} m³`,
    });
  }
  for (const nm of find(rules, ConstraintKind.BonusNotModelled)) {
    add({
      ruleId: nm.rule.id,
      status: CheckStatus.NotEvaluated,
      requirement: `bonus up to ${nm.c.maxPercent}% for ${nm.c.requires}`,
      detail: "not claimed; earns 0%",
    });
  }
  if (cap && far) {
    add({
      ruleId: cap.rule.id,
      status: le(neededPct, cap.c.maxPercent) ? CheckStatus.Pass : CheckStatus.Fail,
      requirement: `combined bonus (cl.51–56) ≤ ${cap.c.maxPercent}%`,
      required: cap.c.maxPercent,
      actual: r6(neededPct),
      sense: Sense.Max,
    });
  }

  const osr = one(rules, ConstraintKind.Osr);
  const minOsr = osr ? r6((osr.c.minPercentOfFloorArea / 100) * b.floorArea) : 0;
  if (osr) {
    add({
      ruleId: osr.rule.id,
      status: le(minOsr, openSpace) ? CheckStatus.Pass : CheckStatus.Fail,
      requirement: `open space ≥ ${osr.c.minPercentOfFloorArea}% of actual floor area`,
      required: minOsr,
      actual: openSpace,
      sense: Sense.Min,
      detail: `OSR ${r6((openSpace / b.floorArea) * 100)}%`,
    });
  }
  const green = one(rules, ConstraintKind.GreenArea);
  const greenAreaBasis = options.greenAreaBasis;
  const greenBasis = greenAreaBasis === GreenAreaBasis.BaseFloorArea ? Math.min(b.floorArea, base) : b.floorArea;
  const minGreen = green && osr ? r6((green.c.percentOfMinOpenSpace / 100) * (osr.c.minPercentOfFloorArea / 100) * greenBasis) : 0;
  if (green && osr) {
    add(
      b.greenArea === undefined
        ? { ruleId: green.rule.id, status: CheckStatus.NotEvaluated, requirement: "green area input missing", required: minGreen }
        : {
            ruleId: green.rule.id,
            status: le(minGreen, b.greenArea) ? CheckStatus.Pass : CheckStatus.Fail,
            requirement: `permeable planted area ≥ ${green.c.percentOfMinOpenSpace}% of the minimum open space on ${greenAreaBasis === GreenAreaBasis.BaseFloorArea ? "base" : "actual"} floor area (${greenBasis} m²)`,
            required: minGreen,
            actual: b.greenArea,
            sense: Sense.Min,
          },
    );
  }

  // ---- Use and size tier (plan cl.20 para 2 item 9) with road access (cl.36) ----
  const tierRule = one(rules, ConstraintKind.CondoSizeTier);
  const access = one(rules, ConstraintKind.RoadExceptionAccess);
  if (tierRule) {
    const t = tierRule.c;
    const tier = t.tiers.find((x) => b.floorArea > x.aboveArea + EPS && (x.upToArea === null || le(b.floorArea, x.upToArea)));
    if (b.floorArea <= t.baseMaxArea + EPS || !tier) {
      add({
        ruleId: tierRule.rule.id,
        status: CheckStatus.Pass,
        requirement: `condominium ≤ ${t.baseMaxArea} m² is not prohibited`,
        required: t.baseMaxArea,
        actual: b.floorArea,
        sense: Sense.Max,
      });
    } else {
      const byStation = plot.stationDistanceM !== null && le(plot.stationDistanceM, tier.stationWithinM);
      const band = access?.c.bands.filter((x) => x.minRow <= tier.minRow + EPS).sort((a, z) => z.minRow - a.minRow)[0];
      const roadOk = (r: Road) => le(tier.minRow, r.row) && (!band || (le(band.minSide, r.frontage) && le(band.otherEndMinRow, r.connectsToRow ?? 0)));
      const wideEnough = frontRoads.filter((r) => le(tier.minRow, r.row));
      const byRoad = frontRoads.some(roadOk);
      const tierName = `${tier.aboveArea}–${tier.upToArea ?? "∞"} m²`;
      add({
        ruleId: tierRule.rule.id,
        status: byStation || byRoad ? CheckStatus.Pass : CheckStatus.Fail,
        requirement: `condominium ${tierName}: on a public road with ROW ≥ ${tier.minRow} m, or within ${tier.stationWithinM} m of a station`,
        detail: `station ${plot.stationDistanceM ?? "none"} m; widest frontage road ROW ${Math.max(0, ...frontRoads.map((r) => r.row))} m${byRoad ? "" : wideEnough.length ? " (wide enough, but cl.36 access fails)" : ""}`,
      });
      if (access && band) {
        const best = wideEnough[0];
        const why = best
          ? `side on ${best.name} ${best.frontage} m (needs ${band.minSide}); onward road ${best.connectsToRow ?? "?"} m (needs ${band.otherEndMinRow})`
          : `no frontage road with ROW ≥ ${tier.minRow} m`;
        add({
          ruleId: access.rule.id,
          status: byStation ? CheckStatus.NotEvaluated : byRoad ? CheckStatus.Pass : CheckStatus.Fail,
          requirement: `road route for ROW ≥ ${band.minRow} m: plot side ≥ ${band.minSide} m on it, running on to a road ≥ ${band.otherEndMinRow} m`,
          required: band.minSide,
          actual: best?.frontage,
          sense: Sense.Min,
          detail: byStation ? `exception met through the station; road route: ${byRoad ? "also met" : why}` : why,
        });
      }
    }
  }
  for (const p of find(rules, ConstraintKind.UseProhibition)) {
    if (p.rule.id !== tierRule?.rule.id)
      add({ ruleId: p.rule.id, status: CheckStatus.NotEvaluated, requirement: `prohibited: ${p.c.prohibited}`, detail: "not a condominium use" });
  }

  // ---- Building control: FAR 10, open space on land, setbacks, frontage ----
  const far10 = one(rules, ConstraintKind.FarMaxBuildingControl);
  if (far10) {
    const max = r6(land * far10.c.ratio);
    add({
      ruleId: far10.rule.id,
      status: le(b.floorArea, max) ? CheckStatus.Pass : CheckStatus.Fail,
      requirement: `floor area ≤ land × ${far10.c.ratio}`,
      required: max,
      actual: b.floorArea,
      sense: Sense.Max,
    });
  }
  let minLand = 0;
  for (const o of find(rules, ConstraintKind.OpenSpaceOfLand)) {
    const req = r6((o.c.minPercent / 100) * land);
    minLand = Math.max(minLand, req);
    add({
      ruleId: o.rule.id,
      status: le(req, openSpace) ? CheckStatus.Pass : CheckStatus.Fail,
      requirement: `open space ≥ ${o.c.minPercent}% of land`,
      required: req,
      actual: openSpace,
      sense: Sense.Min,
      detail: `${r6((openSpace / land) * 100)}% of land`,
    });
  }
  const setback = one(rules, ConstraintKind.BoundarySetback);
  if (setback) {
    add(
      b.minBoundarySetback === undefined
        ? { ruleId: setback.rule.id, status: CheckStatus.NotEvaluated, requirement: "setback input missing", required: setback.c.min }
        : {
            ruleId: setback.rule.id,
            status: le(setback.c.min, b.minBoundarySetback) ? CheckStatus.Pass : CheckStatus.Fail,
            requirement: `outermost part ≥ ${setback.c.min} m from neighbours' land and public roads`,
            required: setback.c.min,
            actual: b.minBoundarySetback,
            sense: Sense.Min,
          },
    );
  }
  const roadSb = one(rules, ConstraintKind.RoadSetback);
  const roadSetbacks: Limits["roadSetbacks"] = [];
  if (roadSb && (b.floors > 2 || b.height > 8)) {
    for (const r of plot.roads) {
      const req = roadSetbackRequired(roadSb.c, r.row);
      roadSetbacks.push({ road: r.name, required: req.required, measuredFrom: req.from });
      if (r.buildingSetback === undefined) continue;
      const actual = req.from === MeasuredFrom.Centre ? r6(r.buildingSetback + r.row / 2) : r.buildingSetback;
      add({
        ruleId: roadSb.rule.id,
        status: le(req.required, actual) ? CheckStatus.Pass : CheckStatus.Fail,
        requirement: `building line ≥ ${req.required} m from the ${req.from === MeasuredFrom.Centre ? "centre line" : "boundary"} of ${r.name} (ROW ${r.row} m)`,
        required: req.required,
        actual,
        sense: Sense.Min,
      });
    }
  }
  const front = one(rules, ConstraintKind.Frontage);
  let frontageLimit: Limits["frontage"] = null;
  if (front) {
    const tier = front.c.tiers.find((x) => x.floorAreaUpTo === null || le(b.floorArea, x.floorAreaUpTo))!;
    frontageLimit = { minSide: tier.minSide, minRow: tier.minRow, connectMinRow: tier.connectMinRow, accessStrip: front.c.accessStripMinWidth };
    const ok = (r: Road) => le(tier.minRow, r.row) && le(tier.connectMinRow, r.connectsToRow ?? 0);
    const candidates = frontRoads.filter(ok);
    const best = (candidates.length ? candidates : frontRoads).reduce<Road | undefined>((m, r) => (!m || r.frontage > m.frontage ? r : m), undefined);
    const sideOk = !!best && candidates.indexOf(best) >= 0 && le(tier.minSide, best.frontage);
    add({
      ruleId: front.rule.id,
      status: sideOk ? CheckStatus.Pass : CheckStatus.Fail,
      requirement: `a plot side ≥ ${tier.minSide} m on a public road with ROW ≥ ${tier.minRow} m running on to a road ≥ ${tier.connectMinRow} m`,
      required: tier.minSide,
      actual: best?.frontage,
      sense: Sense.Min,
      detail: best ? `${best.name}: ROW ${best.row} m, onward ${best.connectsToRow ?? "?"} m` : "no frontage road",
    });
    if (b.fireAccessWidth !== undefined) {
      add({
        ruleId: front.rule.id,
        status: le(front.c.accessStripMinWidth, b.fireAccessWidth) ? CheckStatus.Pass : CheckStatus.Fail,
        requirement: `clear strip ≥ ${front.c.accessStripMinWidth} m from the road to the building (fire access)`,
        required: front.c.accessStripMinWidth,
        actual: b.fireAccessWidth,
        sense: Sense.Min,
      });
    }
  }
  const fos = one(rules, ConstraintKind.FrontOpenSpace);
  let frontOpen: Limits["frontOpenSpace"] = null;
  if (fos && (b.floors > 2 || b.height > 8)) {
    const minWidth = b.floors > 3 ? fos.c.minWidthOver3Floors : fos.c.minWidth;
    const fo = b.frontOpenSpace;
    const minLength = fo ? r6(fo.perimeter * fos.c.minLengthPerimeterFraction) : NaN;
    frontOpen = { minWidth, minLength };
    if (!fo) add({ ruleId: fos.rule.id, status: CheckStatus.NotEvaluated, requirement: "front open space input missing", required: minWidth });
    else {
      add({
        ruleId: fos.rule.id,
        status: le(minWidth, fo.width) ? CheckStatus.Pass : CheckStatus.Fail,
        requirement: `front open space width ≥ ${minWidth} m`,
        required: minWidth,
        actual: fo.width,
        sense: Sense.Min,
      });
      add({
        ruleId: fos.rule.id,
        status: le(minLength, fo.length) ? CheckStatus.Pass : CheckStatus.Fail,
        requirement: `front open space continuous length ≥ 1/6 of the building perimeter (${fo.perimeter} m)`,
        required: minLength,
        actual: fo.length,
        sense: Sense.Min,
      });
    }
  }

  // ---- Height plane (MR 55 cl.44–46 as amended by MR 68; BMA 2544 cl.49) ----
  // The engine derives the governing road: the public road nearest the
  // building (smallest building setback), handed to the wider road by cl.46
  // (corner) or cl.45 (flanking roads) when their conditions hold. Roads of
  // unknown public status are evaluated both ways; agreeing cases give pass or
  // fail, disagreeing ones a warning, and so does one case with no public road
  // against a pass or fail in the other.
  const planes = find(rules, ConstraintKind.HeightPlane);
  const heightPlane: HeightPlaneCase[] = [];
  const heightLimitAt: Limits["heightLimitAt"] = [];
  const points = b.heightPoints ?? [];
  const byName = new Map(plot.roads.map((r) => [r.name, r]));
  if (byName.size !== plot.roads.length) throw new Error("road names must be unique");
  const road = (name: string) => {
    const r = byName.get(name);
    if (!r) throw new Error(`no road named ${name}`);
    return r;
  };
  for (const pt of points) for (const n of Object.keys(pt.distances)) road(n);
  const flank = one(rules, ConstraintKind.HeightPlaneFlankingRoads);
  const corner = one(rules, ConstraintKind.HeightPlaneCorner);
  const wide = one(rules, ConstraintKind.HeightPlaneWideRoad);
  const unknown = plot.roads.filter((r) => r.public === PublicStatus.Unknown);
  const cases = unknown.length
    ? [
        { label: PublicStatusCase.UnknownAsPublic, assume: true },
        { label: PublicStatusCase.UnknownAsNotPublic, assume: false },
      ]
    : [{ label: PublicStatusCase.AsGiven, assume: false }];
  const isPublic = (r: Road, assume: boolean) => r.public === PublicStatus.Public || (r.public === PublicStatus.Unknown && assume);
  type Gov = { road: Road; reason: GoverningReason; nearest: Road; ignored: string[]; notes: string[] } | { error: string };
  const govern = (assume: boolean): Gov => {
    const pub = plot.roads.filter((r) => isPublic(r, assume));
    const ignored = plot.roads.filter((r) => !isPublic(r, assume)).map((r) => r.name);
    if (!pub.length) return { error: NO_PUBLIC_ROAD };
    const unranked = pub.filter((r) => r.buildingSetback === undefined);
    if (unranked.length) return { error: `no building setback for ${unranked.map((r) => r.name).join(", ")}; the nearest public road cannot be found` };
    // Nearest by building setback; on a tie the narrower road (stricter plane).
    const nearest = [...pub].sort((x, y) => x.buildingSetback! - y.buildingSetback! || x.row - y.row)[0]!;
    const notes: string[] = [];
    const cn = plot.cornerRoads;
    if (corner && cn && cn.narrower === nearest.name) {
      const w = road(cn.wider);
      const why = !isPublic(w, assume)
        ? `${w.name} is not public`
        : !(w.row > nearest.row)
          ? `${w.name} is not wider`
          : !le(cn.buildingLengthAlongNarrower, corner.c.maxLengthAlongNarrower)
            ? `length along ${nearest.name} ${cn.buildingLengthAlongNarrower} m > ${corner.c.maxLengthAlongNarrower} m`
            : "";
      if (!why) return { road: w, reason: GoverningReason.Corner, nearest, ignored, notes };
      notes.push(`cl.46 not applied: ${why}`);
    }
    const fl = plot.flankingRoads;
    if (flank && fl && fl.narrower === nearest.name) {
      const w = road(fl.wider);
      const why = !isPublic(w, assume)
        ? `${w.name} is not public`
        : !(w.row > nearest.row)
          ? `${w.name} is not wider`
          : !le(fl.spacing, flank.c.maxRoadSpacing)
            ? `roads ${fl.spacing} m apart > ${flank.c.maxRoadSpacing} m`
            : !le(fl.buildingWidthAlongWider, flank.c.maxWidthAlongWider)
              ? `width along ${w.name} ${fl.buildingWidthAlongWider} m > ${flank.c.maxWidthAlongWider} m`
              : "";
      if (!why) return { road: w, reason: GoverningReason.FlankingRoads, nearest, ignored, notes };
      notes.push(`cl.45 not applied: ${why}`);
    }
    return { road: nearest, reason: GoverningReason.NearestPublicRoad, nearest, ignored, notes };
  };
  const govs = cases.map((c) => ({ ...c, gov: govern(c.assume) }));
  // Checklist entries for the declared road pairs: did they hand the plane over?
  for (const [rule, pair, reason] of [
    [corner, plot.cornerRoads, GoverningReason.Corner],
    [flank, plot.flankingRoads, GoverningReason.FlankingRoads],
  ] as const) {
    if (!rule || !pair || !planes.length) continue;
    const lines = govs.map(({ label, gov }) => {
      const pre = label ? `${label}: ` : "";
      if ("error" in gov) return { applied: false, text: `${pre}${gov.error}` };
      if (gov.reason === reason) return { applied: true, text: `${pre}${gov.nearest.name} is nearest; ${gov.road.name} governs` };
      const note = gov.notes.find((n) => n.startsWith(reason.slice(0, 5)));
      return { applied: false, text: `${pre}${note ?? `${pair.narrower} is not the nearest public road`}` };
    });
    add({
      ruleId: rule.rule.id,
      status: lines.some((l) => l.applied) ? CheckStatus.Pass : CheckStatus.NotEvaluated,
      requirement: `${pair.narrower} → ${pair.wider}: measure from the wider road when the conditions hold`,
      detail: lines.map((l) => l.text).join(" | "),
    });
  }
  for (const p of planes) {
    // Per case: the governing road, the ROW used and the check for each point.
    type PointCheck = { status: CheckStatus; limit?: number; text: string };
    const perCase = govs.map(({ label, gov }) => {
      if ("error" in gov) return { label, error: gov.error, checks: [] as PointCheck[] };
      let row = gov.road.row;
      let reason = gov.reason;
      // BMA 2544 cl.49 para 2: within 100 m of a road ≥ 80 m wide with a
      // ≥ 12 m access to it, the height is computed from that road's width.
      if (
        p.rule.id === RuleId.Bma2544Cl49 &&
        wide &&
        plot.wideRoad &&
        le(wide.c.minRoadWidth, plot.wideRoad.row) &&
        le(plot.wideRoad.distanceM, wide.c.withinM) &&
        le(wide.c.minAccessWidth, plot.wideRoad.accessWidth)
      ) {
        row = plot.wideRoad.row;
        reason = GoverningReason.WideRoad;
      }
      heightPlane.push({ rule: p.rule.id, case: label, road: gov.road.name, row, reason, nearest: gov.nearest.name, ignoredNonPublic: gov.ignored });
      const basis = `${gov.road.name} (ROW ${row} m; ${reason}${gov.notes.length ? `; ${gov.notes.join("; ")}` : ""})`;
      const checks = points.map((pt): PointCheck => {
        const d = pt.distances[gov.road.name];
        if (d === undefined) return { status: CheckStatus.NotEvaluated, text: `no distance from this point to ${gov.road.name}` };
        const limit = heightLimit(row, d, p.c.slope);
        if (p.rule.id === planes[0]!.rule.id) heightLimitAt.push({ case: label, road: gov.road.name, distance: d, limit, label: pt.label });
        if (pt.height === undefined) return { status: CheckStatus.NotEvaluated, limit, text: "limit only" };
        if (pt.rooftopStructure && p.c.rooftopStructuresExcluded)
          return { status: CheckStatus.NotEvaluated, limit, text: "rooftop structure excluded from building height (MR 68 cl.3)" };
        return {
          status: le(pt.height, limit) ? CheckStatus.Pass : CheckStatus.Fail,
          limit,
          text: `${p.c.slope} × (${row} + ${d}) from the opposite boundary of ${basis}`,
        };
      });
      return { label, error: undefined, checks };
    });
    if (!points.some((x) => x.height !== undefined)) {
      add({
        ruleId: p.rule.id,
        status: CheckStatus.NotEvaluated,
        requirement: "no building height at a known distance",
        detail: points.length ? "limits only" : undefined,
      });
      continue;
    }
    // With unknown roads taken as not public there may be no public road and so
    // no plane; the other case (unknown roads as public) still has one, and its
    // pass or fail becomes a warning. Any other error leaves the plane unknown.
    const errors = perCase.filter((c) => c.error);
    const evaluated = perCase.filter((c) => !c.error);
    if (!evaluated.length || errors.some((c) => c.error !== NO_PUBLIC_ROAD)) {
      add({
        ruleId: p.rule.id,
        status: CheckStatus.NotEvaluated,
        requirement: "governing road",
        detail: errors.map((c) => `${c.label ? `${c.label}: ` : ""}${c.error}`).join("; "),
      });
      continue;
    }
    points.forEach((pt, i) => {
      const height = pt.height;
      if (height === undefined) return;
      const cs = evaluated.map((c) => ({ label: c.label, ...c.checks[i]! }));
      const statuses = new Set(cs.map((c) => c.status));
      const agreed: CheckStatus = statuses.size === 1 ? cs[0]!.status : statuses.has(CheckStatus.NotEvaluated) ? CheckStatus.NotEvaluated : CheckStatus.Warning;
      const status = errors.length && agreed !== CheckStatus.NotEvaluated ? CheckStatus.Warning : agreed;
      const limits = cs.map((c) => c.limit).filter((x): x is number => x !== undefined);
      const ifPublic =
        errors.length && cs[0]!.limit !== undefined ? `if unknown roads are public: limit ${cs[0]!.limit} m, margin ${r6(cs[0]!.limit - height)} m` : "";
      add({
        ruleId: p.rule.id,
        status,
        requirement: perCase
          .map((c) => {
            const pre = c.label ? `${c.label}: ` : "";
            if (c.error) return `${pre}${c.error}`;
            const pc = c.checks[i]!;
            return `${pre}height ≤ ${pc.limit ?? "?"} = ${pc.text}${perCase.length > 1 ? ` [${pc.status}]` : ""}`;
          })
          .join(" | "),
        required: limits.length ? Math.min(...limits) : undefined,
        actual: height,
        sense: Sense.Max,
        detail: [pt.label, ifPublic].filter((x) => x).join("; ") || undefined,
      });
    });
  }

  return {
    bundle: `${bundle.id}@${bundle.version}`,
    applicable: rules.map((r) => r.id),
    limits: {
      baseFloorArea: base,
      maxFloorAreaFullBonus: maxFull,
      maxFloorAreaProvidedBonus: maxProvided,
      bonusPercentProvided: r6(providedPct),
      bonusPercentNeeded: r6(neededPct),
      retentionForFullBonusM3: fullRetention,
      retentionForDesignM3: designRetention,
      minOpenSpaceOsr: minOsr,
      minOpenSpaceLand: minLand,
      minOpenSpace: Math.max(minOsr, minLand),
      minGreenArea: minGreen,
      greenAreaBasis,
      heightPlane,
      heightLimitAt,
      minBoundarySetback: setback?.c.min ?? 0,
      roadSetbacks,
      frontage: frontageLimit,
      frontOpenSpace: frontOpen,
    },
    checks,
    binding: bindingOf(checks),
  };
}

// Binding constraint: the evaluated numeric check with the least slack.
export function bindingOf(checks: Check[]): Binding | null {
  let binding: Binding | null = null;
  for (const c of checks) {
    if ((c.status !== CheckStatus.Pass && c.status !== CheckStatus.Fail) || c.required === undefined || c.actual === undefined || !c.sense) continue;
    const u = c.sense === Sense.Max ? c.actual / c.required : c.required / c.actual;
    if (!binding || u > binding.utilisation) binding = { ruleId: c.ruleId, utilisation: r6(u) };
  }
  return binding;
}
