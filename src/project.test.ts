import { strict as assert } from "node:assert";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, test } from "node:test";
import { meshXml, write3mf } from "./export.ts";

const cwd = mkdtempSync(join(tmpdir(), "workbench-test-"));
after(() => rmSync(cwd, { recursive: true, force: true }));
mkdirSync(join(cwd, "projects/imported"), { recursive: true });

function run(...args: string[]) {
  return spawnSync(process.execPath, [resolve("src/project.ts"), ...args], { cwd, encoding: "utf8" });
}

test("an imported project can be checked by name or archive path without CAD scripts", () => {
  const path = "projects/imported/imported.3mf";
  const mesh = meshXml({
    name: "tetra", vertices: [0,0,0, 1,0,0, 0,1,0, 0,0,1],
    triangles: [0,2,1, 0,1,3, 0,3,2, 1,2,3],
  });
  write3mf(join(cwd, path), [`<object id="1">${mesh}</object>`], ['<item objectid="1"/>']);
  const result = run("check", "imported", path);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.match(/Overall size:/g)?.length, 2);
});

test("explicit generation distinguishes unsupported steps from unknown projects", () => {
  const imported = run("generate", "imported");
  assert.notEqual(imported.status, 0);
  assert.match(imported.stderr, /imported does not support generate/);
  const invalid = run("generate", "../imported");
  assert.notEqual(invalid.status, 0);
  assert.match(invalid.stderr, /Unknown project/);
});
