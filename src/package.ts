import { copyFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { bambu, slice } from "./bambu.ts";
import { readParts, volume } from "./mesh.ts";
import { identity, meshXml, write3mf } from "./export.ts";

function metadata(values: Record<string, string | number>) {
  return Object.entries(values).map(([key, value]) => {
    if (!/^[\w .-]+$/.test(String(value))) throw new Error(`Invalid ${key}: ${value}`);
    return `<metadata key="${key}" value="${value}"/>`;
  }).join("");
}

type Plate = { label: string; slot: number; tower?: number[] };

export function plateCenter(index: number, count: number) {
  const columns = Math.ceil(Math.sqrt(count));
  return [128 + index % columns * 307.2, 128 - Math.floor(index / columns) * 307.2];
}

export function packageProject(name: string, colors: string[], plates: Plate[],
  overrides: Record<string, Record<string, number>> = {}) {
  const output = join("output", name);
  const settings = JSON.parse(readFileSync("src/p2s-profile.json", "utf8"));
  if (settings.printer_model !== "Bambu Lab P2S" || colors.length !== 4) throw new Error("Expected P2S with four slots");
  settings.filament_colour = settings.filament_multi_colour = colors;
  settings.wipe_tower_x = plates.map(p => String(p.tower?.[0] ?? 40));
  settings.wipe_tower_y = plates.map(p => String(p.tower?.[1] ?? 200));
  const resources: string[] = [], items: string[] = [], objects: string[] = [], beds: string[] = [];
  const batches = plates.map(plate => readParts(`${output}/${plate.label}.3mf`));
  for (const [index, { label, slot }] of plates.entries()) {
    const [x, y] = plateCenter(index, plates.length);
    const instances: string[] = [];
    for (const part of batches[index]) {
      const id = resources.length + 1, obj = id + 1;
      const name = part.name;
      if (!/^[\w-]+$/.test(name)) throw new Error(`Invalid part label: ${name}`);
      resources.push(`<object id="${id}" type="model">${meshXml(part)}</object>`,
        `<object id="${obj}" type="model" name="${name}"><components><component objectid="${id}"/></components></object>`);
      items.push(`<item objectid="${obj}" printable="1" transform="${identity} ${x} ${y} 0"/>`);
      const info = metadata({ name, extruder: slot });
      const shell = metadata(overrides[name] ?? {});
      objects.push(`<object id="${obj}">${info}${shell}<part id="${id}" subtype="normal_part">${info}</part></object>`);
      instances.push(`<model_instance>${metadata({ object_id: obj, instance_id: 0, identify_id: obj })}</model_instance>`);
    }
    const plate = metadata({ plater_id: index + 1, plater_name: label.replaceAll("_", " "), locked: "false" });
    beds.push(`<plate>${plate}${instances.join("")}</plate>`);
  }

  bambu((dir, run) => {
    const input = `${dir}/${name}.3mf`, result = `${dir}/combined.3mf`;
    write3mf(input, resources, items, {
      version: settings.version, settings: JSON.stringify(settings),
      config: `<config>${objects.join("")}${beds.join("")}</config>`,
    });
    run("--export-3mf", result, input);
    const parts = readParts(result);
    const estimates = slice(result);
    if (parts.length !== items.length || estimates.length !== plates.length) throw new Error("Incomplete Bambu export");
    for (const [i, plate] of plates.entries()) {
      const estimate = estimates.find(p => p.id === i + 1);
      if (!estimate || estimate.objects.length !== batches[i].length || estimate.filaments.length !== 1 ||
          estimate.filaments[0].id !== plate.slot || estimate.filament_change_times !== 0)
        throw new Error(`Unexpected slice for ${plate.label}`);
      const remaining = parts.filter(p => p.plate === i + 1);
      for (const original of batches[i]) {
        const index = remaining.findIndex(p => p.name === original.name);
        const saved = index < 0 ? undefined : remaining.splice(index, 1)[0];
        if (!saved || saved.color !== colors[plate.slot - 1] || Math.abs(volume(saved) - volume(original)) > .5)
          throw new Error(`Round-trip mismatch for ${original.name}`);
      }
    }
    copyFileSync(result, `${output}/${name}.3mf`);
  });
}
