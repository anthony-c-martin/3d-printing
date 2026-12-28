import { writeFileSync } from "node:fs";
import { exportSTEP, measureVolume, type Shape3D } from "replicad";
import { volume, type Mesh } from "./mesh.ts";

export function tessellate(name: string, shape: Shape3D, relativeTolerance = .0001): Mesh {
  const raw = shape.mesh({ tolerance: .01, angularTolerance: .1 });
  // OpenCascade emits independent vertices per face. Weld them for watertight 3MFs.
  const ids = new Map<string, number>();
  const vertices: number[] = [];
  const welded = raw.triangles.map(i => {
    const xyz = raw.vertices.slice(i * 3, i * 3 + 3).map(v => Math.round(v * 1e6) / 1e6);
    const key = xyz.join(",");
    if (!ids.has(key)) {
      ids.set(key, ids.size);
      vertices.push(...xyz);
    }
    return ids.get(key)!;
  });
  const triangles: number[] = [];
  for (let i = 0; i < welded.length; i += 3) {
    const [a, b, c] = welded.slice(i, i + 3);
    // At a surface pole OpenCascade can emit two vertices at the same point.
    if (a !== b && b !== c && c !== a) triangles.push(a, b, c);
  }
  const mesh = { name, vertices, triangles };
  const expected = measureVolume(shape);
  const actual = volume(mesh);
  if (Math.abs(actual - expected) > Math.max(.1, expected * relativeTolerance))
    throw new Error(`${name}: CAD/mesh volume mismatch: ${expected} vs ${actual}`);
  return mesh;
}

export type Piece = { name: string; shape: Shape3D; color: string };
export async function saveStep(path: string, pieces: Piece[]) {
  const blob = exportSTEP(pieces);
  if (!blob.size) throw new Error(`Empty STEP export: ${path}`);
  writeFileSync(path, new Uint8Array(await blob.arrayBuffer()));
}
