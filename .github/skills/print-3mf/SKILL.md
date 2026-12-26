---
name: print-3mf
description: Design printable parts, verify fit, package Bambu Studio multi-plate projects, and generate assembly guides with slicer estimates.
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

## Learnings

### Project layout and publication

- Follow `projects/<Name>/<Name>.3mf`, `README.md` and `previews/`. Keep editable CAD scripts and traced outlines in `source/`, temporary plate exports in `output/<name>/`, and a separate assembled STEP for inspection. Preserve imported originals.
- For Casper, run these commands from the workspace root, in order:

  ```sh
  .venv/bin/python projects/Casper/source/casper.py
  .venv/bin/python projects/Casper/source/package_project.py
  .venv/bin/python check_3mf.py output/casper/Casper.3mf
  ```

- The packager reads the published 3MF as a preset template. Keep that input until the new project passes validation; only then replace the published copy. Refresh any separate CAD renders too: the build does not regenerate them.
- Add project-specific part labels and assembly steps to `generate_readmes.py`, not the generated guides. After publishing locally, run `.venv/bin/python generate_readmes.py` and verify linked images, plate counts, estimates and totals. The generator slices the **published** archives, not `output/`.

### Fit and print time

- For layered glue-ups, recess each receiving surface and extend the insert down by the same depth to preserve visible relief. Casper uses 0.4 mm seats at 0.2 mm layers, 0.22 mm clearance **per side** and a target 0.55 mm divider. These are starting values, not guaranteed printer tolerances.
- Check mesh sections just above and below each seat floor, in common assembly coordinates. Verify through-holes, screw entry and travel, retaining lips, roof thickness and bridges separately. Check the sliced preview for missing thin details and recommend a dry fit.
- Compare slicer results before and after changes, not CAD volume alone. Broad solid skins and bridging can dominate time. Prefer local reinforcement over thickening an entire panel, and scope shell overrides to the affected object.

### Bambu Studio

- A geometry 3MF is not a multi-plate slicer project. Preserve a complete compatible printer/process/filament profile, map actual build items to plate instances and filament slots, and open as a **project**. Part names and thumbnail colors alone do not establish spool assignments.
- Use absolute paths, a temporary working directory, and `--arrange 0 --orient 0` for native CLI export and slicing. Verify the round trip preserves plate membership, bed contact, colors and geometry. Multi-plate extents span virtual beds; check each bed separately.
- Run `--slice 0` for all plates or `--slice 1` for the first. Check the exit status and `result.json` return code, plate IDs, object counts and warnings. Use `total_predication` (seconds) and sum `filaments[].total_used_g` per plate; round only for display.
- The P2S profile here can log `Invalid T command (T65535)` during end-code processing even when slicing succeeds. Report it and compare with the installed preset rather than silently changing machine code. Slicing is not a physical print test.
