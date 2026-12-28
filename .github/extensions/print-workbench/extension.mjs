import { CanvasError, createCanvas, joinSession } from '@github/copilot-sdk/extension';
import declaration from './extension.json' with { type: 'json' };

const panels = new Map();
const [canvas] = declaration.canvases;
const [inspect] = canvas.actions;

await joinSession({
  canvases: [createCanvas({
    ...canvas,
    actions: [{
      ...inspect,
      handler({ instanceId }) {
        const panel = panels.get(instanceId);
        if (!panel) throw new CanvasError('not_open', 'Open Print Workbench first.');
        return panel.state;
      },
    }],
    async open({ instanceId }) {
      if (!panels.has(instanceId)) {
        try {
          const { startViewer } = await import('../../../dist/.github/extensions/print-workbench/server.js');
          panels.set(instanceId, await startViewer());
        } catch (error) {
          throw new CanvasError('viewer_start', error.message);
        }
      }
      return { title: canvas.displayName, url: panels.get(instanceId).url };
    },
    async onClose({ instanceId }) {
      panels.get(instanceId)?.close();
      panels.delete(instanceId);
    },
  })],
});
