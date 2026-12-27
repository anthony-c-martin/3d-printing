import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export function bambu<T>(task: (dir: string, run: (...args: string[]) => void) => T) {
  const dir = mkdtempSync(join(tmpdir(), "print-workbench-"));
  try {
    return task(dir, (...args) => {
      execFileSync("/Applications/BambuStudio.app/Contents/MacOS/BambuStudio",
        ["--debug", "1", "--arrange", "0", "--orient", "0", ...args],
        { cwd: dir, stdio: "inherit" });
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

type Estimate = {
  id: number;
  objects: unknown[];
  total_predication: number;
  filaments: { id: number; total_used_g: number }[];
  filament_change_times: number;
  warning_message: string;
};

export function slice(path: string): Estimate[] {
  return bambu((dir, run) => {
    run("--slice", "0", path);
    const result = JSON.parse(readFileSync(join(dir, "result.json"), "utf8"));
    if (result.return_code !== 0) throw new Error(result.error_string);
    for (const plate of result.sliced_plates) {
      if (plate.warning_message) console.warn(`Plate ${plate.id}: ${plate.warning_message}`);
    }
    return result.sliced_plates;
  });
}
