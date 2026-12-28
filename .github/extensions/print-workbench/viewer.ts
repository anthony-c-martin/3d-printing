import * as THREE from 'three';
import { TrackballControls } from 'three/addons/controls/TrackballControls.js';
import { startMotion } from './motion.ts';
import { featureEdges } from './edges.ts';
import type { Model, ViewerState } from './server.ts';
import type { viewerModel } from '../../../src/viewer.ts';

type ModelData = ReturnType<typeof viewerModel>;
type Elements = {
  model: HTMLSelectElement; part: HTMLSelectElement; explode: HTMLInputElement;
  hide: HTMLButtonElement; isolate: HTMLButtonElement; all: HTMLButtonElement;
  index: HTMLAnchorElement; guide: HTMLAnchorElement; download: HTMLAnchorElement;
  workbench: HTMLTemplateElement;
} & Record<`guide-${string}`, HTMLTemplateElement>;

const published = document.documentElement.hasAttribute('data-published');
const site = new URL('.', import.meta.url);
if (published) {
  // Keep downloads and guide assets rooted at the site when pushState changes directories.
  const base = document.querySelector('base') ?? document.head.appendChild(document.createElement('base'));
  base.href = site.href;
}
// Keep the Pages catalog and model schema on the same cache key as this module.
const revision = new URL(import.meta.url).search;
function $<K extends keyof Elements>(id: K): Elements[K];
function $(id: string): HTMLElement;
function $(id: string) { return document.getElementById(id)!; }
const canvas = document.querySelector('canvas')!;
const model = $('model'), part = $('part'), explode = $('explode');
const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, .01, 10000);
class MeshGroup<T extends THREE.Mesh> extends THREE.Group {
  declare children: T[];
}
const pieces = new MeshGroup<THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>>();
const beds = new MeshGroup<ReturnType<typeof buildPlate>>();
const edges = new THREE.LineBasicMaterial({ color: 0x101420, transparent: true, opacity: .42, depthWrite: false });
const key = new THREE.DirectionalLight(0xffffff, 2.65);
const fill = new THREE.DirectionalLight(0xffffff, .85);
key.position.set(-1, 1.4, 1.2);
fill.position.set(1, -.45, .8);
camera.add(key, key.target, fill, fill.target);
scene.add(pieces, beds, camera, new THREE.AmbientLight(0xffffff, .86));
// A printed part can span several filament meshes with the same name.
const partBounds = new Map<string, THREE.Box3>();
const hidden = new Set<string>();
let renderer: THREE.WebGLRenderer, controls: TrackballControls, current: Model, span: number, version: string;
let motion: Awaited<ReturnType<typeof startMotion>> | undefined, request = 0;
const frame = new THREE.Vector3(1, 1, 1);

function error(e: unknown) {
  $('status').hidden = false;
  $('status').classList.add('error');
  $('status').textContent = e instanceof Error ? e.message : String(e);
}

async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, options);
  if (!response.ok) throw new Error(await response.text());
  return response.json();
}

function draw() {
  renderer.render(scene, camera);
}

function buildPlate([x, y]: number[], index: number) {
  const surface = document.createElement('canvas');
  surface.width = surface.height = 1024;
  const ctx = surface.getContext('2d')!;
  ctx.scale(4, 4);
  ctx.fillStyle = '#292b30';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#46494e';
  ctx.lineWidth = .5;
  for (let i = 16; i < 256; i += 16) {
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 256);
    ctx.moveTo(0, i);
    ctx.lineTo(256, i);
  }
  ctx.stroke();
  ctx.strokeStyle = '#959ba5';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(.75, .75, 254.5, 254.5);
  ctx.fillStyle = '#e7eaee';
  ctx.font = 'bold 13px sans-serif';
  ctx.fillText(String(index + 1).padStart(2, '0'), 6, 16);
  const map = new THREE.CanvasTexture(surface);
  map.colorSpace = THREE.SRGBColorSpace;
  // Single-sided so rotating underneath still reveals the bed-contact faces.
  const bed = new THREE.Mesh(new THREE.PlaneGeometry(256, 256), new THREE.MeshBasicMaterial({ map }));
  bed.geometry.computeBoundingBox();
  bed.position.set(x, y, -.02);
  return bed;
}

function resize() {
  const { clientWidth: w, clientHeight: h } = canvas.parentElement!;
  if (!w || !h) return;
  renderer.setSize(w, h);
  controls.handleResize();
  const unit = .58 * Math.max(frame.x / w, frame.y / h);
  Object.assign(camera, { left: -w * unit, right: w * unit, top: h * unit, bottom: -h * unit });
  camera.updateProjectionMatrix();
  draw();
}

