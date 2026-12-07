"""Render Klog Møbler catalog photography from the original GLBs, without changing the files.

Blender:
    blender -b --factory-startup --python-exit-code 1 -P render_studio.py -- \
        --model-dir assets/models --out-dir photos --ids all --auto-aspect
Installed bpy module:
    python render_studio.py --model-dir assets/models --out-dir photos --ids 07,08,14 --fast
"""
import argparse
import math
from pathlib import Path
import sys
import shutil
import subprocess
import tempfile

import bpy
from mathutils import Vector


def parse_args(argv):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model-dir", type=Path, default=Path("sites/klog-mobler/dist/assets/models"))
    parser.add_argument("--out-dir", type=Path, default=Path("photos"))
    parser.add_argument("--ids", nargs="+", default=["all"], help="all, 07,08,14, 01-07 or space-separated IDs")
    parser.add_argument("--width", type=int)
    parser.add_argument("--height", type=int)
    parser.add_argument("--samples", type=int)
    parser.add_argument("--fast", action="store_true", help="384x480 / 8 sample preview defaults")
    parser.add_argument("--detail", action="store_true", help="True close-up camera for selected IDs 07, 08 and 14 only")
    parser.add_argument("--auto-aspect", action="store_true", help="Portrait shelves; landscape wide tables and benches; square other pieces")
    args = parser.parse_args(argv)
    for key, default in (("width", 384 if args.fast else 1200),
                         ("height", 480 if args.fast else 1500),
                         ("samples", 8 if args.fast else 64)):
        value = getattr(args, key)
        if value is None:
            setattr(args, key, default)
        elif value < 1:
            parser.error("--" + key + " must be positive")
    ids = []
    try:
        for value in args.ids:
            for item in value.split(","):
                if item.lower() == "all":
                    ids.extend(range(1, 16))
                elif "-" in item:
                    lo, hi = map(int, item.split("-"))
                    if lo > hi:
                        raise ValueError
                    ids.extend(range(lo, hi + 1))
                else:
                    ids.append(int(item))
    except ValueError:
        parser.error("--ids accepts IDs 01–15, a range such as 01-07, or all")
    if not ids or min(ids) < 1 or max(ids) > 15:
        parser.error("IDs must be in the range 01–15")
    args.ids = list(dict.fromkeys(ids))
    if args.detail and any(item not in (7, 8, 14) for item in args.ids):
        parser.error("--detail supports --ids 07,08,14")
    return args


def render_size(args, product):
    if not args.auto_aspect:
        return args.width, args.height
    short, long = sorted((args.width, args.height))
    if product <= 7:
        return short, long
    if product in (8, 9, 10, 14):
        return long, short
    return long, long


def studio_scene(args, product):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = args.samples
    scene.cycles.use_denoising = True
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.055 if args.fast else 0.018
    scene.cycles.max_bounces = 9
    scene.cycles.diffuse_bounces = 3
    scene.cycles.glossy_bounces = 4
    scene.cycles.transmission_bounces = 8
    scene.cycles.transparent_max_bounces = 8
    scene.cycles.sample_clamp_indirect = 5.0
    scene.render.resolution_x, scene.render.resolution_y = render_size(args, product)
    scene.render.resolution_percentage = 100
    scene.render.pixel_aspect_x = scene.render.pixel_aspect_y = 1
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.render.image_settings.color_depth = "8"
    scene.render.image_settings.compression = 35
    scene.render.film_transparent = False
    scene.view_settings.exposure = -0.85
    scene.view_settings.gamma = 1
    if bpy.app.version >= (4, 0, 0):
        scene.view_settings.view_transform = "AgX"
        scene.view_settings.look = "AgX - Medium High Contrast"
    else:
        scene.view_settings.view_transform = "Filmic"
        scene.view_settings.look = "Medium High Contrast"
    scene.unit_settings.system = "METRIC"
    world = bpy.data.worlds.new("Studio ambient fill")
    world.use_nodes = True
    background = world.node_tree.nodes.get("Background")
    background.inputs["Color"].default_value = (0.95, 0.97, 1, 1)
    background.inputs["Strength"].default_value = 0.13
    scene.world = world
    return scene


