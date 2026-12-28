import sharp from "sharp";
import { Box3, Color, Matrix4, Vector3 } from "three";
import type { Part } from "./mesh.ts";

// Render an orthographic view during the Pages build, without a browser or GPU.
export async function shareImage(path: string, parts: Part[], project: string) {
  const eye = project === "sea-beastie" ? new Vector3(-.42, .28, 1)
    : project === "blissful" ? new Vector3(-.89, .705, 1)
    : project === "plate" ? new Vector3(0, 0, 1)
    : project === "snowflakes" ? new Vector3(.46, .24, 1) : new Vector3(0, -.18, 1);
  const view = new Matrix4().lookAt(eye, new Vector3(), new Vector3(0, 1, 0)).transpose();
  const bounds = new Box3();
  const projected = parts.map(({ vertices, triangles, color }) => {
    const points = [];
    for (let i = 0; i < vertices.length; i += 3) {
      const point = new Vector3().fromArray(vertices, i).applyMatrix4(view);
      bounds.expandByPoint(point);
      points.push(point);
    }
    return { points, triangles, color: new Color(color) };
  });

  const width = 2400, height = 1260;
  const size = bounds.getSize(new Vector3());
  const center = bounds.getCenter(new Vector3());
  const scale = .9 * Math.min(width / size.x, height / size.y);
  const pixels = Buffer.alloc(width * height * 3, Buffer.from([38, 41, 48]));
  const depth = new Float32Array(width * height).fill(-Infinity);
  const light = new Vector3(-1, 1.4, 1.6).normalize();
  for (const { points, triangles, color } of projected) {
    for (const p of points) p.sub(center).multiplyScalar(scale).add(new Vector3(width / 2, height / 2, 0));
    for (let i = 0; i < triangles.length; i += 3) {
      const a = points[triangles[i]], b = points[triangles[i + 1]], c = points[triangles[i + 2]];
      const ab = b.clone().sub(a), ac = c.clone().sub(a);
      const normal = new Vector3().crossVectors(ab, ac);
      const area = normal.z;
      if (area <= 0) continue;
      const shade = .32 + .98 * Math.max(0, normal.normalize().dot(light));
      const rgb = color.clone().multiplyScalar(shade).getHex();
      const right = Math.max(a.x, b.x, c.x), top = Math.max(a.y, b.y, c.y);
      for (let y = Math.ceil(Math.min(a.y, b.y, c.y)); y <= top; y++) {
        for (let x = Math.ceil(Math.min(a.x, b.x, c.x)); x <= right; x++) {
          // Interpolate depth so overlapping pieces and cutouts remain visible in the right order.
          const u = ((x - a.x) * ac.y - (y - a.y) * ac.x) / area;
          const v = ((y - a.y) * ab.x - (x - a.x) * ab.y) / area;
          if (u < 0 || v < 0 || u + v > 1) continue;
          const z = a.z + u * ab.z + v * ac.z;
          const index = (height - 1 - y) * width + x;
          if (z <= depth[index]) continue;
          depth[index] = z;
          pixels.writeUIntBE(rgb, index * 3, 3);
        }
      }
    }
  }
  await sharp(pixels, { raw: { width, height, channels: 3 } }).resize(1200, 630).png().toFile(path);
}
