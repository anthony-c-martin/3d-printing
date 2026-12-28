import assert from "node:assert/strict";
import { test } from "node:test";
import initGeos from "geos-wasm";
import { geojsonToGeosGeom } from "geos-wasm/helpers";
import { Box3, BoxGeometry, BufferGeometry, DoubleSide, Float32BufferAttribute, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from "three";
import { archive, field, readParts, type Part } from "../../src/mesh.ts";
import { checkPlacement } from "../../src/package.ts";
import { Simulation } from "../../src/physics.ts";
import { builtProject } from "../../src/test-helpers.ts";
import { assembled, bodyName, color, crownHeight, hoodHeights, joints, lengths, linkNames, minionName, minionPosition } from "./design.ts";
import { verifyTailMotion } from "./motion.ts";

const path = builtProject("mr-buvis");
const parts = readParts(path);

test("the exported tail swings about 24° at each hinge and wags in both directions without interference", async t => {
  const { range, wag, samples, largestStep } = await verifyTailMotion(parts);
  const format = (angles: readonly number[]) => angles.map(angle => `${angle.toFixed(2)}°`).join(" to ");
  t.diagnostic(`${samples} collision samples (largest hinge step ${largestStep.toFixed(2)}°).`);
  range.forEach((angles, i) => t.diagnostic(`Hinge ${i + 1}: ${format(angles)}`));
  t.diagnostic(`Whole-tail tip heading: ${format(wag)}`);
});

test("the motion check rejects interference that is absent from the saved print pose", async () => {
  const [frog, ...rest] = parts;
  const straightTipY = lengths.reduce((sum, length) => sum + length, 0);
  const blocker = new BoxGeometry(3, 3, 6).translate(6, straightTipY + 26, 6);
  const faces = blocker.getIndex();
  assert.ok(faces);
  const obstructed = {
    ...frog,
    vertices: [...frog.vertices, ...blocker.getAttribute("position").array],
    triangles: [...frog.triangles, ...Array.from(faces.array, i => i + frog.vertices.length / 3)],
  };
  await assert.rejects(verifyTailMotion([obstructed, ...rest]), /Straightening from the print pose: Mr\. Buvis and Tail tip intersect/);
});

test("posing stops when a downstream link hits an obstacle and allows reversing", async () => {
  const box = new BoxGeometry(3, 3, 10).translate(-41, 132, 6);
  const stop = { name: "stop", vertices: box.getAttribute("position").array, triangles: box.getIndex()!.array };
  const sim = await Simulation.create([...parts, stop], joints, { contacts: false });
  try {
    const turn = sim.beginTurn(0);
    const result = turn(43);
    assert.deepEqual(result.blockedBy, [linkNames.at(-1), stop.name]);
    assert.ok(result.angle > 0 && result.angle < 43);
    assert.equal(turn(0).blockedBy, undefined);
    assert.deepEqual(sim.interferences(), []);
  } finally {
    sim.free();
  }
});

test("under gravity the untouched plate stays at rest, and posing a hinge stops at its limit", async () => {
  const sim = await Simulation.create(parts, joints);
  try {
    sim.step(2);
    sim.angles().forEach((angle, i) => assert.ok(Math.abs(angle) < 3, `${joints[i].child} crept ${angle.toFixed(1)}° at rest`));
    const { w } = sim.pose(minionName).rotation;
    assert.ok(2 * Math.acos(Math.min(1, Math.abs(w))) * 180 / Math.PI < 2, "The minion should stand on its flat base");
    sim.reset();
    const [, upper] = joints[0].limits!;
    const turn = sim.beginTurn(0);
    assert.equal(turn(10).angle, 10);
    const { angle, blockedBy } = turn(upper + 20);
    assert.equal(blockedBy, "limit");
    assert.equal(angle, upper);
    assert.deepEqual(sim.interferences(), []);
  } finally {
    sim.free();
  }
});

test("the frog and six linked segments stay together beside the separate minion", async () => {
  const model = archive(path).text("3D/3dmodel.model");
  assert.equal([...model.matchAll(/<item\b/g)].length, 2, "Only the frog and minion may be arranged separately");
  assert.equal(parts.length, 8);
  const beds = parts.filter(part => part.name !== minionName)
    .map(part => new Box3().setFromArray(part.vertices));
  const minion = parts.find(part => part.name === minionName);
  assert.ok(minion);
  const minionBounds = new Box3().setFromArray(minion.vertices);
  for (const bed of [...beds, minionBounds]) {
    assert.equal(bed.min.z, 0);
  }
  assert.ok(beds.every(bed => !bed.clone().expandByScalar(3).intersectsBox(minionBounds)));
  assert.ok(minionBounds.max.z > 29 && minionBounds.max.z < 31);
  const assembly = beds.reduce((box, bed) => box.union(bed), new Box3());
  const size = assembly.getSize(new Vector3());
  assert.ok(Math.abs(size.z - 65) < .05 && size.y > 160 && size.y < 195);
  const { vertices } = parts[0];
  const bounds = new Box3().setFromArray(vertices);

  const coordinates: number[][] = [];
  for (let i = 0; i < vertices.length; i += 3) {
    if (vertices[i + 2] === 0) coordinates.push([vertices[i], vertices[i + 1]]);
  }
  const geos = await initGeos();
  const contacts = geojsonToGeosGeom({ type: "MultiPoint", coordinates }, geos);
  const footprint = geos.GEOSConvexHull(contacts);
  const center = geojsonToGeosGeom({ type: "Point", coordinates: [0, bounds.getCenter(new Vector3()).y] }, geos);
  const centralPatch = geos.GEOSBuffer(center, 8, 16);
  try {
    assert.equal(geos.GEOSCovers(footprint, centralPatch), 1);
  } finally {
    for (const ptr of [contacts, footprint, center, centralPatch]) geos.GEOSGeom_destroy(ptr);
  }
});

function surface({ vertices, triangles }: Part) {
  const geometry = new BufferGeometry()
    .setAttribute("position", new Float32BufferAttribute(vertices, 3))
    .setIndex(triangles);
  return new Mesh(geometry, new MeshBasicMaterial({ side: DoubleSide }));
}

function hit(mesh: Mesh, origin: Vector3, direction: Vector3) {
  const [intersection] = new Raycaster(origin, direction).intersectObject(mesh);
  assert.ok(intersection, `Missing mesh surface from ${origin.toArray()}`);
  return intersection.point;
}

test("the 3MF retains both pupil slits and the wide smile", () => {
  const frog = surface(parts[0]);
  function faceY(x: number, z: number) {
    return hit(frog, new Vector3(x, -60, z), new Vector3(0, 1, 0)).y;
  }
  for (const x of [-17, 17]) {
    assert.ok(faceY(x, 54) > faceY(x, 57) + 2, "Pupil recess must be visible in the mesh");
  }
  assert.ok(faceY(0, 39) > faceY(0, 41) + 1, "Smile must be visible in the mesh");
});

test("the front claws extend past all six toe pads and end in a rounded profile", () => {
  const frog = surface(parts[0]);
  const forward = new Vector3(0, 1, 0);
  for (const side of [-1, 1]) {
    for (const [x, y] of [[11.7, -31], [18, -35], [25.1, -32.5]]) {
      const tip = hit(frog, new Vector3(side * x, -55, 1.75), forward);
      const flank = hit(frog, new Vector3(side * (x + 1.2), -55, 1.75), forward);
      assert.ok(tip.y < y - 6.5 && flank.y > tip.y + .4);
    }
  }
});

test("the minion has a centered pupil recess and a pill-shaped body", () => {
  const part = parts.find(part => part.name === minionName);
  assert.ok(part);
  const minion = surface(part);
  const { x, y } = minionPosition;
  const front = (dx: number) => hit(minion, new Vector3(x + dx, y - 25, 18.85), new Vector3(0, 1, 0)).y;
  const back = (z: number) => hit(minion, new Vector3(x, y + 25, z), new Vector3(0, -1, 0)).y;
  for (const side of [-1, 1]) {
    assert.ok(front(0) - front(side * 2.3) > 1, "The single pupil is recessed between the sides of the eye");
    assert.ok(front(side * 6) - front(side * 2.3) > 3, "The rest of the face has no second eye");
  }
  assert.ok(Math.abs(back(11) - back(19)) < .1 && back(19) - back(28) > 3.5);
});

test("the Bambu project uses only filament one for both characters", () => {
  const printPath = path.replace(/\.3mf$/, "-print.3mf");
  const { config, settings } = archive(printPath);
  assert.equal(config?.object.length, 2);
  assert.deepEqual(config.object.map(obj => field(obj, "name")), [bodyName, minionName]);
  assert.equal(config.plate[0].model_instance.length, 2);
  for (const object of config.object) {
    assert.equal(field(object, "extruder"), "1");
    for (const part of object.part ?? []) assert.equal(field(part, "extruder"), "1");
  }
  const plate = readParts(printPath);
  assert.equal(plate.length, parts.length);
  assert.ok(plate.every(part => part.color === color));
  assert.equal(settings.enable_prime_tower, "0");
  for (const part of plate) checkPlacement(part, 128, 128, 256);
});

test("the tail starts broad, tapers through the links and finishes in a lifted wisp", () => {
  const head = new Box3();
  const { vertices: body } = parts[0];
  for (let i = 0; i < body.length; i += 3) {
    if (body[i + 2] > 39) head.expandByPoint(new Vector3().fromArray(body, i));
  }
  const headWidth = head.max.x - head.min.x;
  const widths: number[] = [];
  for (const [i, name] of linkNames.entries()) {
    const { x, y, angle } = assembled[name];
    const cos = Math.cos(angle * Math.PI / 180), sin = Math.sin(angle * Math.PI / 180);
    const { vertices } = parts[i + 1];
    const local = new Box3(), tip = new Box3();
    for (let j = 0; j < vertices.length; j += 3) {
      const dx = vertices[j] - x, dy = vertices[j + 1] - y;
      const point = new Vector3(dx * cos + dy * sin, dy * cos - dx * sin, vertices[j + 2]);
      local.expandByPoint(point);
      if (point.y > 32) tip.expandByPoint(point);
    }
    widths.push(local.max.x - local.min.x);
    if (i === 0) {
      assert.ok(local.max.z > 22, "The base segment must be plump in profile");
      const mesh = surface(parts[i + 1]);
      const flank = local.max.x * .8;
      const direction = new Vector3(-sin, cos, 0);
      const origin = new Vector3(x + flank * cos, y + flank * sin, 4.63);
      const leading = hit(mesh, origin, direction);
      const trailing = hit(mesh, origin.clone().addScaledVector(direction, 40), direction.clone().negate());
      assert.ok(leading.distanceTo(trailing) > 8, "The widest link needs rounded shoulders, not a sharp wedge");
    }
    if (i === linkNames.length - 1) {
      assert.ok(!tip.isEmpty() && tip.min.z > 5, "The wisp must lift away from the build plate");
      assert.ok(tip.max.x - tip.min.x < 6, "The lifted tip must taper");
    }
  }
  assert.ok(widths[0] > 44 && widths[0] < headWidth, "The tail should be full without outgrowing the head");
  assert.ok(widths.slice(1, -1).every((width, i) => width < widths[i] - 1));
});

test("each bed-anchored eye has a captive lip, running clearance and an overhead bridge gap", () => {
  for (const [i, name] of linkNames.entries()) {
    const { x, y } = assembled[name];
    const forward = new Vector3(1, 0, 0);
    const axle = surface(parts[i]);
    const eye = surface(parts[i + 1]);
    const width = (mesh: Mesh, z: number) =>
      hit(mesh, new Vector3(x, y, z), forward).x - x;
    for (const z of [.5, 1.25, 2.5])
      assert.ok(Math.abs(width(eye, z) - width(axle, z) - .45) < .025);
    assert.ok(width(axle, .5) > width(eye, 2.5) + .7, "The lip must not pass through the eye");
    const a = assembled[parts[i].name].angle * Math.PI / 180;
    const origin = new Vector3(x + 4.5 * Math.sin(a), y - 4.5 * Math.cos(a), 4.5);
    const underside = hit(axle, origin, new Vector3(0, 0, 1)).z;
    const top = hit(eye, origin, new Vector3(0, 0, -1)).z;
    assert.ok(Math.abs(underside - top - .6) < .01);
  }
});

test("rounded caps follow the next shell with half a millimeter of clearance", () => {
  const meshes = parts.map(surface);
  for (const [i, name] of linkNames.entries()) {
    const { x, y, angle } = assembled[name];
    const center = new Vector3(x, y, hoodHeights[i] - crownHeight);
    const a = angle * Math.PI / 180;
    const forward = new Vector3(-Math.sin(a), Math.cos(a), 0);
    const cap = hit(meshes[i], center, forward);
    const shell = hit(meshes[i + 1], center, forward);
    assert.ok(Math.abs(cap.distanceTo(shell) - .5) < .01, `${name} cap clearance`);
  }
});

test("the overlapping shell shrouds the root hinge from above", () => {
  const frog = surface(parts[0]);
  const { x, y } = assembled[linkNames[0]];
  for (const side of [-1, 1]) {
    const cover = hit(frog, new Vector3(x + side * 9, y, 35), new Vector3(0, 0, -1));
    assert.ok(cover.z > 13);
  }
});
