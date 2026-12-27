import { once } from 'node:events';
import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = resolve(here, '../../..');
const three = join(root, 'node_modules/three');
export const scripts = new Map([
  ['/viewer.js', join(here, 'viewer.js')],
  ['/three.module.js', join(three, 'build/three.module.js')],
  ['/three.core.js', join(three, 'build/three.core.js')],
  ['/controls.js', join(three, 'examples/jsm/controls/TrackballControls.js')],
]);

export async function catalog(projects) {
  const models = new Map();
  for (const { name, archivePath: path } of projects(root)) {
    const info = await stat(path, { throwIfNoEntry: false });
    if (!info?.isFile()) continue;
    const version = `${info.mtimeMs}-${info.size}`;
    const displayName = name === 'sea-beastie' ? 'SeaBeastie'
      : name.split('-').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
    const views = name === 'sea-beastie' ? ['Set sails', 'Furled']
      : ['casper', 'snowflakes'].includes(name) ? ['Assembly'] : [];
    for (const view of [...views, 'Plates']) {
      const id = `${displayName} · ${view}`;
      const assembly = view !== 'Plates';
      const sail = assembly && name === 'sea-beastie' ? view : undefined;
      models.set(id, { id, project: name, displayName, view, path, assembly, version, sail });
    }
  }
  return models;
}

export async function startViewer() {
  const { viewerParts } = await import('../../../dist/src/viewer.js');
  const { projects } = await import('../../../dist/src/projects.js');
  const html = await readFile(join(here, 'viewer.html'));
  const cache = new Map();
  const panel = { state: { model: null, selected: null, hidden: [], explode: 0 } };
  const server = createServer(async (req, res) => {
    const send = (code, body, type = 'text/plain') => {
      res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin' });
      res.end(body);
    };
    const json = value => send(200, JSON.stringify(value), 'application/json');
    try {
      if (`http://${req.headers.host}` !== panel.url) return send(403, 'Invalid host');
      const url = new URL(req.url, panel.url);
      if (req.method === 'POST' && url.pathname === '/state') {
        if (req.headers.origin !== panel.url || req.headers['content-type'] !== 'application/json')
          return send(403, 'Invalid origin or content type');
        let body = '';
        req.setEncoding('utf8');
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 65536) return send(413, 'State too large');
        }
        const { model, selected, hidden, explode } = JSON.parse(body) ?? {};
        const label = s => typeof s === 'string' && s.length <= 256;
        if (!(await catalog(projects)).has(model) || !(selected === null || label(selected)) ||
            !Array.isArray(hidden) || !hidden.every(label) ||
            !Number.isInteger(explode) || explode < 0 || explode > 100)
          return send(400, 'Invalid viewer state');
        panel.state = { model, selected, hidden, explode };
        return json(panel.state);
      }
      if (req.method !== 'GET') return send(405, 'Unsupported method');
      if (url.pathname === '/') return send(200, html, 'text/html; charset=utf-8');
      if (scripts.has(url.pathname)) return send(200, await readFile(scripts.get(url.pathname)), 'text/javascript');
      if (url.pathname === '/catalog') {
        const models = [...(await catalog(projects)).values()].map(({ path, ...model }) => model);
        return json({ models, state: panel.state });
      }
      if (url.pathname !== '/model') return send(404, 'Not found');
      const model = (await catalog(projects)).get(url.searchParams.get('id'));
      if (!model) return send(404, 'Unknown model');
      if (cache.get(model.id)?.version !== model.version) {
        const parts = viewerParts(model.path, model.assembly, model.sail === 'Furled');
        cache.set(model.id, { version: model.version, data: JSON.stringify(parts) });
      }
      return send(200, cache.get(model.id).data, 'application/json');
    } catch (error) {
      send(error instanceof SyntaxError ? 400 : 500, error.message);
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  panel.url = `http://127.0.0.1:${server.address().port}`;
  panel.close = () => { server.close(); server.closeAllConnections(); };
  return panel;
}