def all_vertices(meshes):
    # The contour fit uses real, transformed vertices, including rotated tables and curved shelves.
    return [obj.matrix_world @ vertex.co for obj in meshes for vertex in obj.data.vertices]


def bounds(points):
    return (Vector([min(p[i] for p in points) for i in range(3)]),
            Vector([max(p[i] for p in points) for i in range(3)]))


def camera_setup(scene, product, points, center, unit, detail=False):
    # Blender's glTF importer maps the furniture's +Z front onto Blender -Y.
    if product == 7 and not detail:
        azimuth, elevation, lens = 0, 8, 210
    elif product <= 7:
        azimuth, elevation, lens = 30, 14, 78
    elif product in (10, 14):
        azimuth, elevation, lens = 32, 23, 76
    else:
        azimuth, elevation, lens = 32, 20, 72
    a, e = math.radians(azimuth), math.radians(elevation)
    out = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))
    rotation = (-out).to_track_quat("-Z", "Y")
    right, up = rotation @ Vector((1, 0, 0)), rotation @ Vector((0, 1, 0))
    camera_data = bpy.data.cameras.new("Product camera")
    camera_data.lens = lens
    camera_data.sensor_width = 36
    camera_data.sensor_fit = "HORIZONTAL"
    camera_data.clip_start = unit * 0.003
    camera_data.clip_end = unit * 100
    camera = bpy.data.objects.new("Product camera", camera_data)
    scene.collection.objects.link(camera)
    scene.camera = camera
    camera.rotation_euler = rotation.to_euler()
    aspect = scene.render.resolution_x / scene.render.resolution_y
    tan_x = camera_data.sensor_width / (2 * lens)
    tan_y = tan_x / aspect
    # Move the optical center up a little in the image to leave room below for the contact shadow.
    target_y = 0.025
    width_fill = 0.84 if product in (8, 9, 10, 14) else 0.80
    height_fill = 0.80
    coordinates = []
    for p in points:
        relative = p - center
        coordinates.append((relative.dot(right), relative.dot(up), relative.dot(out)))
    shift_x = shift_y = 0.0
    for _ in range(4):
        distance = max(z + max(abs(x - shift_x) / (tan_x * width_fill),
                               abs(y - shift_y) / (tan_y * height_fill))
                       for x, y, z in coordinates)
        px = [(x - shift_x) / (distance - z) for x, y, z in coordinates]
        py = [(y - shift_y) / (distance - z) for x, y, z in coordinates]
        shift_x += 0.5 * (max(px) + min(px)) * distance
        shift_y += (0.5 * (max(py) + min(py)) - target_y * tan_y) * distance
    camera.location = center + right * shift_x + up * shift_y + out * distance
    horizontal_out = Vector((out.x, out.y, 0)).normalized()
    if product == 7 and not detail:
        # Keep the established studio lights in model space despite the front-camera change.
        a = math.radians(30)
        return Vector((math.sin(a), -math.cos(a), 0)), Vector((math.cos(a), math.sin(a), 0))
    return horizontal_out, right


def smoked_glass(meshes, product):
    if product not in (8, 9):
        return
    # Only these four glass slab/disk materials use alpha blending as a stand-in for physical glass.
    # Their neighboring opaque metal rim and graphite cone stay as modeled.
    glass_materials = {}
    for obj in meshes:
        for slot in obj.material_slots:
            material = slot.material
            if material and "cam" in material.name.lower() and material not in glass_materials:
                corners = [Vector(p) for p in obj.bound_box]
                lo, hi = bounds(corners)
                scale = obj.matrix_world.to_scale()
                thickness = min(abs((hi[i] - lo[i]) * scale[i]) for i in range(3))
                glass_materials[material] = max(thickness, 0.003)
            if material and "cam" in material.name.lower() and hasattr(obj.cycles, "is_caustics_caster"):
                obj.cycles.is_caustics_caster = True
    for material, thickness in glass_materials.items():
        top = "tabla" in material.name.lower() or "üst cam" in material.name.lower()
        nodes = material.node_tree.nodes
        nodes.clear()
        output = nodes.new("ShaderNodeOutputMaterial")
        glass = nodes.new("ShaderNodeBsdfGlass")
        roughness = (0.046 if product == 8 else 0.040) if top else (0.061 if product == 8 else 0.065)
        glass.inputs["Color"].default_value = (0.99, 0.99, 0.99, 1)
        glass.inputs["Roughness"].default_value = roughness
        glass.inputs["IOR"].default_value = 1.52
        absorption = nodes.new("ShaderNodeVolumeAbsorption")
        # Density follows geometric thickness, so the same neutral smoke becomes darker along edges.
        tint = (0.52, 0.50, 0.48, 1) if product == 8 else (0.49, 0.48, 0.50, 1)
        absorption.inputs["Color"].default_value = tint
        transmission = 0.22 if top else 0.40
        absorption.inputs["Density"].default_value = -math.log(transmission) / (thickness * 0.50)
        material.node_tree.links.new(glass.outputs[0], output.inputs["Surface"])
        material.node_tree.links.new(absorption.outputs[0], output.inputs["Volume"])


