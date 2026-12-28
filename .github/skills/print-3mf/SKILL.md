---
name: print-3mf
description: Design printable parts, verify fit, package Bambu Studio multi-plate projects, and generate assembly guides with approximate print estimates.
---

Use Node.js 24+, `npm ci` and `npm run build` from the workspace root.
Use Replicad/OpenCascade and GEOS WebAssembly. Create a separate script per design, with
dimensions in millimeters at the top. Ask for missing fit-critical dimensions
and distinguish nominal measurements from clearance.

Place the intended bed face at Z=0. Keep separate printable parts distinct.
Export STEP and geometry-only 3MF to `output/<name>/` with matching names. Never
overwrite a slicer project with a geometry export.

Run the script, then `npm run check -- output/<name>/<plate>.3mf`.
Compare extents and volume to the design, allowing for tessellation. Verify
critical features such as bores separately. Report dimensions, assumptions,
and any remaining slicer checks. Do not send jobs to a printer.

## Learnings

### Project layout and publication

- Use matching kebab-case names for `projects/<name>/` and `output/<name>/<name>.3mf`. Keep display names in the guides and viewer. Keep editable CAD scripts, mesh inputs and traced outlines in `source/`.
- Use optional `source/generate.ts` and `source/package.ts` entry points, not project-specific npm scripts or VS Code tasks. `npm run rebuild -- <name>` runs available steps and checks the resulting `output/<name>/<name>.3mf`, or checks the published archive for imported projects without either step.
- Commit source inputs only. Use `src/p2s-profile.json` for the shared Bambu preset. Keep generated archives, STEP, PDF, images and estimates under ignored `output/<name>/`. Keep a 3MF in a project only if it is the sole source.
- Keep assembly transforms, camera directions, explode offsets and guide labels in the project's `project.ts` default export using `ProjectConfig` from `src/projects.ts`. Keep project tests beside it in `*.test.ts`. Share design-family code under `projects/_shared/`. Rebuild the model and viewer together after scale changes, and check the scaled joint clearances.
- Put assembly instructions in each project's `guide.html` fragment. Link assets relative to `output/<name>/`. `npm run guides` rebuilds editable projects and generates `print.json` and top-down mesh previews. `npm run pages` includes this step without a slicer. Check the in-app guides, images, counts, estimates and totals. Keep general instructions in `src/workbench.html`, not READMEs.
- For interactive inspection, open the `print-workbench-3d` workspace canvas and call `inspect_selection` to identify the user's selected part. Rebuild editable projects first; both assembly and plate views use generated packages or imported originals. Do not infer assembled positions from print-bed coordinates alone.

### Photo portraits

- When the user requests an image-model concept, give the model the original photo for likeness and a separate frame preview for style. Ask it to replace only the portrait, keeping the frame, lettering and filament palette. Preserve distinctive asymmetries, eye position and facial proportions rather than generic cartoon features.
- Request a straight-on, flat-color print with broad, connected fur shapes instead of gradients or hairlines. Compare the concept with the photo and get approval before tracing. Treat the image as an art reference, not dimensionally accurate CAD.
- Separate the approved image into color regions, merge or remove tiny islands and smooth fragile tips. Preserve defining negative spaces such as the eye openings, nostrils and tongue groove. Save editable outlines in `projects/<name>/source/<name>.json`, reuse `projects/_shared/portrait/` for fitting and extrusion, and compare the rebuilt front view with both references.
- Keep precise frame geometry separate from generated artwork. For interchangeable decorations, repeat one master outline per shape and check every copy against every matching pocket after fitting: clipping can break symmetry. Mirrored flat pieces can be turned over; note this in the guide.

### Fit and print time

- For layered glue-ups, recess each receiving surface and extend the insert down by the same depth to preserve visible relief. Try 0.4 mm seats at 0.2 mm layers, 0.22 mm clearance **per side** and a target 0.55 mm divider. These are starting values, not guaranteed printer tolerances.
- Check mesh sections just above and below each seat floor, in common assembly coordinates. Verify through-holes, screw entry and travel, retaining lips, roof thickness and bridges separately. Check the sliced preview for missing thin details and recommend a dry fit.
- Compare slicer results before and after changes, not CAD volume alone. Broad solid skins and bridging can dominate time. Prefer local reinforcement over thickening an entire panel, and scope shell overrides to the affected object.

### Bambu Studio

- A geometry 3MF is not a multi-plate slicer project. Preserve a complete compatible printer/process/filament profile, map actual build items to plate instances and filament slots, and open as a **project**. Part names and thumbnail colors alone do not establish spool assignments.
- `src/package.ts` writes 3MF directly and verifies plate membership, per-bed bounds, bed contact, colors and volume. Multi-plate extents span virtual beds; check each bed separately.
- `src/plate.ts` approximates material and time from geometry and profile settings, not toolpaths. Label estimates as approximate and round only for display. Check supports, collisions and thin details in a slicer before printing.
- The P2S profile here can log `Invalid T command (T65535)` during end-code processing even when slicing succeeds. Report it and compare with the installed preset rather than silently changing machine code. Slicing is not a physical print test.
