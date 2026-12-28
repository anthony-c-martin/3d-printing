import type { Part } from "../../src/mesh.ts";
import type { ProjectConfig } from "../../src/projects.ts";
import { Matrix4, Vector3 } from "three";
import { plateCenter } from "../../src/package.ts";
import { pieces, plates, pose } from "./source/design.ts";

function assemble(parts: Part[]) {
  for (const part of parts) {
    const piece = pieces.find(p => p.name === part.name);
    if (!piece || piece.slot !== part.plate) throw new Error(`Unexpected Blissful part: ${part.name}`);
    const [x, y] = plateCenter(part.plate - 1, plates.length);
    const transform = new Matrix4().makeRotationX(-Math.PI / 2).multiply(pose(piece))
      .multiply(new Matrix4().makeTranslation(-x - piece.bed[0], -y - piece.bed[1], 0));
    const point = new Vector3();
    const v = part.vertices;
    for (let i = 0; i < v.length; i += 3) point.fromArray(v, i).applyMatrix4(transform).toArray(v, i);
  }
  return parts;
}

const bow: [number, number, number] = [-.89, .705, 1];
export default {
  assemble,
  partLabel(name) {
    return name.replace(/-Chair-\d+$/, " chair top").replaceAll("-", " ");
  },
  cameras: { initial: bow, angle: bow, front: [-1, 0, 0], back: [1, 0, 0] },
  explode({ name }) {
    const piece = pieces.find(p => p.name === name)!;
    if (piece.yaw !== undefined) {
      const angle = piece.yaw * Math.PI / 180;
      return [18 * Math.sin(angle), piece.roof ? 47 : 0, 18 * Math.cos(angle)];
    }
    if (piece.roof) return [0, name === piece.roof ? 47 : 62, 0];
    if (name === "Bicycles") return [0, 18, 0];
    if (name === "Stern-Steps") return [12, 10, 0];
    return [0, name === "Waterline" ? -15 : 0, name === "Tender" ? 22 : name === "Kayak" ? 13 : 0];
  },
} satisfies ProjectConfig;