function fit() {
  const visible: THREE.Mesh[] = pieces.children.filter(mesh => mesh.visible);
  if (!visible.length) return;
  pieces.updateMatrixWorld();
  beds.updateMatrixWorld();
  if (!hidden.size) visible.push(...beds.children);
  const bounds = new THREE.Box3();
  const inverse = camera.quaternion.clone().invert();
  const rotation = new THREE.Matrix4().makeRotationFromQuaternion(inverse);
  for (const mesh of visible) {
    const transform = rotation.clone().multiply(mesh.matrixWorld);
    bounds.union(mesh.geometry.boundingBox!.clone().applyMatrix4(transform));
  }
  bounds.getSize(frame);
  bounds.getCenter(controls.target).applyQuaternion(camera.quaternion);
  camera.position.set(0, 0, 2000).applyQuaternion(camera.quaternion).add(controls.target);
  camera.zoom = 1;
  controls.update();
  resize();
}

function view(x: number, y: number, z: number) {
  camera.up.set(0, 1, 0);
  camera.position.set(x, y, z);
  camera.lookAt(0, 0, 0);
  fit();
}

function zoom(factor: number) {
  camera.zoom *= factor;
  camera.updateProjectionMatrix();
  draw();
}

function refresh() {
  const amount = Number(explode.value);
  $('amount').textContent = `${amount}%`;
  let selected;
  for (const bed of beds.children) bed.visible = false;
  for (const mesh of pieces.children) {
    const active = mesh.name === part.value;
    if (active) selected = mesh;
    mesh.visible = !hidden.has(mesh.name);
    if (mesh.visible && beds.children.length) beds.children[mesh.userData.plate - 1].visible = true;
    if (!mesh.userData.clash) mesh.material.emissive.setScalar(active ? .13 : 0);
    if (current.assembly && !current.motion) mesh.position.copy(mesh.userData.offset).multiplyScalar(amount / 100);
  }
  $('hide').disabled = $('isolate').disabled = !selected;
  $('hide').textContent = hidden.has(part.value) ? 'Show' : 'Hide';
  $('all').disabled = !hidden.size;
  const count = partBounds.size;
  const detail = selected ? ` · ${selected.name} · Plate ${selected.userData.plate} · ${dimensions(partBounds.get(selected.name)!)}` : '';
  if (!current.motion) {
    $('status').classList.remove('error');
    $('status').textContent = `${count - hidden.size} of ${count} visible${detail}`;
  }
  draw();
  if (published) return;
  api('/state', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: current.id, selected: part.value || null, hidden: [...hidden], explode: amount }),
  }).catch(error);
}

const dimensions = (box: THREE.Box3) => box.getSize(new THREE.Vector3()).toArray().map(n => n.toFixed(1)).join(' × ') + ' mm';

const narrow = matchMedia('(width < 48rem)');
function updatePanelFocus() {
  const overlay = narrow.matches && !$('panel').hidden;
  for (const element of document.querySelectorAll<HTMLElement>('header, main, footer')) element.inert = overlay;
  if (overlay) $('close').focus();
}

function panelName() {
  return location.hash.slice(1).split('/').at(-1);
}

function projectUrl(info: Model, panel?: string) {
  const url = new URL(`${info.project}/`, site);
  url.search = location.search;
  url.searchParams.delete('view');
  const sections = info.motion ? ['motion'] : info.assembly ? [] : ['plates'];
  if (panel === 'projects' || (panel === 'guide' && info.guide)) sections.push(panel);
  url.hash = sections.join('/');
  return url;
}

function showPanel() {
  const index = panelName() === 'projects';
  const guide = panelName() === 'guide' && current.guide;
  $('index').href = projectUrl(current, 'projects').href;
  $('guide').href = projectUrl(current, 'guide').href;
  const returnTo = $('index').hasAttribute('aria-current') ? $('index') : $('guide');
  const hadFocus = $('panel').contains(document.activeElement);
  $('panel').hidden = !index && !guide;
  for (const [id, active] of [['index', index], ['guide', guide]] as const) {
    if (active) $(id).setAttribute('aria-current', 'true');
    else $(id).removeAttribute('aria-current');
  }
  $('panel-title').textContent = index ? 'Projects' : 'Assembly guide';
  updatePanelFocus();
  if ($('panel').hidden) {
    if (hadFocus) returnTo.focus();
    return;
  }
  const content = $('content');
  if (index) {
    content.replaceChildren($('workbench').content.cloneNode(true));
    for (const [info] of projects.values()) {
      const link = document.createElement('a');
      link.textContent = info.displayName;
      link.href = projectUrl(info, 'guide').href;
      $('projects').append(link);
    }
    const repo = document.createElement('a');
    repo.href = 'https://github.com/anthony-c-martin/3d-printing';
    repo.textContent = 'Source on GitHub';
    content.append(repo);
  } else {
    const title = document.createElement('h2');
    title.textContent = current.displayName;
    content.replaceChildren(title, $(`guide-${current.project}`).content.cloneNode(true));
  }
  $('panel').scrollTop = 0;
}

