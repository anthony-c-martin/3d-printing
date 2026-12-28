import { readdirSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { extname, resolve } from "node:path";
import type { Box3, Vector3 } from "three";
import type { Part } from "./mesh.ts";
import type { JointSpec } from "./physics.ts";

type Direction = [number, number, number];
export type ProjectConfig = {
  assemble?: (parts: Part[]) => Part[];
  groupByName?: boolean;
  cameras?: { initial?: Direction; front?: Direction; angle?: Direction; back?: Direction; share?: Direction };
  explode?: (part: Part, bounds: Box3, center: Vector3) => Direction;
  plateLabel?: (label: string) => string;
  partLabel?: (name: string, color: string) => string;
  /** Adds a Motion view that simulates these joints between assembled parts. */
  motion?: { joints: JointSpec[] };
};

const projectName = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const require = createRequire(import.meta.url);

export function projectConfig(name: string): ProjectConfig {
  if (!projectName.test(name)) throw new Error(`Invalid project name: ${name}`);
  // Pages runs the TS sources; the workspace extension runs the compiled JS tree.
  const file = resolve(import.meta.dirname, "../projects", name, `project${extname(import.meta.filename)}`);
  if (!isFile(file)) return {};
  const config: ProjectConfig = require(file).default;
  if (!config) throw new Error(`Missing default project configuration in ${file}`);
  return config;
}

export function projects(root = process.cwd()) {
  return readdirSync(resolve(root, "projects"), { withFileTypes: true })
    .filter(entry => entry.isDirectory() && projectName.test(entry.name))
    .map(({ name }) => {
      const folder = resolve(root, "projects", name);
      const output = resolve(root, "output", name);
      const steps = (["generate", "package"] as const).filter(step => isFile(`${folder}/source/${step}.ts`));
      const archivePath = resolve(steps.length ? output : folder, `${name}.3mf`);
      return { name, folder, output, steps, archivePath, get config() { return projectConfig(name); } };
    });
}

export function isFile(path: string) {
  return statSync(path, { throwIfNoEntry: false })?.isFile() === true;
}
