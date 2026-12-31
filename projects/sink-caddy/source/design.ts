// Millimeters. Holder dimensions are width along the tray, depth, and height.
export const name = "sink-caddy";
const holderGap = 2;
const trayWall = 2.4;
const brushWidth = 85, spongeWidth = 127.5, holderDepth = 85;
export const tray = {
  width: brushWidth + spongeWidth + 3 * holderGap + 2 * trayWall,
  depth: holderDepth + 2 * (holderGap + trayWall), height: 15,
  radius: 9, wall: trayWall, floor: 2.4, slope: .03, sideSlope: .025,
  outletWidth: 20, lipReach: 6, outletFillet: 1.8,
};
export const trayTip = -tray.depth / 2 - tray.lipReach;
export const seatZ = 8;
export const locator = { clearance: .5, height: 2, length: 10, thickness: 2.4, radius: 1 };
export const trayFloorAt = (y: number, x = 0) =>
  tray.floor + tray.slope * (y - trayTip) + tray.sideSlope * Math.max(0, Math.abs(x) - tray.outletWidth / 2);
export const holder = {
  wall: 2.8, floor: 3.2, radius: 9,
  footInset: 3.2,
  drainBottomWidth: 6, drainTopWidth: 10, drainPitch: 14,
};
export const lattice = { cellEdge: 15, insetFraction: .13, bottomBand: 11, rimBand: 5.4, minOpening: 2 };
export const foot = {
  diameter: 20, height: 3, baseBevel: .4,
  pinRadius: 2.8, pinHeight: .6, socketClearance: .25, socketDepth: .8,
};
// The shared P2S filament slots: grey, blue, neon orange, neon pink.
export const colors = ["#929499", "#005BF1", "#FF5F00", "#FF1493"];
export const plates = [
  { label: "Grey", slot: 1 },
  { label: "Neon orange", slot: 3 },
  { label: "Neon pink", slot: 4 },
];
type PartLayout = {
  size: [number, number, number];
  plate: number;
  // Offset from the plate center.
  bed: [number, number];
  pose: [number, number, number];
};
const footPart = (x: number, y: number, bedX: number): PartLayout => ({
  size: [foot.diameter, foot.diameter, foot.height + foot.pinHeight],
  plate: 1, bed: [bedX, 60], pose: [x, y, -foot.height],
});
const feet = {
  "Foot-1": footPart(-85, -31, -42),
  "Foot-2": footPart(85, -31, -14),
  "Foot-3": footPart(-85, 31, 14),
  "Foot-4": footPart(85, 31, 42),
};
export const footNames = Object.keys(feet).filter((key): key is keyof typeof feet => Object.hasOwn(feet, key));
export const parts = {
  "Drip-tray": {
    size: [tray.width, tray.depth + tray.lipReach, tray.height],
    plate: 1, bed: [0, -20], pose: [0, 0, 0],
  },
  "Brush-cup": {
    size: [brushWidth, holderDepth, 120],
    plate: 2, bed: [0, 0], pose: [-(spongeWidth + holderGap) / 2, 0, seatZ],
  },
  "Sponge-cradle": {
    size: [spongeWidth, holderDepth, 45],
    plate: 3, bed: [0, 0], pose: [(brushWidth + holderGap) / 2, 0, seatZ],
  },
  ...feet,
} satisfies Record<string, PartLayout>;
export const partColor = (part: keyof typeof parts) => colors[plates[parts[part].plate - 1].slot - 1];

export type PartName = keyof typeof parts;
export const partNames = Object.keys(parts).filter((key): key is PartName => Object.hasOwn(parts, key));
