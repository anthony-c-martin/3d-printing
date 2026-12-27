import sharp from "sharp";
import { Box3, Vector3 } from "three";
import { volume, type Part } from "./mesh.ts";
import { plateCenter } from "./package.ts";

type Profile = {
  layer_height: string; line_width: string; wall_loops: string;
  top_shell_layers: string; bottom_shell_layers: string;
  top_shell_thickness: string; bottom_shell_thickness: string;
  sparse_infill_density: string; filament_density: string[];
};

export function estimatePart(part: Part, profile: Profile, slot: number) {
  const solid = volume(part);
  let horizontal = 0, vertical = 0;
  const paths: string[] = [];
  const point = (i: number) => new Vector3().fromArray(part.vertices, part.triangles[i] * 3);
  const xy = (p: Vector3) => `${p.x.toFixed(3)},${p.y.toFixed(3)}`;
  for (let i = 0; i < part.triangles.length; i += 3) {
    const a = point(i), b = point(i + 1), c = point(i + 2);
    const normal = b.clone().sub(a).cross(c.clone().sub(a));
    vertical += Math.hypot(normal.x, normal.y) / 2;
    if (normal.z > 0) {
      horizontal += normal.z / 2;
      paths.push(`M${xy(a)}L${xy(b)} ${xy(c)}Z`);
    }
  }

  // Projected areas approximate skins and walls. Cap overlapping shells on thin parts.
  const layer = Number(profile.layer_height);
  const skins = Math.max(layer * Number(profile.top_shell_layers), Number(profile.top_shell_thickness))
    + Math.max(layer * Number(profile.bottom_shell_layers), Number(profile.bottom_shell_thickness));
  const walls = Number(profile.line_width) * Number(profile.wall_loops);
  const shell = Math.min(solid, horizontal * skins + vertical * walls);
  const infill = Number(profile.sparse_infill_density.replace(/%$/, "")) / 100;
  const material = shell + (solid - shell) * infill;
  const grams = material * Number(profile.filament_density[slot - 1]) / 1000;
  const layers = Math.ceil(new Box3().setFromArray(part.vertices).max.z / layer);
  // Approximate P2S throughput and slower perimeter moves from previously sliced plates.
  const seconds = material / 12 + vertical * .14;
  if (![grams, layers, seconds].every(n => Number.isFinite(n) && n > 0) || infill < 0 || infill > 1)
    throw new Error(`Invalid print estimate for ${part.name}`);
  return { grams, seconds, layers, silhouette: `<path fill="${part.color}" d="${paths.join("")}"/>` };
}

export async function writePreview(path: string, id: number, count: number, silhouettes: string[]) {
  const [x, y] = plateCenter(id - 1, count);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 256 256">
    <defs><pattern id="grid" width="16" height="16" patternUnits="userSpaceOnUse">
      <path d="M0 16V0H16" fill="none" stroke="#46494e" stroke-width=".5"/>
    </pattern></defs>
    <rect width="256" height="256" fill="#292b30"/>
    <rect width="256" height="256" fill="url(#grid)"/>
    <g transform="translate(${128 - x} ${128 + y}) scale(1 -1)">${silhouettes.join("")}</g>
  </svg>`;
  await sharp(Buffer.from(svg)).png().toFile(path);
}
