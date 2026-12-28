import type { Part } from "../../src/mesh.ts";
import type { ProjectConfig } from "../../src/projects.ts";

// Translations from the 1:64 model to its print plate, in mm. Both roofs lift
// straight up from the hull. The two loose boats sit alongside for display.
const placement = new Map([
  ["Blissful", [23, 54, 0]],
  ["Flybridge", [20, 125, -45.5]],
  ["Terrace", [35, 125, -34.5]],
  ["Tender", [128 - 163, 188 + 53, 0]],
  ["Kayak", [127 - 100, 211 + 48, 0]],
]);

function assemble(parts: Part[]) {
  for (const part of parts) {
    const offset = placement.get(part.name);
    if (!offset) throw new Error(`Unknown Blissful part: ${part.name}`);
    const [x, y, z] = offset;
    const v = part.vertices;
    // Undo the plate translation and change Z-up print coordinates to Y-up.
    for (let i = 0; i < v.length; i += 3) {
      const side = v[i + 1] - y;
      v[i] -= x;
      v[i + 1] = v[i + 2] - z;
      v[i + 2] = -side;
    }
  }
  return parts;
}

const bow: [number, number, number] = [-.89, .705, 1];
export default {
  assemble,
  groupByName: true,
  cameras: { initial: bow, angle: bow, front: [-1, 0, 0], back: [1, 0, 0] },
  explode({ name }) {
    const roof = name === "Flybridge" || name === "Terrace";
    return [0, roof ? 47 : 0, name === "Tender" ? 22 : name === "Kayak" ? 13 : 0];
  },
} satisfies ProjectConfig;
