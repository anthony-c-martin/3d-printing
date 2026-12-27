import { makeCylinder, type Shape3D } from "replicad";
import { davitSpacing, mast, sternSocket } from "./design.ts";
import { box, prism, relief, rounded, sections, symmetric, type Point, type Section } from "./shapes.ts";

function canopy() {
  // Transverse frames: the crown rises toward the aft end of the hood.
  function frame(x: number, width: number, height: number): Section {
    const half: Point[] = [[width,17.48],[width,height - 2],[width * .78,height - .66],[width * .48,height]];
    return [x, [...half, ...half.toReversed().map(([y, z]): Point => [-y, z])]];
  }
  const frames = sections(frame(16, 11.67, 30.09), frame(22.34, 11.82, 30.35),
    frame(29.74, 12.1, 30.65), frame(36.04, 12.27, 31.07));
  const opening = prism([[-8.9,16], [8.9,16], [8.9,23.9], [4.85,27.95], [-4.85,27.95], [-8.9,23.9]], 31.26, 37);
  let hood = frames.cut(opening).rotate(120, [0,0,0], [1,1,1]);
  function rake(low: number, high: number, offset: number, left: number, right: number) {
    const front = (z: number) => 18.24 + (z - 22.2) * .504 + offset;
    return prism([[14,low], [front(low),low], [front(high),high], [14,high]], left, right)
      .rotate(90, [0,0,0], [1,0,0]);
  }
  hood = hood.cut(rake(17, 32, 0, -14, 14)).cut(rake(22.2, 29, 1, -3.12, 3.12));
  for (const side of [-1, 1]) {
    const cornerAt = (z: number): Section => {
      const x = 18.24 + (z - 22.2) * .504;
      return [z, [[x - .01,5.67], [x + .56,10.02], [x + 1.1,12.5], [14,12.5], [14,5.67]]];
    };
    const corner = sections(cornerAt(20.8), cornerAt(32));
    const window = prism([[22.3,22], [34.69,22], [34.69,27.1], [23.65,26.73]], 11.2, 13)
      .rotate(90, [0,0,0], [1,0,0]);
    hood = hood.cut(side === 1 ? corner : corner.mirror("XZ"))
      .cut(side === 1 ? window : window.mirror("XZ"))
      .cut(rake(22.2, 29, 1, side * 7.15 - 2.87, side * 7.15 + 2.87));
  }
  return hood;
}

function cabin() {
  const roof = 21.042;
  const outline: Point[] = [[-28.54,9.19],[-24.59,10.04],[-16.67,11.08],[-14.79,11.31],
    [-.73,12.42],[.1,12.44],[11.25,12.72],[12.13,12.72],[26.51,12.58],[30.1,12.5]];
  function frame(z: number, nose: Point[]): Section {
    const sides = outline.map(([x, width]): Point => [x, width + (roof - z) * .36]);
    return [z, symmetric([...nose, ...sides])];
  }
  let cabin = sections(
    frame(14.4, [[-41.7,0],[-41.7,5.35],[-40.4,7.35],[-36.3,9.45],[-31.46,11.1]]),
    frame(18.75, [[-36.67,0],[-36.67,5.6],[-36.67,7.03],[-33.08,8.86],[-31.46,9.36]]),
    frame(20.52, [[-31.46,0],[-31.46,5],[-31.46,8.65],[-30.5,8.87],[-29.4,9.12]]),
    frame(roof, [[-30,0],[-30,5],[-30,8.84],[-29.5,8.96],[-29,9.08]])
  ).cut(prism([[-33,20.52], [-31.46,20.52], [-24.59,roof], [-24,22], [-33,22]], -16, 16)
    .rotate(90, [0,0,0], [1,0,0]));
  // Glazing is recessed into the sloping cabin side, not cut through it.
  for (const side of [-1, 1]) {
    for (const [first, last] of [[0,2],[3,4],[5,6],[7,8]]) {
      const band = (z: number): Section => {
        const edge = outline.slice(first, last + 1).map(([x, width]): Point => [x, width + (roof - z) * .36 - .33]);
        return [z, [...edge, [outline[last][0],16], [outline[first][0],16]]];
      };
      const pane = sections(band(16.3), band(19.91));
      cabin = cabin.cut(side === 1 ? pane : pane.mirror("XZ"));
    }
    cabin = cabin.fuse(rounded(-5.16, side * 8.17, 21, 33.9, 1.14, .86, .53));
  }
  for (const [x, length, width] of [[-25.94,7.3,6.46], [-5.63,7.5,6.14], [4.79,5.84,4.64]]) {
    cabin = cabin.fuse(rounded(x, 0, 20.5, length, width, 1.5, .69))
      .cut(rounded(x, 0, 21.57, length - 1.68, width - 1.68, 1, .4));
  }
  return cabin.fuse(rounded(mast, 0, 21, 6.76, 6.58, 1.15, 1.19))
    .cut(box(mast, 0, 16.55, 3.82, 3.74, 7))
    .fuse(box(30.68, 0, 16.2, 1.16, 20, 1.8)).fuse(canopy());
}

function helm() {
  let wheel = makeCylinder(4.8, 1.6, [48.07, 0, 19.53], [1,0,0]);
  for (const hole of relief("spokes", 47.9, 50))
    wheel = wheel.cut(hole.rotate(120, [0,0,0], [1,1,1]));
  return rounded(45.64, 0, 12.6, 2.9, 3.56, 9.9, .75)
    .fuse(rounded(44.37, 0, 19.1, 3.3, 5.52, 3.4, .48))
    .fuse(makeCylinder(1.21, 1, [45.66, 0, 22.49]))
    .fuse(makeCylinder(1.07, 2, [46.6, 0, 19.53], [1,0,0]))
    .fuse(wheel).fuse(rounded(48.715, 0, 12.6, 1.91, 1.73, 3.41, .35));
}

export function addDeck(hull: Shape3D) {
  let body = hull.fuse(cabin()).fuse(helm())
    .fuse(box(-58.73, 0, 16.53, 2.06, 1.5, 1.6))
    .fuse(rounded(-55.91, 0, 16, 4.48, 3.04, 3.75, .75))
    .fuse(rounded(-56.09, 0, 19.75, 4.84, 4.2, 1.18, 1.3))
    .fuse(rounded(-50.56, 0, 15.8, 5.4, 3.7, 1.96, .6))
    .fuse(makeCylinder(1.15, 2.55, [-46.56, 0, 15.7]))
    .fuse(makeCylinder(1.37, .65, [-46.56, 0, 18.25]));
  for (const side of [-1, 1]) {
    const y = side * davitSpacing / 2;
    body = body.fuse(rounded(5.54, side * 15.41, 14.4, 36.6, 1, .95, .43))
      .fuse(rounded(42.88, side * 8.1, 14, 24.38, 5.68, 3.65, .61))
      .fuse(rounded(41.87, side * 11.575, 14, 23.54, 2.21, 5.65, .66))
      .fuse(rounded(53.86, y, 13.2, 5.9, 6.5, 7.3, .72))
      .cut(box(sternSocket, y, 15.9, 3.36, 3.26, 5))
      .fuse(makeCylinder(1.08, 1.07, [41.04, side * 11.58, 19.65]))
      .fuse(makeCylinder(1.31, .69, [41.04, side * 11.58, 20.72]));
  }
  return body;
}
