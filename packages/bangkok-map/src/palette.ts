// One palette for the 2D map, the 3D skyline and the icons. style.css repeats
// these values as custom properties on :root; keep the two in step.
//
// Hues carry one meaning each: teal is the user's plot, terracotta the enacted
// zone, indigo transit, brass a locked landmark, amber road frontage. Washes
// stay light so overlapping layers (zone under an MRT radius) do not muddy.
export const colors = {
  ink: "#1c3030",
  paper: "#fbfaf4",
  halo: "#fffdf6",
  plot: "#0b6b63",
  plotFill: "#0b6b6330",
  invalid: "#b1382b",
  invalidFill: "#b1382b2e",
  zone: "#a9603d",
  zoneWash: "#dfa98538",
  zoneHatch: "#a9603d40",
  transit: "#36468a",
  transitWash: "#36468a0d",
  landmark: "#8f6a1d",
  landmarkFill: "#c79a3a33",
  verified: "#b07d12",
  frontage: "#dc7a22",
  roadSurface: "#fffdf7",
  roadEdge: "#dedbcd",
  building: "#c4c6bb",
  buildingEdge: "#afb2a5",
  water: "#a9c8cc",
  waterEdge: "#8db4ba",
  roadPick: "#8f978b70",
  // Skyline
  sky: "#dfe8e7",
  ground: "#c7ccbd",
  roads3d: "#eeeee8",
  zone3d: "#d9a27f",
  shadowJune: "#a8380a",
  shadowDecember: "#1b3c86",
};
