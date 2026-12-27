import { mkdirSync, writeFileSync } from "node:fs";
import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import init from "replicad-opencascadejs";
import {
  assembleWire, basicFaceExtrusion, exportSTEP, isShape3D, makeBox, makeCompound,
  makeCylinder, makeFace, makeLine, measureVolume, setOC, type Shape3D, Vector,
} from "replicad";
import { meshXml, write3mf } from "../../../src/export.ts";
import { volume, type Mesh } from "../../../src/mesh.ts";
import { clearance, colors, elevation, output, plates, pocketDepth, project, thickness } from "./design.ts";
import { fit, height, type Point, type Profile } from "./profiles.ts";

// Millimeters. Head and shank are nominal; clearances are diametral here.
const head = 9 + 1, slot = 4 + 1, depth = 3.5 + .5;
const lip = 2, travel = 12, hangerFromTop = 50, collarWall = 3;
const profiles = fit();
setOC(await init());
mkdirSync(output, { recursive: true });

function signedArea(ring: Point[]) {
  return ring.slice(1).reduce((sum, [x, y], i) => sum + ring[i][0] * y - ring[i][1] * x, 0) / 2;
}

function prism(profile: Profile, h: number) {
  const wires = profile.map((ring, index) => {
    const points = (signedArea(ring) > 0) === (index === 0) ? ring : ring.toReversed();
    return assembleWire(points.slice(1).map(([x, y], i) => makeLine([...points[i], 0], [x, y, 0])));
  });
  return basicFaceExtrusion(makeFace(wires[0], wires.slice(1)), new Vector([0, 0, h]));
}

function keyhole(group: string, blank: Shape3D) {
  const top = height / 2 - hangerFromTop;
  const bottom = top - travel;
  const collar = head + 2 * collarWall;
  const recess = lip + depth - elevation.dog;
  if (recess <= 0 || thickness.dog - recess < .8 - 1e-6 || head <= slot)
    throw new Error("Insufficient keyhole roof or retention");
  function channel(diameter: number, start: number, end: number) {
    const r = diameter / 2;
    return makeBox([-r, bottom, start], [r, top, end])
      .fuse(makeCylinder(r, end - start, [0, bottom, start]))
      .fuse(makeCylinder(r, end - start, [0, top, start]));
  }
  // The collar passes through the panel; the portrait bridges the screw channel.
  if (group === "panel") return blank.cut(channel(collar + 2 * clearance, -1, thickness.panel + 1));
  if (group === "dog") return blank.cut(channel(head + 4 * clearance, -1, recess));
  if (group !== "back") return blank;
  return blank.fuse(channel(collar, elevation.panel - 1, elevation.dog - .2))
    .cut(channel(head, lip, lip + depth))
    .cut(channel(slot, -1, lip + 1).fuse(makeCylinder(head / 2, lip + 2, [0, bottom, -1])));
}

function makePart(group: string, index: number): Shape3D {
  const { outline, cuts } = profiles[group][index];
  const h = thickness[group] + (group === "back" ? 0 : pocketDepth);
  let solid: Shape3D = prism(outline, h);
  if (cuts.length) {
    const tools = makeCompound(cuts.map(cut => prism(cut, pocketDepth + 1).translateZ(h - pocketDepth)));
    if (!isShape3D(tools)) throw new Error(`Invalid tools for ${group}`);
    solid = solid.cut(tools);
  }
  return keyhole(group, solid);
}

function tessellate(name: string, shape: Shape3D): Mesh {
  const raw = shape.mesh({ tolerance: .01, angularTolerance: .1 });
  // OpenCascade emits independent vertices per face. Weld them for watertight 3MFs.
  const ids = new Map<string, number>();
  const vertices: number[] = [];
  const triangles = raw.triangles.map(i => {
    const xyz = raw.vertices.slice(i * 3, i * 3 + 3).map(v => Math.round(v * 1e6) / 1e6);
    const key = xyz.join(",");
    if (!ids.has(key)) {
      ids.set(key, ids.size);
      vertices.push(...xyz);
    }
    return ids.get(key)!;
  });
  const mesh = { name, vertices, triangles };
  const expected = measureVolume(shape);
  if (Math.abs(volume(mesh) - expected) > Math.max(.1, expected * .0001))
    throw new Error(`${name}: CAD/mesh volume mismatch`);
  return mesh;
}

type Piece = { name: string; shape: Shape3D; color: string };
async function saveStep(path: string, pieces: Piece[]) {
  const blob = exportSTEP(pieces);
  if (!blob.size) throw new Error(`Empty STEP export: ${path}`);
  writeFileSync(path, new Uint8Array(await blob.arrayBuffer()));
}

async function placementGuide() {
  const paths = Object.entries(profiles).flatMap(([group, shapes]) => {
    const plate = plates.find(p => p.groups.includes(group))!;
    return shapes.map(({ outline }) => {
      const d = outline.map(ring => `M${ring.join(" ")}Z`).join("");
      return `<path d="${d}" fill="${colors[plate.slot - 1]}" fill-rule="evenodd"/>`;
    });
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="2100" height="2100" viewBox="-105 -105 210 210">
    <g transform="scale(1,-1)">${paths.join("")}</g></svg>`;
  const image = sharp(Buffer.from(svg)).flatten({ background: "white" });
  const pdf = await PDFDocument.create();
  const mm = 72 / 25.4;
  pdf.addPage([210 * mm, 297 * mm]).drawImage(await pdf.embedPng(await image.png().toBuffer()), {
    x: 0, y: 43.5 * mm, width: 210 * mm, height: 210 * mm,
  });
  writeFileSync(`${output}/placement.pdf`, await pdf.save());
  await image.resize(840).png().toFile(`${output}/casper.png`);
}

const assembly: Piece[] = [];
for (const { label, slot: filament, groups } of plates) {
  const batch: Piece[] = [];
  const meshes: Mesh[] = [];
  for (const group of groups) {
    for (const index of profiles[group].keys()) {
      const name = `${group}_${index + 1}`;
      const shape = makePart(group, index);
      const color = colors[filament - 1];
      meshes.push(tessellate(name, shape));
      batch.push({ name, shape, color });
      assembly.push({ name, shape: shape.clone().translateZ(elevation[group]), color });
    }
  }
  await saveStep(`${output}/${label}.step`, batch);
  write3mf(`${output}/${label}.3mf`,
    meshes.map((m, i) => `<object id="${i + 1}" name="${m.name}" type="model">${meshXml(m)}</object>`),
    meshes.map((_, i) => `<item objectid="${i + 1}"/>`));
  console.log(label, meshes.length, "parts");
}
await saveStep(`${output}/assembly.step`, assembly);
await placementGuide();
