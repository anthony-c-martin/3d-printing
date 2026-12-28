import { readFileSync } from "node:fs";
import { posix } from "node:path";
import { strFromU8, unzipSync } from "fflate";
import { XMLParser } from "fast-xml-parser";
import { Matrix4, Vector3 } from "three";

export type Mesh = { name: string; vertices: number[]; triangles: number[] };
export type Part = Mesh & { color: string; plate: number };
type Metadata = { metadata: { key: string; value: string }[] };
type Config = {
  object: (Metadata & { id: string; part?: (Metadata & { id: string })[] })[];
  plate: (Metadata & { model_instance: Metadata[] })[];
};
type Ref = { objectid: string; transform?: string; "p:path"?: string };
type Resource = {
  id: string;
  name?: string;
  components?: { component: Ref[] };
  mesh?: {
    vertices: { vertex: { x: string; y: string; z: string }[] };
    triangles: { triangle: { v1: string; v2: string; v3: string }[] };
  };
};
type Model = { unit?: string; resources: { object: Resource[] }; build: { item: Ref[] } };

const parser = new XMLParser({
  ignoreAttributes: false, attributeNamePrefix: "", processEntities: false,
  isArray: key => ["object", "part", "component", "item", "vertex", "triangle", "plate", "model_instance", "metadata"].includes(key),
});

export function field(node: Metadata, key: string) {
  const entry = node.metadata.find(m => m.key === key);
  if (!entry) throw new Error(`Missing 3MF metadata: ${key}`);
  return entry.value;
}

export function archive(path: string) {
  const entries = unzipSync(readFileSync(path));
  const text = (key: string) => {
    if (!Object.hasOwn(entries, key)) throw new Error(`Missing ${key} in ${path}`);
    return strFromU8(entries[key]);
  };
  const config: Config | undefined = entries["Metadata/model_settings.config"]
    ? parser.parse(text("Metadata/model_settings.config")).config : undefined;
  const settings = config ? JSON.parse(text("Metadata/project_settings.config")) : undefined;
  return { entries, text, config, settings };
}

function transform(value?: string) {
  if (!value) return new Matrix4();
  const v = value.trim().split(/\s+/).map(Number);
  if (v.length !== 12 || !v.every(Number.isFinite)) throw new Error("Invalid 3MF transform");
  return new Matrix4().set(v[0], v[3], v[6], v[9], v[1], v[4], v[7], v[10], v[2], v[5], v[8], v[11], 0, 0, 0, 1);
}

export function readParts(path: string) {
  const { text, config, settings } = archive(path);
  const models = new Map<string, Model>();
  function model(file: string) {
    const cached = models.get(file);
    if (cached) return cached;
    const data: Model = parser.parse(text(file)).model;
    if (data.unit && data.unit !== "millimeter") throw new Error(`Expected millimeters, got ${data.unit}`);
    models.set(file, data);
    return data;
  }
  const parts: Part[] = [];
  const main = "3D/3dmodel.model";
  for (const item of model(main).build.item) {
    const obj = config?.object.find(o => o.id === item.objectid);
    const plate = config?.plate.find(p => p.model_instance.some(i => field(i, "object_id") === item.objectid));
    if (config && (!obj || !plate)) throw new Error(`Unassigned object ${item.objectid}`);
    function visit(file: string, ref: Ref, parent: Matrix4, depth: number) {
      if (depth > 32) throw new Error("Cyclic or excessively nested 3MF components");
      if (ref["p:path"]) file = posix.resolve("/", posix.dirname(file), ref["p:path"]).slice(1);
      const resource = model(file).resources.object.find(o => o.id === ref.objectid);
      if (!resource) throw new Error(`Missing resource ${ref.objectid}`);
      const matrix = parent.clone().multiply(transform(ref.transform));
      if (resource.components) {
        for (const child of resource.components.component) visit(file, child, matrix, depth + 1);
        return;
      }
      if (!resource.mesh) throw new Error("Missing mesh");
      // A Bambu object may have several material volumes sharing one plate placement.
      const part = obj?.part?.find(p => p.id === resource.id);
      const slot = part?.metadata.find(m => m.key === "extruder")?.value;
      const color = obj ? settings.filament_colour[Number(slot ?? field(obj, "extruder")) - 1] : "#929499";
      if (!/^#[\da-f]{6}$/i.test(color)) throw new Error(`Invalid filament color ${color}`);
      const vertices: number[] = [];
      for (const { x, y, z } of resource.mesh.vertices.vertex) {
        new Vector3(+x, +y, +z).applyMatrix4(matrix).toArray(vertices, vertices.length);
      }
      parts.push({
        name: obj ? field(obj, "name") : resource.name ?? ref.objectid,
        vertices, triangles: resource.mesh.triangles.triangle.flatMap(t => [+t.v1, +t.v2, +t.v3]),
        color, plate: plate ? Number(field(plate, "plater_id")) : 1,
      });
    }
    visit(main, item, new Matrix4(), 0);
  }
  if (!parts.length) throw new Error("No printable geometry");
  return parts;
}

export function volume({ name, vertices, triangles }: Mesh) {
  if (!vertices.every(Number.isFinite) || vertices.length % 3 || triangles.length % 3)
    throw new Error(`${name}: malformed mesh`);
  const edges = new Set<string>();
  let sum = 0;
  for (let i = 0; i < triangles.length; i += 3) {
    const points = triangles.slice(i, i + 3).map((a, j, face) => {
      if (!Number.isInteger(a) || a < 0 || a * 3 >= vertices.length) throw new Error(`${name}: invalid index`);
      const b = face[(j + 1) % 3];
      const edge = `${a}:${b}`;
      if (a === b || edges.has(edge)) throw new Error(`${name}: non-manifold or reversed face ${edge}`);
      edges.add(edge);
      return new Vector3().fromArray(vertices, 3 * a);
    });
    const [a, b, c] = points;
    const normal = b.sub(a).cross(c.sub(a));
    if (normal.lengthSq() === 0) throw new Error(`${name}: degenerate triangle`);
    sum += a.dot(normal);
  }
  for (const edge of edges.keys()) {
    const [a, b] = edge.split(":");
    if (!edges.has(`${b}:${a}`)) throw new Error(`${name}: open edge ${edge}`);
  }
  if (!(sum > 0)) throw new Error(`${name}: non-positive volume`);
  return sum / 6;
}
