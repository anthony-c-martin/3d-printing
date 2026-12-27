import { mkdirSync } from "node:fs";
import init from "replicad-opencascadejs";
import { setOC, type Shape3D } from "replicad";
import { saveStep, tessellate, type Piece } from "../../../src/cad.ts";
import { identity, meshXml, write3mf } from "../../../src/export.ts";
import { colors, modelScale, plates, type PartKey } from "./design.ts";
import { achilles } from "./dinghy.ts";
import { davit, locator, sails, stand } from "./fittings.ts";
import { keel, topsides } from "./hull.ts";

const output = "output/sea-beastie";
if (!Number.isFinite(modelScale) || modelScale <= 0) throw new Error("modelScale must be positive");
const oc = await init();
setOC(oc);
mkdirSync(output, { recursive: true });

const builders: Record<PartKey, () => Shape3D> = {
  topsides, keel, stand, locator, davit, achilles,
  "set-sails": () => sails(false), furled: () => sails(true),
};
const shapes = new Map<PartKey, Shape3D>();
const assembly: (Piece & { part: PartKey })[] = [];
for (const { label, slot, parts } of plates) {
  const batch: Piece[] = [];
  const resources: string[] = [], items: string[] = [];
  for (const { part, name, x, y, rotation = 0, pose } of parts) {
    let shape = shapes.get(part);
    if (!shape) {
      shape = builders[part]().scale(modelScale, [0, 0, 0]);
      const check = new oc.BRepCheck_Analyzer(shape.wrapped);
      const valid = check.IsValid(shape.wrapped);
      check.delete();
      if (!valid || shape.solids.length !== 1) throw new Error(`Invalid CAD solid: ${part}`);
      shapes.set(part, shape);
    }
    const color = colors[slot - 1];
    const [dx, dy, dz, angle] = pose;
    const assembled = shape.clone().rotate(angle, [0, 0, 0], [1, 0, 0])
      .translate(dx * modelScale, dy * modelScale, dz * modelScale);
    assembly.push({ part, name, shape: assembled, color });
    const placed = shape.clone().rotate(rotation).translate(x * modelScale, y * modelScale, 0);
    const mesh = tessellate(name, placed, .002);
    for (let i = 0; i < mesh.vertices.length; i += 3) {
      if (Math.max(Math.abs(mesh.vertices[i]), Math.abs(mesh.vertices[i + 1])) > 128)
        throw new Error(`${name} exceeds the P2S bed at scale ${modelScale}`);
    }
    batch.push({ name, shape: placed, color });
    const id = batch.length;
    resources.push(`<object id="${id}" name="${name}" type="model">${meshXml(mesh)}</object>`);
    items.push(`<item objectid="${id}" transform="${identity} 0 0 0"/>`);
  }
  await saveStep(`${output}/${label}.step`, batch);
  write3mf(`${output}/${label}.3mf`, resources, items);
}
await saveStep(`${output}/assembly.step`, assembly.filter(p => p.part !== "furled"));
await saveStep(`${output}/furled.step`, assembly.filter(p => p.part !== "set-sails"));