def micro_noise(tree, coordinates, scales, detail, distortion=0.0):
    stretch = tree.nodes.new("ShaderNodeVectorMath")
    stretch.operation = "MULTIPLY"
    tree.links.new(coordinates, stretch.inputs[0])
    stretch.inputs[1].default_value = scales
    noise = tree.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 1.0
    noise.inputs["Detail"].default_value = detail
    noise.inputs["Distortion"].default_value = distortion
    tree.links.new(stretch.outputs[0], noise.inputs["Vector"])
    return noise.outputs["Fac"]


def range_node(tree, source, low, high):
    node = tree.nodes.new("ShaderNodeMapRange")
    node.inputs["To Min"].default_value = low
    node.inputs["To Max"].default_value = high
    tree.links.new(source, node.inputs["Value"])
    return node.outputs[0]


def vary_color(tree, bsdf, variation):
    base = bsdf.inputs["Base Color"]
    color = tree.nodes.new("ShaderNodeMixRGB")
    color.blend_type = "MULTIPLY"
    color.inputs[0].default_value = 1
    if base.is_linked:
        tree.links.new(base.links[0].from_socket, color.inputs[1])
    else:
        color.inputs[1].default_value = base.default_value
    tree.links.new(variation, color.inputs[2])
    tree.links.new(color.outputs[0], base)


def enhance_wood(tree, bsdf, product):
    base = bsdf.inputs["Base Color"]
    if not base.is_linked:
        return
    # Center the contrast increase on each embedded bitmap's own average in linear RGB.
    # This retains the measured direction and texture while keeping pale highlights off the shoulder.
    pivot = (0.627, 0.528, 0.317) if product == 10 else (0.753, 0.658, 0.521)
    source = base.links[0].from_socket
    subtract = tree.nodes.new("ShaderNodeVectorMath")
    subtract.operation = "SUBTRACT"
    subtract.inputs[1].default_value = pivot
    tree.links.new(source, subtract.inputs[0])
    stretch = tree.nodes.new("ShaderNodeVectorMath")
    stretch.operation = "SCALE"
    stretch.inputs["Scale"].default_value = 1.65 if product == 10 else 2.15
    tree.links.new(subtract.outputs[0], stretch.inputs[0])
    restore = tree.nodes.new("ShaderNodeVectorMath")
    restore.operation = "ADD"
    restore.inputs[1].default_value = tuple(value * bias for value, bias in zip(pivot, (0.96, 0.95, 0.93)))
    tree.links.new(stretch.outputs[0], restore.inputs[0])
    tree.links.new(restore.outputs[0], base)


def micro_bump(tree, bsdf, source, distance, strength):
    bump = tree.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = strength
    bump.inputs["Distance"].default_value = distance
    normal = bsdf.inputs["Normal"]
    if normal.is_linked:
        tree.links.new(normal.links[0].from_socket, bump.inputs["Normal"])
    tree.links.new(source, bump.inputs["Height"])
    tree.links.new(bump.outputs[0], normal)


