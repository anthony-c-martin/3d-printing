import { strict as assert } from "node:assert";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Box3, Ray, Vector3 } from "three";
import init from "manifold-3d";
import { readParts, volume } from "../../src/mesh.ts";
import { checkPlacement } from "../../src/package.ts";
import { viewerModel } from "../../src/viewer.ts";
import { builtProject } from "../../src/test-helpers.ts";
import { colors, pieces, windows } from "./source/design.ts";

const path = "projects/blissful/blissful.3mf";

test("Blissful slice results match both original downloads", () => {
  const folder = "projects/blissful";
  const report = JSON.parse(readFileSync(`${folder}/source/slicing.json`, "utf8"));
  for (const file of ["blissful.3mf", "blissful-single.3mf"])
    assert.equal(createHash("sha256").update(readFileSync(`${folder}/${file}`)).digest("hex"), report[file].sha256);
});

test("Blissful originals keep the same five pieces on one bed with or without the AMS", () => {
  const parts = readParts(path);
  const single = readParts("projects/blissful/blissful-single.3mf");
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

test("Blissful fits four single-filament plates without overlapping print footprints", () => {
  const { parts, beds } = viewerModel(builtProject("blissful"), false);
  assert.equal(beds.length, 4);
  assert.equal(parts.length, 17);
  assert.equal(parts.find(p => p.name === "Stern-Steps")?.color, "#929499");
  assert.deepEqual(parts.filter(p => p.color === "#005BF1").map(p => p.name).sort(), ["Grill", "Waterline"]);
  for (const name of ["Lady", "Bicycles"])
    assert.equal(parts.find(p => p.name === name)?.color, "#FF5F00");
  assert.equal(new Set(parts.map(p => p.name)).size, parts.length);
  for (const [index, bed] of beds.entries()) {
    const batch = parts.filter(p => p.plate === index + 1);
    assert.deepEqual([...new Set(batch.map(p => p.color))], [colors[index]]);
    const boxes: Box3[] = [];
    for (const p of batch) {
      checkPlacement(p, bed[0], bed[1], 256);
      const box = new Box3().setFromArray(p.vertices).expandByScalar(2);
      assert.ok(!boxes.some(other => other.intersectsBox(box)), p.name);
      boxes.push(box);
    }
  }
});

test("Blissful pieces are connected and seat without interference", async () => {
  const wasm = await init();
  wasm.setup();
  const { parts } = viewerModel(builtProject("blissful"), true);
  const solids = parts.map(p => new wasm.Manifold(new wasm.Mesh64({ numProp: 3,
    vertProperties: Float64Array.from(p.vertices), triVerts: Uint32Array.from(p.triangles) })));
  for (const [i, a] of solids.entries()) {
    const { name } = parts[i];
    assert.equal(a.decompose().length, 1, name);
    if (name === "Waterline") {
      assert.ok(Math.abs(a.boundingBox().max[1] - 11.2) < .001);
      const keel = a.rotate(90, 0, 0);
      for (const height of [4.5, 7, 10.3]) {
        const section = keel.slice(height);
        assert.equal(section.toPolygons().length, 1);
        assert.ok(section.area() > 10500);
      }
      assert.equal(keel.slice(10.5).decompose().length, 2);
      const deck = solids[parts.findIndex(p => p.name === "Blissful")];
      assert.ok(Math.abs(deck.boundingBox().min[1] - 10.4) < .001);
      assert.ok(a.translate(0, .001, 0).intersect(deck).volume() > 11);
    }
    for (const b of solids.slice(0, i))
      assert.ok(a.intersect(b).volume() < .0001, `${name} intersects another part`);
    if (name === "Stern-Steps") {
      const keel = solids[parts.findIndex(p => p.name === "Waterline")];
      const deck = solids[parts.findIndex(p => p.name === "Blissful")];
      assert.ok(Math.abs(a.boundingBox().min[1] - 4.4) < .001);
      assert.ok(a.translate(0, -.01, 0).intersect(keel).volume() > 3.8);
      assert.ok(a.translate(.5, .1, 0).intersect(keel).volume() < .0001);
      const base = keel.rotate(90, 0, 0).slice(4.3);
      assert.equal(base.bounds().max[0].toFixed(2), "209.08");
      assert.ok(Math.abs(a.minGap(deck, 1) - .22) < .001);
      continue;
    }
    if (["Tender", "Kayak", "Blissful"].includes(name)) continue;
    const piece = pieces.find(p => p.name === name)!;
    const parent = piece.roof && piece.roof !== name ? piece.roof : "Blissful";
    const base = solids[parts.findIndex(p => p.name === parent)];
    const angle = (piece.yaw ?? 0) * Math.PI / 180;
    const direction = piece.yaw === undefined ? new Vector3(0, name === "Waterline" ? -1 : 1, 0)
      : new Vector3(Math.sin(angle), 0, Math.cos(angle));
    const moved = (distance: number) => a.translate(direction.clone().multiplyScalar(distance).toArray());
    // A shallow intrusion distinguishes a useful mating face from point contact.
    assert.ok(moved(-.01).intersect(base).volume() > .4, `${name} lacks contact with ${parent}`);
    for (const distance of [.05, .2, .4, .6, .8, 1, 1.4, 2, 5, 10, 20, 35])
      assert.ok(moved(distance).intersect(base).volume() < .0001, `${name} binds at ${distance} mm`);
    const roof = piece.roof === name;
    if (!roof && !["Waterline", "Bicycles", "Lady", "Nameplate"].includes(name)) continue;
    const gap = roof ? .32 : .22;
    for (const axis of [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)]) {
      if (Math.abs(axis.dot(direction)) > .001) continue;
      for (const sign of [-1, 1]) {
        const overlap = (d: number) => a.translate(axis.clone().multiplyScalar(d * sign).toArray()).intersect(base).volume();
        assert.ok(overlap(gap - .01) < .0001 && overlap(gap + .01) > .0001, `${name} clearance`);
      }
    }
  }
});

test("All 19 windows are blind recesses in the grey cabin", async () => {
  const wasm = await init();
  wasm.setup();
  const { parts } = viewerModel(builtProject("blissful"), true);
  const hull = parts.find(p => p.name === "Blissful")!;
  assert.equal(hull.color, "#929499");
  const solid = new wasm.Manifold(new wasm.Mesh64({ numProp: 3,
    vertProperties: Float64Array.from(hull.vertices), triVerts: Uint32Array.from(hull.triangles) }));
  assert.equal(windows.length, 19);
  for (const { mount: [x, y, z], yaw, width } of windows) {
    const angle = yaw! * Math.PI / 180;
    const probe = (out: number, across = 0) => wasm.Manifold.cube(.05, true)
      .translate(x + out * Math.sin(angle) + across * Math.cos(angle), z,
        -y + out * Math.cos(angle) - across * Math.sin(angle)).intersect(solid).volume();
    assert.ok(probe(-.05) > .0001);
    assert.equal(probe(.05), 0);
    assert.ok(probe(.35, width / 2 + .4) > .0001);
    assert.equal(probe(.45, width / 2 + .4), 0);
  }
});

test("Blissful seats both roofs with clearance above all eight pins", () => {
  const { parts, beds } = viewerModel(builtProject("blissful"), true);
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
