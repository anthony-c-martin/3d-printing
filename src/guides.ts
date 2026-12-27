import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { isFile, projects } from "./projects.ts";
import { slice } from "./bambu.ts";
import { archive, field } from "./mesh.ts";

const casperNames: Record<string, string> = {
  back: "Backing", rim: "Frame", pink: "Pink accents (including nose)",
  panel: "Background", corner_o: "Orange flourishes", corner_b: "Blue flourishes",
  dog: "Portrait", badge: "Name plaque", patches: "Face markings",
  fur: "Fur", script: "Lettering", eyes: "Eye rings", nose: "Nostrils",
};

function duration(seconds: number) {
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
}

for (const { name, folder, output, steps, archivePath: path } of projects()) {
  if (steps.length) execFileSync(process.execPath, ["src/project.ts", "rebuild", name], { stdio: "inherit" });
  if (!isFile(`${folder}/guide.html`)) continue;
  const { entries, settings, config } = archive(path);
  if (!config) throw new Error(`Missing Bambu settings for ${name}`);
  const estimates = slice(path);
  let time = 0, weight = 0;
  mkdirSync(`${output}/previews`, { recursive: true });
  const plates = config.plate.map(plate => {
    const id = Number(field(plate, "plater_id"));
    const estimate = estimates.find(p => p.id === id);
    if (!estimate || estimate.objects.length !== plate.model_instance.length)
      throw new Error(`Incomplete slice: ${name} plate ${id}`);
    const seconds = estimate.total_predication;
    const grams = estimate.filaments.reduce((sum, f) => sum + f.total_used_g, 0);
    if (!(seconds > 0 && grams > 0)) throw new Error(`Invalid estimate: ${name} plate ${id}`);
    time += seconds;
    weight += grams;
    const preview = `previews/plate_${id}.png`;
    writeFileSync(`${output}/${preview}`, entries[field(plate, "thumbnail_file")]);
    const label = field(plate, "plater_name");
    const color = name === "casper" ? label.split(" ")[1].replace(/^./, c => c.toUpperCase()) : label;
    const counts = new Map<string, number>();
    for (const instance of plate.model_instance) {
      const obj = config.object.find(o => o.id === field(instance, "object_id"));
      if (!obj) throw new Error(`Missing object on plate ${id}`);
      const part = field(obj, "name");
      const title = name === "casper" ? casperNames[part.replace(/_\d+$/, "")]
        : part.replace(`-${color.replace(/\b\w/g, c => c.toUpperCase()).replaceAll(" ", "-")}-`, " ").replaceAll("-", " ");
      if (!title) throw new Error(`Missing display name: ${part}`);
      counts.set(title, (counts.get(title) ?? 0) + 1);
    }
    const parts = [...counts].map(([part, n]) => n > 1 ? `${part} (${n})` : part).join(", ");
    return { id, color, parts, time: duration(seconds), filament: `${grams.toFixed(1)} g`, preview };
  });
  const profile = `Saved profile: ${settings.printer_settings_id}, ${settings.print_settings_id}, ` +
    `${settings.sparse_infill_density} sparse infill, ${settings.filament_settings_id[0]}.`;
  const data = { profile, time: duration(time), filament: `${weight.toFixed(1)} g`, plates };
  writeFileSync(`${output}/print.json`, JSON.stringify(data, null, 2) + "\n");
}