def finish_surfaces(meshes, product):
    seen = set()
    for obj in meshes:
        for slot in obj.material_slots:
            material = slot.material
            if not material or not material.use_nodes:
                continue
            name = material.name.lower()
            if product in (8, 9) and "cam" in name:
                continue
            ply_edge = product == 14 and "kesiti" in name
            if ply_edge:
                # Each panel/seat is cut in a different plane. Only the cut edges have laminations.
                material = material.copy()
                slot.material = material
            if material in seen:
                continue
            seen.add(material)
            tree = material.node_tree
            bsdf = next((node for node in tree.nodes if node.type == "BSDF_PRINCIPLED"), None)
            if not bsdf:
                continue
            texcoord = tree.nodes.new("ShaderNodeTexCoord")
            rough = bsdf.inputs["Roughness"]
            original_roughness = rough.default_value
            if ply_edge:
                bb = [Vector(v) for v in obj.bound_box]
                lo, hi = bounds(bb)
                axis = min(range(3), key=lambda i: (hi[i] - lo[i]) * abs(obj.matrix_world.to_scale()[i]))
                separate = tree.nodes.new("ShaderNodeSeparateXYZ")
                tree.links.new(texcoord.outputs["Object"], separate.inputs[0])
                phase = tree.nodes.new("ShaderNodeMath")
                phase.operation = "MULTIPLY"
                phase.inputs[1].default_value = 2 * math.pi * abs(obj.matrix_world.to_scale()[axis]) / 0.00175
                tree.links.new(separate.outputs[axis], phase.inputs[0])
                wave = tree.nodes.new("ShaderNodeMath")
                wave.operation = "SINE"
                tree.links.new(phase.outputs[0], wave.inputs[0])
                layers = tree.nodes.new("ShaderNodeMapRange")
                layers.inputs["From Min"].default_value = -1
                layers.inputs["To Min"].default_value = 0.83
                layers.inputs["To Max"].default_value = 1.045
                tree.links.new(wave.outputs[0], layers.inputs["Value"])
                vary_color(tree, bsdf, layers.outputs[0])
                grain = micro_noise(tree, texcoord.outputs["Object"], (2200, 2200, 2200), 2)
                micro_bump(tree, bsdf, grain, 0.000035, 0.24)
            elif product in (10, 14):
                # Measured UV repeats are ~1.20 x .35 m on the oiled seat and .33 x .102 m on birch.
                # U follows the supplied bitmap grain on each face, including the rotated uprights.
                repeat_u, repeat_v = (1.20, 0.35) if product == 10 else (0.33, 0.102)
                fiber = micro_noise(tree, texcoord.outputs["UV"],
                                    (repeat_u / 0.006, repeat_v / 0.00053, 1), 2.8, 0.12)
                figure = micro_noise(tree, texcoord.outputs["UV"],
                                     (repeat_u / 0.035, repeat_v / 0.00165, 1), 3.2, 0.24)
                mix = tree.nodes.new("ShaderNodeMixRGB")
                mix.inputs[0].default_value = 0.34
                tree.links.new(fiber, mix.inputs[1])
                tree.links.new(figure, mix.inputs[2])
                grain = mix.outputs[0]
                enhance_wood(tree, bsdf, product)
                vary_color(tree, bsdf, range_node(tree, figure, 0.89, 1.06))
                micro_bump(tree, bsdf, grain, 0.000070 if product == 10 else 0.000047, 0.26)
            else:
                # Cured paint has very fine finish variation; the pigment and existing bevels stay original.
                grain = micro_noise(tree, texcoord.outputs["Object"], (1650, 1650, 1650), 2.2)
                micro_bump(tree, bsdf, grain, 0.000013, 0.10)
            if not rough.is_linked:
                span = 0.12 if product in (10, 14) else 0.045
                tree.links.new(range_node(tree, grain, max(0.04, original_roughness - span),
                                          min(0.98, original_roughness + span)), rough)


def detail_camera(scene, product):
    # Model-space points measured from the original GLBs. Each crop photographs an actual junction.
    views = {
        7: ((0.345, -0.040, 1.028), 0.47, 27, 16),   # curved shelf into right front upright
        8: ((0.190, -0.108, 0.255), 0.455, 30, 22),  # smoked edge, rim and crossed plate
        14: ((0.394, -0.082, 0.387), 0.39, 36, 23),  # visible birch seat edge, tenon and arch
    }
    center, field_width, angle, tilt = views[product]
    a, e = math.radians(angle), math.radians(tilt)
    out = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))
    camera = scene.camera
    camera.data.lens = 95.0
    distance = field_width * camera.data.lens / camera.data.sensor_width
    camera.location = Vector(center) + distance * out
    camera.rotation_euler = (-out).to_track_quat("-Z", "Y").to_euler()
    # A stopped-down product lens leaves the joining surfaces legible and gently separates the far edge.
    camera.data.dof.use_dof = True
    camera.data.dof.focus_distance = distance
    camera.data.dof.aperture_fstop = 13
    camera.data.dof.aperture_blades = 9


