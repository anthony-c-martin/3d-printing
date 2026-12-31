import assert from "node:assert/strict";
import { test } from "node:test";
import { Box3, Ray, Vector3 } from "three";
import { plateCenter } from "../../src/package.ts";
import { readParts, type Part } from "../../src/mesh.ts";
import config from "./project.ts";
import { foot, footNames, holder, lattice, locator, partColor, partNames, parts, plates, seatZ, tray, trayFloorAt, trayTip } from "./source/design.ts";

const plate = readParts("output/sink-caddy/sink-caddy.3mf");
const assembled = config.assemble(plate);
const byName = (name: string) => assembled.find(part => part.name === name)!;
const [base, brush, sponge] = ["Drip-tray", "Brush-cup", "Sponge-cradle"].map(byName);
const feet = footNames.map(byName);
const brushX = parts["Brush-cup"].pose[0], spongeX = parts["Sponge-cradle"].pose[0];

test("grey, neon orange and neon pink plates hold the seven parts on the bed", () => {
  assert.equal(plate.length, 7);
  assert.deepEqual([...plate.map(part => part.name)].sort(), [...partNames].sort());
  for (const [i, part] of plate.entries()) {
    const layout = parts[part.name as keyof typeof parts];
    const box = new Box3().setFromArray(part.vertices);
    assert.ok(box.getSize(new Vector3()).toArray().every((size, axis) => Math.abs(size - layout.size[axis]) < .02));
    assert.equal(part.plate, layout.plate);
    assert.equal(part.color.toLowerCase(), partColor(part.name as keyof typeof parts).toLowerCase());
    const [cx, cy] = plateCenter(part.plate - 1, plates.length);
    assert.ok(Math.abs(box.min.z) < .001);
    assert.ok(box.min.x >= cx - 123 && box.min.y >= cy - 123 && box.max.x <= cx + 123 && box.max.y <= cy + 123);
    for (const other of plate.slice(i + 1))
      assert.ok(!box.intersectsBox(new Box3().setFromArray(other.vertices)));
  }
});

function firstSurface(part: Part, x: number, y: number, fromBelow = false) {
  const ray = new Ray(new Vector3(x, fromBelow ? -30 : 150, -y), new Vector3(0, fromBelow ? 1 : -1, 0));
  return ray.origin.y + ray.direction.y * firstHit(part, ray);
}

function firstHit(part: Part, ray: Ray) {
  const vertices = [new Vector3(), new Vector3(), new Vector3()];
  const hit = new Vector3();
  let distance = Infinity;
  for (let i = 0; i < part.triangles.length; i += 3) {
    vertices.forEach((v, j) => v.fromArray(part.vertices, 3 * part.triangles[i + j]));
    const [a, b, c] = vertices;
    if (ray.intersectTriangle(a, b, c, false, hit)) distance = Math.min(distance, hit.distanceTo(ray.origin));
  }
  return distance;
}

test("diagonal slots span the inner floor and flare toward the top", () => {
  for (const [part, offset] of [[brush, brushX], [sponge, spongeX]] as const) {
    assert.ok(Math.abs(new Box3().setFromArray(part.vertices).min.y - seatZ) < .001);
    for (const t of [-35, -20, 0, 20, 35]) {
      assert.equal(firstSurface(part, offset + t, -t), -Infinity);
      assert.ok(firstSurface(base, offset + t, -t) < seatZ);
    }
    const across = (distance: number) => firstSurface(part, offset + distance * Math.SQRT1_2, distance * Math.SQRT1_2);
    assert.equal(across(2.9), -Infinity);
    assert.ok(Math.abs(across(4) - (seatZ + holder.floor / 2)) < .02);
    assert.ok(Math.abs(across(5.1) - (seatZ + holder.floor)) < .02);
    assert.ok(firstSurface(part, offset + 38, -38) > seatZ);
    const footEdge = parts["Brush-cup"].size[1] / 2 - holder.wall - holder.footInset;
    for (const side of [-1, 1]) {
      const shoulder = firstSurface(part, offset, side * (footEdge + 1));
      assert.ok(Math.abs(shoulder - (seatZ + holder.floor + 1)) < .02);
    }
  }
  // Inside the walls, the sponge floor is only ribs: no posts standing above them.
  for (const y of [-30, -18.5, 0, 18.5, 30])
    for (let x = -50; x <= 50; x += 1.5)
      assert.ok(firstSurface(sponge, spongeX + x, y) <= seatZ + holder.floor + .02);
});

test("the sponge cradle has a full-height rim on both sides", () => {
  const { size: [width, depth, height], pose: [offset] } = parts["Sponge-cradle"];
  for (const x of [-width / 2 + 10, 0, width / 2 - 10]) {
    for (const side of [-1, 1])
      assert.ok(Math.abs(firstSurface(sponge, offset + x, side * (depth / 2 - 1)) - (seatZ + height)) < .02);
  }
});

