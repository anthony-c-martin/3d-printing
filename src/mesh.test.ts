import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { Box3, Vector3 } from "three";
import { volume } from "./mesh.ts";
import { viewerParts } from "./viewer.ts";
import { isFile } from "./projects.ts";

test("reject an open shell or a reversed face even when volume stays positive", () => {
  const tetra = {
    name: "tetra", vertices: [0,0,0, 1,0,0, 0,1,0, 0,0,1],
    triangles: [0,2,1, 0,1,3, 0,3,2, 1,2,3],
  };
  assert.equal(volume(tetra), 1 / 6);
  assert.throws(() => volume({ ...tetra, triangles: tetra.triangles.slice(3) }), /open edge/);
  assert.throws(() => volume({ ...tetra, triangles: [0,1,2,...tetra.triangles.slice(3)] }), /reversed face/);
});

function builtProject(name: string) {
  const path = `output/${name}/${name}.3mf`;
  if (!isFile(path)) execFileSync(process.execPath, ["src/project.ts", "rebuild", name]);
  return path;
}

test("Casper assembly restores the plate offsets and seats the portrait in the panel", () => {
  const parts = viewerParts(builtProject("casper"), true);
  const bounds = (name: string) => new Box3().setFromArray(parts.find(p => p.name === name)!.vertices);
  const box = new Box3();
  for (const part of parts) box.union(bounds(part.name));
  assert.ok(box.getSize(new Vector3()).distanceTo(new Vector3(200, 197.291, 10.2)) < .001);
  assert.ok(Math.abs(bounds("panel_1").max.z - bounds("dog_1").min.z - .4) < .001);
});

test("SeaBeastie preserves its four color slots and individually selectable duplicate parts", () => {
  const parts = viewerParts(builtProject("sea-beastie"), false);
  assert.equal(new Set(parts.map(p => p.name)).size, 10);
  assert.equal(new Set(parts.map(p => p.color)).size, 4);
  for (const part of parts) {
    assert.ok(volume(part) > 0);
    assert.ok(Math.abs(new Box3().setFromArray(part.vertices).min.z) < .001);
  }
});

test("SeaBeastie seats one sail option at a time without moving the hull", () => {
  for (const furled of [false, true]) {
    const parts = viewerParts(builtProject("sea-beastie"), true, furled);
    assert.equal(parts.length, 9);
    const bounds = (code: string) => new Box3().setFromArray(parts.find(p => p.name.startsWith(code))!.vertices);
    const mast = bounds(furled ? "07B" : "07A");
    assert.ok(Math.abs(mast.max.y - 208.45) < .001);
    assert.ok(Math.abs(bounds("02").max.y - bounds("01").min.y) < .001);
    assert.ok(Math.abs(bounds("04").min.y) < .001);
    assert.ok(parts.every(p => volume(p) > 0));
  }
});
