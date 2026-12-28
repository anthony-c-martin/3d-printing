# 3D Print Workbench

[Open the interactive workbench](https://anthony-c-martin.github.io/3d-printing/#projects) to explore the models, inspect individual parts, follow assembly guides and download print-ready 3MF projects. No local setup is needed to browse.

## Projects

| Model and assembly guide | What you'll print | Source |
| --- | --- | --- |
| [Blissful](https://anthony-c-martin.github.io/3d-printing/blissful/#guide) | A 1:64 Gibson 42 houseboat with two lift-off roofs, a furnished cabin, a tender and a kayak. | [Four colors](projects/blissful/blissful.3mf) · [Single color](projects/blissful/blissful-single.3mf) |
| [Casper](https://anthony-c-martin.github.io/3d-printing/casper/#guide) | A 200 mm framed dog portrait with recessed seats for the colored pieces and a hidden wall mount. | [casper](projects/casper/source/) |
| [Indy](https://anthony-c-martin.github.io/3d-printing/indy/#guide) | A matching four-color portrait with floppy ears, a pink tongue and a hand-lettered name plaque. | [indy](projects/indy/source/) |
| [Sea Beastie](https://anthony-c-martin.github.io/3d-printing/sea-beastie/#guide) | A scale sailboat with raised sails, a display stand and a dinghy. | [sea-beastie](projects/sea-beastie/source/) |
| [Snowflakes](https://anthony-c-martin.github.io/3d-printing/snowflakes/#guide) | Three 60 mm ornaments. Each prints flat in two pieces that slot together at right angles. | [snowflakes](projects/snowflakes/source/) |

Select **Plates** to see the print layout, or use **Explode** in an assembly view to see how the parts fit together.

Share the project URL (e.g. `/indy/`) for a preview rendered from the assembled model. Append `#plates` or `#guide` to open a specific view. Older `?view=` links still open in the viewer.

## Printing

Open the downloaded 3MF as a **project** in Bambu Studio to preserve plate layouts and filament assignments. The included profile targets a Bambu Lab P2S with a 0.4 mm nozzle. Check your printer, spools and sliced layers before printing. Blissful uses Bambu Studio estimates including AMS flushing. Other guides estimate time and material from geometry.

## Build from source

The designs use TypeScript and Replicad/OpenCascade WebAssembly. With **Node.js 24 or newer**, run these commands from the repository root:

```sh
npm ci
npm run build
npm run rebuild -- snowflakes
```

Replace `snowflakes` with `casper`, `indy` or `sea-beastie` to build another project. The rebuild generates the CAD, packages the plates and checks the meshes. Look in `output/<project>/` for the combined 3MF and STEP files.

Blissful uses two imported Bambu Studio projects. Run `npm run check -- blissful projects/blissful/blissful-single.3mf` to check both archives.

To build the full viewer and run the tests:

```sh
npm run pages
npm test
```

Serve `dist/pages/` with a local HTTP server to preview the site. The build generates the models, plate images, estimates and downloads without a slicer. Generated files stay out of Git.

The local workbench and Pages share [one viewer](.github/extensions/print-workbench/). Both builds compile Tailwind CSS locally. For UI-only edits after the initial build, run `npm run styles` and `node src/pages.mjs` to refresh the site without rebuilding the CAD.

[GitHub Actions](.github/workflows/pages.yml) compiles TypeScript, builds the full site and runs the tests on pull requests without deploying. Pushes to `main` also publish the site after those checks pass.
