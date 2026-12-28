import { mkdirSync, readFileSync } from "node:fs";
import init from "replicad-opencascadejs";
import {
  assembleWire, draw, makeBox, makeBSplineApproximation, makeCylinder, makeEllipsoid,
  measureVolume, Plane, setOC, Sketch, sketchCircle, sketchEllipse, type Point, type Shape3D,
} from "replicad";
import { saveStep, tessellate } from "../../../src/cad.ts";
import { identity, meshXml, write3mf } from "../../../src/export.ts";
import {
  assembled, axleRadius, bodyName, bridgeBottom, color, crownHeight, eyeTop, hoodHeights, jointAngles,
  lengths, linkNames, lipHeight, lipRadius, minionName, minionPosition, plateOffset,
  runningGap, taperTop,
} from "../design.ts";
import { mudMinion } from "./minion.ts";

const output = "output/mr-buvis";
const headRadii = [28, 20, 13.3] as const;
const headY = -15, headZ = 43.6;
const eyeRadii = [11.1, 11.7, 13.4] as const;
const pupilRadii = [6.3, 3.4, 2.45] as const;
const eyeR = 5.5, reliefR = 6.3, bridgeWidth = 4, bridgeTop = 8.4;
const skirtHalfAngle = 12, skirtGap = .35;
const linkLengths = lengths.slice(1);
const clawBaseRadius = 2.05, clawTipRadius = 1.7;
const linkWidths = [24, 21, 17.4, 14.4, 11.3];
const linkHeights = [19.5, 17.2, 15, 12.8, 10.6];
const hoodRadii = [10, 8.8, 7.8, 7.1, 6.7, 6.5];
const shingleGap = .5;
const plumeSections = [
  // y, x, z, horizontal radius, vertical radius
  [3, 0, 4.2, 7.6, 5.8],
  [9, 0, 5.2, 10.6, 9.2],
  [15, -.4, 5.6, 8.6, 8],
  [21, 1, 5.5, 6, 6.8],
  [26, 4, 5.5, 4.8, 5.4],
  [30, 7.6, 7, 2.5, 4.2],
  [33, 10, 9.2, 1.4, 2.65],
];
const plumeTip: Point = [10.5, 35, 12.2];

const oc = await init();
setOC(oc);

function capsule(a: [number, number, number], b: [number, number, number], radius: number) {
  const [dx, dy, dz] = b.map((v, i) => v - a[i]);
  const length = Math.hypot(dx, dy, dz);
  return makeEllipsoid(radius, radius, length / 2 + radius * .7)
    .rotate(Math.acos(dz / length) * 180 / Math.PI, [0, 0, 0], [-dy, dx, 0])
    .translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
}

function flat(shape: Shape3D) {
  return shape.cut(makeBox([-80, -80, -40], [80, 80, 0]));
}

function frontClaw(x: number, y: number) {
  return capsule([x, y - 1.5, 3.7], [x, y - 4.05, 4.2], clawBaseRadius)
    .fuse(capsule([x, y - 3.3, 4.15], [x, y - 6.1, 1.85], clawTipRadius));
}

function taper(startZ: number, startR: number, endZ: number, endR: number) {
  return sketchCircle(startR, { origin: startZ }).loftWith(sketchCircle(endR, { origin: endZ }), { ruled: true });
}

function trimSkirt(shape: Shape3D, y: number, front: boolean, gap = skirtGap) {
  // Both skirts yield to the joint's angle bisector as the wider links swivel.
  for (const angle of [-skirtHalfAngle, skirtHalfAngle]) {
    const cut = makeBox([-80, front ? -80 : -gap, -1], [80, front ? gap : 80, 70]);
    shape = shape.cut(cut.rotate(angle).translateY(y));
  }
  return shape;
}

function withAxle(shape: Shape3D, joint: number, reach: number) {
  const y = lengths[joint], radius = hoodRadii[joint], height = hoodHeights[joint];
  // The bed-anchored axle and the segment support opposite ends of this bridge.
  const post = makeCylinder(axleRadius, bridgeTop)
    .fuse(makeCylinder(lipRadius, lipHeight))
    .fuse(taper(lipHeight, lipRadius, taperTop, axleRadius));
  const bridge = makeBox([-bridgeWidth / 2, reach, bridgeBottom], [bridgeWidth / 2, y, bridgeTop]);
  // A concentric cap follows the eye's circular cutout at every angle, without clipping its sides.
  const base = bridgeBottom + .4, shoulder = height - crownHeight;
  const flare = base + radius - axleRadius;
  const profile = draw([0, base])
    .lineTo([axleRadius, base])
    .lineTo([radius - 1, flare - 1])
    .bezierCurveTo([radius, shoulder], [[radius, flare], [radius, shoulder - 1]])
    .bezierCurveTo([0, height], [[radius, height - .5], [radius * .55, height]])
    .close().sketchOnPlane("XZ");
  if (!(profile instanceof Sketch)) throw new Error("Expected one hinge cap outline");
  const shingle = profile.revolve([0, 0, 1]).translateY(y);
  return trimSkirt(shape, y, false).cut(makeCylinder(reliefR, 70, [0, y, 0]))
    .fuse(bridge).fuse(post.translateY(y)).fuse(shingle);
}

