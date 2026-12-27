import { readdirSync, statSync } from "node:fs";
import { resolve } from "node:path";

export function projects(root = process.cwd()) {
  return readdirSync(resolve(root, "projects"), { withFileTypes: true })
    .filter(entry => entry.isDirectory() && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(entry.name))
    .map(({ name }) => {
      const folder = resolve(root, "projects", name);
      const output = resolve(root, "output", name);
      const steps = (["generate", "package"] as const).filter(step => isFile(`${folder}/source/${step}.ts`));
      const archivePath = resolve(steps.length ? output : folder, `${name}.3mf`);
      return { name, folder, output, steps, archivePath };
    });
}

export function isFile(path: string) {
  return statSync(path, { throwIfNoEntry: false })?.isFile() === true;
}
