---
name: print-3mf
description: Author parametric printable parts, export STEP and 3MF, and inspect exported meshes in this workspace.
---

Use `.venv/bin/python` from the workspace root. Use `projects/Casper/source/casper.py` as a working
build123d example. Create a separate descriptive script per design, with
dimensions in millimeters at the top. Ask for missing fit-critical dimensions
and distinguish nominal measurements from clearance.

Place the intended bed face at Z=0. Keep separate printable parts distinct.
Export STEP and geometry-only 3MF to `output/` with matching names. Never
overwrite a slicer project with a geometry export.

Run the script, then `.venv/bin/python check_3mf.py output/<name>.3mf`.
Compare extents and volume to the design, allowing for tessellation. Verify
critical features such as bores separately. Report dimensions, assumptions,
and any remaining slicer checks. Do not send jobs to a printer.
