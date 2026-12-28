import { plateCenter } from "../../src/package.ts";
import type { ProjectConfig } from "../../src/projects.ts";
import { pieces, thickness } from "./source/design.ts";

export default {
  cameras: { initial: [.46, .24, 1] },
  explode: ({ name }) => [0, name.endsWith("-Hanger") ? 33 : -33, 0],
  assemble(parts) {
    const [cx, cy] = plateCenter(0, 1);
    for (const part of parts) {
      const piece = pieces.find(piece => piece.name === part.name);
      if (!piece) throw new Error(`Unknown snowflake piece: ${part.name}`);
      const v = part.vertices;
      for (let i = 0; i < v.length; i += 3) {
        const x = v[i] - cx - piece.x, z = v[i + 2] - thickness / 2;
        v[i] = piece.x + (piece.hanger ? x : z);
        v[i + 1] -= cy + piece.y;
        v[i + 2] = piece.hanger ? z : -x;
      }
    }
    return parts;
  },
} satisfies ProjectConfig;
