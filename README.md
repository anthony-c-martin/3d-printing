# 3MF workbench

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
