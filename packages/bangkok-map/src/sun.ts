import { ShadowDay } from "./enums";
import { colors } from "./palette";

const radians = Math.PI / 180;

export const shadowDays: ShadowDay[] = [ShadowDay.JuneSolstice, ShadowDay.DecemberSolstice];
export const shadowDayLabels: { [D in ShadowDay]: string } = {
  [ShadowDay.JuneSolstice]: "21 Jun",
  [ShadowDay.DecemberSolstice]: "21 Dec",
};
export const shadowDayColors: { [D in ShadowDay]: string } = {
  [ShadowDay.JuneSolstice]: colors.shadowJune,
  [ShadowDay.DecemberSolstice]: colors.shadowDecember,
};

export interface SunPosition {
  east: number; // components of the unit vector toward the sun
  north: number;
  up: number;
  azimuth: number; // degrees clockwise from true north
  altitude: number; // degrees above the horizon
}

// NOAA's fractional-year approximation, evaluated at the day's start. Bangkok
// keeps UTC+7 all year, so the clock meridian is 105° E.
export function sunPosition(options: { day: ShadowDay; minutes: number; latitude: number; longitude: number }): SunPosition {
  const { day, minutes, latitude, longitude } = options;
  const year = (2 * Math.PI * (day - 1)) / 365;
  const equationOfTime =
    229.18 * (0.000075 + 0.001868 * Math.cos(year) - 0.032077 * Math.sin(year) - 0.014615 * Math.cos(2 * year) - 0.040849 * Math.sin(2 * year));
  const declination =
    0.006918 -
    0.399912 * Math.cos(year) +
    0.070257 * Math.sin(year) -
    0.006758 * Math.cos(2 * year) +
    0.000907 * Math.sin(2 * year) -
    0.002697 * Math.cos(3 * year) +
    0.00148 * Math.sin(3 * year);
  const hourAngle = ((minutes + equationOfTime + 4 * (longitude - 105)) / 4 - 180) * radians;
  const phi = latitude * radians;
  const east = -Math.cos(declination) * Math.sin(hourAngle);
  const north = Math.cos(phi) * Math.sin(declination) - Math.sin(phi) * Math.cos(declination) * Math.cos(hourAngle);
  const up = Math.sin(phi) * Math.sin(declination) + Math.cos(phi) * Math.cos(declination) * Math.cos(hourAngle);
  return {
    east,
    north,
    up,
    azimuth: (((Math.atan2(east, north) / radians) % 360) + 360) % 360,
    altitude: Math.asin(Math.max(-1, Math.min(1, up))) / radians,
  };
}

const svgNS = "http://www.w3.org/2000/svg";
const chartRadius = 50;

function node(name: string, attributes: Record<string, string | number>, text?: string) {
  const element = document.createElementNS(svgNS, name);
  for (const key of Object.keys(attributes)) element.setAttribute(key, String(attributes[key]));
  if (text) element.textContent = text;
  return element;
}

// Where a sun position falls on a plan-view sky chart: zenith at the centre, horizon on the rim, north up.
function plot({ azimuth, altitude }: SunPosition): [number, number] {
  const r = (chartRadius * (90 - altitude)) / 90;
  const a = azimuth * radians;
  return [r * Math.sin(a), -r * Math.cos(a)];
}

// Draws the sun's path on each day and its position at `minutes` into a 112-unit square SVG.
export function drawSunChart(options: { svg: SVGSVGElement; latitude: number; longitude: number; minutes: number; visible: (day: ShadowDay) => boolean }) {
  const { svg, latitude, longitude, minutes, visible } = options;
  const parts: Element[] = [
    node("circle", { r: chartRadius, class: "horizon" }),
    node("circle", { r: (chartRadius * 2) / 3, class: "ring" }),
    node("circle", { r: chartRadius / 3, class: "ring" }),
    node("text", { x: 0, y: -chartRadius - 1.5, class: "compass" }, "N"),
    node("text", { x: chartRadius + 3.5, y: 2, class: "compass" }, "E"),
    node("text", { x: 0, y: chartRadius + 5.5, class: "compass" }, "S"),
    node("text", { x: -chartRadius - 3.5, y: 2, class: "compass" }, "W"),
  ];
  for (const day of shadowDays) {
    const points: string[] = [];
    for (let m = 300; m <= 1200; m += 6) {
      const at = sunPosition({ day, minutes: m, latitude, longitude });
      if (at.altitude > 0)
        points.push(
          plot(at)
            .map((v) => v.toFixed(2))
            .join(","),
        );
    }
    const shown = visible(day);
    parts.push(node("polyline", { points: points.join(" "), stroke: shadowDayColors[day], class: `path${shown ? "" : " off"}` }));
    const now = sunPosition({ day, minutes, latitude, longitude });
    if (shown && now.altitude > 0) {
      const [x, y] = plot(now);
      parts.push(node("circle", { cx: x.toFixed(2), cy: y.toFixed(2), r: 4.2, fill: shadowDayColors[day], class: "sun" }));
    }
  }
  svg.replaceChildren(...parts);
}

const compassPoints = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
export const compass = (azimuth: number) => compassPoints[Math.round(azimuth / 45) % 8]!;
