---
name: print-3mf
description: Design printable parts, verify fit, package Bambu Studio multi-plate projects, and generate assembly guides with approximate print estimates.
---

Use Node.js 24+, `npm ci` and `npm run build` from the workspace root.
Use `src/portrait/generate.ts` as a working Replicad/OpenCascade
and GEOS WebAssembly example. Create a separate script per design, with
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

- Use matching kebab-case names for project folders and output archives, e.g. `projects/sea-beastie/` and `output/sea-beastie/sea-beastie.3mf`. Keep display names in the guides and viewer. Keep editable CAD scripts, mesh inputs and traced outlines in `source/`.
- Use optional `source/generate.ts` and `source/package.ts` entry points, not project-specific npm scripts or VS Code tasks. `npm run rebuild -- <name>` runs available steps and checks the resulting `output/<name>/<name>.3mf`, or checks the published archive for imported projects without either step.
- For Casper, run these commands from the workspace root, in order:

  ```sh
  npm run generate -- casper
  npm run package -- casper
  npm run check -- casper
  ```

- Commit source inputs only. Both projects use `src/p2s-profile.json` for the shared Bambu preset. Keep generated archives, STEP, PDF, images and estimates under ignored `output/<name>/`. Keep a 3MF in a project only if it is the sole source.
- Sea Beastie uses Replicad solids and recovered 2D outlines in `sketches.json`. Change `modelScale` in `projects/sea-beastie/source/design.ts` and rebuild the model and viewer. This scales joint clearances too. Keep the CAD and viewer on the same assembly poses.
- Put part labels in `src/guides.ts` and assembly instructions in each project's `guide.html` fragment. Link assets relative to `output/<name>/`. `npm run guides` rebuilds editable projects and generates `print.json` and top-down mesh previews. `npm run pages` includes this step without a slicer. Check the in-app guides, images, counts, estimates and totals. Keep general instructions in `src/workbench.html`, not READMEs.
- For interactive inspection, open the `print-workbench-3d` workspace canvas and call `inspect_selection` to identify the user's selected part. Rebuild editable projects first; both assembly and plate views use generated packages or imported originals. Do not infer assembled positions from print-bed coordinates alone.

### Photo portraits

- When the user requests an image-model concept, give the model the original photo for likeness and a separate frame preview for style. Ask it to replace only the portrait, keeping the frame, lettering and filament palette. For Indy, preserving the uneven ears, sloping eye line, off-center blaze and long muzzle worked better than drawing a generic smiling dog with round eyes.
- Request a straight-on, flat-color print with broad, connected fur shapes instead of gradients or hairlines. Compare the concept with the photo and get approval before tracing. Treat the image as an art reference, not dimensionally accurate CAD.
- Separate the approved image into color regions, merge or remove tiny islands and smooth fragile tips. Preserve defining negative spaces such as the eye openings, nostrils and tongue groove. Save editable outlines like `projects/indy/source/indy.json`, reuse `src/portrait/` for fitting and extrusion, and compare the rebuilt front view with both references.
- Keep precise frame geometry separate from generated artwork. For interchangeable decorations, repeat one master outline per shape and check every copy against every matching pocket after fitting: clipping can break symmetry. Mirrored flat pieces can be turned over; note this in the guide.

### Fit and print time

- For layered glue-ups, recess each receiving surface and extend the insert down by the same depth to preserve visible relief. Casper uses 0.4 mm seats at 0.2 mm layers, 0.22 mm clearance **per side** and a target 0.55 mm divider. These are starting values, not guaranteed printer tolerances.
- Check mesh sections just above and below each seat floor, in common assembly coordinates. Verify through-holes, screw entry and travel, retaining lips, roof thickness and bridges separately. Check the sliced preview for missing thin details and recommend a dry fit.
- Compare slicer results before and after changes, not CAD volume alone. Broad solid skins and bridging can dominate time. Prefer local reinforcement over thickening an entire panel, and scope shell overrides to the affected object.

### Bambu Studio

- A geometry 3MF is not a multi-plate slicer project. Preserve a complete compatible printer/process/filament profile, map actual build items to plate instances and filament slots, and open as a **project**. Part names and thumbnail colors alone do not establish spool assignments.
- `src/package.ts` writes 3MF directly and verifies plate membership, per-bed bounds, bed contact, colors and volume. Multi-plate extents span virtual beds; check each bed separately.
- `src/plate.ts` approximates material and time from geometry and profile settings, not toolpaths. Label estimates as approximate and round only for display. Check supports, collisions and thin details in a slicer before printing.
- The P2S profile here can log `Invalid T command (T65535)` during end-code processing even when slicing succeeds. Report it and compare with the installed preset rather than silently changing machine code. Slicing is not a physical print test.
