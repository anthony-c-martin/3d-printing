import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { isFile, projects } from "./projects.ts";
import { estimatePart, writePreview } from "./plate.ts";
import { archive, field, readParts } from "./mesh.ts";
import { portraits } from "./portrait/design.ts";
import { shareImage } from "./share.ts";

const portraitNames: Record<string, string> = {
  back: "Backing", rim: "Frame", pink: "Pink accents",
  panel: "Background", corner_o: "Orange flourishes", corner_b: "Blue flourishes",
  dog: "Portrait", badge: "Name plaque", patches: "Face markings",
  fur: "Blue details", script: "Lettering", eyes: "Eye rings", nose: "Nostrils",
};

function duration(seconds: number) {
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
}

for (const { name, folder, output, steps, archivePath: path } of projects()) {
  if (steps.length) execFileSync(process.execPath, ["src/project.ts", "rebuild", name], { stdio: "inherit" });
  if (!isFile(`${folder}/guide.html`)) continue;
  const { settings, config } = archive(path);
  if (!config) throw new Error(`Missing Bambu settings for ${name}`);
  const meshes = readParts(path);
  const profile = `Saved profile: ${settings.printer_settings_id}, ${settings.print_settings_id}, ` +
    `${settings.sparse_infill_density} sparse infill, ${settings.filament_settings_id[0]}.`;
  mkdirSync(`${output}/previews`, { recursive: true });

  // Imported AMS projects can have several color volumes per physical piece.
  // A saved single-plate slice includes flushing and changes that geometry alone misses.
  const report = `${folder}/slicing.json`;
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
    await shareImage(`${output}/${preview}`, meshes, "plate");
    const color = `${new Set(meshes.map(part => part.color)).size} colors`;
    const plates = [{ id, color, parts: [...names].join(", "), time, filament, preview }];
    const data = { profile, time, filament, plates, sliced: true };
    writeFileSync(`${output}/print.json`, JSON.stringify(data, null, 2) + "\n");
    continue;
  }
  const portrait = portraits.includes(name);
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
    const color = portrait ? label.split(" ")[1].replace(/^./, c => c.toUpperCase()) : label;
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
      const title = portrait ? portraitNames[part.replace(/_\d+$/, "")]
        : part.replace(`-${color.replace(/\b\w/g, c => c.toUpperCase()).replaceAll(" ", "-")}-`, " ").replaceAll("-", " ");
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
