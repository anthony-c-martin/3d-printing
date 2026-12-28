import { Matrix4, Vector3 } from "three";
import type { ProjectConfig } from "../../src/projects.ts";
import type { Part } from "../../src/mesh.ts";
import { plateCenter } from "../../src/package.ts";
import { modelScale, plates } from "./source/design.ts";

function assemble(parts: Part[], scale = modelScale) {
  const placements = plates.flatMap(plate => plate.parts);
  return parts.map(part => {
    const index = placements.findIndex(p => p.name === part.name);
    if (index < 0) throw new Error(`Unknown Sea Beastie part: ${part.name}`);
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

export default {
  assemble,
  cameras: { initial: [-.42, .28, 1] },
  explode({ name, plate }, bounds, center) {
    const offset = bounds.getCenter(new Vector3()).sub(center).multiplyScalar(.35);
    offset.y = (plate - 2) * 8;
    if (name.startsWith("04")) offset.y = -24;
    if (name.startsWith("02")) offset.y = -16;
    if (name.startsWith("03")) offset.z += name.endsWith("(2)") ? 24 : -24;
    return offset.toArray();
  },
  partLabel(name, color) {
    const filament = color.replace(/\b\w/g, c => c.toUpperCase()).replaceAll(" ", "-");
    return name.replace(`-${filament}-`, " ").replaceAll("-", " ");
  },
} satisfies ProjectConfig;
