import { makePolygon, revolution } from "replicad";
import { standHeight, tab } from "./design.ts";
import { box, prism, relief, rounded } from "./shapes.ts";

export function locator() {
  return revolution(makePolygon([
    [0, 0, 0], [1.93, 0, 0], [2.05, 0, .3], [2.05, 0, 6.02], [1.85, 0, 6.32], [0, 0, 6.32],
  ]), [0, 0, 0], [0, 0, 1]);
}

export function stand() {
  let base = rounded(0, 0, 0, 99, 45, 3.1, 10).fuse(rounded(0, 0, 3.1, 96, 42, .85, 8.5));
  for (const piece of [
    ...relief("letters", 3.95, 4.65), ...relief("wheel", 3.95, 4.41),
    ...relief("hub", 4.41, 4.65), ...relief("plinth", 3.95, standHeight),
  ]) base = base.fuse(piece);
  const [wave] = relief("waves", 3.95, 4.59);
  for (const y of [0, 3, 6]) base = base.fuse(wave.clone().translateY(y));
  const clearance = .3;
  return base.cut(box(0, 0, standHeight - tab.height - .4,
    tab.length + 2 * clearance, tab.width + 2 * clearance, tab.height + 1));
}

export function davit() {
  return relief("davit", 0, 2.7)[0];
}

export function sails(furled: boolean) {
  if (furled) {
    let mast = relief("furled", 0, 3.16)[0];
    for (const tie of relief("ties", 3.16, 3.61)) mast = mast.fuse(tie);
    return mast;
  }
  const jib = prism([[-43.7, -77.129], [-6.76, -70.065], [-3.056, 59.68], [-3.3, 59.68]], 0, 1.54);
  const main = prism([[-1.5, -63.65], [44.31, -63.25], [42.5, -51.925], [32.33, -15.325],
    [16.04, 32.675], [.09, 78.565], [-.1, 78.565]], 0, 1.54);
  let rig = relief("spars", 0, 3.16)[0].fuse(jib).fuse(main);
  for (const batten of relief("battens", 1.54, 2.18)) rig = rig.fuse(batten);
  return rig;
}
