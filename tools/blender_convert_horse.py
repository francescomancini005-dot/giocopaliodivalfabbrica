# Converte "Horse Rigged All Gaits" (BlendSwap, CC0) in un GLB per il gioco.
# Uso: blender -b "Horse Rigged All Gaits.blend" --python tools/blender_convert_horse.py -- OUT.glb
#  - tiene il cavallo, il morso e la briglia (la sella e le redini sono fatte nel gioco con i colori del rione)
#  - toglie i peli simulati (non esportabili); criniera e coda vengono ricostruite nel gioco
#  - "cuoce" i colori del mantello (materiali procedurali) in una texture
#  - esporta tutte le andature come animazioni separate, solo sulle ossa che deformano
import sys
import bpy

out = sys.argv[sys.argv.index("--") + 1]
KEEP = ["horse", "bit", "bridle", "bridle.body"]

scene = bpy.context.scene
scene.frame_set(0)

# 1) via peli, simulazioni e suddivisione (troppo pesante per il web)
for o in bpy.data.objects:
    if o.type != "MESH":
        continue
    for m in list(o.modifiers):
        if m.type in {"PARTICLE_SYSTEM", "COLLISION", "CLOTH", "SUBSURF", "SURFACE_DEFORM", "NODES", "SMOOTH"}:
            o.modifiers.remove(m)

# 2) cottura del colore del mantello in una texture
horse = bpy.data.objects["horse"]
size = 2048
img = bpy.data.images.new("horse_baked", size, size)
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = 4
scene.render.bake.use_pass_direct = False
scene.render.bake.use_pass_indirect = False
scene.render.bake.use_pass_color = True
scene.render.bake.margin = 8
# mantello baio (marrone con estremità scure) al posto di quello casuale
coat = bpy.data.materials.get("horse_body.brown_black")
for slot in horse.material_slots:
    if coat and slot.material and slot.material.name.replace("_", ".").startswith("horse.body"):
        print("mantello:", slot.material.name, "->", coat.name)
        slot.material = coat
# gli occhi hanno UV sovrapposte al corpo: li "cuociamo" in un'immagine a parte (poi scartata)
dummy = bpy.data.images.new("eyes_dummy", 256, 256)
EYE = ("eye", "cornea")
for slot in horse.material_slots:
    mat = slot.material
    if not mat or not mat.use_nodes:
        continue
    n = mat.node_tree.nodes.new("ShaderNodeTexImage")
    n.image = dummy if any(k in mat.name.lower() for k in EYE) else img
    mat.node_tree.nodes.active = n
bpy.ops.object.select_all(action="DESELECT")
horse.select_set(True)
bpy.context.view_layer.objects.active = horse
print("cottura del mantello…")
bpy.ops.object.bake(type="DIFFUSE")
img.filepath_raw = out.replace(".glb", "_body.png")
img.file_format = "PNG"
img.save()

# materiale semplice con la texture cotta (il glTF lo capisce)
baked = bpy.data.materials.new("horse_coat")
baked.use_nodes = True
bsdf = baked.node_tree.nodes["Principled BSDF"]
tex = baked.node_tree.nodes.new("ShaderNodeTexImage")
tex.image = img
baked.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
bsdf.inputs["Roughness"].default_value = 0.55
eye_mat = bpy.data.materials.new("horse_eye")
eye_mat.use_nodes = True
eb = eye_mat.node_tree.nodes["Principled BSDF"]
eb.inputs["Base Color"].default_value = (0.02, 0.015, 0.01, 1)
eb.inputs["Roughness"].default_value = 0.1
for i in range(len(horse.material_slots)):
    old = horse.material_slots[i].material
    is_eye = old is not None and any(k in old.name.lower() for k in EYE)
    horse.material_slots[i].material = eye_mat if is_eye else baked

# finimenti: colori semplici
def flat(name, rgb, rough, metal=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    return m
leather = flat("leather", (0.12, 0.06, 0.03), 0.5)
steel = flat("steel", (0.75, 0.75, 0.78), 0.3, 1.0)
for name in ["bridle", "bridle.body"]:
    o = bpy.data.objects.get(name)
    if o:
        for s in o.material_slots:
            s.material = leather
if bpy.data.objects.get("bit"):
    for s in bpy.data.objects["bit"].material_slots:
        s.material = steel

# 3) selezione da esportare: armatura + oggetti da tenere
rig = bpy.data.objects["horse.rig"]
rig.animation_data.action = None
for t in list(rig.animation_data.nla_tracks):
    rig.animation_data.nla_tracks.remove(t)
bpy.ops.object.select_all(action="DESELECT")
rig.select_set(True)
for name in KEEP:
    o = bpy.data.objects.get(name)
    if o:
        o.hide_set(False)
        o.select_set(True)
bpy.context.view_layer.objects.active = rig

print("esportazione…")
bpy.ops.export_scene.gltf(
    filepath=out,
    export_format="GLB",
    use_selection=True,
    export_apply=True,
    export_animations=True,
    export_animation_mode="ACTIONS",
    export_def_bones=True,
    export_bake_animation=True,
    export_frame_step=1,
    export_image_format="JPEG",
    export_jpeg_quality=88,
    export_morph=False,
)
print("FATTO", out)