let projects = new Map<string, Model[]>();

function navigate(info: Model) {
  if (published) {
    const url = projectUrl(info, panelName());
    if (url.href !== location.href) history.pushState(null, '', url);
  }
  selectView(info).catch(error);
}

async function followLocation(models: Model[]) {
  const slug = new URLSearchParams(location.search).get('view');
  const project = location.pathname.slice(site.pathname.length).split('/')[0];
  const options = projects.get(project) ?? projects.values().next().value!;
  const section = location.hash.slice(1).split('/')[0];
  const wanted = section === 'plates' ? 'Plates' : section === 'motion' ? 'Motion' : 'Assembly';
  const info = models.find(m => m.slug === slug) ?? options.find(m => m.view === wanted) ?? options[0];
  history.replaceState(null, '', projectUrl(info, panelName()));
  return selectView(info);
}

async function selectView(info: Model, state?: ViewerState) {
  model.value = info.project;
  const options = projects.get(info.project)!;
  if ($('views').dataset.project !== info.project) {
    $('views').dataset.project = info.project;
    $('views').replaceChildren(...options.map(item => {
      const button = document.createElement('button');
      button.textContent = item.view;
      button.onclick = () => navigate(item);
      return button;
    }));
  }
  options.forEach((item, i) => $('views').children[i].setAttribute('aria-pressed', String(item.id === info.id)));
  if (published && current?.id === info.id) {
    // Back can restore the displayed model while another request is still in flight.
    ++request;
    showPanel();
    refresh();
    return;
  }
  return load(info, state);
}

async function load(info: Model, state?: ViewerState) {
  const ticket = ++request;
  const preserve = current?.id === info.id;
  $('status').hidden = false;
  $('status').textContent = 'Loading model…';
  const { parts, beds: centers, offsets, joints } = await api<ModelData>(published ? `./${info.source ?? info.slug}.json${revision}` : `/model?id=${encodeURIComponent(info.id)}`);
  if (ticket !== request) return;
  motion?.dispose();
  motion = undefined;
  if (published) {
    $('guide').hidden = !info.guide;
    $('download').href = `./${info.project}.3mf`;
    $('project').hidden = false;
    document.title = `${info.id} | Print Workbench`;
  }
  const selected = preserve ? part.value : state?.selected;
  $('view-controls').hidden = !info.assembly;
  $('explode-controls').hidden = !!info.motion;
  $('motion-controls').hidden = !info.motion;
  if (!preserve) {
    hidden.clear();
    for (const name of state?.hidden ?? []) hidden.add(name);
    explode.value = String(info.assembly && !info.motion ? state?.explode ?? 0 : 0);
  }
  for (const child of [...pieces.children, ...beds.children]) {
    for (const line of child.children) if (line instanceof THREE.LineSegments) line.geometry.dispose();
    child.geometry.dispose();
    child.material.map?.dispose();
    child.material.dispose();
  }
  beds.clear();
  centers.forEach((center, index) => beds.add(buildPlate(center, index)));
  pieces.clear();
  partBounds.clear();
  pieces.position.set(0, 0, 0);
  part.replaceChildren(new Option('Select a part', ''));
  for (const { name, vertices, triangles, color, plate } of parts) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geometry.setIndex(triangles);
    geometry.computeBoundingBox();
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
      color, flatShading: true, roughness: .72,
      polygonOffset: true, polygonOffsetFactor: .5, polygonOffsetUnits: 1,
    }));
    mesh.add(new THREE.LineSegments(featureEdges(geometry), edges));
    mesh.name = name;
    mesh.userData.plate = plate;
    if (info.assembly) mesh.userData.offset = new THREE.Vector3().fromArray(offsets![name]);
    pieces.add(mesh);
    if (!partBounds.has(name)) {
      partBounds.set(name, new THREE.Box3());
      part.add(new Option(`${plate} · ${name.replaceAll('_', ' ')}`, name));
    }
    partBounds.get(name)!.union(geometry.boundingBox!);
  }
  const box = new THREE.Box3().setFromObject(pieces);
  const center = box.getCenter(new THREE.Vector3());
  pieces.position.copy(center).negate();
  beds.position.copy(pieces.position);
  for (const name of hidden) if (!pieces.getObjectByName(name)) hidden.delete(name);
  $('size').textContent = `${info.motion ? 'Motion' : info.assembly ? 'Assembly' : 'Layout'} · ${dimensions(box)}`;
  span = Math.max(...box.getSize(new THREE.Vector3()).toArray()) * .59;
  if (selected && pieces.getObjectByName(selected)) part.value = selected;
  current = info;
  if (published && !preserve) showPanel();
  refresh();
  if (!preserve) view(...(info.cameras?.initial ?? [0, info.assembly ? -.35 : 0, 1]));
  if (info.motion) await simulate(parts, joints, ticket);
}