def flags(scene, floor, unit, out, right, product):
    if product not in (1, 2, 3, 4, 5, 6, 7, 8, 9, 13):
        return
    up = Vector((0, 0, 1))
    center = floor + unit * (1.16 * right + 0.15 * out + 0.9 * up)
    horizontal = out * unit * (0.32 if product in (8, 9) else 0.19)
    vertical = up * unit * 1.02
    verts = [center - horizontal - vertical, center + horizontal - vertical,
             center + horizontal + vertical, center - horizontal + vertical]
    mesh = bpy.data.meshes.new("Studio flag")
    mesh.from_pydata(verts, [], [(0, 1, 2, 3)])
    mesh.update()
    panel = bpy.data.objects.new("Negative fill out of frame", mesh)
    scene.collection.objects.link(panel)
    panel.visible_camera = False
    # Keep the reflection; don't reveal a studio panel as an opaque card behind the glass.
    panel.visible_transmission = False
    material = bpy.data.materials.new("Matte black flag")
    material.use_nodes = True
    bsdf = material.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (0.012, 0.012, 0.012, 1)
    bsdf.inputs["Roughness"].default_value = 0.92
    mesh.materials.append(material)
    if product in (7, 8, 9):
        softbox(scene, "Narrow reflection strip", floor + unit * (-1.2 * right - 0.85 * out + 1.05 * up),
                floor + 0.39 * unit * up, 0.20 * unit, 1.95 * unit, 35 * unit ** 2, (1, 0.992, 0.985))


def add_contact_matte(scene, material, unit):
    # This utility pass records just the first camera-visible floor. No material IDs, RGB keying,
    # or alpha estimation are applied to the furniture. Glass and its entire optical path stay in beauty.
    view_layer = scene.view_layers[0]
    aov = view_layer.aovs.add()
    aov.name = "StudioFloorMatte"
    aov.type = "COLOR"
    tree = material.node_tree
    access = tree.nodes.new("ShaderNodeLightPath").outputs["Is Camera Ray"]
    def ambient(radius, samples):
        node = tree.nodes.new("ShaderNodeAmbientOcclusion")
        node.inputs["Distance"].default_value = radius * unit
        node.samples = samples
        return node.outputs["AO"]
    blend = tree.nodes.new("ShaderNodeMixRGB")
    blend.inputs[0].default_value = 0.35
    tree.links.new(ambient(0.095, 12), blend.inputs[1])
    tree.links.new(ambient(0.235, 16), blend.inputs[2])
    coverage_ao = tree.nodes.new("ShaderNodeMath")
    coverage_ao.operation = "MULTIPLY"
    tree.links.new(access, coverage_ao.inputs[0])
    tree.links.new(blend.outputs[0], coverage_ao.inputs[1])
    channels = tree.nodes.new("ShaderNodeCombineColor")
    channels.mode = "RGB"
    tree.links.new(access, channels.inputs[0])
    tree.links.new(coverage_ao.outputs[0], channels.inputs[1])
    output = tree.nodes.new("ShaderNodeOutputAOV")
    if hasattr(output, "aov_name"):
        output.aov_name = aov.name
    else:
        output.name = aov.name
    tree.links.new(channels.outputs[0], output.inputs["Color"])


def attach_matte_output(scene, folder):
    scene.use_nodes = True
    tree = scene.node_tree
    tree.nodes.clear()
    layer = tree.nodes.new("CompositorNodeRLayers")
    composite = tree.nodes.new("CompositorNodeComposite")
    tree.links.new(layer.outputs["Image"], composite.inputs["Image"])
    file = tree.nodes.new("CompositorNodeOutputFile")
    file.base_path = str(folder)
    file.format.file_format = "OPEN_EXR"
    file.format.color_mode = "RGBA"
    file.format.color_depth = "16"
    file.file_slots[0].path = "floor-"
    tree.links.new(layer.outputs["StudioFloorMatte"], file.inputs[0])


