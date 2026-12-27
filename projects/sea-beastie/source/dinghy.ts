import { davitSpacing } from "./design.ts";
import { box, rounded, sections, type Point, type Section } from "./shapes.ts";

const tubeCenter = 6;
const bow = -7.37;
const stern = 15.68;

function uSection(z: number, radius: number, end: number): Section {
  const arc = Array.from({ length: 21 }, (_, i): Point => {
    const angle = Math.PI * i / 20;
    return [-radius * Math.cos(angle), bow - (radius + .49) * Math.sin(angle)];
  });
  return [z, [[-radius, end], ...arc, [radius, end]]];
}

export function achilles() {
  // Outside and inside radii of the inflatable tube share a centerline.
  const tube = [[0, 1.5], [.84, 2.17], [1.88, 2.27], [2.76, 2.09], [3.61, 1.54], [3.98, .8], [4.1, .05]];
  const outside = sections(...tube.map(([z, r]) => uSection(z, tubeCenter + r, stern)));
  const well = sections(...tube.slice(2).map(([z, r]) => uSection(z, tubeCenter - r, stern + 1)),
    uSection(4.5, 5.95, stern + 1));
  let boat = outside.cut(well)
    .cut(sections(uSection(1.45, 3.73, stern + 1), uSection(2, 3.73, stern + 1)))
    .cut(sections(uSection(-.1, 4.56, stern + 1), uSection(.84, 3.83, stern + 1),
      uSection(1.88, 3.73, stern + 1)).intersect(box(0, 14.18, -1, 10, 6, 3)))
    .fuse(box(0, -1.42, 1.4, 8.58, 2.28, 1.95))
    .fuse(box(0, -8.765, 1.4, 8.7, 4.15, 4.15))
    .fuse(box(0, 9.225, 1.4, 10.86, 3.91, 4.15))
    .fuse(rounded(0, 12.85, 0, 3.36, 4.4, 6.7, .62))
    .fuse(rounded(0, 13.555, 5.5, 4.64, 5.145, 2.79, 1.1));
  for (const side of [-1, 1]) {
    boat = boat.cut(box(0, .23 + side * davitSpacing / 2, 1.77, 3.36, 3.26, 4.2));
  }
  return boat;
}
