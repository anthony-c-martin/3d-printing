import { strict as assert } from "node:assert";
import { test } from "node:test";
import { Box3, Vector3 } from "three";
import { volume } from "../../src/mesh.ts";
import { viewerParts } from "../../src/viewer.ts";
import { builtProject } from "../../src/test-helpers.ts";
import { testPortrait } from "../_shared/portrait/test-helpers.ts";

testPortrait("indy", 197.429);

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