test("the isometric openings keep their 30-degree slopes and clip at the panel boundaries", () => {
  for (const [part, layout, cellZ, topX, bottomX] of [
    [brush, parts["Brush-cup"], 62.8, 5.28, -5.11],
    [sponge, parts["Sponge-cradle"], 25.3, 18.1, 18.1],
  ] as const) {
    const [center] = layout.pose;
    const [width, depth, height] = layout.size;
    for (const side of [-1, 1]) for (const frontBack of [true, false]) {
      const wideFace = part === sponge && frontBack;
      const span = frontBack ? width : depth;
      const across = side * ((frontBack ? depth : width) / 2 + 1);
      const hit = (along: number, z: number) => firstHit(part, frontBack
        ? new Ray(new Vector3(center + along, seatZ + z, across), new Vector3(0, 0, -side))
        : new Ray(new Vector3(center + across, seatZ + z, -along), new Vector3(-side, 0, 0)));
      for (const x of [3, 7.5]) {
        const lower = cellZ + 1.95 - x / Math.sqrt(3);
        assert.ok(hit(x, lower + .05) > holder.wall + 2);
        assert.ok(Math.abs(hit(x, lower - .05) - 1) < .02);
      }
      const edgeX = span / 2 - holder.radius;
      const edgeZ = cellZ + (wideFace ? -9.8 : -.53);
      assert.ok(hit(edgeX - .1, edgeZ) > holder.wall + 2);
      assert.ok(hit(edgeX + .1, edgeZ) < 1.02);
      assert.ok(hit(topX, height - 5.5) > holder.wall + 2);
      assert.ok(hit(topX, height - 5.3) < 1.02);
      assert.ok(hit(bottomX, 11.1) > holder.wall + 2);
      assert.ok(hit(bottomX, 10.9) < 1.02);
    }
  }
});

test("every lattice opening is at least 2 mm wide, so no slivers trap water", () => {
  const step = .25;
  for (const [part, layout] of [[brush, parts["Brush-cup"]], [sponge, parts["Sponge-cradle"]]] as const) {
    const [center] = layout.pose;
    const [width, depth, height] = layout.size;
    for (const frontBack of [true, false]) for (const side of [-1, 1]) {
      const face = side * (frontBack ? depth : width) / 2;
      const halfSpan = (frontBack ? width : depth) / 2 - holder.radius;
      const local = (i: number): [number, number, number] => {
        const [x, y, z] = part.vertices.slice(3 * i, 3 * i + 3);
        return frontBack ? [x - center, y - seatZ, -z] : [-z, y - seatZ, x - center];
      };
      const columns = Math.floor(2 * halfSpan / step), rows = Math.floor(height / step);
      const covered = new Uint8Array(columns * rows);
      for (let t = 0; t < part.triangles.length; t += 3) {
        const tri = [0, 1, 2].map(k => local(part.triangles[t + k]));
        if (!tri.every(([, , across]) => Math.abs(across - face) <= holder.wall + .01)) continue;
        const [a, b, c] = tri;
        const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
        if (Math.abs(area) < 1e-9) continue;
        const lo = (k: number) => Math.min(a[k], b[k], c[k]), hi = (k: number) => Math.max(a[k], b[k], c[k]);
        for (let i = Math.max(0, Math.floor((lo(0) + halfSpan) / step)); i <= Math.min(columns - 1, (hi(0) + halfSpan) / step); i++)
          for (let j = Math.max(0, Math.floor(lo(1) / step)); j <= Math.min(rows - 1, hi(1) / step); j++) {
            const px = -halfSpan + (i + .5) * step, py = (j + .5) * step;
            const u = ((b[0] - px) * (c[1] - py) - (c[0] - px) * (b[1] - py)) / area;
            const v = ((c[0] - px) * (a[1] - py) - (a[0] - px) * (c[1] - py)) / area;
            if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) covered[j * columns + i] = 1;
          }
      }
      const seen = new Uint8Array(columns * rows);
      let openings = 0;
      for (let start = 0; start < covered.length; start++) {
        if (covered[start] || seen[start]) continue;
        const stack = [start], cells: number[] = [];
        seen[start] = 1;
        while (stack.length) {
          const cell = stack.pop()!;
          cells.push(cell);
          const i = cell % columns, j = Math.floor(cell / columns);
          for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const ni = i + di, nj = j + dj, next = nj * columns + ni;
            if (ni >= 0 && ni < columns && nj >= 0 && nj < rows && !covered[next] && !seen[next]) {
              seen[next] = 1;
              stack.push(next);
            }
          }
        }
        openings++;
        // Opening edges run at 0, 30, 90 and 150 degrees; measure across each.
        for (const angle of [0, 60, 90, 120]) {
          const [nx, ny] = [Math.cos(angle * Math.PI / 180), Math.sin(angle * Math.PI / 180)];
          const projections = cells.map(cell => (cell % columns) * nx + Math.floor(cell / columns) * ny);
          assert.ok((Math.max(...projections) - Math.min(...projections) + 1) * step >= lattice.minOpening - .1);
        }
      }
      assert.ok(openings > 5);
    }
  }
});

