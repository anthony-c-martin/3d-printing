import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { check } from "./check.ts";
import { isFile, projects } from "./projects.ts";

const [, , command, ...targets] = process.argv;
const available = projects();
if (!targets.length || (command !== "check" && targets.length !== 1))
  throw new Error(`Usage: npm run ${command} -- <project>${command === "check" ? " or <file.3mf> [...]" : ""}`);

for (const target of targets) {
  if (command === "check" && /\.3mf$/i.test(target)) {
    check(target);
    continue;
  }
  const project = available.find(p => p.name === target);
  if (!project) throw new Error(`Unknown project "${target}". Available: ${available.map(p => p.name).join(", ")}`);
  const { folder, steps, archivePath } = project;
  const run = async (step: "generate" | "package") => {
    const entry = `${folder}/source/${step}.ts`;
    if (!isFile(entry)) throw new Error(`${target} does not support ${step}: missing ${entry}`);
    await import(pathToFileURL(entry).href);
  };

  switch (command) {
    case "generate":
    case "package":
      await run(command);
      break;
    case "check":
      check(archivePath);
      break;
    case "rebuild":
    case "preview": {
      for (const step of steps) await run(step);
      check(archivePath);
      if (command === "preview") {
        const open = process.platform === "darwin" ? "open" : process.platform === "win32" ? "explorer.exe" : "xdg-open";
        execFileSync(open, [archivePath], { stdio: "inherit" });
      }
      break;
    }
    default: throw new Error(`Unknown command: ${command}`);
  }
}
