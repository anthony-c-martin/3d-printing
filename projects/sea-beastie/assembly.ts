import { Box3, Vector3 } from "three";
import type { Part } from "../../src/mesh.ts";

// Local mesh coordinates in mm, measured from the mating faces of the
// published 3MF. X runs from bow to stern; Z is height above the stand.
const seam = 5.8 + 19.8;
const sternSocket = 53.84;
const davitSpan = 14.2;
const mast = -15.21;

export function assembleBoat(parts: Part[], furled: boolean) {
  let pin = 0, davit = 0;
  return parts.filter(p => !p.name.startsWith(furled ? "07A" : "07B")).map(part => {
    const code = part.name.split("-")[0];
    const v = part.vertices;
    // Undo the 92 degree rotation used to fit the topsides on plate one.
    const angle = code === "01" ? -92 * Math.PI / 180 : 0;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    for (let i = 0; i < v.length; i += 3) {
      const x = v[i], y = v[i + 1];
      v[i] = x * cos - y * sin;
      v[i + 1] = x * sin + y * cos;
    }
    const box = new Box3().setFromArray(v);
    const center = box.getCenter(new Vector3());
    const pinX = pin === 0 ? -31.96 : 36.04;
    const davitY = davit === 0 ? -9 : 9;
    if (code === "03") pin++;
    if (code === "05") davit++;
    for (let i = 0; i < v.length; i += 3) {
      const x = v[i] - center.x, y = v[i + 1] - center.y, z = v[i + 2] - box.min.z;
      let position: [number, number, number];
      switch (code) {
        case "01": position = [x, y, seam + z]; break;
        case "02": position = [x + 3.71, -y, seam - z]; break;
        case "03": position = [pinX + x, y, seam + z - 3.16]; break;
        case "04": position = [x, y, z]; break;
        case "05": position = [sternSocket + x + 7.05, davitY + 1.35 - z, seam + 24.425 + y]; break;
        case "06": position = [sternSocket + davitSpan + x, y - .23, seam + 20 + z]; break;
        case "07A":
        case "07B":
          position = [mast + x + (furled ? 3.03 : 3.01), 1.58 - z, seam + 17 + y + 82.925];
          break;
        default: throw new Error(`Unknown SeaBeastie part: ${part.name}`);
      }
      // The viewer looks down +Z toward the screen, with +Y up.
      v[i] = position[0];
      v[i + 1] = position[2];
      v[i + 2] = -position[1];
    }
    return part;
  });
}
