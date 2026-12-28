import {
  assembleWire, draw, makeBox, makeBSplineApproximation, makeEllipsoid, makeSphere, Sketch, sketchCircle,
} from "replicad";

const bodyR = 10;
const domeCenters = [8, 20] as const;

export function mudMinion() {
  const [bottom, top] = domeCenters;
  const capsule = draw([0, 0])
    .lineTo([Math.sqrt(bodyR ** 2 - bottom ** 2), 0])
    .threePointsArcTo([bodyR, bottom], [Math.sqrt(bodyR ** 2 - (bottom / 2) ** 2), bottom / 2])
    .lineTo([bodyR, top])
    .threePointsArcTo([0, top + bodyR], [bodyR * Math.SQRT1_2, top + bodyR * Math.SQRT1_2])
    .close()
    .sketchOnPlane("XZ");
  if (!(capsule instanceof Sketch)) throw new Error("Expected one mud minion body outline");
  let shape = capsule.revolve([0, 0, 1])
    .fuse(makeEllipsoid(5.75, 4.6, 5.1).rotate(90, [0, 0, 0], [0, 1, 0]).translate(0, -8.15, 19))
    .fuse(makeEllipsoid(5.65, 4.8, 2.45).translate(0, -8.3, 22.35))
    .cut(makeSphere(1.75).translate(0, -12.05, 18.75));
  for (const side of [-1, 1]) {
    shape = shape
      .fuse(makeEllipsoid(3.0, 3.2, 4.2).rotate(side * 20, [0, 0, 0], [0, 1, 0]).translate(side * 8.6, -1.6, 9.5))
      .fuse(makeEllipsoid(3.7, 4.6, 2.9).translate(side * 4.7, -5, 1.9));
  }
  const grin = new Sketch(assembleWire([makeBSplineApproximation([
    [-3.6, -9.33, 12.35], [-1.9, -9.82, 11.02], [0, -10, 10.75],
    [1.9, -9.82, 11.14], [3.6, -9.33, 12.65],
  ])]));
  return shape.cut(grin.sweepSketch(plane => sketchCircle(.68, { plane })))
    .cut(makeBox([-22, -24, -10], [22, 24, 0]));
}
