import type { ProjectConfig } from "../../src/projects.ts";
import { plateCenter } from "../../src/package.ts";
import { footNames, parts, plates, type PartName } from "./source/design.ts";

const feet = new Set<string>(footNames);

function knownPart(name: string): name is PartName {
  return Object.hasOwn(parts, name);
}

export default {
  assemble(meshes) {
    return meshes.map(mesh => {
      if (!knownPart(mesh.name)) throw new Error(`Unknown sink caddy part: ${mesh.name}`);
      const { plate, bed: [bedX, bedY], pose: [dx, dy, dz] } = parts[mesh.name];
      const [cx, cy] = plateCenter(plate - 1, plates.length);
      const x = cx + bedX, y = cy + bedY;
      const vertices = mesh.vertices.slice();
      for (let i = 0; i < vertices.length; i += 3) {
        const depth = vertices[i + 1] - y + dy;
        vertices[i] += dx - x;
        vertices[i + 1] = vertices[i + 2] + dz;
        vertices[i + 2] = -depth;
      }
      return { ...mesh, vertices };
    });
  },
  cameras: { initial: [0.55, 0.6, 1] },
  explode(part) {
    if (feet.has(part.name)) return [0, -40, 0];
    return part.name === "Drip-tray" ? [0, -20, 0] : [0, 20, 0];
  },
} satisfies ProjectConfig;
