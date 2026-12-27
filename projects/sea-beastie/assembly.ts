import { Matrix4, Vector3 } from "three";
import type { Part } from "../../src/mesh.ts";
import { plateCenter } from "../../src/package.ts";
import { modelScale, plates } from "./source/design.ts";

export function assembleBoat(parts: Part[], furled: boolean, scale = modelScale) {
  const placements = plates.flatMap(plate => plate.parts);
  return parts.filter(p => !p.name.startsWith(furled ? "07A" : "07B")).map(part => {
    const index = placements.findIndex(p => p.name === part.name);
    if (index < 0) throw new Error(`Unknown SeaBeastie part: ${part.name}`);
    const [{ pose: [x, y, z, angle], rotation = 0, x: bedX, y: bedY }] = placements.splice(index, 1);
    const [cx, cy] = plateCenter(part.plate - 1, plates.length);
    // Reverse the bed placement, apply the STEP pose, then turn Z up into viewer Y up.
    const transform = new Matrix4().makeRotationX(-Math.PI / 2)
      .multiply(new Matrix4().makeTranslation(x * scale, y * scale, z * scale))
      .multiply(new Matrix4().makeRotationX(angle * Math.PI / 180))
      .multiply(new Matrix4().makeRotationZ(-rotation * Math.PI / 180))
      .multiply(new Matrix4().makeTranslation(-cx - bedX * scale, -cy - bedY * scale, 0));
    const point = new Vector3();
    for (let i = 0; i < part.vertices.length; i += 3)
      point.fromArray(part.vertices, i).applyMatrix4(transform).toArray(part.vertices, i);
    return part;
  });
}
