"""Package the six geometry exports as one Bambu Studio project."""

import json
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile

from lxml import etree as xml

from casper import colors, output, plates, project

model_path = "3D/3dmodel.model"
core = "{http://schemas.microsoft.com/3dmanufacturing/core/2015/02}"
identity = "1 0 0 0 1 0 0 0 1"


def metadata(node, **values):
    for key, value in values.items():
        xml.SubElement(node, "metadata", key=key, value=str(value))


def package(destination):
    # Keep the full printer and filament presets from the saved project.
    with ZipFile(project / "Casper.3mf") as template:
        settings = json.loads(template.read("Metadata/project_settings.config"))
    if settings["filament_colour"] != list(colors.values()) or settings["printer_model"] != "Bambu Lab P2S":
        raise ValueError("Expected the four Casper filament slots and a P2S bed")
    model = xml.Element(core + "model", unit="millimeter", nsmap={
        None: core[1:-1], "BambuStudio": "http://schemas.bambulab.com/package/2021",
    })
    xml.SubElement(model, core + "metadata", name="Application").text = "BambuStudio-" + settings["version"]
    xml.SubElement(model, core + "metadata", name="BambuStudio:3mfVersion").text = "1"
    resources = xml.SubElement(model, core + "resources")
    build = xml.SubElement(model, core + "build")
    config = xml.Element("config")
    plate_nodes = []
    for index, label in enumerate(plates):
        color = label.split("_")[1]
        slot = list(colors).index(color) + 1
        plate = xml.Element("plate")
        plate_nodes.append(plate)
        metadata(plate, plater_id=index + 1, plater_name=label.replace("_", " "), locked="false")
        # Bambu Studio uses a three-column grid with 20% spacing for six 256 mm beds.
        x = 128 + (index % 3) * 307.2
        y = 128 - (index // 3) * 307.2
        with ZipFile(output / f"{label}.3mf") as source:
            mesh_model = xml.fromstring(source.read(model_path))
        objects = {obj.get("id"): obj for obj in mesh_model.find(core + "resources")}
        for item in mesh_model.find(core + "build"):
            mesh = objects[item.get("objectid")]
            name = mesh.get("name")
            part_id = str(len(resources) + 1)
            object_id = str(len(resources) + 2)
            part = xml.SubElement(resources, core + "object", id=part_id, type="model")
            part.append(mesh.find(core + "mesh"))
            obj = xml.SubElement(resources, core + "object", id=object_id, type="model", name=name)
            components = xml.SubElement(obj, core + "components")
            xml.SubElement(components, core + "component", objectid=part_id)
            xml.SubElement(build, core + "item", objectid=object_id, printable="1",
                           transform=f"{identity} {x} {y} 0")
            obj_config = xml.SubElement(config, "object", id=object_id)
            metadata(obj_config, name=name, extruder=slot)
            if name == "back_1":
                metadata(obj_config, top_shell_layers=3, top_shell_thickness=0.6)
            part_config = xml.SubElement(obj_config, "part", id=part_id, subtype="normal_part")
            metadata(part_config, name=name, extruder=slot)
            metadata(xml.SubElement(plate, "model_instance"), object_id=object_id,
                     instance_id=0, identify_id=object_id)
    config.extend(plate_nodes)
    with ZipFile(destination, "w", compression=ZIP_DEFLATED) as archive:
        with ZipFile(output / "01_gray_back.3mf") as source:
            for path in ("[Content_Types].xml", "_rels/.rels"):
                archive.writestr(path, source.read(path))
        archive.writestr(model_path, xml.tostring(model, encoding="UTF-8", xml_declaration=True))
        archive.writestr("Metadata/model_settings.config", xml.tostring(config, pretty_print=True))
        archive.writestr("Metadata/project_settings.config", json.dumps(settings, indent=4))


if __name__ == "__main__":
    with TemporaryDirectory() as directory:
        source = Path(directory) / "Casper.3mf"
        package(source)
        subprocess.run([
            "/Applications/BambuStudio.app/Contents/MacOS/BambuStudio",
            "--arrange", "0", "--orient", "0", "--export-3mf", output / "Casper.3mf", source,
        ], cwd=directory, check=True)
