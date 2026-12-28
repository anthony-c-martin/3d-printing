import { mkdirSync } from "node:fs";
import init, { type Manifold, type Vec3 } from "manifold-3d";
import { readParts, volume, type Mesh } from "../../../src/mesh.ts";
import { meshXml, write3mf } from "../../../src/export.ts";
import { writeFacetedStep } from "./faceted.ts";
import {
  bikeDeck, bikes, chairs, clearance, dog, dogBench, grill, grillDeck, heights, pieces, pins, plates, recess,
  platformSeat, ringDepth, ringRelief, rings, sign, transom, waterline, windows,
  type Piece,
} from "./design.ts";

const output = "output/blissful";
mkdirSync(output, { recursive: true });
const wasm = await init();
wasm.setup();
const { Manifold: Solid, Mesh64, CrossSection } = wasm;
const original = readParts("projects/blissful/blissful-single.3mf");
const shapes = new Map<string, Manifold>();

function source(name: string, x: number, y: number) {
  const part = original.find(p => p.name === name);
  if (!part) throw new Error(`Missing source body: ${name}`);
  const shape = new Solid(new Mesh64({ numProp: 3, vertProperties: Float64Array.from(part.vertices),
    triVerts: Uint32Array.from(part.triangles) }));
  return shape.translate(-x, -y, 0);
}

function upright(shape: Manifold, { yaw, mount: [x, y, z], roof }: Pick<Piece, "yaw" | "mount" | "roof">) {
  if (yaw === undefined) throw new Error("Expected an upright insert");
  return shape.rotate(90, 0, yaw).translate(x, y, z - (roof ? heights[roof] : 0));
}

function panel(width: number, height: number, gap = 0) {
  const radius = .65;
  return CrossSection.square([width - 2 * radius, height - 2 * radius], true)
    .offset(radius + gap, "Round", 2, 24);
}

const [steps, boat] = source("Blissful", 23, 54).splitByPlane([1, 0, 0], transom);
// Carry the blue hull under the swim platform, bevel the projecting lip
// and leave room for the grey steps to slide against the transom.
const flange = Solid.hull([3, 4.3].flatMap(z =>
  steps.slice(z).toPolygons()[0].map(([x, y]): Vec3 => [x, y, z])));
const [treads, platform] = steps.add(flange).splitByPlane([0, 0, 1], platformSeat);
shapes.set("Stern-Steps", treads.trimByPlane([1, 0, 0], transom + clearance)
  .translate(-transom, 0, -platformSeat));

// Lift the nine fittings out of the sunken aft cabin before filling it
// to deck level. A 1.6 mm grey floor covers the flat blue hull.
const cabinFloor = 4;
const [above, below] = boat.splitByPlane([0, 0, 1], cabinFloor);
const [structure, ...fittings] = above.decompose().sort((a, b) => b.volume() - a.volume());
if (fittings.length !== 9) throw new Error(`Expected nine aft fittings, found ${fittings.length}`);
const fill = Solid.cube([81, 46, bikeDeck - cabinFloor]).translate(89, -23, cabinFloor);
const [deck, keel] = Solid.union([structure, below, fill]).splitByPlane([0, 0, 1], waterline);
const raised = fittings.map(part => {
  const fitting = part.translate(0, 0, bikeDeck - cabinFloor);
  // The tall forward fitting needs to move inboard to clear the stairwell.
  const position = fitting.intersect(structure).volume() > .001 ? fitting.translate(0, -2, 0) : fitting;
  if (position.intersect(structure).volume() > .001) throw new Error("Cabin fitting intersects structure");
  return position;
});
let hull = Solid.union([deck, ...raised]);
let bottom = keel.add(platform);
for (const [x, y] of pins) {
  bottom = bottom.add(Solid.cylinder(1, 3, 3, 48).translate(x, y, waterline - .2));
  hull = hull.subtract(Solid.cylinder(1.2, 3 + clearance, 3 + clearance, 48).translate(x, y, waterline - .2));
}
shapes.set("Waterline", bottom.translate(-106, 0, 0));
for (const pane of windows) {
  const { width, height } = pane;
  const tool = upright(panel(width, height, clearance).extrude(1), pane);
  const cut = hull.intersect(tool).volume();
  if (Math.abs(cut - tool.volume() * recess) > .01) throw new Error(`Non-flat window at ${pane.mount} (${cut})`);
  hull = hull.subtract(tool);
}
// Take the footprint just above the supporting face to exclude coplanar
// deck triangles. Extend it down into a matching, slightly wider pocket.
function separateDetail(parent: Manifold, piece: Piece, level: number, size: Vec3) {
  const [x, y] = piece.mount;
  const cut = level + .0001;
  const tool = Solid.cube(size, true).translate(x, y, cut + size[2] / 2);
  const [detail, rest] = parent.split(tool);
  const footprint = detail.slice(cut + .0001);
  const base = footprint.extrude(recess + .01).translate(0, 0, level - recess);
  const pocket = footprint.offset(clearance, "Round", 2, 24).extrude(recess + .1).translate(0, 0, level - recess);
  shapes.set(piece.name, detail.add(base).translate(-x, -y, recess - level));
  return rest.subtract(pocket);
}

