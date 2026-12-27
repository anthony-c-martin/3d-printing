import { readFileSync } from "node:fs";
import { assembleWire, basicFaceExtrusion, drawRoundedRectangle, isShape3D, loft, makeBox, makeFace, makeLine, Vector } from "replicad";

export type Point = [number, number];
export type Section = [number, Point[]];

// Recovered planar outlines: outside loop first, then any interior loops.
const sketches: Record<string, Point[][][]> = JSON.parse(readFileSync(
  "projects/sea-beastie/source/sketches.json", "utf8"));

export function relief(name: string, bottom: number, top: number) {
  return sketches[name].map(([outline, ...holes]) => prism(outline, bottom, top, holes));
}

export function rounded(x: number, y: number, z: number, length: number, width: number, height: number, radius: number) {
  const solid = drawRoundedRectangle(length, width, radius).sketchOnPlane().extrude(height);
  if (!isShape3D(solid)) throw new Error("Invalid rounded extrusion");
  return solid.translate(x, y, z);
}

export function wire(points: Point[], z: number) {
  return assembleWire(points.map(([x, y], i) => makeLine([x, y, z], [...points[(i + 1) % points.length], z])));
}

export function prism(points: Point[], bottom: number, top: number, holes: Point[][] = []) {
  const face = makeFace(wire(points, bottom), holes.map(ring => wire(ring, bottom)));
  return basicFaceExtrusion(face, new Vector([0, 0, top - bottom]));
}

export function box(x: number, y: number, z: number, length: number, width: number, height: number) {
  return makeBox([x - length / 2, y - width / 2, z], [x + length / 2, y + width / 2, z + height]);
}

export function sections(...levels: Section[]) {
  return loft(levels.map(([z, points]) => wire(points, z)), { ruled: true });
}

export function symmetric(side: Point[]): Point[] {
  return [...side, ...side.toReversed().filter(([, y]) => y !== 0).map(([x, y]): Point => [x, -y])];
}
