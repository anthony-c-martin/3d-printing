# 3MF workbench

Open the **3MF as a project** in Bambu Studio, not as geometry. Each project
has a plate list, saved previews and illustrated assembly instructions.

| Project and assembly guide | Bambu Studio project | Plates |
| --- | --- | --- |
| [Casper wall portrait](projects/Casper/) | [Casper.3mf](projects/Casper/Casper.3mf) | 6 single-color plates |
| [SeaBeastie sailboat](projects/SeaBeastie/) | [SeaBeastie.3mf](projects/SeaBeastie/SeaBeastie.3mf) | 4 plates, two sail options |

Both use a Bambu Lab P2S with a 0.4 mm nozzle. Confirm the printer, spool
and sliced layers before printing. Save your edits under a new name.
The macOS Bambu Studio 02.09.02.65 CLI reports `Invalid T command (T65535)`
for the P2S end code in both projects, even when slicing returns success.
Review the end code against your installed printer preset before printing.

## Rebuild

Restore the environment with `.bootstrap/bin/uv sync --locked`. If needed,
run `python3 -m venv .bootstrap` and `.bootstrap/bin/python -m pip install uv`
first. The lock uses the configured Microsoft package feed.

On macOS with Bambu Studio installed, press **Cmd+Shift+B** in VS Code
to build and check Casper, or run:

```sh
.venv/bin/python projects/Casper/source/casper.py
.venv/bin/python projects/Casper/source/package_project.py
.venv/bin/python check_3mf.py output/casper/Casper.3mf
```

The [design](projects/Casper/source/casper.py) uses the traced outlines
in [casper.json](projects/Casper/source/casper.json). It refreshes the
front view, placement guide and assembly STEP. The angled preview is a
separate render. Intermediate STEP and geometry-only 3MF pairs stay in
`output/casper/`. The packager reuses the saved Casper project's printer
and filament presets and writes a **new** combined project there. Inspect
it before replacing the published project. SeaBeastie is an imported
project; its original file is the source.

Run `.venv/bin/python generate_readmes.py` after updating a published 3MF.
It refreshes the guides and previews and runs Bambu Studio locally on macOS
to estimate print time and filament per plate. It does not send print jobs.
Edit assembly instructions in [the generator](generate_readmes.py).

[check_3mf.py](check_3mf.py) checks units, watertightness, winding and
positive volume, not printability. Overall extents span all virtual beds.
See the [print-3mf skill](.github/skills/print-3mf/SKILL.md) for the CAD workflow.