def glass_foot_contact(scene, meshes, floor, unit, width, height):
    """Floor attenuation around the actual glass-to-paper interfaces, in scene metres.

    Cycles' ambient-occlusion closure ignores these transparent slabs. A tight penumbra
    at the measured lower edges restores the local loss of light to the smoked glass.
    """
    import numpy as np
    camera = scene.camera
    rotation = camera.matrix_world.to_quaternion()
    right = rotation @ Vector((1, 0, 0))
    up = rotation @ Vector((0, 1, 0))
    forward = rotation @ Vector((0, 0, -1))
    origin = camera.matrix_world.translation
    tan_x = camera.data.sensor_width / (2 * camera.data.lens)
    sx = ((np.arange(width, dtype=np.float32) + 0.5) / width * 2 - 1)[None, :] * tan_x
    sy = (1 - (np.arange(height, dtype=np.float32) + 0.5) / height * 2)[:, None] * tan_x * height / width
    rz = forward.z + sx * right.z + sy * up.z
    step = np.where(rz < -0.0001, (floor.z - origin.z) / np.minimum(rz, -0.0001), -1e5)
    wx = origin.x + step * (forward.x + sx * right.x + sy * up.x)
    wy = origin.y + step * (forward.y + sx * right.y + sy * up.y)
    contact = np.zeros((height, width), np.float32)
    found = 0
    for obj in meshes:
        if not any(slot.material and "cam" in slot.material.name.lower() for slot in obj.material_slots):
            continue
        points = np.array([tuple(obj.matrix_world @ v.co) for v in obj.data.vertices], dtype=np.float64)
        lowest = points[:, 2].min()
        if lowest - floor.z > 0.007 * unit:
            continue
        feet = points[points[:, 2] < lowest + 0.0035 * unit, :2]
        if len(feet) < 3:
            continue
        # Principal axes come directly from the mesh footprint, including its world rotation.
        axes = np.linalg.eigh(np.cov( (feet - feet.mean(axis=0)).T ))[1]
        basis = feet @ axes
        lo, hi = basis.min(axis=0), basis.max(axis=0)
        center, half = (lo + hi) * 0.5, (hi - lo) * 0.5
        du = np.maximum(np.abs(wx * axes[0, 0] + wy * axes[1, 0] - center[0]) - half[0], 0)
        dv = np.maximum(np.abs(wx * axes[0, 1] + wy * axes[1, 1] - center[1]) - half[1], 0)
        d2 = du * du + dv * dv
        sigma_near, sigma_soft = 0.0165 * unit, 0.043 * unit
        penumbra = 0.34 * np.exp(-0.5 * d2 / sigma_near ** 2) + 0.09 * np.exp(-0.5 * d2 / sigma_soft ** 2)
        np.maximum(contact, penumbra, out=contact)
        found += 1
    if found != 2:
        raise ValueError(f"Expected two ground-touching smoked-glass slabs, measured {found}")
    print("Grounded real glass footprints:", found, flush=True)
    return contact


