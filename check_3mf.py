import argparse
from pathlib import Path

import trimesh

parser = argparse.ArgumentParser(description="Check the printable geometry in a 3MF.")
parser.add_argument("file", type=Path)
args = parser.parse_args()

scene = trimesh.load_scene(args.file, allow_remote=False)
if scene.is_empty:
    parser.error("No geometry found")
if scene.units not in ("mm", "millimeter", "millimeters"):
    parser.error(f"Expected millimeters, got {scene.units!r}")

for name in scene.graph.nodes_geometry:
    transform, key = scene.graph[name]
    mesh = scene.geometry[key].copy().apply_transform(transform)
    if not mesh.is_volume:
        parser.error(f"{name}: check watertightness, face winding and volume")
    print(f"{name}: {len(mesh.faces)} triangles, {mesh.volume:.2f} mm^3")
print("Overall size:", " x ".join(f"{d:.3f}" for d in scene.extents), "mm")
