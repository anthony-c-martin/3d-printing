import { readParts } from "./mesh.ts";
import { elevation } from "../projects/casper/source/design.ts";
import { assembleBoat } from "../projects/sea-beastie/assembly.ts";
import { pieces, thickness } from "../projects/snowflakes/source/design.ts";
import { basename } from "node:path";

export function viewerParts(path: string, assembly: boolean, furled = false) {
  const boat = assembly && basename(path) === "sea-beastie.3mf";
  const meshes = readParts(path);
  const parts = boat ? assembleBoat(meshes, furled) : meshes;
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
      // Undo Casper's six print-bed translations and restore the designed seat heights.
      const z = elevation[part.name.replace(/_\d+$/, "")];
      if (!Number.isFinite(z)) throw new Error(`Unknown Casper piece: ${part.name}`);
      const bed = part.plate - 1;
      for (let i = 0; i < part.vertices.length; i += 3) {
        part.vertices[i] -= 128 + bed % 3 * 307.2;
        part.vertices[i + 1] -= 128 - Math.floor(bed / 3) * 307.2;
        part.vertices[i + 2] += z;
      }
    }
    const count = (seen.get(part.name) ?? 0) + 1;
    seen.set(part.name, count);
    if (count > 1) part.name += ` (${count})`;
  }
  return parts;
}
