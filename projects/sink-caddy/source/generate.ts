import { mkdirSync } from "node:fs";
import init from "replicad-opencascadejs";
import {
  assembleWire, basicFaceExtrusion, drawRoundedRectangle, isShape3D, makeCompound, makeCylinder, makeFace, makeLine,
  measureVolume, setOC, Sketch, Vector, type Shape3D, type Point, type Point2D,
} from "replicad";
import { saveStep, tessellate } from "../../../src/cad.ts";
import { identity, meshXml, write3mf } from "../../../src/export.ts";
import { checkPlacement } from "../../../src/package.ts";
import { foot, footNames, holder, lattice, locator, name, partColor, partNames, parts, plates, seatZ, tray, trayFloorAt, trayTip, type PartName } from "./design.ts";

const oc = await init();
setOC(oc);

function rounded(width: number, depth: number, radius: number, z = 0, x = 0, y = 0) {
  const sketch = drawRoundedRectangle(width, depth, radius).translate(x, y).sketchOnPlane("XY", z);
  if (!(sketch instanceof Sketch)) throw new Error("Expected one rounded rectangle");
  return sketch;
}

function prism(points: Point[], direction: Point) {
  const wire = assembleWire(points.map((point, i) => makeLine(point, points[(i + 1) % points.length])));
  return basicFaceExtrusion(makeFace(wire), new Vector(direction));
}

function dripTray() {
  const { width, depth, radius, wall, height, outletWidth } = tray;
  const lipStart = -depth / 2 + 2 * wall;
  const lipDepth = lipStart - trayTip;
  const lipWidth = outletWidth + 2 * wall;
  const channelStart = lipStart - wall / 2;
  const channelEnd = trayTip - 1;
  const halfSpan = width / 2 + 1, back = depth / 2 + 1;
  const halfOutlet = outletWidth / 2;
  const cavity = rounded(width - 2 * wall, depth - 2 * wall, radius - wall).extrude(height + 1)
    .fuse(rounded(outletWidth, channelStart - channelEnd, 0, 0, 0,
      (channelStart + channelEnd) / 2).extrude(height + 1));
  const span = [-halfSpan, -halfOutlet, halfOutlet, halfSpan];
  const profile: Point[] = span.map(x => [x, back, trayFloorAt(back, x)]);
  profile.push([halfSpan, back, height + 5], [-halfSpan, back, height + 5]);
  const slope = prism(profile, [0, channelEnd - back, trayFloorAt(channelEnd) - trayFloorAt(back)]);
  const lipY = (lipStart + trayTip) / 2;
  const lipMid = trayTip + tray.lipReach / 2;
  // Round the spout's two underside edges before fusing it, leaving the tray bed face flat.
  const outer = rounded(lipWidth, lipDepth, 0, 0, 0, lipY).extrude(height)
    .fillet(tray.outletFillet, finder => finder.either([
      edge => edge.containsPoint([-lipWidth / 2, lipMid, 0]),
      edge => edge.containsPoint([lipWidth / 2, lipMid, 0]),
    ]));
  const lip = rounded(lipWidth, lipDepth, 1, 0, 0, lipY).extrude(height).intersect(outer);
  let shape = rounded(width, depth, radius).extrude(height)
    .fuse(lip)
    .cut(cavity.intersect(slope))
    .fillet(tray.outletFillet, finder => finder.either([
      edge => edge.containsPoint([-halfOutlet, lipMid, trayFloorAt(lipMid)]),
      edge => edge.containsPoint([halfOutlet, lipMid, trayFloorAt(lipMid)]),
    ]));
  for (const part of footNames) {
    const [x, y] = parts[part].pose;
    shape = shape.cut(makeCylinder(foot.pinRadius + foot.socketClearance, foot.socketDepth + 1, [x, y, -1]));
  }
  const { clearance, length, thickness, radius: tabRadius } = locator;
  const tabTop = seatZ + locator.height;
  const addTab = (w: number, d: number, x: number, y: number) => {
    shape = shape.fuse(rounded(w, d, tabRadius, 2, x, y).extrude(tabTop - 2));
  };
  const roundPadEnd = (x: number, roundY: number, squareY: number, top: number, radius: number) =>
    rounded(length, Math.abs(squareY - roundY), 0, 2, x, (roundY + squareY) / 2)
      .extrude(top - 2)
      .fillet(radius, finder => finder.either([
        edge => edge.containsPoint([x - length / 2, roundY, (2 + top) / 2]),
        edge => edge.containsPoint([x + length / 2, roundY, (2 + top) / 2]),
      ]));
  // Isolated pads keep the holders level without damming the sloped floor.
  for (const part of ["Brush-cup", "Sponge-cradle"] as const) {
    const [w, d] = parts[part].size;
    const [center] = parts[part].pose;
    for (const sideX of [-1, 1]) for (const sideY of [-1, 1]) {
      const nominalX = center + sideX * w / 4;
      const padX = sideY < 0 && part === "Sponge-cradle" ? Math.max(nominalX, halfOutlet + 12) : nominalX;
      const footEdge = d / 2 - holder.footInset;
      const padInner = sideY * (footEdge - 2.6);
      const tabInner = sideY * (footEdge + clearance);
      const tabOuter = tabInner + sideY * thickness;
      const padOuter = tabOuter - sideY * tabRadius;
      const pad = roundPadEnd(padX, padInner, padOuter, seatZ, 1.2);
      const tab = roundPadEnd(padX, tabOuter, tabInner, tabTop, tabRadius);
      shape = shape.fuse(pad.fuse(tab));
    }
    const halfFoot = w / 2 - holder.footInset;
    const outerSide = part === "Brush-cup" ? -1 : 1;
    addTab(thickness, length, center + outerSide * (halfFoot + clearance + thickness / 2), 0);
  }
  const brushRight = parts["Brush-cup"].pose[0] + parts["Brush-cup"].size[0] / 2 - holder.footInset;
  const spongeLeft = parts["Sponge-cradle"].pose[0] - parts["Sponge-cradle"].size[0] / 2 + holder.footInset;
  addTab(spongeLeft - brushRight - 2 * clearance, length, (brushRight + spongeLeft) / 2, 0);
  return shape;
}

