import { LandmarkStatus } from "./enums";
import { colors } from "./palette";

// Inline SVG icons shared by the 2D map (as images), the skyline (as sprite
// textures) and the HTML labels. They are fixed strings, safe as innerHTML.

// A generic metro symbol: a train front on an indigo tile. Not the MRT logo.
export const mrtIcon =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24">` +
  `<rect x="1" y="1" width="22" height="22" rx="6" fill="${colors.transit}" stroke="#fff" stroke-width="1.6"/>` +
  `<path d="M8.2 5h7.6A2.2 2.2 0 0 1 18 7.2v7.1a2.6 2.6 0 0 1-2.6 2.6H8.6A2.6 2.6 0 0 1 6 14.3V7.2A2.2 2.2 0 0 1 8.2 5Z" fill="#fff"/>` +
  `<rect x="8" y="7" width="8" height="4.2" rx="1" fill="${colors.transit}"/>` +
  `<circle cx="9.4" cy="14" r="1.15" fill="${colors.transit}"/><circle cx="14.6" cy="14" r="1.15" fill="${colors.transit}"/>` +
  `<path d="m8.6 17.2-1.7 2.4m8.5-2.4 1.7 2.4" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/></svg>`;

// A padlock on a brass disc: fixed reference data that cannot be edited.
const lockIcon =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24">` +
  `<circle cx="12" cy="12" r="11" fill="${colors.landmark}" stroke="#fff" stroke-width="1.6"/>` +
  `<path d="M9 10.5V9a3 3 0 0 1 6 0v1.5" fill="none" stroke="#fff" stroke-width="1.7"/>` +
  `<rect x="7.5" y="10.5" width="9" height="7" rx="1.4" fill="#fff"/><circle cx="12" cy="13.6" r="1.1" fill="${colors.landmark}"/></svg>`;

// A rosette with a check: locked, and reconciled with public figures.
const sealIcon =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24">` +
  `<path d="M12 1.2l2.3 1.7 2.8-.4 1.1 2.6 2.6 1.1-.4 2.8 1.7 2.3-1.7 2.3.4 2.8-2.6 1.1-1.1 2.6-2.8-.4L12 22.8l-2.3-1.7-2.8.4-1.1-2.6-2.6-1.1.4-2.8L1.9 12l1.7-2.3-.4-2.8 2.6-1.1 1.1-2.6 2.8.4Z" fill="${colors.verified}" stroke="#fff" stroke-width="1.3" stroke-linejoin="round"/>` +
  `<path d="m7.6 12.2 3 3 5.8-6" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

export const landmarkIcons: { [S in LandmarkStatus]: string } = {
  [LandmarkStatus.Locked]: lockIcon,
  [LandmarkStatus.Verified]: sealIcon,
};

// A data URL for an icon, rasterised at `px` pixels square (textures need more than 24).
export const svgURL = (svg: string, px = 24) =>
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.replace('width="24" height="24"', `width="${px}" height="${px}"`))}`;
