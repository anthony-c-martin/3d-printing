export const colors = ["#929499", "#005BF1", "#FF5F00", "#FF1493"];

// All dimensions are in mm at 1:1. Scale includes clearances and plate spacing.
export const modelScale = 1;
export const pins = [-31.96, 36.04];
export const keelOffset = 3.71;
export const mast = -15.21;
export const sternSocket = 53.84;
export const davitSpacing = 18;
export const tab = { length: 12, width: 2.8, height: 3.25 };
export const standHeight = 5.8;
export const finDepth = 19.8;
export const hullRotation = 92;

export type PartKey = "topsides" | "keel" | "stand" | "locator" | "davit" | "achilles" | "set-sails" | "furled";
export type Placement = {
  part: PartKey;
  name: string;
  x: number;
  y: number;
  rotation?: number;
  // Assembly translation (bow to stern, transverse, up) and rotation about X.
  pose: [number, number, number, number];
};

const seam = standHeight + finDepth;
const mastHeight = seam + 22.15 - 5.15 + 82.925;

// Offsets in mm from each plate's center.
export const plates: { label: string; slot: number; tower?: number[]; parts: Placement[] }[] = [
  { label: "Grey", slot: 1, tower: [164.864, 220.697], parts: [
    { part: "topsides", name: "01-Grey-Topsides", x: 0, y: -10.185417, rotation: hullRotation, pose: [0, 0, seam, 0] },
    { part: "locator", name: "03-Grey-Locator", x: 43.206369, y: -48.1648549, pose: [pins[0], 0, seam - 3.16, 0] },
    { part: "locator", name: "03-Grey-Locator", x: 62.206377, y: -48.1648549, pose: [pins[1], 0, seam - 3.16, 0] },
  ] },
  { label: "Blue", slot: 2, parts: [
    { part: "keel", name: "02-Blue-Keel", x: 0, y: -30.7954464, pose: [keelOffset, 0, seam, 180] },
    { part: "stand", name: "04-Blue-Stand", x: -.161163, y: 26.000002, pose: [0, 0, 0, 0] },
  ] },
  { label: "Neon orange", slot: 3, parts: [
    { part: "davit", name: "05-Neon-Orange-Davit", x: -17.420004, y: -14.500002,
      pose: [sternSocket + 7.05, -davitSpacing / 2 + 1.35, seam + 24.425, 90] },
    { part: "davit", name: "05-Neon-Orange-Davit", x: -17.420004, y: 14.500006,
      pose: [sternSocket + 7.05, davitSpacing / 2 + 1.35, seam + 24.425, 90] },
    { part: "achilles", name: "06-Neon-Orange-Achilles", x: 18.000002, y: .512503,
      pose: [sternSocket + 14.2, -.23, seam + 20, 0] },
  ] },
  { label: "Neon pink", slot: 4, parts: [
    { part: "set-sails", name: "07A-Neon-Pink-Set-sails", x: -53.519998, y: 0,
      pose: [mast + 3.01, 1.58, mastHeight, 90] },
    { part: "furled", name: "07B-Neon-Pink-Furled", x: 53.499998, y: 0,
      pose: [mast + 3.03, 1.58, mastHeight, 90] },
  ] },
];
