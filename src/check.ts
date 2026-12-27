import { Box3, Vector3 } from "three";
import { readParts, volume } from "./mesh.ts";

export function check(path: string) {
  console.log(`Checking ${path}`);
  const bounds = new Box3();
  for (const part of readParts(path)) {
    bounds.union(new Box3().setFromArray(part.vertices));
    console.log(`${part.name}: ${part.triangles.length / 3} triangles, ${volume(part).toFixed(2)} mm^3`);
  }
  console.log("Overall size:", bounds.getSize(new Vector3()).toArray().map(x => x.toFixed(3)).join(" x "), "mm");
}
