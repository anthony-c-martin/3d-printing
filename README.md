# 3MF workbench

## Slicer projects

### [SeaBeastie](projects/SeaBeastie/SeaBeastie.3mf)

Open the original 3MF as a **project** in Bambu Studio to keep all four
plates and their settings. The saved profile is Bambu Lab P2S, 0.4 mm nozzle,
0.20 mm Standard, 15% sparse infill, Bambu PLA Basic.

**Check the filament before slicing:** the part names suggest four colors,
but all ten parts use a single green filament slot (`#00AE42`). Select the
intended spool for each plate if following the named colors.

| Plate | Color in part names | Parts | Saved preview |
| --- | --- | --- | --- |
| 1 | Gray | 01 Topsides, 03 Locator (2) | ![Topsides and locators](projects/SeaBeastie/previews/plate_1.png) |
| 2 | Blue | 02 Keel, 04 Stand | ![Keel and stand](projects/SeaBeastie/previews/plate_2.png) |
| 3 | Orange | 05 Davit (2), 06 Achilles | ![Davits and Achilles](projects/SeaBeastie/previews/plate_3.png) |
| 4 | Neon pink | 07A Set sails, 07B Furled | ![Both sail configurations](projects/SeaBeastie/previews/plate_4.png) |

The mesh checker's overall size spans all four virtual plates, not the
assembled boat. Save edits under a new name to preserve the original.

## Parametric spacer example

Edit the dimensions in [spacer.py](spacer.py), then press **Cmd+Shift+B** in
VS Code to rebuild the STEP and 3MF and check the mesh. Use **Tasks: Run Task**
> **Preview spacer in Bambu Studio** to build, check and open the result.

For another design, copy the script and change both output names. Run from
this folder, substituting your new names:

```sh
.venv/bin/python spacer.py
.venv/bin/python check_3mf.py output/spacer.3mf
```

The Python script is the editable design. STEP preserves CAD geometry; the
3MF contains tessellated geometry, not printer settings. Check orientation,
clearances and sliced layers in Bambu Studio. Save slicer projects separately.
The mesh check tests units, watertightness, winding and positive volume, not
printability or every 3MF extension.

The [print-3mf skill](.github/skills/print-3mf/SKILL.md) gives compatible
agents this workflow. Example prompt: "Use print-3mf to make a 25 mm spacer
with an 8.5 mm bore and 4 mm height, and verify the exported dimensions."

To restore the environment, run `.bootstrap/bin/uv sync --locked`. If the
bootstrap environment is missing, first run `python3 -m venv .bootstrap`
and `.bootstrap/bin/python -m pip install uv`. The lock uses the configured
Microsoft package feed.
