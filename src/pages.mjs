import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { catalog, scripts } from '../.github/extensions/print-workbench/server.mjs';
import { viewerModel } from './viewer.ts';
import { isFile, projects } from './projects.ts';

const site = 'dist/pages';
const revision = process.env.GITHUB_SHA ?? Date.now();
await mkdir(site, { recursive: true });
const html = await readFile('.github/extensions/print-workbench/viewer.html', 'utf8');
await copyFile('dist/viewer.css', join(site, 'viewer.css'));
for (const [route, path] of scripts) await copyFile(path, join(site, route));
await copyFile('node_modules/three/LICENSE', join(site, 'three-license.txt'));

const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const guides = new Map();

async function buildGuide(project, folder) {
  const instructions = await readFile(join(folder, 'guide.html'), 'utf8');
  const generated = join('output', project);
  const print = JSON.parse(await readFile(join(generated, 'print.json'), 'utf8'));
  const output = join(site, project);
  await mkdir(join(output, 'previews'), { recursive: true });
  const assets = new Set(print.plates.map(plate => plate.preview));
  const content = instructions.replace(/(href|src)="([^"]+)"/g, (_, attribute, file) => {
    assets.add(file);
    return `${attribute}="./${project}/${file}"`;
  });
  for (const file of assets) {
    if (!/^(previews\/)?[\w-]+\.(png|pdf|step)$/.test(file)) throw new Error(`Invalid guide asset: ${file}`);
    await copyFile(join(generated, file), join(output, file));
  }
  const cards = print.plates.map(plate => `
    <div class="plate">
      <a href="./${project}/${plate.preview}" target="_blank" rel="noopener">
        <img src="./${project}/${plate.preview}" alt="Enlarge plate ${escape(plate.id)}">
      </a>
      <div><strong>${escape(plate.id)} · ${escape(plate.color)}</strong><br>
        ${escape(plate.parts)}<br>${escape(plate.time)} · ${escape(plate.filament)}</div>
    </div>`).join('');
  return `<template id="guide-${project}">
    <details>
      <summary>Print plates (${print.plates.length}) · Est. ${escape(print.time)} · ${escape(print.filament)}</summary>
      <p>Approximate time and filament from geometry, not sliced toolpaths. Previews show the layout only. Slice before printing to check supports and actual usage.</p>
      <p>Open the 3MF as a project in Bambu Studio. ${escape(print.profile)}</p>
      ${cards}
      <p>Estimates include all saved parts. Totals use unrounded values.</p>
    </details>${content}</template>`;
}

const models = [];
for (const { path, version, ...model } of (await catalog(projects)).values()) {
  const { project, assembly } = model;
  const slug = `${project}-${assembly ? 'assembly' : 'plates'}`;
  const folder = join('projects', project);
  if (!guides.has(project) && isFile(join(folder, 'guide.html')))
    guides.set(project, await buildGuide(project, folder));
  await writeFile(join(site, `${slug}.json`), JSON.stringify(viewerModel(path, assembly)));
  if (!assembly) await copyFile(path, join(site, `${project}.3mf`));
  models.push({ ...model, slug, guide: guides.has(project) });
}
if (!models.length) throw new Error('No published projects found');
const workbench = await readFile('src/workbench.html', 'utf8');
const panels = `<template id="workbench">${workbench}</template>${[...guides.values()].join('')}`;
await writeFile(join(site, 'index.html'), html.replace('<html ', '<html data-published ')
  .replace('./viewer.js"', `./viewer.js?v=${revision}"`)
  .replace('./viewer.css"', `./viewer.css?v=${revision}"`)
  .replace('<!-- Pages content -->', () => panels));
await writeFile(join(site, 'catalog.json'), JSON.stringify({ models }));
console.log(`Built ${models.length} views in ${site}`);
