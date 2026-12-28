import { once } from 'node:events';
import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { projects, type ProjectConfig } from '../../../src/projects.ts';
import { viewerModel } from '../../../src/viewer.ts';

const here = import.meta.dirname;
const root = resolve(here, '../../../..');
const three = join(root, 'node_modules/three');
export const scripts = new Map([
  ['/viewer.js', join(here, 'viewer.js')],
  ['/edges.js', join(here, 'edges.js')],
  ['/motion.js', join(here, 'motion.js')],
  ['/three.module.js', join(three, 'build/three.module.js')],
  ['/three.core.js', join(three, 'build/three.core.js')],
  ['/controls.js', join(three, 'examples/jsm/controls/TrackballControls.js')],
  ['/physics.js', join(root, 'dist/src/physics.js')],
  ['/rapier.mjs', join(root, 'node_modules/@dimforge/rapier3d-compat/dist/rapier.mjs')],
]);

export type Model = {
  id: string; project: string; displayName: string; view: string; assembly: boolean; motion: boolean;
  cameras?: ProjectConfig['cameras']; slug?: string; source?: string; guide?: boolean;
};
export type ViewerState = { model: string | null; selected: string | null; hidden: string[]; explode: number };

export async function catalog(discover: typeof projects) {
  const models = new Map<string, Model & { path: string; version: string }>();
  for (const { name, archivePath: path, config } of discover(root)) {
    const info = await stat(path, { throwIfNoEntry: false });
    if (!info?.isFile()) continue;
    const version = `${info.mtimeMs}-${info.size}`;
    const displayName = name.split('-').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
    const views = config.assemble ? ['Assembly', 'Plates', ...config.motion?.joints.length ? ['Motion'] : []] : ['Plates'];
    for (const view of views) {
      const id = `${displayName} · ${view}`;
      const assembly = view !== 'Plates';
      const cameras = assembly ? config.cameras : undefined;
      const motion = view === 'Motion';
      models.set(id, { id, project: name, displayName, view, path, assembly, motion, version, cameras });
    }
  }
  return models;
}

export async function startViewer() {
  const html = await readFile(join(root, '.github/extensions/print-workbench/viewer.html'));
  const cache = new Map<string, { version: string; data: string }>();
  let state: ViewerState = { model: null, selected: null, hidden: [], explode: 0 };
  let origin: string;
  const server = createServer(async (req, res) => {
    const send = (code: number, body: string | Buffer, type = 'text/plain') => {
      res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin' });
      res.end(body);
    };
    const json = (value: unknown) => send(200, JSON.stringify(value), 'application/json');
    try {
      if (`http://${req.headers.host}` !== origin) return send(403, 'Invalid host');
      const url = new URL(req.url!, origin);
      if (req.method === 'POST' && url.pathname === '/state') {
        if (req.headers.origin !== origin || req.headers['content-type'] !== 'application/json')
          return send(403, 'Invalid origin or content type');
        let body = '';
        req.setEncoding('utf8');
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 65536) return send(413, 'State too large');
        }
        const { model, selected, hidden, explode } = JSON.parse(body) ?? {};
        const label = (s: unknown) => typeof s === 'string' && s.length <= 256;
        if (!(await catalog(projects)).has(model) || !(selected === null || label(selected)) ||
            !Array.isArray(hidden) || !hidden.every(label) ||
            !Number.isInteger(explode) || explode < 0 || explode > 100)
          return send(400, 'Invalid viewer state');
        state = { model, selected, hidden, explode };
        return json(state);
      }
      if (req.method !== 'GET') return send(405, 'Unsupported method');
      if (url.pathname === '/') return send(200, html, 'text/html; charset=utf-8');
      if (url.pathname === '/viewer.css') return send(200, await readFile(join(root, 'dist/viewer.css')), 'text/css');
      const script = scripts.get(url.pathname);
      if (script) return send(200, await readFile(script), 'text/javascript');
      if (url.pathname === '/catalog') {
        const models = [...(await catalog(projects)).values()].map(({ path, ...model }) => model);
        return json({ models, state });
      }
      if (url.pathname !== '/model') return send(404, 'Not found');
      const model = (await catalog(projects)).get(url.searchParams.get('id') ?? '');
      if (!model) return send(404, 'Unknown model');
      if (cache.get(model.id)?.version !== model.version) {
        const data = JSON.stringify(viewerModel(model.path, model.assembly));
        cache.set(model.id, { version: model.version, data });
      }
      return send(200, cache.get(model.id)!.data, 'application/json');
    } catch (error) {
      send(error instanceof SyntaxError ? 400 : 500, error instanceof Error ? error.message : String(error));
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Expected a TCP listener');
  origin = `http://127.0.0.1:${address.port}`;
  return { url: origin, get state() { return state; }, close() { server.close(); server.closeAllConnections(); } };
}
