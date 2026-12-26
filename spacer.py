from pathlib import Path

from build123d import Align, Cylinder, Mesher, export_step

outer_diameter = 20
bore_diameter = 6.5
height = 5

on_bed = (Align.CENTER, Align.CENTER, Align.MIN)
blank = Cylinder(outer_diameter / 2, height, align=on_bed)
bore = Cylinder(bore_diameter / 2, height, align=on_bed)
(spacer,) = (blank - bore).solids()
spacer.label = "Spacer"

output = Path(__file__).parent / "output"
output.mkdir(exist_ok=True)
if not export_step(spacer, output / "spacer.step"):
    raise RuntimeError("STEP export failed")
mesh = Mesher()
mesh.add_shape(spacer)
mesh.write(output / "spacer.3mf")
