import { execFileSync } from "node:child_process";
import { isFile } from "./projects.ts";

export function builtProject(name: string) {
  const path = `output/${name}/${name}.3mf`;
  if (!isFile(path)) execFileSync(process.execPath, ["src/project.ts", "rebuild", name]);
  return path;
}
