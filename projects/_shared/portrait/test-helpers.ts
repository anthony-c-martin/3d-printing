import { strict as assert } from "node:assert";
import { test } from "node:test";
import { Box3, Vector3 } from "three";
import { viewerParts } from "../../../src/viewer.ts";
import { builtProject } from "../../../src/test-helpers.ts";

export function testPortrait(project: string, height: number) {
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
