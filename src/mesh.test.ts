import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { Box3, Ray, Vector3 } from "three";
import { volume } from "./mesh.ts";
import { checkPlacement, plateCenter } from "./package.ts";
import { estimatePart } from "./plate.ts";
import { viewerModel, viewerParts } from "./viewer.ts";
import { isFile } from "./projects.ts";
import { modelScale } from "../projects/sea-beastie/source/design.ts";
import { pieces, slotWidth, thickness } from "../projects/snowflakes/source/design.ts";

const tetra = {
  name: "tetra", vertices: [0,0,0, 1,0,0, 0,1,0, 0,0,1],
  triangles: [0,2,1, 0,1,3, 0,3,2, 1,2,3],
};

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

function builtProject(name: string) {
  const path = `output/${name}/${name}.3mf`;
  if (!isFile(path)) execFileSync(process.execPath, ["src/project.ts", "rebuild", name]);
  return path;
}

for (const [project, height] of [["casper", 197.291], ["indy", 197.429]] as const) {
  test(`${project} assembly restores the plate offsets and seats the portrait and lettering`, () => {
    const parts = viewerParts(builtProject(project), true);
    const bounds = (name: string) => new Box3().setFromArray(parts.find(p => p.name === name)!.vertices);
    const box = new Box3();
    for (const part of parts) box.union(bounds(part.name));
    assert.ok(box.getSize(new Vector3()).distanceTo(new Vector3(200, height, 10.2)) < .001);
    assert.ok(Math.abs(bounds("panel_1").max.z - bounds("dog_1").min.z - .4) < .001);
    assert.ok(Math.abs(bounds("badge_1").max.z - bounds("script_1").min.z - .4) < .001);
  });
}

test("Indy’s corner pairs mirror diagonally, with only the two plaque ends clipped", () => {
  const parts = viewerParts(builtProject("indy"), true);
  for (const [group, count] of [["corner_b", 4], ["corner_o", 8]] as const) {
    const ornaments = parts.filter(p => p.name.startsWith(group));
    assert.equal(ornaments.length, count);
    const shapes = ornaments.map(({ vertices }, i) => {
      // Reflect each corner back to the upper left, then swap axes for its second curl.
      const center = new Box3().setFromArray(vertices).getCenter(new Vector3());
      const points = [];
      for (let j = 0; j < vertices.length; j += 3) {
        const point = new Vector3().fromArray(vertices, j).sub(center);
        if (center.x > 0) point.x *= -1;
        if (center.y < 0) point.y *= -1;
        if (i >= 4) point.set(-point.y, -point.x, point.z);
        points.push(point);
      }
      return points;
    });
    for (const [i, shape] of shapes.entries()) {
      const reference = shapes[i === 5 || i === 7 ? 5 : 0];
      assert.equal(shape.length, reference.length);
      assert.ok(shape.every(point => reference.some(p => p.distanceTo(point) < .001)));
    }
    if (group === "corner_o") assert.ok(volume(ornaments[5]) < volume(ornaments[0]));
  }
});

test("Snowflakes cross at right angles with opposing open slots and aligned stops", () => {
  const parts = viewerParts(builtProject("snowflakes"), true);
  assert.equal(parts.length, 6);
  for (const { name, hanger, x } of pieces) {
    const part = parts.find(p => p.name === name)!;
    const bounds = new Box3().setFromArray(part.vertices);
    assert.equal(bounds.min.y, -30);
    assert.ok(Math.abs(bounds.max.y - (hanger ? 35.4 : 30)) < .001);
    const size = bounds.getSize(new Vector3());
    assert.ok((hanger ? size.z : size.x) < 3);
    const rail = [];
    for (let i = 0; i < part.vertices.length; i += 3) {
      const [u, y, z] = part.vertices.slice(i, i + 3);
      const across = hanger ? u - x : z;
      if (Math.abs(Math.abs(across) - slotWidth / 2) < .001) rail.push(y);
    }
    assert.equal(Math.min(...rail), hanger ? -30 : 0);
    assert.equal(Math.max(...rail), hanger ? 0 : 30);
    assert.ok(slotWidth > thickness);
  }
});

test("Sea Beastie preserves its four color slots and individually selectable duplicate parts", () => {
  const { parts, beds } = viewerModel(builtProject("sea-beastie"), false);
  assert.equal(beds.length, 4);
  assert.equal(new Set(parts.map(p => p.name)).size, 9);
  assert.deepEqual(parts.filter(p => p.plate === 4).map(p => p.name), ["07-Neon-Pink-Sails"]);
  assert.equal(new Set(parts.map(p => p.color)).size, 4);
  for (const part of parts) {
    assert.ok(volume(part) > 0);
    const [x, y] = beds[part.plate - 1];
    checkPlacement(part, x, y, 256);
  }
});

test("Sea Beastie retains the stern steps above the engraved transom", () => {
  const hull = viewerParts(builtProject("sea-beastie"), true).find(p => p.name.startsWith("01"))!;
  const seam = new Box3().setFromArray(hull.vertices).min.y;
  function sternAt(height: number) {
    const ray = new Ray(new Vector3(65 * modelScale, seam + height * modelScale, .2 * modelScale),
      new Vector3(-1, 0, 0));
    const vertex = (i: number) => new Vector3().fromArray(hull.vertices, hull.triangles[i] * 3);
    let aft = -Infinity;
    for (let i = 0; i < hull.triangles.length; i += 3) {
      const hit = ray.intersectTriangle(vertex(i), vertex(i + 1), vertex(i + 2), false, new Vector3());
      if (hit) aft = Math.max(aft, hit.x);
    }
    return aft / modelScale;
  }
  assert.ok(Math.abs(sternAt(5.8) - 59.76) < .001);
  assert.ok(Math.abs(sternAt(6.4) - 57.59) < .001);
  assert.ok(Math.abs(sternAt(10) - 55.44) < .001);
});

test("Sea Beastie assembles every printed piece with the raised sails seated", () => {
  const path = builtProject("sea-beastie");
  const parts = viewerParts(path, true);
  assert.deepEqual(parts.map(p => p.name), viewerParts(path, false).map(p => p.name));
  const bounds = (code: string) => new Box3().setFromArray(parts.find(p => p.name.startsWith(code))!.vertices);
  assert.ok(Math.abs(bounds("07").max.y - 208.45 * modelScale) < .001);
  assert.ok(Math.abs(bounds("02").max.y - bounds("01").min.y) < .001);
  assert.ok(Math.abs(bounds("04").min.y) < .001);
  const seam = bounds("01").min.y;
  const center = (code: string) => bounds(code).getCenter(new Vector3());
  assert.ok(Math.abs(center("03").y - seam) < .001);
  assert.ok(Math.abs(center("03").x + 31.96 * modelScale) < .001);
  assert.ok(Math.abs(bounds("04").max.y - bounds("02").min.y - 3.25 * modelScale) < .001);
  assert.ok(Math.abs(center("06").x - 68.04 * modelScale) < .001);
  assert.ok(parts.every(p => volume(p) > 0));
});
