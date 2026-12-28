import { strict as assert } from "node:assert";
import { test } from "node:test";
import { BufferGeometry, Float32BufferAttribute } from "three";
import { featureEdges } from "../.github/extensions/print-workbench/edges.ts";
import { volume } from "./mesh.ts";
import { checkPlacement, plateCenter } from "./package.ts";
import { estimatePart } from "./plate.ts";

const tetra = {
  name: "tetra", vertices: [0,0,0, 1,0,0, 0,1,0, 0,0,1],
  triangles: [0,2,1, 0,1,3, 0,3,2, 1,2,3],
};

test("viewer omits an isolated pole sliver but keeps a small triangular detail", () => {
  const geometry = new BufferGeometry().setAttribute("position", new Float32BufferAttribute([
    0, 0, 0, .25, .0015, 0, .5, 0, 0,
    1, 0, 0, 1.25, .1, 0, 1.5, 0, 0,
  ], 3));
  const edges = featureEdges(geometry);
  const positions = edges.getAttribute("position");
  const drawn = Array.from(edges.index!.array, i => positions.getX(i));
  assert.equal(drawn.length, 6);
  assert.ok(drawn.every(x => x >= 1));
});

test("reject an open shell or a reversed face even when volume stays positive", () => {
  assert.equal(volume(tetra), 1 / 6);
  assert.throws(() => volume({ ...tetra, triangles: tetra.triangles.slice(3) }), /open edge/);
  assert.throws(() => volume({ ...tetra, triangles: [0,1,2,...tetra.triangles.slice(3)] }), /reversed face/);
});

test("placement is relative to each virtual bed and requires bed contact", () => {
  const [x, y] = plateCenter(3, 4);
  const placed = { ...tetra, vertices: tetra.vertices.map((v, i) => v + [x, y, 0][i % 3]) };
  checkPlacement(placed, x, y, 256);
  assert.throws(() => checkPlacement(placed, 128, 128, 256), /outside/);
  assert.throws(() => checkPlacement({ ...placed, vertices: placed.vertices.map(v => v + 1) }, x, y, 256), /not on the bed/);
});

test("thin shells never exceed solid mass and infill increases material on thick parts", () => {
  const part = { ...tetra, plate: 1, color: "#abcdef" };
  const profile = {
    layer_height: "0.2", line_width: "0.42", wall_loops: "2", top_shell_layers: "5",
    bottom_shell_layers: "3", top_shell_thickness: "1", bottom_shell_thickness: "0",
    sparse_infill_density: "15%", filament_density: ["1", "1.26"],
  };
  assert.ok(Math.abs(estimatePart(part, profile, 2).grams - 1.26 / 6000) < 1e-10);
  const thick = { ...part, vertices: part.vertices.map(v => v * 100) };
  const solid = estimatePart(thick, { ...profile, sparse_infill_density: "100%" }, 2);
  const sparse = estimatePart(thick, profile, 2);
  assert.ok(sparse.grams < solid.grams && sparse.seconds < solid.seconds);
});