function withEye(shape: Shape3D, joint: number) {
  const bore = makeCylinder(axleRadius + runningGap, 20, [0, 0, -1])
    .fuse(makeCylinder(lipRadius + runningGap, lipHeight + 1, [0, 0, -1]))
    .fuse(taper(lipHeight, lipRadius + runningGap, taperTop, axleRadius + runningGap))
    // Widen the first layer rather than risk welding the foot of the eye to the axle.
    .fuse(taper(-.2, lipRadius + runningGap + .3, .4, lipRadius + runningGap));
  return trimSkirt(shape, 0, true).cut(makeCylinder(eyeR, 20))
    .cut(makeCylinder(hoodRadii[joint] + shingleGap, 60, [0, 0, eyeTop]))
    .fuse(makeCylinder(eyeR, eyeTop))
    .fuse(makeBox([-3.6, 2, 0], [3.6, 8, eyeTop]))
    .cut(bore);
}

let frog = makeEllipsoid(20, 30, 20).rotate(-24, [0, 0, 0], [1, 0, 0]).translate(0, 6, 16)
  .fuse(makeEllipsoid(...headRadii).translate(0, headY, headZ));
for (const side of [-1, 1]) {
  frog = frog.fuse(makeEllipsoid(...eyeRadii).translate(side * 15.8, -15.1, 51.6));
  const shoulder: [number, number, number] = [side * 15, -12, 36];
  const elbow: [number, number, number] = [side * 22, -13, 16];
  const wrist: [number, number, number] = [side * 19, -25, 4.1];
  frog = frog.fuse(capsule(shoulder, elbow, 5)).fuse(capsule(elbow, wrist, 4.2))
    .fuse(makeEllipsoid(5.3, 5.2, 4.6).translate(...wrist));
  for (const [x, y] of [[11.7, -31], [18, -35], [25.1, -32.5]]) {
    frog = frog.fuse(capsule(wrist, [side * x, y, 2.7], 1.65))
      .fuse(makeEllipsoid(2.85, 3.25, 3.1).translate(side * x, y, 2.7))
      .fuse(frontClaw(side * x, y));
  }
  frog = frog.cut(makeEllipsoid(...pupilRadii).rotate(side * 12, [0, 0, 0], [0, 1, 0])
    .translate(side * 16.8, -26.05, 54));
  frog = frog.cut(makeEllipsoid(1.35, 1.6, 1.05).translate(side * 5, -34.2, 46));
}

const [rx, ry, rz] = headRadii;
const smilePoints: Point[] = Array.from({ length: 11 }, (_, i) => {
  const t = (i - 5) / 5;
  const x = t * 21;
  const z = 39 + 3.6 * t * t + .65 * t;
  return [x, headY - ry * Math.sqrt(1 - (x / rx) ** 2 - ((z - headZ) / rz) ** 2), z];
});
const smile = new Sketch(assembleWire([makeBSplineApproximation(smilePoints, { tolerance: .01 })]));
frog = withAxle(flat(frog.cut(smile.sweepSketch(plane => sketchCircle(1.1, { plane })))), 0, 20);

const links = linkLengths.map((length, i) => {
  const width = linkWidths[i];
  const sweep = width * Math.tan(skirtHalfAngle * Math.PI / 180);
  // Fit the round lobe inside the swivel envelope rather than cutting facets into its sides.
  const depth = Math.sqrt((length / 2 - .65) ** 2 - sweep ** 2);
  const body = makeEllipsoid(width, depth, linkHeights[i]).translate(0, length / 2, 4.63);
  return withAxle(withEye(flat(body), i), i + 1, length - 8.1);
});

const [plumeBase, ...plumeProfiles] = plumeSections.map(([y, x, z, width, height]) =>
  sketchEllipse(width, height, { plane: new Plane([x, y, z], [1, 0, 0], [0, 1, 0]) }));
links.push(withEye(flat(plumeBase.loftWith(plumeProfiles, { endPoint: plumeTip })), linkNames.length - 1));

