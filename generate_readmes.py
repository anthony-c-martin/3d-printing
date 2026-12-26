"""Refresh project guides and thumbnails from the published Bambu Studio files."""

import json
from collections import Counter
from pathlib import Path
from xml.etree import ElementTree
from zipfile import ZipFile

projects = Path(__file__).parent / "projects"

casper_names = {
    "back": "Backing", "rim": "Frame", "pink": "Pink accents (including nose)",
    "panel": "Background", "corner_o": "Orange flourishes", "corner_b": "Blue flourishes",
    "dog": "Portrait", "badge": "Name plaque", "patches": "Face markings",
    "fur": "Fur", "script": "Lettering", "eyes": "Eye rings", "nose": "Nostrils",
}

casper_intro = """![Assembled relief](previews/assembly.png)

**200 x 197.3 x 14.2 mm before glue.** [Front view](previews/casper.png) ·
[Full-size placement guide](placement.pdf) · [Color assembly STEP](assembly.step)

Print each plate separately at 100%. No mid-print filament changes are
needed. Keep the parts in their saved positions to help identify them.
Check the fur tips, lettering and tiny nostrils in the slicer. Avoid
overlapping brims. The backing prints keyhole-down: inspect the 10 mm
bridge at Z = 6.4 mm and avoid trapping support inside the pocket."""

casper_steps = [
    "Print the [A4 placement guide](placement.pdf) at actual size. Check that the outer outline is 200 mm wide. Dry-fit everything before applying small dots of filament-compatible adhesive.",
    "Test the hanger first. The 10 mm entry, 5 mm slot and 4 mm pocket suit a 9 mm head up to 3.5 mm thick on a 4 mm shank. Leave about 2.6 mm under the head for the 2.4 mm lip. Use a fastener suited to the wall.",
    "Lay the gray backing face up, with the keyhole on the underside toward the top. Center the pink frame and fit the orange panel inside it. Check the border all around before gluing.",
    "Match the four blue flourishes and eight orange curls to the corners. The two smallest orange curls go beside the name plaque.",
    "Glue the gray portrait to the orange panel. Center the gray plaque on the lower pink border and add the blue Casper lettering.",
    "Position the orange markings, pink accents and blue fur side by side on the portrait. Use the [front view](previews/casper.png) to match the head tilt and preserve the gray stripe.",
    "Align the blue eye rings with the holes in the orange markings so gray shows through. Use tweezers for the two blue nostrils on the pink nose.",
    "Let the adhesive cure fully. Slip the large opening over the screw head and slide the frame down to seat the shank in the narrow slot.",
]

boat_intro = """**Check the spool before each plate.** The part names specify four colors,
but the original project assigns every part to one green slot. The table
shows the intended colors, not the saved preview color. Plate 4 contains
two alternatives: print only the sail you want or keep the other as a spare."""

boat_steps = [
    "Choose 07A for raised sails or 07B for furled sails. Set the unused version aside. Keep the two small gray locators and two orange davits in pairs.",
    "Remove any brim and clean the sockets. Dry-fit the joints without forcing the thin parts. These steps are inferred from the part geometry, not a physical test build.",
    "Turn the blue keel over from its print orientation so its flat face points up. Insert the two gray locators into the round holes. Match the pointed bow of the topsides to the bow of the keel, then lower the gray topsides onto both pins.",
    "Place the blue stand lettering-side up. Test the rectangular tab under the keel in the stand's central slot. Remove the hull again if that makes the stern easier to reach.",
    "Fit the two orange davits into the paired mounts at the stern. Point the arms aft and line up their free ends with the two sockets on the orange Achilles dinghy. Check both ends engage before securing either davit.",
    "Seat the chosen mast in the deck opening. Check that it stands upright and clears the cabin. Leave it removable if you plan to swap sails.",
    "Once the hull seam and fittings align, secure any loose permanent joints with a small amount of filament-compatible adhesive. Let it cure, then seat the keel on the stand.",
]


def metadata(node, key):
    return node.find(f"metadata[@key='{key}']").attrib["value"]


def generate(name, intro, steps):
    folder = projects / name
    previews = folder / "previews"
    previews.mkdir(exist_ok=True)
    rows = []
    with ZipFile(folder / f"{name}.3mf") as archive:
        settings = json.loads(archive.read("Metadata/project_settings.config"))
        config = ElementTree.fromstring(archive.read("Metadata/model_settings.config"))
        objects = {obj.attrib["id"]: obj for obj in config.findall("object")}
        for plate in config.findall("plate"):
            number = metadata(plate, "plater_id")
            preview = f"plate_{number}.png"
            (previews / preview).write_bytes(archive.read(metadata(plate, "thumbnail_file")))
            counts = Counter()
            colors = set()
            for instance in plate.findall("model_instance"):
                obj = objects[metadata(instance, "object_id")]
                label = metadata(obj, "name")
                if name == "Casper":
                    colors.add(metadata(plate, "plater_name").split()[1].title())
                    part = casper_names[label.rsplit("_", 1)[0]]
                else:
                    code, color, part = label.replace("Neon-Pink", "Neon pink").split("-", 2)
                    colors.add(color)
                    part = f"{code} {part.replace('-', ' ')}"
                counts[part] += 1
            color, = colors
            parts = ", ".join(f"{part} ({n})" if n > 1 else part for part, n in counts.items())
            rows.append(f'| {number} | {color} | {parts} | <img src="previews/{preview}" width="160" alt="Plate {number}"> |')

    lines = [
        f"# {name}", "", f"Open [{name}.3mf]({name}.3mf) as a **project** in Bambu Studio.",
        f"Saved profile: {settings['printer_settings_id']}, {settings['print_settings_id']}, "
        f"{settings['sparse_infill_density']} sparse infill, {settings['filament_settings_id'][0]}.",
        "", intro, "", "## Print plates", "",
        "| Plate | Color | Parts | Saved preview |", "| --- | --- | --- | --- |", *rows,
        "", "## Assembly", "", *(f"{i}. {step}" for i, step in enumerate(steps, 1)),
        "", "[Back to the workbench](../../README.md)", "",
        "<!-- Generated by generate_readmes.py. Edit the generator, not this file. -->", "",
    ]
    (folder / "README.md").write_text("\n".join(lines), encoding="utf-8")


if __name__ == "__main__":
    generate("Casper", casper_intro, casper_steps)
    generate("SeaBeastie", boat_intro, boat_steps)
