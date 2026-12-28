import type { ProjectConfig } from "../../src/projects.ts";
import { color, joints } from "./design.ts";

export default {
  assemble: parts => parts.map(part => ({ ...part, color })),
  motion: { joints },
  cameras: {
    initial: [1, -.65, .61],
    front: [0, -1, 0],
    angle: [1, -.45, .7],
    back: [.6, 1, .35],
    share: [1, -.65, .61],
  },
} satisfies ProjectConfig;
