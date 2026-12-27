import * as THREE from 'three';
import { TrackballControls } from './controls.js';

const published = document.documentElement.hasAttribute('data-published');
const $ = id => document.getElementById(id);
const canvas = document.querySelector('canvas');
const model = $('model'), part = $('part'), explode = $('explode');
const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, .01, 10000);
const pieces = new THREE.Group();
const light = new THREE.DirectionalLight(0xffffff, 1.75);
scene.add(pieces, light, new THREE.AmbientLight(0xffffff, 1.45));
const hidden = new Set();
let renderer, controls, current, span, version, request = 0;
const frame = new THREE.Vector3(1, 1, 1);

function error(e) {
  $('status').classList.add('error');
  $('status').textContent = e.message;
}

async function api(path, options) {
  const response = await fetch(path, options);
  if (!response.ok) throw new Error(await response.text());
  return response.json();
}

function draw() {
  light.position.copy(camera.position).sub(controls.target).normalize().add(new THREE.Vector3(-.4, .6, 0));
  renderer.render(scene, camera);
}

function resize() {
  const { clientWidth: w, clientHeight: h } = canvas.parentElement;
  if (!w || !h) return;
  renderer.setSize(w, h);
  controls.handleResize();
  const unit = .58 * Math.max(frame.x / w, frame.y / h);
  Object.assign(camera, { left: -w * unit, right: w * unit, top: h * unit, bottom: -h * unit });
  camera.updateProjectionMatrix();
  draw();
}

function fit() {
  const visible = pieces.children.filter(mesh => mesh.visible);
  if (!visible.length) return;
  pieces.updateMatrixWorld();
  const bounds = new THREE.Box3();
  const inverse = camera.quaternion.clone().invert();
  const rotation = new THREE.Matrix4().makeRotationFromQuaternion(inverse);
  for (const mesh of visible) {
    const transform = rotation.clone().multiply(mesh.matrixWorld);
    bounds.union(mesh.geometry.boundingBox.clone().applyMatrix4(transform));
  }
  bounds.getSize(frame);
  bounds.getCenter(controls.target).applyQuaternion(camera.quaternion);
  camera.position.set(0, 0, 2000).applyQuaternion(camera.quaternion).add(controls.target);
  camera.zoom = 1;
  controls.update();
  resize();
}

function view(x, y, z) {
  camera.up.set(0, 1, 0);
  camera.position.set(x, y, z);
  camera.lookAt(0, 0, 0);
  fit();
}

function zoom(factor) {
  camera.zoom *= factor;
  camera.updateProjectionMatrix();
  draw();
}

function refresh() {
  const amount = Number(explode.value);
  $('amount').textContent = `${amount}%`;
  let selected;
  for (const mesh of pieces.children) {
    const active = mesh.name === part.value;
    if (active) selected = mesh;
    mesh.visible = !hidden.has(mesh.name);
    mesh.material.emissive.setScalar(active ? .13 : 0);
    mesh.position.copy(mesh.userData.offset).multiplyScalar(amount / 100);
  }
  $('hide').disabled = $('isolate').disabled = !selected;
  $('hide').textContent = hidden.has(part.value) ? 'Show' : 'Hide';
  $('all').disabled = !hidden.size;
  const count = pieces.children.length;
  const detail = selected ? ` · ${selected.name} · Plate ${selected.userData.plate} · ${selected.userData.size}` : '';
  $('status').classList.remove('error');
  $('status').textContent = `${count - hidden.size} of ${count} visible${detail}`;
  draw();
  if (published) return;
  api('/state', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: current.id, selected: part.value || null, hidden: [...hidden], explode: amount }),
  }).catch(error);
}

const dimensions = box => box.getSize(new THREE.Vector3()).toArray().map(n => n.toFixed(1)).join(' × ') + ' mm';

const narrow = matchMedia('(width < 48rem)');
function updatePanelFocus() {
  const overlay = narrow.matches && !$('panel').hidden;
  for (const element of document.querySelectorAll('header, main, footer')) element.inert = overlay;
  if (overlay) $('close').focus();
}

