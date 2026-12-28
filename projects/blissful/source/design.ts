import { Matrix4 } from "three";
import type { Vec3 } from "manifold-3d";

export const colors = ["#929499", "#005BF1", "#FF5F00", "#FF1493"];
export const plates = ["Grey", "Blue", "Neon_Orange", "Neon_Pink"].map((label, i) => ({ label, slot: i + 1 }));
export const waterline = 10.4, clearance = .22, recess = .4;
export const transom = 200.03125, platformSeat = 4.4;
export const pins = [[26, -18], [187, 10]];
export const seat = 8.55, grillDeck = 2.2;
export const ringDepth = .8, ringRelief = .6, ringSeat = 28.06 - ringDepth;
export const heights = { Flybridge: 45.5, Terrace: 34.5 };
export const bikeDeck = 12, dogBench = 5.73;

// Each piece is modelled flat at the origin. The mount locates its bottom
// centre in the original Z-up boat frame; yaw turns an upright insert outward.
export type Piece = {
  name: string;
  slot: number;
  bed: [number, number];
  mount: Vec3;
  yaw?: number;
  roof?: keyof typeof heights;
};

export const main: Piece[] = [
  { name: "Blissful", slot: 1, bed: [0, -42], mount: [105, 0, waterline] },
  { name: "Flybridge", slot: 1, bed: [-54, 36], mount: [55, 0, heights.Flybridge], roof: "Flybridge" },
  { name: "Terrace", slot: 1, bed: [53, 36], mount: [139, 0, heights.Terrace], roof: "Terrace" },
  { name: "Stern-Steps", slot: 1, bed: [0, 36], mount: [transom, 0, platformSeat] },
  { name: "Waterline", slot: 2, bed: [0, -65], mount: [106, 0, 0] },
  { name: "Tender", slot: 3, bed: [0, -24], mount: [185, -53, 0] },
  { name: "Kayak", slot: 4, bed: [0, -20], mount: [124.5, -48, 0] },
];

type Window = Pick<Piece, "mount" | "yaw"> & { width: number; height: number };
export const windows: Window[] = [];
for (const y of [14.31, 0, -14.31]) {
  windows.push({ mount: [33.87 + recess, y, 34.34], yaw: -90, width: 11.4, height: 14 });
}
for (const y of [-12.92, 12.92]) {
  windows.push({ mount: [171.685 - recess, y, 23], yaw: 90, width: 10.2, height: 17 });
}
for (const side of [-1, 1]) {
  const panes = [
    ...(side < 0 ? [[46.36, 34.34, 14, 14], [63.24, 34.34, 14, 14], [80.12, 34.34, 14, 14]]
      : [[43.12, 34.36, 7.5, 14], [55.42, 34.36, 10, 14], [84.17, 34.66, 7, 13.2]]),
    [112.8, 24.6, 7.6, 4.2], [123.33, 24.6, 7.6, 4.2],
    [144.44, 24.75, 12.4, 10.4], [159.7, 24.75, 12, 10.4],
  ];
  panes.forEach(([x, z, width, height]) => windows.push({
    mount: [x, side * (24.675 - recess), z],
    yaw: side < 0 ? 0 : 180, width, height,
  }));
}

export const rings: Piece[] = [
  { name: "Port-Ring", slot: 3, bed: [-12, 23], mount: [69, -ringSeat, 19.64], yaw: 0 },
  { name: "Starboard-Ring", slot: 3, bed: [12, 23], mount: [50, ringSeat, 19.64], yaw: 180 },
];
export const sign: Piece = { name: "Nameplate", slot: 3, bed: [0, 0],
  mount: [7.42 + recess, 0, heights.Flybridge + 7.24], yaw: -90, roof: "Flybridge" };
export const grill: Piece = { name: "Grill", slot: 2, bed: [71, -12],
  mount: [41, 0, heights.Flybridge + grillDeck - recess], roof: "Flybridge" };
export const chairs = [[83, -8], [84, 18], [159, -5], [157, 14]].map(([x, y], i): Piece => {
  const roof = i < 2 ? "Flybridge" : "Terrace";
  return { name: `${roof}-Chair-${i % 2 + 1}`, slot: 4, bed: [(i - 1.5) * 20, 10],
    mount: [x, y, heights[roof] + seat], roof };
});
export const bikes: Piece = { name: "Bicycles", slot: 3, bed: [-46, 0], mount: [18.9, 0, bikeDeck - recess] };
export const dog: Piece = { name: "Lady", slot: 3, bed: [39, 0],
  mount: [124.5, 7.5, heights.Terrace + dogBench - recess], roof: "Terrace" };
export const pieces = [...main, ...rings, sign, grill, ...chairs, bikes, dog];

export function pose({ mount, yaw }: Piece) {
  const matrix = new Matrix4();
  if (yaw !== undefined) matrix.makeRotationZ(yaw * Math.PI / 180).multiply(new Matrix4().makeRotationX(Math.PI / 2));
  return matrix.setPosition(...mount);
}
