import { CheckStatus, GoldenFixture, type Building, type Options, type Plot, type Result } from "@gm-bangkok/sdk";
import Polygon from "ol/geom/Polygon.js";
import knightsbridge from "../../engine/golden/knightsbridge-prime-onnut.json";
import life from "../../engine/golden/life-rama4-asoke.json";
import niche from "../../engine/golden/niche-pride-taopoon.json";
import lifeMap from "../fixtures/life-rama4-asoke-map.json";
import { BuildingType } from "./enums";
import type { Design, PlotOverrides } from "./plot-sdk";

type Expectation = { quantity: string; expected: number | string; tol: number; gap?: string };
type Golden = { plot: Plot; building: Building; options: Options; expect: Expectation[] };

export interface ReferenceCase {
  id: GoldenFixture;
  label: string;
  note: string;
  source: { polygon: Polygon } | { measurements: Plot; fixtureId: GoldenFixture };
  buildingType: BuildingType;
  design: Design;
  overrides: PlotOverrides;
  compare(result: Result): { quantity: string; expected: number | string; actual: number | string | undefined; tol: number; result: string }[];
}

// The golden runner uses these same quantity keys and tolerances. At a roof
// distance, all public-status cases must agree before there is a numeric limit.
function readQuantity(result: Result, quantity: string): number | string | undefined {
  if (quantity.startsWith("heightLimitAt:")) {
    const distance = Number(quantity.split(":")[1]);
    const limits = [...new Set(result.limits.heightLimitAt.filter((point) => point.distance === distance).map((point) => point.limit))];
    return limits.length === 1 ? limits[0] : undefined;
  }
  if (quantity.startsWith("governing:")) {
    return result.limits.heightPlane
      .filter((plane) => plane.rule === quantity.slice("governing:".length))
      .map((plane) => `${plane.case ? `${plane.case}: ` : ""}${plane.road} (${plane.reason})`)
      .join("; ");
  }
  if (quantity.startsWith("check:")) {
    const [, rule, field] = quantity.split(":");
    if (field === "required" || field === "actual") return result.checks.find((check) => check.ruleId === rule && check[field] !== undefined)?.[field];
  }
  const value = quantity.split(".").reduce<unknown>((value, key) => (value as Record<string, unknown> | null)?.[key], result.limits);
  return typeof value === "number" ? value : undefined;
}

function reference({
  id,
  label,
  note,
  golden,
  mapped,
}: {
  id: GoldenFixture;
  label: string;
  note: string;
  golden: Golden;
  mapped?: { polygon: Polygon; overrides: PlotOverrides };
}): ReferenceCase {
  return {
    id,
    label,
    note,
    source: mapped ? { polygon: mapped.polygon } : { measurements: golden.plot, fixtureId: id },
    buildingType: BuildingType.Condo,
    design: { building: golden.building },
    overrides: { ...mapped?.overrides, greenAreaBasis: golden.options.greenAreaBasis },
    compare(result) {
      const flagged = result.checks.filter(({ status }) => status === CheckStatus.Fail || status === CheckStatus.Warning);
      const summary = flagged.length ? flagged.map(({ ruleId, status }) => `${ruleId}: ${status}`).join("; ") : "0 fail, 0 warning";
      return [
        { quantity: "All checks", expected: "0 fail, 0 warning", actual: summary, tol: 0, result: flagged.length ? "FAIL" : "PASS" },
        ...golden.expect.map(({ quantity, expected, tol, gap }) => {
          const actual = readQuantity(result, quantity);
          const matches = typeof expected === "number" ? typeof actual === "number" && Math.abs(actual - expected) <= tol + 1e-9 : actual === expected;
          return { quantity, expected, actual, tol, result: matches ? "PASS" : gap ? `GAP: ${gap}` : "FAIL" };
        }),
      ];
    },
  };
}

const approved = life as Golden;
const [rama, soi] = approved.plot.roads;

export const lifeReference = reference({
  id: GoldenFixture.LifeRama4Asoke,
  label: "Life Rama 4–Asoke",
  note: "Mapped plot proxy with EIA measurements, including Rama IV’s confirmed 30 m ROW. Two mapped roads outside the EIA frontage list are excluded.",
  golden: approved,
  mapped: {
    polygon: new Polygon([lifeMap.plot]),
    overrides: {
      landArea: approved.plot.landArea,
      stationDistanceM: approved.plot.stationDistanceM,
      roads: {
        "road-95841-0": { include: false },
        "road-96680-0": { include: false },
        [lifeMap.rama4Id]: rama!,
        [lifeMap.soiId]: soi!,
      },
      cornerRoads: approved.plot.cornerRoads,
    },
  },
});

export const referenceCases = [
  lifeReference,
  reference({
    id: GoldenFixture.KnightsbridgePrimeOnnut,
    label: "Knightsbridge Prime Onnut",
    note: "Published EIA measurements only (พ.3-31). The map snapshot has no geometry for this site.",
    golden: knightsbridge as Golden,
  }),
  reference({
    id: GoldenFixture.NichePrideTaopoon,
    label: "Niche Pride Taopoon",
    note: "Published EIA measurements only (พ.3-6). The map snapshot has no geometry for this site.",
    golden: niche as Golden,
  }),
];