function showPanel() {
  const index = location.hash === '#projects';
  const guide = location.hash === '#guide' && current.guide;
  const returnTo = $('index').hasAttribute('aria-current') ? $('index') : $('guide');
  const hadFocus = $('panel').contains(document.activeElement);
  $('panel').hidden = !index && !guide;
  for (const [id, active] of [['index', index], ['guide', guide]]) {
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
      link.href = `?view=${info.slug}${info.guide ? '#guide' : ''}`;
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

let projects = new Map();

function selectView(info, state) {
  model.value = info.project;
  const options = projects.get(info.project);
  if ($('views').dataset.project !== info.project) {
    $('views').dataset.project = info.project;
    $('views').replaceChildren(...options.map(item => {
      const button = document.createElement('button');
      button.textContent = item.view;
      button.onclick = () => selectView(item).catch(error);
      return button;
    }));
  }
  options.forEach((item, i) => $('views').children[i].setAttribute('aria-pressed', String(item.id === info.id)));
  return load(info, state);
}

async function load(info, state) {
  const ticket = ++request;
  const preserve = current?.id === info.id;
  $('status').textContent = 'Loading model…';
  const data = await api(published ? `./${info.slug}.json` : `/model?id=${encodeURIComponent(info.id)}`);
  if (ticket !== request) return;
  if (published) {
    $('guide').hidden = !info.guide;
    $('download').href = `./${info.project}.3mf`;
    $('project').hidden = false;
    document.title = `${info.id} | Print Workbench`;
    const url = new URL(location.href);
    url.searchParams.set('view', info.slug);
    if (!info.guide && url.hash === '#guide') url.hash = '';
    history.replaceState(null, '', url);
  }
  const selected = preserve ? part.value : state?.selected;
  if (!preserve) {
    hidden.clear();
    for (const name of state?.hidden ?? []) hidden.add(name);
    explode.value = state?.explode ?? 0;
  }
  for (const child of pieces.children) {
    child.geometry.dispose();
    child.material.dispose();
  }
  pieces.clear();
  pieces.position.set(0, 0, 0);
  part.replaceChildren(new Option('Select a part', ''));
  for (const { name, vertices, triangles, color, plate } of data) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geometry.setIndex(triangles);
    geometry.computeBoundingBox();
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, flatShading: true }));
    mesh.name = name;
    mesh.userData = { plate, size: dimensions(geometry.boundingBox) };
    pieces.add(mesh);
    part.add(new Option(`${plate} · ${name.replaceAll('_', ' ')}`, name));
  }
  const box = new THREE.Box3().setFromObject(pieces);
  const center = box.getCenter(new THREE.Vector3());
  pieces.position.copy(center).negate();
  const boat = info.assembly && info.project === 'sea-beastie';
  for (const mesh of pieces.children) {
    const bounds = mesh.geometry.boundingBox;
    const offset = bounds.getCenter(new THREE.Vector3()).sub(center);
    if (boat) {
      offset.multiplyScalar(.35);
      offset.y = (mesh.userData.plate - 2) * 8;
      if (mesh.name.startsWith('04')) offset.y = -24;
      if (mesh.name.startsWith('02')) offset.y = -16;
      if (mesh.name.startsWith('03')) offset.z += mesh.name.endsWith('(2)') ? 24 : -24;
    } else if (info.assembly && info.project === 'snowflakes') {
      offset.set(0, mesh.name.endsWith('-Hanger') ? 33 : -33, 0);
    } else if (info.assembly) {
      offset.multiplyScalar(.22);
      offset.z = (bounds.min.z - center.z) * 10;
    } else offset.multiplyScalar(.25);
    mesh.userData.offset = offset;
  }
  for (const name of hidden) if (!pieces.getObjectByName(name)) hidden.delete(name);
  $('size').textContent = `${info.assembly ? 'Assembly' : 'Layout'} · ${dimensions(box)}`;
  span = Math.max(...box.getSize(new THREE.Vector3()).toArray()) * .59;
  if (selected && pieces.getObjectByName(selected)) part.value = selected;
  current = info;
  if (published && !preserve) showPanel();
  refresh();
  if (!preserve) {
    if (info.assembly && info.project === 'snowflakes') view(.46, .24, 1);
    else if (boat) view(-.42, .28, 1);
    else view(0, info.assembly ? -.35 : 0, 1);
  }
}

async function poll() {
  try {
    const { models, state } = await api(published ? './catalog.json' : '/catalog');
    if (!models.length) throw new Error('No project 3MFs found.');
    if (published) {
      window.addEventListener('hashchange', showPanel);
      narrow.addEventListener('change', updatePanelFocus);
      $('close').onclick = () => { location.hash = ''; };
      window.addEventListener('keydown', e => {
        if (e.key === 'Escape' && !$('panel').hidden) $('close').click();
      });
    }
    const signature = JSON.stringify(models);
    if (version !== signature) {
      const slug = new URLSearchParams(location.search).get('view');
      const id = published ? models.find(m => m.slug === slug)?.id : current?.id || state.model;
      projects = Map.groupBy(models, item => item.project);
      delete $('views').dataset.project;
      model.replaceChildren(...Array.from(projects.values(), ([m]) => new Option(m.displayName, m.project)));
      const info = models.find(m => m.id === id) ?? models[0];
      model.onchange = () => selectView(projects.get(model.value)[0]).catch(error);
      await selectView(info, !current && state?.model === info.id ? state : null);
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
  renderer.setAnimationLoop(() => controls.update());
  new ResizeObserver(resize).observe(canvas.parentElement);
  $('front').onclick = () => view(0, 0, 1);
  $('angle').onclick = () => view(.45, -.8, 1);
  $('back').onclick = () => view(0, 0, -1);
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
  let down;
  canvas.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
  canvas.addEventListener('click', e => {
    if (!current || !down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) return;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(2 * e.offsetX / canvas.clientWidth - 1, 1 - 2 * e.offsetY / canvas.clientHeight), camera);
    part.value = ray.intersectObjects(pieces.children.filter(m => m.visible))[0]?.object.name ?? '';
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