test("the raised rim hides the holder tapers in straight-on views without touching the holders", () => {
  const taperTop = seatZ + holder.floor + holder.footInset;
  for (const height of [seatZ + .1, taperTop]) {
    for (const [part, offset] of [[brush, brushX], [sponge, spongeX]] as const) {
      for (const side of [-1, 1]) {
        const ray = new Ray(new Vector3(offset, height, side * 150), new Vector3(0, 0, -side));
        assert.ok(firstHit(base, ray) < firstHit(part, ray));
      }
    }
    for (const [part, side] of [[brush, -1], [sponge, 1]] as const) {
      const ray = new Ray(new Vector3(side * 150, height, 0), new Vector3(-side, 0, 0));
      assert.ok(firstHit(base, ray) < firstHit(part, ray));
    }
  }
});

test("the tray rim leaves 2 mm on all sides and between the holders", () => {
  const z = tray.height - .2;
  for (const [part, layout, outer, other] of [
    [brush, parts["Brush-cup"], -1, sponge],
    [sponge, parts["Sponge-cradle"], 1, brush],
  ] as const) {
    const [x] = layout.pose;
    const [width, depth] = layout.size;
    for (const side of [-1, 1]) {
      const end = new Ray(new Vector3(x + side * (width / 2 - 1), z, 0), new Vector3(side, 0, 0));
      const frontBack = new Ray(new Vector3(x, z, side * (depth / 2 - 1)), new Vector3(0, 0, side));
      assert.ok(Math.abs(firstHit(side === outer ? base : other, end) - firstHit(part, end) - 2) < .02);
      assert.ok(Math.abs(firstHit(base, frontBack) - firstHit(part, frontBack) - 2) < .02);
    }
  }
});

test("the sloped floor drains toward a centered outlet between straight front walls", () => {
  for (const x of [-95, 0, 95]) {
    for (const y of [-39, -30, 0, 30, 44]) {
      assert.ok(Math.abs(firstSurface(base, x, y) - trayFloorAt(y, x)) < .02);
      if (x !== 0) assert.ok(firstSurface(base, x, y) > firstSurface(base, 0, y) + 2);
    }
  }
  const frontEdge = -tray.depth / 2;
  for (const side of [-1, 1]) {
    const openingEdge = side * tray.outletWidth / 2;
    for (const y of [frontEdge + 1, frontEdge, frontEdge - 2, trayTip + .1]) {
      assert.ok(Math.abs(firstSurface(base, openingEdge - 2 * side, y) - trayFloorAt(y)) < .02);
      assert.ok(firstSurface(base, openingEdge + .2 * side, y) > 11);
    }
    assert.ok(firstSurface(base, side * 95, frontEdge + .2) > 11);
    assert.equal(firstSurface(base, side * (tray.outletWidth / 2 + tray.wall + .2), frontEdge - 2), -Infinity);
    for (const x of [25, 50, 70, 95]) {
      const inside = frontEdge + tray.wall + .2;
      assert.ok(Math.abs(firstSurface(base, side * x, inside) - trayFloorAt(inside, side * x)) < .02);
      assert.ok(firstSurface(base, side * x, inside - .4) > 11);
    }
  }
  for (const x of [-9, 0, 9])
    for (const dy of [1, 2, 3])
      assert.ok(Math.abs(firstSurface(base, x, trayTip + dy, true)) < .001);
  assert.ok(firstSurface(base, 0, tray.depth / 2 - .2) > 11);
  assert.equal(firstSurface(base, 0, trayTip - .1), -Infinity);
  const supportY = parts["Sponge-cradle"].size[1] / 2 - holder.footInset - 1.3;
  for (const x of [0, 8, 11, 15])
    assert.ok(Math.abs(firstSurface(base, x, -supportY) - trayFloorAt(-supportY, x)) < .02);
  assert.ok(Math.abs(firstSurface(base, 22, -supportY) - seatZ) < .02);
  for (const [part, x] of [["Brush-cup", brushX], ["Sponge-cradle", spongeX]] as const) {
    const [width, depth] = parts[part].size;
    for (const dx of [-width / 4, width / 4])
      for (const sy of [-1, 1]) {
        if (part === "Sponge-cradle" && dx < 0 && sy < 0) continue;
        assert.ok(Math.abs(firstSurface(base, x + dx, sy * (depth / 2 - holder.footInset - 1.3)) - seatZ) < .02);
      }
  }
});

