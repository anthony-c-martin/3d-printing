import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { catalog, scripts } from '../dist/.github/extensions/print-workbench/server.js';
import { viewerModel } from './viewer.ts';
import { shareImage } from './share.ts';
import { Box3, Vector3 } from 'three';
import { isFile, projects } from './projects.ts';

const site = 'dist/pages';
const publicRoot = 'https://anthony-c-martin.github.io/3d-printing/';
const revision = process.env.GITHUB_SHA ?? Date.now();
await mkdir(site, { recursive: true });
const html = await readFile('.github/extensions/print-workbench/viewer.html', 'utf8');
await copyFile('dist/viewer.css', join(site, 'viewer.css'));
for (const [route, path] of scripts) await copyFile(path, join(site, route));
await copyFile('node_modules/three/LICENSE', join(site, 'three-license.txt'));
await copyFile('node_modules/@dimforge/rapier3d-compat/LICENSE', join(site, 'rapier-license.txt'));

const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const guides = new Map();
const projectPages = new Map();

async function shareMetadata({ project, displayName, assembly, cameras }, parts, print) {
  const output = join(site, project);
  await mkdir(output, { recursive: true });
  await shareImage(join(output, 'share.png'), parts, cameras?.share ?? cameras?.initial);
  const bounds = new Box3();
  for (const part of parts) bounds.union(new Box3().setFromArray(part.vertices));
  const size = bounds.getSize(new Vector3()).toArray().map(n => Number(n.toFixed(1))).join(' × ');
  const title = `${escape(displayName)} — 3D Print Workbench`;
  const url = `${publicRoot}${project}/`;
  const estimates = print ? ` Estimated print: ${escape(print.time)}, ${escape(print.filament)}.` : '';
  const partCount = new Set(parts.map(part => part.name)).size;
  const description = `Explore the ${escape(displayName)} ${assembly ? 'assembly' : 'print layout'} in 3D. ${size} mm · ${partCount} parts.${estimates}`;
  return `<title>${title}</title>
<link rel="canonical" href="${url}">
<meta name="description" content="${description}">
<meta property="og:type" content="website">
<meta property="og:url" content="${url}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:image" content="${url}share.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${escape(displayName)} 3D print">
<meta name="twitter:card" content="summary_large_image">`;
}

async function buildGuide(project, folder, print) {
  const instructions = await readFile(join(folder, 'guide.html'), 'utf8');
  const generated = join('output', project);
  const output = join(site, project);
  await mkdir(join(output, 'previews'), { recursive: true });
  const assets = new Set(print.plates.map(plate => plate.preview));
  const content = instructions.replace(/(href|src)="([^"]+)"/g, (_, attribute, file) => {
    assets.add(file);
    return `${attribute}="./${project}/${file}"`;
  });
  for (const file of assets) {
    const archive = /^[\w-]+\.3mf$/.test(file);
    if (!archive && !/^(previews\/)?[\w-]+\.(png|pdf|step)$/.test(file)) throw new Error(`Invalid guide asset: ${file}`);
    const source = join(folder, file);
    await copyFile(archive && isFile(source) ? source : join(generated, file), join(output, file));
  }
  const cards = print.plates.map(plate => `
    <div class="plate">
      <a href="./${project}/${plate.preview}" target="_blank" rel="noopener">
        <img src="./${project}/${plate.preview}" alt="Enlarge plate ${escape(plate.id)}">
      </a>
      <div><strong>${escape(plate.id)} · ${escape(plate.color)}</strong><br>
        ${escape(plate.parts)}<br>${escape(plate.time)} · ${escape(plate.filament)}</div>
    </div>`).join('');
  const estimate = print.sliced
    ? 'Bambu Studio estimates include filament changes and flushing.'
    : 'Approximate time and filament from geometry, not sliced toolpaths.';
  return `<template id="guide-${project}">
    <details>
      <summary>Print plates (${print.plates.length}) · Est. ${escape(print.time)} · ${escape(print.filament)}</summary>
      <p>${estimate} Previews show the layout only. Slice before printing to check supports and actual usage.</p>
      <p>${print.geometryOnly ? 'Import the 3MF as geometry and select your printer and filament.'
        : 'Open the 3MF as a project in Bambu Studio.'} ${escape(print.profile)}</p>
      ${cards}
      <p>Estimates include all saved parts. Totals use unrounded values.</p>
    </details>${content}</template>`;
}

const models = [];
for (const { path, version, ...model } of (await catalog(projects)).values()) {
  const { project, assembly } = model;
  const slug = `${project}-${model.view.toLowerCase()}`;
  const folder = join('projects', project);
  const data = model.motion ? { parts: [] } : viewerModel(path, assembly);
  if (!projectPages.has(project)) {
    let print;
    if (isFile(join(folder, 'guide.html'))) {
      print = JSON.parse(await readFile(join('output', project, 'print.json'), 'utf8'));
      guides.set(project, await buildGuide(project, folder, print));
    }
    projectPages.set(project, await shareMetadata(model, data.parts, print));
  }
  // Motion simulates the assembly, so it reuses that view's model data.
  const source = model.motion ? `${project}-assembly` : slug;
  if (!model.motion) await writeFile(join(site, `${slug}.json`), JSON.stringify(data));
  if (!assembly) await copyFile(path, join(site, `${project}.3mf`));
  models.push({ ...model, slug, source, guide: guides.has(project) });
}
if (!models.length) throw new Error('No published projects found');
const workbench = await readFile('src/workbench.html', 'utf8');
const panels = `<template id="workbench">${workbench}</template>${[...guides.values()].join('')}`;
const page = html.replace('<html ', '<html data-published ')
  .replace('./viewer.js"', `./viewer.js?v=${revision}"`)
  .replace('./viewer.css"', `./viewer.css?v=${revision}"`)
  .replace('<!-- Pages content -->', () => panels);
await writeFile(join(site, 'index.html'), page);
for (const [project, metadata] of projectPages) {
  await writeFile(join(site, project, 'index.html'),
    page.replace('<title>Print Workbench</title>', () => `<base href="../">\n${metadata}`));
}
await writeFile(join(site, 'catalog.json'), JSON.stringify({ models }));
console.log(`Built ${models.length} views in ${site}`);