hull = separateDetail(hull, bikes, bikeDeck, [29, 27, 18]);
function lifeRing(gap: number, depth: number) {
  return CrossSection.circle(5.45 + gap, 64).subtract(CrossSection.circle(3.65 - gap, 64)).extrude(depth);
}

for (const ring of rings) {
  // Replace the raised moulding with a flush backing across the rail gaps.
  const trim = Solid.cylinder(1, 6.3, 6.3, 64).translate(0, 0, ringDepth);
  const backing = Solid.cylinder(1.6, 6.3, 6.3, 64).translate(0, 0, ringDepth - 1.6);
  hull = hull.subtract(upright(trim, ring)).add(upright(backing, ring))
    .subtract(upright(lifeRing(clearance, ringDepth + .1), ring));
  shapes.set(ring.name, lifeRing(0, ringDepth + ringRelief));
}
shapes.set("Blissful", hull.translate(-105, 0, -waterline));

const roofs = { Flybridge: source("Flybridge", 20, 125), Terrace: source("Terrace", 35, 125) };
roofs.Flybridge = separateDetail(roofs.Flybridge, grill, grillDeck, [20, 27, 24]);
roofs.Terrace = separateDetail(roofs.Terrace, dog, dogBench, [13, 19, 9]);
// Take the actual bow lettering as a stencil. Two bridges keep the centres
// of the B attached to the surround so the entire sign is one print.
const letters = roofs.Flybridge.rotate(0, 90, 0).slice(-7.2).rotate(90).translate(0, -7.24);
const bridge = CrossSection.square([3, .85], true);
const stencil = letters.subtract(bridge.translate(-16, 1.5)).subtract(bridge.translate(-16, -1.5));
const plaque = panel(41.6, 8.4);
shapes.set(sign.name, plaque.subtract(stencil).extrude(1));
roofs.Flybridge = roofs.Flybridge.subtract(upright(panel(41.6, 8.4, clearance).extrude(1.2), sign));

// The thin grey pans cannot take a recess. Put the notch in the thicker
// cushion instead, offset toward the back so the cover only fits one way.
for (const { name, mount, roof } of chairs) {
  if (!roof) throw new Error(`Missing roof for ${name}`);
  const [x, y, z] = mount;
  const level = z - heights[roof];
  const tool = Solid.cube([12, 12, 10], true).translate(x, y, level + 5);
  const [top, rest] = roofs[roof].split(tool);
  const back = top.slice(level + 4).bounds();
  const dx = (back.min[0] + back.max[0]) / 2 - x;
  const dy = (back.min[1] + back.max[1]) / 2 - y;
  const [width, depth] = roof === "Flybridge" ? [3.4, 1.6] : [1.6, 3.4];
  const key = (gap: number, height: number) => panel(width, depth, gap).extrude(height + .1)
    .translate(x + dx / 3, y + dy / 3, level - .1);
  roofs[roof] = rest.add(key(0, recess));
  shapes.set(name, top.subtract(key(clearance, recess + .2)).translate(-x, -y, -level));
}
shapes.set("Flybridge", roofs.Flybridge.translate(-55, 0, 0));
shapes.set("Terrace", roofs.Terrace.translate(-139, 0, 0));
shapes.set("Tender", source("Tender", 150, 188));
shapes.set("Kayak", source("Kayak", 151.5, 211));

function mesh(name: string, shape: Manifold): Mesh {
  if (shape.status() !== "NoError" || shape.decompose().length !== 1)
    throw new Error(`${name}: ${shape.status()}, ${shape.decompose().length} shells`);
  const { vertProperties, triVerts } = shape.getMesh64();
  const result = { name, vertices: Array.from(vertProperties), triangles: Array.from(triVerts) };
  if (Math.abs(volume(result) - shape.volume()) > .001) throw new Error(`Volume mismatch: ${name}`);
  return result;
}

for (const { slot, label } of plates) {
  const batch = pieces.filter(piece => piece.slot === slot).map(({ name, bed: [x, y] }) => {
    const shape = shapes.get(name);
    if (!shape) throw new Error(`Missing geometry: ${name}`);
    return mesh(name, shape.translate(x, y, 0));
  });
  write3mf(`${output}/${label}.3mf`,
    batch.map((part, i) => `<object id="${i + 1}" type="model" name="${part.name}">${meshXml(part)}</object>`),
    batch.map((_, i) => `<item objectid="${i + 1}"/>`));
  writeFacetedStep(`${output}/${label}.step`, batch);
}
