import { readFileSync } from "node:fs";
import init from "geos-wasm";
import { geojsonToGeosGeom, geosGeomToGeojson } from "geos-wasm/helpers";
import { clearance, divider, layers, width } from "./design.ts";

export type Point = [number, number];
export type Profile = Point[][];
const geos = await init();

// GEOS owns the temporary profiles until this one-shot build has finished fitting.
const handles = new Set<number>();
function keep(ptr: number) {
  if (!ptr) throw new Error("GEOS operation failed");
  handles.add(ptr);
  return ptr;
}
const polygon = (coordinates: Profile) => keep(geojsonToGeosGeom({ type: "Polygon", coordinates }, geos));
const buffer = (p: number, d: number) => keep(geos.GEOSBuffer(p, d, 16));
const simplify = (p: number, d = .02) => keep(geos.GEOSTopologyPreserveSimplify(keep(p), d));
const difference = (p: number, q: number) => keep(geos.GEOSDifference(p, q));
const union = (a: number, b: number) => keep(geos.GEOSUnion(a, b));

function rings(ptr: number): Profile {
  const geometry = geosGeomToGeojson(ptr, geos);
  if (geometry.type !== "Polygon" || geos.GEOSisValid(ptr) !== 1 || geos.GEOSisEmpty(ptr))
    throw new Error("Expected a single valid, non-empty polygon");
  return geometry.coordinates;
}

export function fit(name: string) {
  const trace: Record<string, Profile[]> = JSON.parse(readFileSync(`projects/${name}/source/${name}.json`, "utf8"));
  const xs = trace.back[0][0].map(p => p[0]);
  const ys = trace.back[0][0].map(p => p[1]);
  const scale = width / (Math.max(...xs) - Math.min(...xs));
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const height = (Math.max(...ys) - Math.min(...ys)) * scale;
  const parts: Record<string, number[]> = {};
  for (const [key, shapes] of Object.entries(trace)) {
    parts[key] = shapes.map(shape => polygon(shape.map(ring =>
      [...ring, ring[0]].map(([x, y]) => [(x - cx) * scale, (cy - y) * scale]))));
  }
  const gap = 2 * clearance + divider;
  const rim = parts.rim[0];
  parts.panel = [simplify(buffer(polygon([rings(rim)[1]]), -gap))];
  let obstacles = union(rim, polygon(rings(rim).map(r => r.map(([x, y]) => [-x, y]))));
  for (const key of ["corner_o", "corner_b"]) {
    const keepOut = buffer(obstacles, gap);
    parts[key] = parts[key].map(p => simplify(difference(p, keepOut)));
    obstacles = union(obstacles, parts[key].reduce(union));
  }
  let available = buffer(parts.dog[0], -clearance - divider);
  for (const key of ["patches", "fur", "pink"]) {
    parts[key] = parts[key].map(p => simplify(geos.GEOSIntersection(p, available)));
    available = difference(available, buffer(parts[key].reduce(union), gap));
  }
  const profiles: Record<string, { outline: Profile; cuts: Profile[] }[]> = {};
  const seated = new Set<number>();
  for (const [key, shapes] of Object.entries(parts)) {
    profiles[key] = shapes.map(base => {
      const outline = rings(base);
      const cuts: number[] = [];
      for (const child of layers[key] ?? []) {
        for (const insert of parts[child]) {
          if (geos.GEOSCovers(base, insert) !== 1) continue;
          // Eye holes are through-holes, not pegs.
          const footprint = ["eyes", "patches"].includes(child) ? polygon([rings(insert)[0]]) : insert;
          const cut = simplify(buffer(footprint, clearance), .01);
          if (geos.GEOSCovers(polygon([outline[0]]), cut) !== 1 ||
              cuts.some(other => geos.GEOSDistanceWithin(cut, other, .45) !== 0))
            throw new Error(`Pocket breaks edge or divider on ${key}`);
          cuts.push(cut);
          seated.add(insert);
        }
      }
      return { outline, cuts: cuts.map(rings) };
    });
  }
  if (seated.size !== Object.values(parts).flat().length - 1) throw new Error("Unsupported insert");
  for (const ptr of handles) geos.GEOSGeom_destroy(ptr);
  handles.clear();
  return { profiles, height };
}