def composite_studio_plate(path, temp, scene, meshes, floor, unit, product):
    import numpy as np
    raw = sorted(temp.glob("floor-*.exr"))
    if len(raw) != 1:
        raise RuntimeError(f"Expected a single floor AOV, got {raw}")
    image = bpy.data.images.load(str(raw[0]))
    image.colorspace_settings.name = "Non-Color"
    width, height = image.size
    rgba = np.empty(width * height * 4, np.float32)
    image.pixels.foreach_get(rgba)
    bpy.data.images.remove(image)
    data = rgba.reshape(height, width, 4)[::-1]
    cover = np.clip(data[:, :, 0], 0.0, 1.0)
    accessibility = np.clip(data[:, :, 1] / np.maximum(cover, 0.0001), 0.0, 1.0)
    # Finite radii mean a truly clear field outside the object's footprint; softly deepen
    # near-contact occlusion, keeping the shallow penumbra but none of the old sweep's falloff.
    contact = np.power(np.clip(1.0 - accessibility, 0.0, 1.0), 0.84)
    if product in (8, 9):
        # Ambient visibility alone cannot ground surfaces that transmit incoming rays.
        np.maximum(contact, glass_foot_contact(scene, meshes, floor, unit, width, height), out=contact)
    contact *= np.minimum(1.0, cover * 255.0)
    plate = np.array([245, 242, 236], dtype=np.float32)
    shade = np.clip(1.0 - 0.54 * contact[:, :, None], 0.0, 1.0)
    colors = np.rint(plate * shade).astype(np.uint8)
    alpha = np.rint(255 * cover).astype(np.uint8)
    if float(np.mean(cover)) < 0.01 or float(np.mean(cover)) > 0.999:
        raise RuntimeError(f"Invalid product/floor matte coverage {float(np.mean(cover)):.4f}")
    (temp / "plate.rgb").write_bytes(colors.tobytes())
    (temp / "coverage.gray").write_bytes(alpha.tobytes())
    # Blend after the real AgX product exposure is written. Thus every unoccluded background
    # pixel is an explicit sRGB value, independent of highlight compression or exposure.
    python = shutil.which("python3") or sys.executable
    painter = """
import sys
from pathlib import Path
from PIL import Image, ImageStat
path, folder, w, h = sys.argv[1:]
w, h = int(w), int(h)
root = Path(folder)
with Image.open(path) as rendered:
    if rendered.size != (w,h):
        raise ValueError((rendered.size,w,h))
    beauty = rendered.convert('RGB')
plate = Image.frombytes('RGB', (w,h), (root/'plate.rgb').read_bytes())
alpha = Image.frombytes('L', (w,h), (root/'coverage.gray').read_bytes())
result = Image.composite(plate, beauty, alpha)
result.save(path, 'PNG', compress_level=3)
step = max(3, min(w,h)//50)
corners = [(0,0),(w-step,0),(0,h-step),(w-step,h-step)]
print('Warm plate corner medians, direct sRGB:', [ImageStat.Stat(result.crop((x,y,x+step,y+step))).median for x,y in corners], flush=True)
"""
    # The action's trusted system Python includes Pillow; a Python+bpy installation can use its own.
    if Path("/usr/bin/python3").is_file() and sys.platform.startswith("linux"):
        python = "/usr/bin/python3"
    subprocess.run([python, "-c", painter, str(path), str(temp), str(width), str(height)], check=True)


def cyclorama(scene, floor, unit, out, right):
    away = -out
    up = Vector((0, 0, 1))
    # One smooth continuous floor, quadrant, and back wall with no horizon seam.
    profile = [(-10.0, 0.0), (3.0, 0.0)]
    radius = 2.4
    for step in range(1, 33):
        angle = step * math.pi / 64
        profile.append((3 + radius * math.sin(angle), radius * (1 - math.cos(angle))))
    profile.append((3.0 + radius, 9.0))
    verts = [floor + unit * (side * right + depth * away + height * up)
             for depth, height in profile for side in (-11, 11)]
    quads = [(i, i + 1, i + 3, i + 2) for i in range(0, len(verts) - 2, 2)]
    mesh = bpy.data.meshes.new("Seamless paper")
    mesh.from_pydata(verts, [], quads)
    mesh.update()
    sweep = bpy.data.objects.new("Warm white cyclorama", mesh)
    scene.collection.objects.link(sweep)
    for face in mesh.polygons:
        face.use_smooth = True
    material = bpy.data.materials.new("Warm white matte paper")
    material.use_nodes = True
    tree = material.node_tree
    bsdf = tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (0.375, 0.365, 0.351, 1)
    noise = tree.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 860 / unit
    noise.inputs["Detail"].default_value = 2
    coordinates = tree.nodes.new("ShaderNodeTexCoord")
    tree.links.new(coordinates.outputs["Object"], noise.inputs["Vector"])
    remap = tree.nodes.new("ShaderNodeMapRange")
    remap.inputs["To Min"].default_value = 0.72
    remap.inputs["To Max"].default_value = 0.90
    tree.links.new(noise.outputs["Fac"], remap.inputs["Value"])
    tree.links.new(remap.outputs[0], bsdf.inputs["Roughness"])
    mesh.materials.append(material)
    add_contact_matte(scene, material, unit)
    if hasattr(sweep.cycles, "is_caustics_receiver"):
        sweep.cycles.is_caustics_receiver = True