function clipSlot(points: Point2D[], halfSpan: number, bottom: number, top: number) {
  for (const [axis, limit, sign] of [[0, -halfSpan, 1], [0, halfSpan, -1], [1, bottom, 1], [1, top, -1]] as const) {
    const clipped: Point2D[] = [];
    for (const [i, start] of points.entries()) {
      const end = points[(i + 1) % points.length];
      const a = sign * (start[axis] - limit), b = sign * (end[axis] - limit);
      if (a >= 0) clipped.push(start);
      if (a * b < 0) {
        const t = a / (a - b);
        const crossing: Point2D = [start[0] + t * (end[0] - start[0]), start[1] + t * (end[1] - start[1])];
        crossing[axis] = limit;
        clipped.push(crossing);
      }
    }
    points = clipped;
  }
  return points;
}

// Minimum width of a convex polygon: the smallest of its heights over each edge.
function minWidth(points: Point2D[]) {
  return Math.min(...points.map((start, i) => {
    const end = points[(i + 1) % points.length];
    const length = Math.hypot(end[0] - start[0], end[1] - start[1]);
    if (length < 1e-9) return Infinity;
    return Math.max(...points.map(p =>
      Math.abs((end[0] - start[0]) * (p[1] - start[1]) - (end[1] - start[1]) * (p[0] - start[0])) / length));
  }));
}

function perforateWalls(shape: Shape3D, width: number, depth: number, height: number) {
  const { cellEdge, insetFraction: inset, bottomBand, rimBand } = lattice;
  const panelTop = height - rimBand;
  const midZ = (panelTop + bottomBand) / 2;
  const columnPitch = cellEdge * Math.sqrt(3), rowPitch = cellEdge * 1.5;
  const rows = Math.ceil((panelTop - midZ + cellEdge) / rowPitch);
  // Equal-length axes 120 degrees apart give the same isometric cells on every face.
  const axes = [[0, cellEdge], [columnPitch / 2, -cellEdge / 2], [-columnPitch / 2, -cellEdge / 2]];
  const cutters: Shape3D[] = [];
  for (const frontBack of [true, false]) {
    const halfSpan = (frontBack ? width : depth) / 2 - holder.radius;
    const halfDepth = (frontBack ? depth : width) / 2;
    const columns = 1 + Math.ceil(halfSpan / columnPitch);
    for (let row = -rows; row <= rows; row++) {
      const z = midZ + row * rowPitch;
      for (let col = -columns; col <= columns; col++) {
        const x = (col + Math.abs(row % 2) / 2) * columnPitch;
        for (const [i, [ax, az]] of axes.entries()) {
          const [bx, bz] = axes[(i + 1) % axes.length];
          for (const start of [0, .5]) {
            const point = (u: number, v: number): Point2D => [x + u * ax + v * bx, z + u * az + v * bz];
            const lo = start + inset, hi = start + .5 - inset;
            const slot = clipSlot([
              point(lo, inset), point(hi, inset), point(hi, 1 - inset), point(lo, 1 - inset),
            ], halfSpan, bottomBand, panelTop);
            // Leave slivers solid so water can't collect in narrow pockets at the borders.
            if (slot.length < 3 || minWidth(slot) < lattice.minOpening) continue;
            for (const side of [-1, 1]) {
              const across = side * (halfDepth + 1);
              const cut = -side * (holder.wall + 2);
              const points: Point[] = slot.map(([along, up]) =>
                frontBack ? [along, across, up] : [across, along, up]);
              cutters.push(prism(points, frontBack ? [0, cut, 0] : [cut, 0, 0]));
            }
          }
        }
      }
    }
  }
  const tools = makeCompound(cutters);
  if (!isShape3D(tools)) throw new Error("Invalid holder lattice cutters");
  return shape.cut(tools);
}

