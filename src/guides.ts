import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { isFile, projects } from "./projects.ts";
import { estimatePart, writePreview } from "./plate.ts";
import { archive, field, readParts } from "./mesh.ts";
import { shareImage } from "./share.ts";

function duration(seconds: number) {
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
}

function fingerprint(folder: string) {
  const files = readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(entry => join(entry.parentPath, entry.name))
    .sort();
  const hash = createHash("sha256");
  for (const file of files) {
    hash.update(JSON.stringify(relative(folder, file)));
    hash.update(createHash("sha256").update(readFileSync(file)).digest());
  }
  return hash.digest("hex");
}

const reuse = process.env.REUSE_PROJECT_OUTPUTS === "1";
const shared = reuse ? createHash("sha256")
  .update(process.version)
  .update(readFileSync("package-lock.json"))
  .update(fingerprint("src"))
  .update(fingerprint("projects/_shared"))
  .digest("hex") : "";

for (const { name, folder, output, steps, archivePath: path, config: project } of projects()) {
  if (steps.length) {
    const stamp = join(output, ".build-fingerprint");
    const inputs = reuse ? shared + fingerprint(folder) : "";
    if (reuse && isFile(path) && isFile(stamp) && readFileSync(stamp, "utf8") === inputs) {
      console.log(`Reusing generated outputs for ${name}`);
    } else {
      rmSync(stamp, { force: true });
      execFileSync(process.execPath, ["src/project.ts", "rebuild", name], { stdio: "inherit" });
      if (reuse) writeFileSync(stamp, inputs);
    }
  }
  if (!isFile(`${folder}/guide.html`)) continue;
  const { settings, config } = archive(path);
  const meshes = readParts(path);
  mkdirSync(`${output}/previews`, { recursive: true });

  // Imported AMS projects can have several color volumes per physical piece.
  // A saved single-plate slice includes flushing and changes that geometry alone misses.
  const report = `${folder}/slicing.json`;
  if (!config) {
    if (isFile(report)) throw new Error(`Saved slice requires Bambu settings for ${name}`);
    const preset = JSON.parse(readFileSync("src/p2s-profile.json", "utf8"));
    const estimates = meshes.map(mesh => estimatePart(mesh, preset, 1));
    const layers = Math.max(...estimates.map(part => part.layers));
    const time = duration(estimates.reduce((sum, part) => sum + part.seconds, 360 + layers * 1.5));
    const filament = `${estimates.reduce((sum, part) => sum + part.grams, 0).toFixed(1)} g`;
    const preview = "previews/plate_1.png";
    await shareImage(`${output}/${preview}`, meshes, [0, 0, 1]);
    const profile = `Estimate uses ${preset.printer_settings_id}, ${preset.print_settings_id}, ` +
      `${preset.sparse_infill_density} sparse infill and ${preset.filament_settings_id[0]}.`;
    const plates = [{ id: 1, color: "Choose your filament", parts: meshes.map(mesh => mesh.name).join(", "),
      time, filament, preview }];
    writeFileSync(`${output}/print.json`, JSON.stringify({ geometryOnly: true, profile, time, filament, plates }, null, 2) + "\n");
    continue;
  }
  const profile = `Saved profile: ${settings.printer_settings_id}, ${settings.print_settings_id}, ` +
    `${settings.sparse_infill_density} sparse infill, ${settings.filament_settings_id[0]}.`;
  if (isFile(report)) {
    const slice = JSON.parse(readFileSync(report, "utf8"))[`${name}.3mf`];
    if (slice?.sha256 !== createHash("sha256").update(readFileSync(path)).digest("hex") || config.plate.length !== 1)
      throw new Error(`Expected a matching single-plate slice for ${name}`);
    const names = new Set(meshes.map(part => part.name));
    if (!names.size || names.size !== config.plate[0].model_instance.length)
      throw new Error(`Incomplete layout: ${name}`);
    if (!Number.isFinite(slice.seconds) || slice.seconds <= 0 || !Number.isFinite(slice.filament_g) || slice.filament_g <= 0)
      throw new Error(`Invalid slicer estimate for ${name}`);
    const time = duration(slice.seconds);
    const filament = `${slice.filament_g.toFixed(1)} g`;
    const id = Number(field(config.plate[0], "plater_id"));
    const preview = `previews/plate_${id}.png`;
    await shareImage(`${output}/${preview}`, meshes, [0, 0, 1]);
    const color = `${new Set(meshes.map(part => part.color)).size} colors`;
    const plates = [{ id, color, parts: [...names].join(", "), time, filament, preview }];
    const data = { profile, time, filament, plates, sliced: true };
    writeFileSync(`${output}/print.json`, JSON.stringify(data, null, 2) + "\n");
    continue;
  }
  let time = 0, weight = 0;
  const plates = [];
  for (const plate of config.plate) {
    const id = Number(field(plate, "plater_id"));
    const remaining = meshes.filter(mesh => mesh.plate === id);
    if (!remaining.length || remaining.length !== plate.model_instance.length)
      throw new Error(`Incomplete layout: ${name} plate ${id}`);
    const silhouettes = [];
    let grams = 0, seconds = 0, layers = 0;
    const label = field(plate, "plater_name");
    const color = project.plateLabel ? project.plateLabel(label) : label;
    const counts = new Map<string, number>();
    for (const instance of plate.model_instance) {
      const obj = config.object.find(o => o.id === field(instance, "object_id"));
      if (!obj) throw new Error(`Missing object on plate ${id}`);
      const part = field(obj, "name");
      const index = remaining.findIndex(mesh => mesh.name === part);
      if (index < 0) throw new Error(`Missing geometry for ${part} on plate ${id}`);
      const overrides = Object.fromEntries(obj.metadata.map(m => [m.key, m.value]));
      const estimate = estimatePart(remaining.splice(index, 1)[0], { ...settings, ...overrides }, Number(field(obj, "extruder")));
      silhouettes.push(estimate.silhouette);
      grams += estimate.grams;
      seconds += estimate.seconds;
      layers = Math.max(layers, estimate.layers);
      const title = project.partLabel ? project.partLabel(part, color) : part.replaceAll("-", " ");
      if (!title) throw new Error(`Missing display name: ${part}`);
      counts.set(title, (counts.get(title) ?? 0) + 1);
    }
    const parts = [...counts].map(([part, n]) => n > 1 ? `${part} (${n})` : part).join(", ");
    seconds += 360 + layers * 1.5; // Warmup and layer changes are shared across the plate.
    time += seconds;
    weight += grams;
    const preview = `previews/plate_${id}.png`;
    await writePreview(`${output}/${preview}`, id, config.plate.length, silhouettes);
    plates.push({ id, color, parts, time: duration(seconds), filament: `${grams.toFixed(1)} g`, preview });
  }
  const data = { profile, time: duration(time), filament: `${weight.toFixed(1)} g`, plates };
  writeFileSync(`${output}/print.json`, JSON.stringify(data, null, 2) + "\n");
}