const pieces = [
  { name: bodyName, shape: frog, color },
  ...links.map((shape, i) => ({ name: linkNames[i], shape, color })),
];
const minion = { name: minionName, shape: mudMinion(), color };
const posed = [...pieces, minion].map(piece => {
  if (piece.name === minionName)
    return { ...piece, shape: piece.shape.clone().translate(minionPosition.x, minionPosition.y, 0) };
  const { x, y, angle } = assembled[piece.name] ?? assembled[bodyName];
  return { ...piece, shape: piece.shape.clone().rotate(angle).translate(x, y, 0) };
});
const resources: string[] = [], components: string[] = [];
for (const [i, { name, shape }] of [...pieces, minion].entries()) {
  const check = new oc.BRepCheck_Analyzer(shape.wrapped);
  const valid = check.IsValid(shape.wrapped);
  check.delete();
  const solidCount = shape.solids.length;
  if (!valid || solidCount !== 1) throw new Error(`${name}: expected one valid solid (valid: ${valid}, solids: ${solidCount})`);
  const mesh = tessellate(name, shape, .002);
  resources.push(`<object id="${i + 1}" name="${name}" type="model">${meshXml(mesh)}</object>`);
  if (name === minionName) continue;
  const { x, y, angle } = assembled[name] ?? assembled[bodyName];
  const cos = Math.cos(angle * Math.PI / 180), sin = Math.sin(angle * Math.PI / 180);
  components.push(`<component objectid="${i + 1}" transform="${cos} ${sin} 0 ${-sin} ${cos} 0 0 0 1 ${x} ${y} 0"/>`);
}

const shapes = [frog, ...links];
const collisions: string[] = [];
for (let i = 0; i < links.length; i++) {
  const jointY = lengths[i];
  for (const angle of new Set([-24, -12, 0, 12, 24, jointAngles[i]])) {
    const moved = links[i].clone().rotate(angle).translateY(jointY);
    const overlap = shapes[i].clone().intersect(moved);
    const volume = measureVolume(overlap);
    if (volume > .001) collisions.push(`Joint ${i + 1} at ${angle}°: ${volume.toFixed(3)} mm³`);
  }
  for (const dz of [-1, 1]) {
    const lifted = links[i].clone().rotate(jointAngles[i]).translate(0, jointY, dz);
    if (measureVolume(shapes[i].clone().intersect(lifted)) < .1)
      throw new Error(`Tail joint ${i + 1} is not captured vertically`);
  }
}
if (collisions.length) throw new Error(`Tail collisions:\n${collisions.join("\n")}`);

const chain = posed.slice(0, shapes.length);
const bounds = chain.map(piece => piece.shape.boundingBox);
for (let i = 0; i < chain.length; i++) {
  for (let j = i + 2; j < chain.length; j++) {
    if (!bounds[i].isOut(bounds[j]) && measureVolume(chain[i].shape.clone().intersect(chain[j].shape)) > .001)
      throw new Error(`${chain[i].name} touches ${chain[j].name} in the print pose`);
  }
}

mkdirSync(output, { recursive: true });
await saveStep(`${output}/mr-buvis.step`, posed);
const minionMeshId = pieces.length + 1;
const id = minionMeshId + 1;
const minionId = id + 1;
resources.push(`<object id="${id}" name="${bodyName}" type="model"><components>${components.join("")}</components></object>`);
resources.push(`<object id="${minionId}" name="${minionName}" type="model"><components><component objectid="${minionMeshId}"/></components></object>`);
const item = (objectId: number, x: number, y: number) =>
  `<item objectid="${objectId}" printable="1" transform="${identity} ${x} ${y} 0"/>`;
write3mf(`${output}/mr-buvis.3mf`, resources, [
  `<item objectid="${id}"/>`, item(minionId, minionPosition.x, minionPosition.y),
]);

const settings = JSON.parse(readFileSync("src/p2s-profile.json", "utf8"));
settings.filament_colour = settings.filament_multi_colour = settings.filament_settings_id.map(() => color);
settings.brim_type = "no_brim";
settings.enable_support = "0";
settings.enable_prime_tower = "0";
settings.single_extruder_multi_material = "0";
const meta = (key: string, value: string | number) => `<metadata key="${key}" value="${value}"/>`;
const assignments = pieces.map(({ name }, i) =>
  `<part id="${i + 1}" subtype="normal_part">${meta("name", name)}${meta("extruder", 1)}</part>`);
const instance = (objectId: number) => `<model_instance>${meta("object_id", objectId)}${meta("instance_id", 0)}${meta("identify_id", objectId)}</model_instance>`;
const minionMetadata = meta("name", minionName) + meta("extruder", 1);
const config = `<config><object id="${id}">${meta("name", bodyName)}${meta("extruder", 1)}${assignments.join("")}</object>
  <object id="${minionId}">${minionMetadata}<part id="${minionMeshId}" subtype="normal_part">${minionMetadata}</part></object>
  <plate>${meta("plater_id", 1)}${meta("plater_name", "Ghost frog")}${meta("locked", "false")}
  ${instance(id)}${instance(minionId)}</plate></config>`;
write3mf(`${output}/mr-buvis-print.3mf`, resources, [
  item(id, plateOffset.x, plateOffset.y),
  item(minionId, plateOffset.x + minionPosition.x, plateOffset.y + minionPosition.y),
], { config, settings: JSON.stringify(settings), version: settings.version });