function basket(part: "Brush-cup" | "Sponge-cradle") {
  const [width, depth, height] = parts[part].size;
  const { wall, floor, radius, footInset, drainBottomWidth, drainTopWidth, drainPitch } = holder;
  // Start the printable 45-degree transition flush with the slat tops.
  const foot = (z: number) => rounded(width - 2 * footInset, depth - 2 * footInset, radius - footInset, z);
  const shoulderZ = floor + footInset;
  let shape = foot(0).extrude(floor)
    .fuse(foot(floor).loftWith(rounded(width, depth, radius, shoulderZ), { ruled: true }))
    .fuse(rounded(width, depth, radius, shoulderZ).extrude(height - shoulderZ));
  // Follow the foot and shoulder with the interior so the low walls don't become solid blocks.
  const inset = (extra: number, z: number) =>
    rounded(width - 2 * (wall + extra), depth - 2 * (wall + extra), radius - wall - extra, z);
  const pocket = inset(footInset, floor).loftWith(inset(0, shoulderZ), { ruled: true })
    .fuse(inset(0, shoulderZ).extrude(height - shoulderZ + 1));
  shape = shape.cut(pocket);
  const cutHeight = floor + 1;
  const clipped = inset(footInset, -1).extrude(cutHeight + 1);
  const diagonal = Math.SQRT1_2;
  const run = width + depth;
  const count = Math.floor(((width + depth) * diagonal / 2 - wall - footInset) / drainPitch);
  for (let i = -count; i <= count; i++) {
    // Clip continuous diagonal cuts to the inner floor; the wider top leaves tapered ribs.
    const point = (across: number, z: number): Point =>
      [(i * drainPitch + across - run) * diagonal, (i * drainPitch + across + run) * diagonal, z];
    const bottom = drainBottomWidth / 2;
    const top = drainTopWidth / 2;
    const cutter = prism([
      point(-bottom, -1), point(bottom, -1), point(bottom, 0), point(top, floor),
      point(top, cutHeight), point(-top, cutHeight), point(-top, floor), point(-bottom, 0),
    ], [2 * run * diagonal, -2 * run * diagonal, 0]);
    shape = shape.cut(cutter.intersect(clipped));
  }
  return perforateWalls(shape, width, depth, height);
}

function trayFoot() {
  const { diameter, height, baseBevel, pinRadius, pinHeight } = foot;
  return makeCylinder(diameter / 2, height)
    .chamfer(baseBevel, finder => finder.inPlane("XY"))
    .fuse(makeCylinder(pinRadius, pinHeight + 1, [0, 0, height - 1]));
}

const leg = trayFoot();
const shapes: Record<PartName, Shape3D> = {
  "Drip-tray": dripTray(),
  "Brush-cup": basket("Brush-cup"),
  "Sponge-cradle": basket("Sponge-cradle"),
  "Foot-1": leg,
  "Foot-2": leg,
  "Foot-3": leg,
  "Foot-4": leg,
};

const assembly = partNames.map(part => ({
  name: part, color: partColor(part), shape: shapes[part].clone().translate(...parts[part].pose),
}));
for (const [i, part] of partNames.entries()) {
  const shape = shapes[part];
  const analyzer = new oc.BRepCheck_Analyzer(shape.wrapped);
  const valid = analyzer.IsValid(shape.wrapped);
  analyzer.delete();
  if (!valid || shape.solids.length !== 1) throw new Error(`Invalid CAD solid: ${part}`);
  for (const other of assembly.slice(0, i)) {
    if (measureVolume(assembly[i].shape.clone().intersect(other.shape)) > .001)
      throw new Error(`Assembly overlap: ${part} and ${other.name}`);
  }
}

const output = `output/${name}`;
mkdirSync(output, { recursive: true });
for (const [index, { label }] of plates.entries()) {
  const batch = partNames.filter(part => parts[part].plate === index + 1).map(part => {
    const [x, y] = parts[part].bed;
    return { name: part, color: partColor(part), shape: shapes[part].clone().translate(x, y, 0) };
  });
  const resources: string[] = [], items: string[] = [];
  for (const [i, { name: part, shape }] of batch.entries()) {
    const mesh = tessellate(part, shape, .001);
    checkPlacement(mesh, 0, 0, 256);
    resources.push(`<object id="${i + 1}" name="${part}" type="model">${meshXml(mesh)}</object>`);
    items.push(`<item objectid="${i + 1}" transform="${identity} 0 0 0"/>`);
  }
  await saveStep(`${output}/${label}.step`, batch);
  write3mf(`${output}/${label}.3mf`, resources, items);
}
await saveStep(`${output}/assembly.step`, assembly);
