import { mkdirSync, readFileSync } from "node:fs";
import { Box3 } from "three";
import { meshXml, write3mf } from "../../../src/export.ts";
import { volume, type Mesh } from "../../../src/mesh.ts";
import { plates } from "./design.ts";

const output = "output/sea-beastie";
mkdirSync(output, { recursive: true });

// Keep shared vertex indices and winding; the source OBJs are triangle-only.
function readMesh(name: string): Mesh {
  const text = readFileSync(new URL(`./${name}.obj`, import.meta.url), "utf8");
  const mesh: Mesh = { name, vertices: [], triangles: [] };
  for (const line of text.split(/\r?\n/)) {
    const [type, ...fields] = line.trim().split(/\s+/);
    if (!type || type.startsWith("#")) continue;
    if (fields.length !== 3 || (type !== "v" && type !== "f"))
      throw new Error(`${name}: expected a vertex or triangular face, got ${line}`);
    if (type === "v") mesh.vertices.push(...fields.map(Number));
    else mesh.triangles.push(...fields.map(index => Number(index) - 1));
  }
  volume(mesh);
  return mesh;
}

for (const { label, parts } of plates) {
  const resources: string[] = [], items: string[] = [];
  for (const { mesh, name, x, y, rotation = 0 } of parts) {
    const shape = readMesh(mesh);
    const z = -new Box3().setFromArray(shape.vertices).min.z;
    const angle = rotation * Math.PI / 180;
    const c = Math.cos(angle), s = Math.sin(angle);
    const id = resources.length + 1;
    resources.push(`<object id="${id}" name="${name}" type="model">${meshXml(shape)}</object>`);
    items.push(`<item objectid="${id}" transform="${c} ${s} 0 ${-s} ${c} 0 0 0 1 ${x} ${y} ${z}"/>`);
  }
  write3mf(`${output}/${label}.3mf`, resources, items);
}
