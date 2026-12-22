# Blender background/editor script: build a simple road ribbon from the reviewed
# locations/ahun/generated/route.geojson candidate centerline.
#
# Run from Blender:
#   blender --background --python tools/ahun/geojson_to_blender.py
#
# This is a geometry bootstrap, not a surveyed road mesh. Width is an explicit
# art-authored parameter; elevation is preserved when the source supplies it.

import bpy
import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
GEOJSON = ROOT / "locations" / "ahun" / "generated" / "route.geojson"
OUT_DIR = ROOT / "locations" / "ahun" / "generated"
ROAD_WIDTH_M = 6.5
ROAD_THICKNESS_M = 0.12
EXPORT_FBX = True


def load_centerline(path):
    data = json.loads(path.read_text(encoding="utf-8"))
    feature = next(
        (f for f in data.get("features", [])
         if f.get("geometry", {}).get("type") == "LineString"),
        None,
    )
    if not feature:
        raise RuntimeError("No LineString found in route GeoJSON")
    coords = feature["geometry"]["coordinates"]
    if len(coords) < 2:
        raise RuntimeError("Centerline needs at least two coordinates")
    has_elevation = all(len(c) >= 3 for c in coords)
    points = [
        (float(c[0]), float(c[1]), float(c[2]) if has_elevation else None)
        for c in coords
    ]
    return points, feature.get("properties", {})


def project_local(coords):
    # Local equirectangular projection is sufficient for this compact road section.
    lon0 = sum(p[0] for p in coords) / len(coords)
    lat0 = sum(p[1] for p in coords) / len(coords)
    elevation_values = [p[2] for p in coords if p[2] is not None]
    elevation_origin = elevation_values[0] if elevation_values else 0.0
    has_elevation = len(elevation_values) == len(coords)
    radius = 6378137.0
    cos_lat = math.cos(math.radians(lat0))
    return [
        (radius * math.radians(lon - lon0) * cos_lat,
         radius * math.radians(lat - lat0),
         (elevation - elevation_origin) if has_elevation else 0.0)
        for lon, lat, elevation in coords
    ]


def normalized(x, y):
    length = math.hypot(x, y)
    if length < 1e-8:
        return (0.0, 0.0)
    return (x / length, y / length)


def build_road(points):
    half = ROAD_WIDTH_M * 0.5
    left, right = [], []
    for i, (x, y, z) in enumerate(points):
        if i == 0:
            dx, dy = points[1][0] - x, points[1][1] - y
        elif i == len(points) - 1:
            dx, dy = x - points[i - 1][0], y - points[i - 1][1]
        else:
            dx1, dy1 = normalized(x - points[i - 1][0], y - points[i - 1][1])
            dx2, dy2 = normalized(points[i + 1][0] - x, points[i + 1][1] - y)
            dx, dy = dx1 + dx2, dy1 + dy2
        tx, ty = normalized(dx, dy)
        # Perpendicular in XY plane.
        nx, ny = -ty, tx
        left.append((x + nx * half, y + ny * half, z))
        right.append((x - nx * half, y - ny * half, z))

    verts = left + right
    count = len(points)
    faces = [(i, i + 1, count + i + 1, count + i)
             for i in range(count - 1)]
    mesh = bpy.data.meshes.new("DD_Ahun_Road_Mesh")
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new("DD_Ahun_Road_Blockout", mesh)
    bpy.context.collection.objects.link(obj)

    uv_layer = mesh.uv_layers.new(name="RoadUV")
    cumulative = [0.0]
    for i in range(1, count):
        cumulative.append(cumulative[-1] + math.dist(points[i], points[i - 1]))
    total = max(cumulative[-1], 0.001)
    for poly in mesh.polygons:
        for loop_index in poly.loop_indices:
            vertex_index = mesh.loops[loop_index].vertex_index
            row = vertex_index if vertex_index < count else vertex_index - count
            across = 0.0 if vertex_index < count else 1.0
            uv_layer.data[loop_index].uv = (cumulative[row] / total, across)

    solid = obj.modifiers.new("Road thickness (blockout)", "SOLIDIFY")
    solid.thickness = ROAD_THICKNESS_M
    solid.offset = -1.0
    return obj


def main():
    if not GEOJSON.exists():
        raise FileNotFoundError(
            f"Missing {GEOJSON}. Run a route builder first and review its candidate."
        )
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)

    coords, route_properties = load_centerline(GEOJSON)
    points = project_local(coords)
    road = build_road(points)
    road["source"] = route_properties.get("source", "unspecified candidate centerline")
    road["status"] = "blockout_only"
    road["authored_width_m"] = ROAD_WIDTH_M
    road["elevation_source"] = (
        "GPX trackpoint elevation relative to route start"
        if any(abs(p[2]) > 0.001 for p in points)
        else "not supplied; flat blockout"
    )

    bpy.context.view_layer.objects.active = road
    road.select_set(True)
    blend_path = OUT_DIR / "ahun_road_blockout.blend"
    bpy.ops.wm.save_as_mainfile(filepath=str(blend_path))

    if EXPORT_FBX:
        fbx_path = OUT_DIR / "ahun_road_blockout.fbx"
        bpy.ops.export_scene.fbx(filepath=str(fbx_path), use_selection=True)

    print(f"Created {len(points)}-point road ribbon: {blend_path}")


if __name__ == "__main__":
    main()