def softbox(scene, name, pos, target, size, height, power, color):
    light = bpy.data.lights.new(name, type="AREA")
    light.shape = "RECTANGLE"
    light.size, light.size_y = size, height
    light.energy = power
    light.color = color
    if hasattr(light.cycles, "is_caustics_light"):
        light.cycles.is_caustics_light = True
    source = bpy.data.objects.new(name, light)
    scene.collection.objects.link(source)
    source.location = pos
    source.rotation_euler = (target - pos).to_track_quat("-Z", "Y").to_euler()


def lighting(scene, floor, unit, out, right):
    up = Vector((0, 0, 1))
    def position(x, front, z):
        return floor + unit * (right * x + out * front + up * z)
    target = position(0, 0, 0.40)
    # Output scales with distance squared, preserving the light ratios without scaling the furniture.
    softbox(scene, "Large left window", position(-2.4, 1.30, 2.65), target,
            1.65 * unit, 2.65 * unit, 355 * unit ** 2, (1.0, 0.976, 0.945))
    softbox(scene, "Right bounce", position(2.3, 1.3, 1.6), target,
            3.0 * unit, 2.5 * unit, 36 * unit ** 2, (0.94, 0.97, 1.0))
    softbox(scene, "Overhead strip", position(1.0, -1.6, 2.9), target,
            1.1 * unit, 2.35 * unit, 96 * unit ** 2, (1.0, 0.995, 0.98))
    softbox(scene, "Sweep wash", position(-1.0, -1.0, 3.5), position(0, -3.1, 0.65),
            4.0 * unit, 2.2 * unit, 124 * unit ** 2, (1.0, 0.985, 0.967))


def render_one(args, product):
    matches = sorted(args.model_dir.glob(f"{product:02d}-*.glb"))
    if len(matches) != 1:
        raise FileNotFoundError(f"Expected one {product:02d}-*.glb in {args.model_dir}; found {len(matches)}")
    scene = studio_scene(args, product)
    result = bpy.ops.import_scene.gltf(filepath=str(matches[0].resolve()))
    if "FINISHED" not in result:
        raise RuntimeError(f"Could not load {matches[0]}")
    bpy.context.view_layer.update()
    meshes = [obj for obj in scene.objects if obj.type == "MESH"]
    points = all_vertices(meshes)
    if not points:
        raise ValueError(f"{matches[0]} contains no mesh vertices")
    lo, hi = bounds(points)
    center = (lo + hi) * 0.5
    floor = Vector((center.x, center.y, lo.z))
    unit = max(hi - lo)
    smoked_glass(meshes, product)
    finish_surfaces(meshes, product)
    out, right = camera_setup(scene, product, points, center, unit, args.detail)
    cyclorama(scene, floor, unit, out, right)
    lighting(scene, floor, unit, out, right)
    flags(scene, floor, unit, out, right, product)
    if args.detail:
        detail_camera(scene, product)
    suffix = "-detail" if args.detail else ""
    path = args.out_dir / f"{product:02d}{suffix}.png"
    scene.render.filepath = str(path.resolve())
    print(f"Studio {product:02d}: {matches[0].name} -> {scene.render.resolution_x}x{scene.render.resolution_y}, {args.samples} samples, {path}", flush=True)
    with tempfile.TemporaryDirectory(prefix="klog-floor-") as temp_dir:
        temp = Path(temp_dir)
        attach_matte_output(scene, temp)
        if "FINISHED" not in bpy.ops.render.render(write_still=True):
            raise RuntimeError(f"Rendering failed for {matches[0]}")
        if not path.exists():
            raise IOError(f"Missing rendered output: {path}")
        composite_studio_plate(path, temp, scene, meshes, floor, unit, product)


def main(argv=None):
    if argv is None:
        argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    args = parse_args(argv)
    args.out_dir.mkdir(parents=True, exist_ok=True)
    for product in args.ids:
        render_one(args, product)


if __name__ == "__main__":
    main()
