# 3MF workbench

## Casper wall portrait

[Preview](output/casper/casper.png) | [Full-size placement guide](output/casper/placement.pdf) | [Print files](output/casper/)

The assembled relief is 200 x 197.3 x 14.2 mm before glue. The 36 pieces
are grouped into six numbered single-color 3MFs. Import each as geometry
at 100% and keep the relative positions. Choose the filament named in the
filename. Start with a 0.4 mm nozzle and 0.20 mm layers. Check the script,
fur tips and small nostrils in the sliced preview; avoid overlapping brims.

Print the gray back keyhole-down. Check the bridge across the 10 mm pocket
at Z=6.4 mm; avoid trapping support inside. Test the fit before gluing:
the 10 mm entry, 5 mm slot and 4 mm internal depth allow a 9 mm diameter,
3.5 mm thick screw head and a 4 mm shank. Leave about 2.6 mm under the
head for the 2.4 mm lip. Use a fastener appropriate for the wall.

Print the A4 guide at actual size (verify 200 mm across the outer outline).
Dry-fit first, then use small dots of adhesive compatible with your filament:

1. Center the pink rim on the gray back. Add the orange panel inside it and
   the orange and blue flourishes around the corners.
2. Glue the gray dog to the orange panel and the gray name plaque to the
   pink rim. Add the blue lettering to the plaque.
3. Arrange the orange markings, pink details and blue fur side by side on
   the dog. Align the eye holes in the blue rings with the holes in the
   orange markings so the gray shows through. Add blue nostrils to the pink nose.

Rebuild with `.venv/bin/python casper.py` using the traced outlines in
[casper.json](casper.json) and dimensions in [casper.py](casper.py).
Save slicer projects outside the generated folder.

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
