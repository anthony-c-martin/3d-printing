import { readParts } from "./mesh.ts";
import { plateCenter } from "./package.ts";
import { elevation } from "./portrait/design.ts";
import { assembleBlissful } from "../projects/blissful/assembly.ts";
import { assembleBoat } from "../projects/sea-beastie/assembly.ts";
import { pieces, thickness } from "../projects/snowflakes/source/design.ts";
import { basename } from "node:path";

export function viewerModel(path: string, assembly: boolean) {
  const parts = viewerParts(path, assembly);
  const count = assembly ? 0 : Math.max(...parts.map(part => part.plate));
  const beds = Array.from({ length: count }, (_, i) => plateCenter(i, count));
  return { parts, beds };
}

export function viewerParts(path: string, assembly: boolean) {
  const boat = assembly && basename(path) === "sea-beastie.3mf";
  const meshes = readParts(path);
  // Preserve one shared part name for all four volumes of each physical piece.
  if (basename(path) === "blissful.3mf") return assembly ? assembleBlissful(meshes) : meshes;
  const parts = boat ? assembleBoat(meshes) : meshes;
  const seen = new Map<string, number>();
  for (const part of parts) {
    if (assembly && basename(path) === "snowflakes.3mf") {
      const piece = pieces.find(piece => piece.name === part.name);
      if (!piece) throw new Error(`Unknown snowflake piece: ${part.name}`);
      const v = part.vertices;
      for (let i = 0; i < v.length; i += 3) {
        const x = v[i] - 128 - piece.x, z = v[i + 2] - thickness / 2;
        v[i] = piece.x + (piece.hanger ? x : z);
        v[i + 1] -= 128 + piece.y;
        v[i + 2] = piece.hanger ? z : -x;
      }
    } else if (assembly && !boat) {
      // Undo the portrait's six print-bed translations and restore the designed seat heights.
      const z = elevation[part.name.replace(/_\d+$/, "")];
      if (!Number.isFinite(z)) throw new Error(`Unknown portrait piece: ${part.name}`);
      const [x, y] = plateCenter(part.plate - 1, 6);
      for (let i = 0; i < part.vertices.length; i += 3) {
        part.vertices[i] -= x;
        part.vertices[i + 1] -= y;
        part.vertices[i + 2] += z;
      }
    }
    const count = (seen.get(part.name) ?? 0) + 1;
    seen.set(part.name, count);
    if (count > 1) part.name += ` (${count})`;
  }
  return parts;
}
