import { strict as assert } from "node:assert";
import { test } from "node:test";
import { Box3, Vector3 } from "three";
import { viewerParts } from "../../src/viewer.ts";
import { pieces, slotWidth, thickness } from "./source/design.ts";
import { builtProject } from "../../src/test-helpers.ts";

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
