import { mkdirSync } from "node:fs";
import initGeos from "geos-wasm";
import { geojsonToGeosGeom, geosGeomToGeojson } from "geos-wasm/helpers";
import init from "replicad-opencascadejs";
import { assembleWire, basicFaceExtrusion, makeBox, makeCylinder, makeFace, makeLine, setOC, Vector } from "replicad";
import { saveStep, tessellate, type Piece } from "../../../src/cad.ts";
import { identity, meshXml, write3mf } from "../../../src/export.ts";
import { colors, eyeRadius, pieces, plates, relief, slotWidth, thickness, type Style } from "./design.ts";

const output = "output/snowflakes";
mkdirSync(output, { recursive: true });
const oc = await init();
setOC(oc);
const geos = await initGeos();
type Point = [number, number];

function rotate([x, y]: Point, angle: number): Point {
  const a = angle * Math.PI / 180;
  return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
}

function blank(style: Style) {
  const handles = new Set<number>();
  function keep(ptr: number) {
    if (!ptr) throw new Error(`Failed to construct ${style}`);
    handles.add(ptr);
    return ptr;
  }
  function stroke(width: number, points: Point[]) {
    const line = keep(geojsonToGeosGeom({ type: "LineString", coordinates: points }, geos));
    return keep(geos.GEOSBuffer(line, width / 2, 4));
  }
  // A continuous spine leaves two printable rails either side of the open slot.
  const spine: Point[] = [[-2.8,-30], [2.8,-30], [2.8,30], [-2.8,30], [-2.8,-30]];
  const strokes = [keep(geojsonToGeosGeom({ type: "Polygon", coordinates: [spine] }, geos))];
  for (let angle = 0; angle < 360; angle += 60) {
    const draw = (width: number, ...points: Point[]) =>
      strokes.push(stroke(width, points.map(p => rotate(p, angle))));
    if (angle % 180 !== 0) draw(2.8, [0,0], [0,28.6]);
    if (style === "Crystal") {
      draw(1.8, [-7,19], [0,12], [7,19]);
      draw(1.8, [-5,25], [0,20], [5,25]);
      draw(1.6, [0,10], rotate([0,10], 60));
    } else if (style === "Star") {
      draw(1.8, [0,28], rotate([0,13], 30), rotate([0,28], 60));
      draw(1.6, [0,17], rotate([0,8], 30), rotate([0,17], 60));
    } else {
      const petal = Array.from({ length: 25 }, (_, i): Point => {
        const a = i * Math.PI / 12;
        return rotate([5 * Math.sin(a), 12.5 + 9.5 * Math.cos(a)], 30);
      });
      draw(1.6, ...petal);
      draw(1.8, [-5,21], [0,26], [5,21]);
    }
  }
  const outline = strokes.reduce((a, b) => keep(geos.GEOSUnion(a, b)));
  const clean = keep(geos.GEOSTopologyPreserveSimplify(outline, .025));
  const polygon = geosGeomToGeojson(clean, geos);
  for (const ptr of handles) geos.GEOSGeom_destroy(ptr);
  if (polygon.type !== "Polygon") throw new Error(`Disconnected ${style} outline`);
  const rings: Point[][] = polygon.coordinates;
  const [outer, ...holes] = rings.map(ring =>
    assembleWire(ring.slice(1).map(([x, y], i) => makeLine([ring[i][0], ring[i][1], 0], [x, y, 0]))));
  let body = basicFaceExtrusion(makeFace(outer, holes), new Vector([0, 0, thickness]));
  for (const angle of [60, 120, 240, 300]) {
    const ridge = makeBox([-.5, 5, thickness], [.5, 24, thickness + relief]).rotate(angle);
    const [x, y] = rotate([0, 27], angle);
    body = body.fuse(ridge).fuse(makeCylinder(1, relief, [x, y, thickness]));
  }
  return body;
}

const assembly: Piece[] = [], plate: Piece[] = [];
const resources: string[] = [], items: string[] = [];
const blanks = { Crystal: blank("Crystal"), Star: blank("Star"), Rosette: blank("Rosette") };
for (const { name, style, hanger, x, y } of pieces) {
  let shape = blanks[style].clone();
  if (hanger) {
    shape = shape.fuse(makeCylinder(3.4, thickness, [0, 32, 0]))
      .cut(makeCylinder(eyeRadius, thickness + 2, [0, 32, -1]));
  }
  shape = shape.cut(makeBox([-slotWidth / 2, hanger ? -31 : 0, -1],
    [slotWidth / 2, hanger ? 0 : 31, thickness + 1]));
  const check = new oc.BRepCheck_Analyzer(shape.wrapped);
  const valid = check.IsValid(shape.wrapped);
  check.delete();
  if (!valid || shape.solids.length !== 1) throw new Error(`Invalid ornament: ${name}`);
  const color = colors[0];
  const assembled = shape.clone().translateZ(-thickness / 2).rotate(hanger ? 0 : 90, [0,0,0], [0,1,0]).translateX(x);
  assembly.push({ name, shape: assembled, color });
  const placed = shape.translate(x, y, 0);
  plate.push({ name, shape: placed, color });
  const mesh = tessellate(name, placed, .001);
  resources.push(`<object id="${plate.length}" name="${name}" type="model">${meshXml(mesh)}</object>`);
  items.push(`<item objectid="${plate.length}" transform="${identity} 0 0 0"/>`);
}
await saveStep(`${output}/assembly.step`, assembly);
await saveStep(`${output}/${plates[0].label}.step`, plate);
write3mf(`${output}/${plates[0].label}.3mf`, resources, items);