async function simulate(parts: ModelData['parts'], joints: ModelData['joints'], ticket: number) {
  if (!joints?.length) throw new Error('Motion requires assembled joints.');
  $('status').textContent = 'Preparing physics…';
  const started = await startMotion({
    parts, joints, pieces, camera, canvas, controls, draw, selected: () => part.value,
  });
  if (ticket !== request) return started.dispose();
  $('status').hidden = true;
  motion = started;
  for (const id of ['gravity', 'pose']) $(id).setAttribute('aria-pressed', String(motion.mode === id));
}

async function poll() {
  try {
    const { models, state } = await api<{ models: Model[]; state?: ViewerState }>(published ? `./catalog.json${revision}` : '/catalog');
    if (!models.length) throw new Error('No project 3MFs found.');
    if (published) {
      window.addEventListener('popstate', () => followLocation(models).catch(error));
      narrow.addEventListener('change', updatePanelFocus);
      $('close').onclick = () => { location.hash = projectUrl(current).hash; };
      window.addEventListener('keydown', e => {
        if (e.key === 'Escape' && !$('panel').hidden) $('close').click();
      });
    }
    const signature = JSON.stringify(models);
    if (version !== signature) {
      const id = current?.id || state?.model;
      projects = Map.groupBy(models, item => item.project);
      delete $('views').dataset.project;
      model.replaceChildren(...Array.from(projects.values(), ([m]) => new Option(m.displayName, m.project)));
      const info = models.find(m => m.id === id) ?? models[0];
      model.onchange = () => navigate(projects.get(model.value)![0]);
      if (published) await followLocation(models);
      else await selectView(info, !current && state?.model === info.id ? state : undefined);
      version = signature;
    }
  } catch (e) { error(e); }
  if (!published) setTimeout(poll, 1600);
}

function start() {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  controls = new TrackballControls(camera, canvas);
  controls.staticMoving = true;
  controls.addEventListener('change', draw);
  renderer.setAnimationLoop(now => {
    controls.update();
    motion?.frame(now);
  });
  new ResizeObserver(resize).observe(canvas.parentElement!);
  $('front').onclick = () => view(...(current?.cameras?.front ?? [0, 0, 1]));
  $('angle').onclick = () => view(...(current?.cameras?.angle ?? [.45, -.8, 1]));
  $('back').onclick = () => view(...(current?.cameras?.back ?? [0, 0, -1]));
  $('fit').onclick = fit;
  $('plus').onclick = () => zoom(1.2);
  $('minus').onclick = () => zoom(1 / 1.2);
  $('hide').onclick = () => {
    if (!hidden.delete(part.value)) hidden.add(part.value);
    refresh();
  };
  $('isolate').onclick = () => {
    hidden.clear();
    for (const child of pieces.children) if (child.name !== part.value) hidden.add(child.name);
    refresh();
    fit();
  };
  $('all').onclick = () => { hidden.clear(); refresh(); fit(); };
  part.onchange = refresh;
  explode.oninput = () => { refresh(); fit(); };
  for (const id of ['gravity', 'pose'] as const) {
    $(id).onclick = () => {
      motion?.setMode(id);
      for (const other of ['gravity', 'pose']) $(other).setAttribute('aria-pressed', String(other === id));
    };
  }
  $('reset').onclick = () => motion?.reset();
  let down: [number, number] | undefined;
  canvas.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
  canvas.addEventListener('click', e => {
    if (!current || !down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) return;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(2 * e.offsetX / canvas.clientWidth - 1, 1 - 2 * e.offsetY / canvas.clientHeight), camera);
    part.value = ray.intersectObjects(pieces.children.filter(m => m.visible), false)[0]?.object.name ?? '';
    refresh();
  });
  canvas.onkeydown = e => {
    if (!current) return;
    const x = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft');
    const y = Number(e.key === 'ArrowUp') - Number(e.key === 'ArrowDown');
    if (e.key === '+' || e.key === '-') zoom(e.key === '+' ? 1.2 : 1 / 1.2);
    else if (!x && !y) return;
    else if (e.shiftKey) {
      const delta = new THREE.Vector3(x, y, 0).applyQuaternion(camera.quaternion).multiplyScalar(span / 10 / camera.zoom);
      camera.position.add(delta);
      controls.target.add(delta);
    } else {
      const axis = new THREE.Vector3(-y, x, 0).applyQuaternion(camera.quaternion);
      camera.position.sub(controls.target).applyAxisAngle(axis, .15).add(controls.target);
      camera.up.applyAxisAngle(axis, .15);
    }
    e.preventDefault();
    camera.updateProjectionMatrix();
    controls.update();
    draw();
  };
  poll();
}
try { start(); } catch (e) { error(e); }
