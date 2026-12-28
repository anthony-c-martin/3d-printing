import { strict as assert } from "node:assert";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Box3, Ray, Vector3 } from "three";
import { readParts, volume } from "../../src/mesh.ts";
import { checkPlacement } from "../../src/package.ts";
import { viewerModel } from "../../src/viewer.ts";

const path = "projects/blissful/blissful.3mf";

test("Blissful slice results match both downloads", () => {
  const folder = "projects/blissful";
  const report = JSON.parse(readFileSync(`${folder}/slicing.json`, "utf8"));
  for (const file of ["blissful.3mf", "blissful-single.3mf"])
    assert.equal(createHash("sha256").update(readFileSync(`${folder}/${file}`)).digest("hex"), report[file].sha256);
});

test("Blissful keeps the same five pieces on one bed with or without the AMS", () => {
  const { parts, beds } = viewerModel(path, false);
  const single = readParts("projects/blissful/blissful-single.3mf");
  assert.deepEqual(beds, [[128, 128]]);
  assert.equal(parts.length, 20);
  assert.deepEqual(single.map(p => p.name), ["Blissful", "Flybridge", "Terrace", "Tender", "Kayak"]);
  for (const piece of single) {
    const colors = parts.filter(p => p.name === piece.name);
    assert.deepEqual(colors.map(p => p.color), ["#EDE8DC", "#174456", "#C48A52", "#EA5539"]);
    assert.ok(colors.every(p => p.plate === 1));
    assert.equal(piece.color, "#EDE8DC");
    const vertices = colors.flatMap(p => p.vertices);
    checkPlacement({ name: piece.name, vertices }, 128, 128, 256);
    const box = new Box3().setFromArray(vertices);
    const plain = new Box3().setFromArray(piece.vertices);
    assert.ok(box.min.distanceTo(plain.min) < .001 && box.max.distanceTo(plain.max) < .001);
    assert.ok(Math.abs(colors.reduce((sum, p) => sum + volume(p), 0) - volume(piece)) < .001);
  }
});

test("Blissful seats both roofs with clearance above all eight pins", () => {
  const { parts, beds } = viewerModel(path, true);
  assert.equal(beds.length, 0);
  function surface(name: string, x: number, side: number, fromAbove: boolean) {
    const ray = new Ray(new Vector3(x, fromAbove ? 100 : -1, side), new Vector3(0, fromAbove ? -1 : 1, 0));
    const hits: number[] = [];
    for (const part of parts.filter(p => p.name === name)) {
      const vertex = (i: number) => new Vector3().fromArray(part.vertices, part.triangles[i] * 3);
      for (let i = 0; i < part.triangles.length; i += 3) {
        const hit = ray.intersectTriangle(vertex(i), vertex(i + 1), vertex(i + 2), false, new Vector3());
        if (hit) hits.push(hit.y);
      }
    }
    return fromAbove ? Math.max(...hits) : Math.min(...hits);
  }
  for (const [roof, seat, xs] of [["Flybridge", 45.5, [38.5, 98.7]], ["Terrace", 34.5, [107.5, 168]]] as const) {
    for (const x of xs) for (const side of [-21.65, 21.65]) {
      const pin = surface("Blissful", x, side, true);
      const socket = surface(roof, x, side, false);
      assert.ok(Math.abs(pin - seat - 1.45) < .001);
      assert.ok(Math.abs(socket - pin - .27) < .001);
    }
  }
});
