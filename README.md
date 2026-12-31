# 3D Print Workbench

[Open the interactive workbench](https://anthony-c-martin.github.io/3d-printing/#projects) to explore the models, inspect individual parts, follow assembly guides and download print-ready 3MF projects. No local setup is needed to browse.

## Projects

Browse the [project folders](projects/) for design sources, original archives, assembly guides and tests.

Select **Plates** to see the print layout, or use **Explode** in an assembly view to see how the parts fit together.

Share the project URL (`/<name>/`) for a preview rendered from the model. Append `#plates`, `#motion` or `#guide` to open a specific view. Older `?view=` links still open in the viewer.

## Printing

For Bambu Studio projects, open the downloaded 3MF as a **project** to preserve plate layouts and filament assignments. The included profile targets a Bambu Lab P2S with a 0.4 mm nozzle. If the guide identifies a geometry-only 3MF, import it as geometry and select your own printer and filament. Check your printer, spools and sliced layers before printing. Guides use saved slice results when available and otherwise estimate time and material from geometry.

## Build from source

The designs use TypeScript and Replicad/OpenCascade WebAssembly. With **Node.js 24 or newer**, run these commands from the repository root:

```sh
npm ci
npm run build
npm run rebuild -- <name>
```

Replace `<name>` with a project folder name. Rebuild runs the available CAD and packaging steps, then checks the generated archive under `output/<name>/` or the imported original.

### Adding a project

Create a kebab-case folder under `projects/`. No central registration is needed.

- Provide `source/generate.ts` and/or `source/package.ts` to build `output/<name>/<name>.3mf`, or include an imported `<name>.3mf` in the project folder.
- Add `guide.html` for instructions and `*.test.ts` for project-specific checks.
- Optionally default-export a `ProjectConfig` from `project.ts` (see [the contract](src/projects.ts)). Supply `assemble` to enable Assembly, `explode` for part offsets, `cameras` for view and preview directions, and `plateLabel` or `partLabel` for guide labels. Set `groupByName` for multi-material meshes that form a single selectable part. Set `motion: { joints }` (with `JointSpec`s from [the physics engine](src/physics.ts)) to add a Motion view for posing hinges with Rapier. Project tests can use the same `Simulation` class. Without a configuration the viewer shows Plates.
- Keep reusable design families in `projects/_shared/`, which is excluded from project discovery.

To build the full viewer and run the tests:

```sh
npm run pages
npm test
```

Serve `dist/pages/` with a local HTTP server to preview the site. The build generates the models, plate images, estimates and downloads without a slicer. Generated files stay out of Git.

The local workbench and Pages share [one viewer](.github/extensions/print-workbench/). `npm run build` compiles the TypeScript viewer, motion controls, server and Tailwind CSS. The extension host requires a JavaScript entry point, so [extension.mjs](.github/extensions/print-workbench/extension.mjs) registers the canvas and loads the compiled server. After edits, rebuild and reload extensions for the local canvas, or run `npm run build` and `node src/pages.mjs` to refresh the site without rebuilding the CAD.

[GitHub Actions](.github/workflows/pages.yml) compiles TypeScript, builds the full site and runs the tests on pull requests without deploying. Pushes to `main` also publish the site after those checks pass.
CI reuses generated CAD and print archives per project when its inputs, shared sources, dependency lockfile, and Node version match. Previews and the site are regenerated, and tests still run on every build.