test("the spout has larger inner and outer rounds without losing its flat center", () => {
  const radius = 1.8;
  const rise = (inset: number) => radius - Math.sqrt(radius ** 2 - (radius - inset) ** 2);
  for (const y of [trayTip + .15, trayTip + 3, trayTip + 5.5]) {
    const floor = trayFloorAt(y);
    assert.ok(Math.abs(firstSurface(base, 0, y) - floor) < .02);
    for (const sign of [-1, 1]) {
      for (const inset of [.3, .7, 1.3]) {
        const x = sign * (tray.outletWidth / 2 - inset);
        assert.ok(Math.abs(firstSurface(base, x, y) - floor - rise(inset)) < .02);
      }
    }
  }
  const outerEdge = tray.outletWidth / 2 + tray.wall;
  for (const sign of [-1, 1]) for (const inset of [.3, .7, 1.3]) {
    const x = sign * (outerEdge - inset);
    assert.ok(Math.abs(firstSurface(base, x, trayTip + 3, true) - rise(inset)) < .02);
    assert.ok(Math.abs(firstSurface(base, x, -tray.depth / 2 + .2, true)) < .02);
  }
});

test("the locating tabs leave half a millimeter on each side of both holders", () => {
  for (const part of [brush, sponge]) {
    const layout = part === brush ? parts["Brush-cup"] : parts["Sponge-cradle"];
    const [center] = layout.pose;
    const height = seatZ + locator.height / 2;
    const [width, depth] = layout.size;
    for (const side of [-1, 1]) {
      for (const ray of [
        new Ray(new Vector3(center + side * (width / 2 - holder.footInset - 1), height, 0), new Vector3(side, 0, 0)),
        new Ray(new Vector3(center + width / 4, height, side * (depth / 2 - holder.footInset - 1)), new Vector3(0, 0, side)),
      ]) {
        assert.ok(Math.abs(firstHit(base, ray) - firstHit(part, ray) - .5) < .02);
      }
    }
  }
});

test("the joined locating tabs retain 1 mm rounds on the outside corners", () => {
  const [width, depth] = parts["Brush-cup"].size;
  const tabX = brushX + width / 4;
  const outside = depth / 2 - holder.footInset + locator.clearance + locator.thickness;
  const radius = 1, inset = .25;
  const setback = radius - Math.sqrt(radius ** 2 - (radius - inset) ** 2);
  for (const side of [-1, 1]) for (const end of [-1, 1]) {
    const x = tabX + end * (locator.length / 2 - inset);
    for (const z of [seatZ + .5, seatZ + 1.5]) {
      const ray = new Ray(new Vector3(x, z, -side * (outside + 1)), new Vector3(0, 0, side));
      assert.ok(Math.abs(firstHit(base, ray) - (1 + setback)) < .03);
    }
  }
});

test("support pads meet the locating tabs across their full width without a rounded notch", () => {
  const [width, depth] = parts["Brush-cup"].size;
  const tabX = brushX + width / 4;
  const step = depth / 2 - holder.footInset + locator.clearance;
  for (const side of [-1, 1]) for (const offset of [-4.9, 0, 4.9]) {
    const x = tabX + offset;
    for (const inset of [.1, .4])
      assert.ok(Math.abs(firstSurface(base, x, side * (step - inset)) - seatZ) < .02);
    assert.ok(Math.abs(firstSurface(base, x, side * (step + .1)) - (seatZ + locator.height)) < .02);
  }
});

test("four feet have flat glue faces and seat in blind pockets", () => {
  assert.equal(feet.length, 4);
  for (const [i, leg] of feet.entries()) {
    const [x, y] = parts[footNames[i]].pose;
    const edge = foot.pinRadius + foot.socketClearance;
    assert.equal(leg.name, footNames[i]);
    assert.ok(Math.abs(firstSurface(leg, x, y, true) + 3) < .02);
    assert.ok(Math.abs(firstSurface(leg, x, y) - foot.pinHeight) < .02);
    assert.ok(Math.abs(firstSurface(leg, x + edge + .1, y)) < .02);
    for (const side of [-1, 1]) {
      const nearRim = side * (foot.diameter / 2 - .15);
      assert.ok(Math.abs(firstSurface(leg, x + nearRim, y)) < .02);
      assert.ok(Math.abs(firstSurface(leg, x, y + nearRim)) < .02);
    }
    assert.ok(Math.abs(firstSurface(base, x + edge - .1, y, true) - foot.socketDepth) < .02);
    assert.ok(Math.abs(firstSurface(base, x + edge + .1, y, true)) < .02);
    assert.ok(firstSurface(base, x, y) - firstSurface(base, x, y, true) > 2);
  }
});
