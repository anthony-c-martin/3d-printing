import { Vector3 } from "three";
import { plateCenter } from "../../../src/package.ts";
import type { ProjectConfig } from "../../../src/projects.ts";
import { elevation, plates } from "./design.ts";

const labels: Record<string, string> = {
  back: "Backing", rim: "Frame", pink: "Pink accents",
  panel: "Background", corner_o: "Orange flourishes", corner_b: "Blue flourishes",
  dog: "Portrait", badge: "Name plaque", patches: "Face markings",
  fur: "Blue details", script: "Lettering", eyes: "Eye rings", nose: "Nostrils",
};

const group = (name: string) => name.replace(/_\d+$/, "");

export default {
  cameras: { initial: [0, -.35, 1], share: [0, -.18, 1] },
  plateLabel: label => label.split(" ")[1].replace(/^./, c => c.toUpperCase()),
  partLabel: name => labels[group(name)],
  explode(_part, bounds, center) {
    const offset = bounds.getCenter(new Vector3()).sub(center).multiplyScalar(.22);
    offset.z = (bounds.min.z - center.z) * 10;
    return offset.toArray();
  },
  assemble(parts) {
    for (const part of parts) {
      const z = elevation[group(part.name)];
      if (!Number.isFinite(z)) throw new Error(`Unknown portrait piece: ${part.name}`);
      const [x, y] = plateCenter(part.plate - 1, plates.length);
      for (let i = 0; i < part.vertices.length; i += 3) {
        part.vertices[i] -= x;
        part.vertices[i + 1] -= y;
        part.vertices[i + 2] += z;
      }
    }
    return parts;
  },
} satisfies ProjectConfig;
