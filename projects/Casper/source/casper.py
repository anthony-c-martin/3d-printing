import json
from itertools import combinations
from math import isclose
from pathlib import Path

from build123d import (
    Circle, Color, Compound, Face, Mesher, Pos, SlotCenterToCenter, Solid, Wire,
    export_step, extrude,
)
from PIL import Image, ImageDraw
from shapely import Polygon, union_all
from shapely.affinity import affine_transform, scale as resize

width = 200  # mm
back_thickness = 4
panel_thickness = 1.6
rim_thickness = 3.2
portrait_thickness = 1.6
detail_thickness = 1.4
head_diameter = 9
head_thickness = 3.5
shank_diameter = 4
diameter_clearance = 1
depth_clearance = 0.5
lip = 2
travel = 12
hanger_from_top = 50
collar_wall = 3
pocket_depth = 0.4
side_clearance = 0.22
divider_width = 0.55

root = Path(__file__).parent
project = root.parent
output = project.parents[1] / "output" / "casper"
output.mkdir(parents=True, exist_ok=True)

# The trace uses image coordinates, with the exterior first and holes following.
trace = json.loads((root / "casper.json").read_text())
x0, y0, x1, y1 = Polygon(trace["back"][0][0]).bounds
scale = width / (x1 - x0)
height = (y1 - y0) * scale
transform = [scale, 0, 0, -scale, -(x0 + x1) / 2 * scale, (y0 + y1) / 2 * scale]
parts = {
    name: [affine_transform(Polygon(shell, holes), transform) for shell, *holes in shapes]
    for name, shapes in trace.items()
}

plates = {
    "01_gray_back": {"back": back_thickness},
    "02_pink": {"rim": rim_thickness, "pink": detail_thickness},
    "03_orange": {"panel": panel_thickness, "corner_o": rim_thickness},
    "04_gray_portrait": {"dog": portrait_thickness, "badge": portrait_thickness},
    "05_orange_markings": {"patches": detail_thickness},
    "06_blue": {
        "corner_b": rim_thickness, "fur": detail_thickness, "script": detail_thickness,
        "eyes": 1.2, "nose": 1.2,
    },
}
colors = {"gray": "#85899d", "pink": "#fc1686", "orange": "#ff7400", "blue": "#005bf1"}
layers = {
    "back": ["rim", "panel", "corner_o", "corner_b"],
    "rim": ["badge"], "panel": ["dog"], "badge": ["script"],
    "dog": ["patches", "fur", "pink"], "patches": ["eyes"], "pink": ["nose"],
}


def fit_inserts():
    # Keep a printable divider between adjacent pockets, including the pink
    # highlight nested inside the blue ear. Only trim edges that need space.
    gap = 2 * side_clearance + divider_width
    rim = parts["rim"][0]
    parts["panel"] = [Polygon(rim.interiors[0]).buffer(-gap).simplify(.02)]
    obstacles = rim.union(resize(rim, -1, 1, origin=(0, 0)))
    for name in ("corner_o", "corner_b"):
        keep_out = obstacles.buffer(gap)
        parts[name] = [p.difference(keep_out).simplify(.02) for p in parts[name]]
        obstacles = obstacles.union(union_all(parts[name]))

    available = parts["dog"][0].buffer(-side_clearance - divider_width)
    for name in ("patches", "fur", "pink"):
        parts[name] = [p.intersection(available).simplify(.02) for p in parts[name]]
        available = available.difference(union_all(parts[name]).buffer(gap))


def pockets(name, base):
    for child in layers.get(name, []):
        for insert in parts[child]:
            if not base.covers(insert):
                continue
            # The eye and cheek holes expose gray underneath, not a locating peg.
            outline = Polygon(insert.exterior) if child in ("eyes", "patches") else insert
            yield outline.buffer(side_clearance).simplify(.01)


def check_layout():
    for name, shapes in parts.items():
        for shape in shapes:
            if not isinstance(shape, Polygon) or shape.is_empty or not shape.is_valid:
                raise ValueError(f"Invalid insert: {name}")
            cuts = list(pockets(name, shape))
            for cut in cuts:
                if not Polygon(shape.exterior).covers(cut):
                    raise ValueError(f"Pocket breaks through edge of {name}")
            if any(a.distance(b) < .45 for a, b in combinations(cuts, 2)):
                raise ValueError(f"Thin pocket divider on {name}")
    for names in [
        ("rim", "panel", "corner_o", "corner_b"), ("patches", "fur", "pink"),
        ("dog", "badge"), ("eyes", "nose", "script"),
    ]:
        shapes = [p for name in names for p in parts[name]]
        if min(a.distance(b) for a, b in combinations(shapes, 2)) < 0.28:
            raise ValueError(f"Insufficient assembly gap: {names}")
    for support, names in layers.items():
        base = union_all(parts[support])
        for name in names:
            if not base.covers(union_all(parts[name])):
                raise ValueError(f"{name} overhangs {support}")


