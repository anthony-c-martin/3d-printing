import { strict as assert } from "node:assert";
import { test } from "node:test";
import { Box3, Ray, Vector3 } from "three";
import { volume } from "../../src/mesh.ts";
import { checkPlacement } from "../../src/package.ts";
import { viewerModel, viewerParts } from "../../src/viewer.ts";
import { modelScale } from "./source/design.ts";
import { builtProject } from "../../src/test-helpers.ts";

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
