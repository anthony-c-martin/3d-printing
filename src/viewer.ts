import { basename } from "node:path";
import { Box3, Vector3 } from "three";
import { readParts } from "./mesh.ts";
import { plateCenter } from "./package.ts";
import { projectConfig } from "./projects.ts";

export function viewerModel(path: string, assembly: boolean) {
  const config = projectConfig(basename(path, ".3mf"));
  const parts = viewerParts(path, assembly, config);
  const count = assembly ? 0 : Math.max(...parts.map(part => part.plate));
  const beds = Array.from({ length: count }, (_, i) => plateCenter(i, count));
  if (!assembly) return { parts, beds };

  // Multiple material meshes belonging to one piece must move together.
  const bounds = new Map<string, Box3>();
  const total = new Box3();
  for (const { name, vertices } of parts) {
    const box = new Box3().setFromArray(vertices);
    total.union(box);
    const existing = bounds.get(name);
    if (existing) existing.union(box);
    else bounds.set(name, box);
  }
  const center = total.getCenter(new Vector3());
  const offsets: Record<string, number[]> = Object.create(null);
  for (const part of parts) {
    const box = bounds.get(part.name)!;
    offsets[part.name] ??= config.explode?.(part, box, center) ?? box.getCenter(new Vector3()).sub(center).toArray();
  }
  return { parts, beds, offsets, joints: config.motion?.joints };
}

export function viewerParts(path: string, assembly: boolean, config = projectConfig(basename(path, ".3mf"))) {
  if (assembly && !config.assemble) throw new Error(`No assembly defined for ${path}`);
  const meshes = readParts(path);
  const parts = assembly && config.assemble ? config.assemble(meshes) : meshes;
  if (config.groupByName) return parts;
  const seen = new Map<string, number>();
  for (const part of parts) {
    const count = (seen.get(part.name) ?? 0) + 1;
    seen.set(part.name, count);
    if (count > 1) part.name += ` (${count})`;
  }
  return parts;
}