def keyhole(name, blank):
    # The backing's collar passes through the panel. Only the portrait needs
    # to bridge the screw channel, leaving the wall side completely flat.
    head = head_diameter + diameter_clearance
    slot = shank_diameter + diameter_clearance
    channel_top = lip + head_thickness + depth_clearance
    panel_bottom = back_thickness - pocket_depth
    portrait_bottom = panel_bottom + panel_thickness
    recess = channel_top - portrait_bottom
    if not 0 < recess <= portrait_thickness - .8 + 1e-6 or head_diameter <= slot:
        raise ValueError("Insufficient keyhole roof or screw head retention")
    top = height / 2 - hanger_from_top
    center = top - travel / 2
    collar = head + 2 * collar_wall

    def channel(diameter, bottom, end):
        profile = Pos(0, center, bottom) * SlotCenterToCenter(travel, diameter, rotation=90)
        return extrude(profile, amount=end - bottom)

    if name == "panel":
        result = blank - channel(collar + 2 * side_clearance, -1, panel_thickness + 1)
    elif name == "dog":
        result = blank - channel(head + 4 * side_clearance, -1, recess)
    else:
        neck = Pos(0, center, -1) * SlotCenterToCenter(travel, slot, rotation=90)
        entry = Pos(0, top - travel, -1) * Circle(head / 2)
        result = blank + channel(collar, panel_bottom - 1, portrait_bottom - .2)
        result -= channel(head, lip, channel_top)
        result -= extrude(neck + entry, amount=lip + 2)
    (solid,) = result.solids()
    return solid


def make_part(name, polygon, thickness):
    def wire(ring):
        return Wire.make_polygon([(x, y, 0) for x, y in ring.coords[:-1]])

    def prism(profile, height):
        face = Face(wire(profile.exterior), [wire(hole) for hole in profile.interiors])
        return Solid.extrude(face, (0, 0, height))

    solid = prism(polygon, thickness)
    cuts = list(pockets(name, polygon))
    if cuts:
        tools = [Pos(0, 0, thickness - pocket_depth) * prism(cut, pocket_depth + 1) for cut in cuts]
        (solid,) = solid.cut(*tools).solids()
    expected = polygon.area * thickness - sum((cut & polygon).area for cut in cuts) * pocket_depth
    if not isclose(solid.volume, expected):
        raise ValueError(f"Extrusion volume mismatch: {name}")
    if name in ("back", "panel", "dog"):
        solid = keyhole(name, solid)
    if not solid.is_valid:
        raise ValueError(f"Invalid solid: {name}")
    return solid


def export_plate(label, groups):
    solids = []
    for name, thickness in groups.items():
        for index, polygon in enumerate(parts[name], 1):
            # Extend the insert down into its seat, preserving the visible relief.
            solid = make_part(name, polygon, thickness if name == "back" else thickness + pocket_depth)
            solid.label = f"{name}_{index}"
            solids.append(solid)
    if not export_step(Compound(solids), output / f"{label}.step"):
        raise RuntimeError(f"STEP export failed: {label}")
    mesh = Mesher()
    mesh.add_shape(solids)
    mesh.write(output / f"{label}.3mf")
    print(f"{label}: {len(solids)} pieces, {sum(s.volume for s in solids):.2f} mm^3")
    return solids


def export_assembly(batches):
    thickness = {name: size for groups in plates.values() for name, size in groups.items()}
    elevation = {"back": 0}
    for support, names in layers.items():
        for name in names:
            elevation[name] = elevation[support] + thickness[support]

    pieces = []
    for label, solids in batches.items():
        for solid in solids:
            name = solid.label.rsplit("_", 1)[0]
            bottom = elevation[name] - (0 if name == "back" else pocket_depth)
            piece = Pos(0, 0, bottom) * solid
            piece.color = Color(colors[label.split("_")[1]])
            pieces.append(piece)
    assembly = Compound(children=pieces, label="Casper")
    if not export_step(assembly, project / "assembly.step"):
        raise RuntimeError("Assembly STEP export failed")


def placement_guide():
    pixels_per_mm = 10
    image = Image.new("RGB", (2100, 2970), "white")
    for name, polygons in parts.items():
        plate = next(label for label, groups in plates.items() if name in groups)
        mask = Image.new("1", image.size)
        draw = ImageDraw.Draw(mask)
        for polygon in polygons:
            for i, ring in enumerate([polygon.exterior, *polygon.interiors]):
                draw.polygon([(1050 + x * pixels_per_mm, 1485 - y * pixels_per_mm)
                              for x, y in ring.coords], fill=int(i == 0))
        image.paste(colors[plate.split("_")[1]], mask=mask)
    image.save(project / "placement.pdf", resolution=25.4 * pixels_per_mm, quality=98)
    image.crop((0, 435, 2100, 2535)).resize((840, 840), Image.Resampling.LANCZOS).save(
        project / "previews" / "casper.png"
    )


if __name__ == "__main__":
    fit_inserts()
    check_layout()
    placement_guide()
    export_assembly({label: export_plate(label, groups) for label, groups in plates.items()})
