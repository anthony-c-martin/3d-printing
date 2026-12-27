import { readFileSync } from "node:fs";
import { makeCylinder, type Shape3D } from "replicad";
import { finDepth, keelOffset, pins, tab } from "./design.ts";
import { addDeck } from "./deck.ts";
import { box, prism, relief, rounded, sections, symmetric, type Point, type Section } from "./shapes.ts";

// Each waterline records height, bow X, transom X and half-beams at fractional stations.
const offsets: { stations: number[]; keel: number[][]; topsides: number[][] } =
  JSON.parse(readFileSync("projects/sea-beastie/source/waterlines.json", "utf8"));
function waterline([z, bow, stern, ...widths]: number[]): Section {
  if (widths.length !== offsets.stations.length) throw new Error(`Incomplete waterline at ${z}`);
  const side = offsets.stations.map((t, i): Point => [bow + (stern - bow) * t, widths[i]]);
  return [z, symmetric([[bow, 0], ...side])];
}

function drillPins(body: Shape3D) {
  for (const x of pins) body = body.cut(makeCylinder(2.3, 4.55, [x, 0, -1]));
  return body;
}

function foil(z: number, start: number, end: number, radius: number): Section {
  const profile = [[0,0],[.009,.245],[.038,.474],[.084,.674],[.146,.831],[.222,.94],
    [.309,.994],[.402,1],[.5,.962],[.598,.885],[.778,.66],[.916,.38],[.99,.126],[1,0]];
  const side = profile.map(([x, y]): Point => [start + (end - start) * x, y * radius]);
  return [z, symmetric(side)];
}

export function keel() {
  const body = sections(...offsets.keel.map(waterline));
  const fin = sections(foil(8.1, -16.4, 12.22, 2.65), foil(11.7, -13.45, 10.35, 2.45),
    foil(17.4, -8.83, 8.84, 2.19), foil(finDepth, -9.26, 11.09, 2.65));
  const rudder = sections(foil(2, 45.42, 53.5, 1.38), foil(8.1, 46.05, 54.02, 1.25),
    foil(15.95, 47.32, 54.02, 1.08), foil(17.35, 48.2, 53.55, .94), foil(17.65, 48.81, 52.41, .92));
  return drillPins(body.fuse(fin).fuse(rudder))
    .fuse(box(.04, 0, finDepth, tab.length, tab.width, tab.height)).translateX(-keelOffset);
}

function transom() {
  let plaque = rounded(58.625, 0, 0, 2.27, 25.52, 6.08, .36);
  // The engraved loops are in the vertical YZ plane, viewed from astern.
  for (const letter of relief("nameplate", 58.96, 60))
    plaque = plaque.cut(letter.rotate(120, [0, 0, 0], [1, 1, 1]));
  return plaque;
}

export function topsides() {
  const sheer: Point[] = [[-61,17.54],[-58.5,17.135],[-55,16.698],[-49,16.082],[-44,15.66],
    [-40.42,15.42],[-36,15.17],[-31,14.967],[-26,14.83],[-20,14.733],[-12,14.673],[-5,14.646],
    [0,14.662],[6,14.711],[12,14.793],[18,14.898],[24,15.025],[30,15.163],[36,15.328],[42,15.514],
    [48,15.712],[55.42,15.98],[61,16.2]];
  const trim = prism([...sheer, [61,20], [-61,20]], -22, 22).rotate(90, [0, 0, 0], [1, 0, 0]);
  // Reuse the keel's first section so both halves meet along the entire seam.
  const aft = prism([[57.59,6.08], [61,6.08], [61,18], [55.44,18], [55.44,6.8], [57.59,6.8]], -5.35, 5.35)
    .rotate(90, [0, 0, 0], [1, 0, 0]);
  let body = sections(waterline(offsets.keel[0]), ...offsets.topsides.map(waterline))
    .cut(aft).cut(trim).cut(box(45, 0, 12.7, 27.92, 10.52, 6)).fuse(transom());
  for (const side of [-1, 1]) {
    for (const [x, z, width, depth] of [[-1.146,11.729,5.29,19.154], [42.5,12.604,5.326,16.559]]) {
      const port = rounded(x, -z, depth, width, 2.43, 3, .51)
        .rotate(-90, [0, 0, 0], [1, 0, 0]);
      body = body.cut(side === 1 ? port : port.mirror("XZ"));
    }
  }
  return addDeck(drillPins(body));
}
