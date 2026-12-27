# 3D Print Workbench

[Open the interactive workbench](https://anthony-c-martin.github.io/3d-printing/#projects) to explore the models, inspect individual parts, follow assembly guides and download print-ready 3MF projects. No local setup is needed to browse.

## Projects

| Model and assembly guide | What you'll print | Source |
| --- | --- | --- |
| [Casper](https://anthony-c-martin.github.io/3d-printing/?view=casper-assembly#guide) | A 200 mm framed dog portrait with recessed seats for the colored pieces and a hidden wall mount. | [casper](projects/casper/source/) |
| [SeaBeastie](https://anthony-c-martin.github.io/3d-printing/?view=sea-beastie-set-sails#guide) | A scale sailboat with a display stand, dinghy and a choice of [set or furled sails](https://anthony-c-martin.github.io/3d-printing/?view=sea-beastie-furled). | [sea-beastie](projects/sea-beastie/source/) |
| [Snowflakes](https://anthony-c-martin.github.io/3d-printing/?view=snowflakes-assembly#guide) | Three 60 mm ornaments. Each prints flat in two pieces that slot together at right angles. | [snowflakes](projects/snowflakes/source/) |

Select **Plates** to see the print layout, or use **Explode** in an assembly view to see how the parts fit together.

## Printing

Open the downloaded 3MF as a **project** in Bambu Studio to preserve plate layouts and filament assignments. The included profile targets a Bambu Lab P2S with a 0.4 mm nozzle. Check your printer, spools and sliced layers before printing. Guide times and filament quantities are estimates based on geometry, not sliced toolpaths.

## Build from source

The designs use TypeScript and Replicad/OpenCascade WebAssembly. With **Node.js 24 or newer**, run these commands from the repository root:

```sh
npm ci
npm run build
npm run rebuild -- snowflakes
```

Replace `snowflakes` with `casper` or `sea-beastie` to build another project. The rebuild generates the CAD, packages the plates and checks the meshes. Look in `output/<project>/` for the combined 3MF and STEP files.

To build the full viewer and run the tests:

```sh
npm run pages
npm test
```

Serve `dist/pages/` with a local HTTP server to preview the site. The build generates the models, plate images, estimates and downloads without a slicer. Generated files stay out of Git; [GitHub Actions](.github/workflows/pages.yml) rebuilds and publishes the site on pushes to `main`.
