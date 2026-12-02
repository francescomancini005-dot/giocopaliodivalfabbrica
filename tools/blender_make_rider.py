# Crea il cavaliere realistico con MPFB (MakeHuman per Blender, risorse CC0) e lo esporta in GLB.
# Uso (con MPFB e le "makehuman system assets" installati in un profilo Blender separato):
#   set BLENDER_USER_RESOURCES=<profilo>
#   blender -b --python tools/blender_make_rider.py -- OUT.glb   (MPFB va abilitata nel profilo)
#  - uomo giovane, asciutto, non troppo alto (come un cavaliere)
#  - pelle, occhi, sopracciglia, capelli corti
#  - camicia a maniche lunghe + pantaloni (nel gioco diventano casacca e calzabrache del rione), stivali neri
#  - scheletro "game_engine" (nomi tipo pelvis, thigh_l, calf_l, upperarm_r…)
#  - corpo = mesh base di MakeHuman (gli occhi sono fatti per lei), aiutanti nascosti; texture ridotte per il web
import sys

import bpy
from bl_ext.user_default.mpfb.services.humanservice import HumanService

out = sys.argv[sys.argv.index("--") + 1]

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)

info = HumanService._create_default_human_info_dict()
info["phenotype"].update({
    "gender": 1.0,
    "age": 0.42,
    "muscle": 0.62,
    "weight": 0.45,
    "proportions": 0.6,
    "height": 0.42,
    "race": {"asian": 0.0, "caucasian": 1.0, "african": 0.0},
})
info["skin_mhmat"] = "young_caucasian_male/young_caucasian_male.mhmat"
info["skin_material_type"] = "MAKESKIN"
info["eyes"] = "low-poly/low-poly.mhclo"
info["eyebrows"] = "eyebrow001/eyebrow001.mhclo"
info["eyelashes"] = "eyelashes01/eyelashes01.mhclo"
info["hair"] = "short02/short02.mhclo"
info["proxy"] = ""
info["clothes"] = ["male_casualsuit02/male_casualsuit02.mhclo", "shoes03/shoes03.mhclo"]
info["rig"] = "game_engine"
info["alternative_materials"] = {}
info["name"] = "Cavaliere"

settings = HumanService.get_default_deserialization_settings()
settings["subdiv_levels"] = 0
settings["override_skin_model"] = "MAKESKIN"
basemesh = HumanService.deserialize_from_dict(info, settings)

arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
meshes = [o for o in bpy.data.objects if o.type == "MESH"]
for o in bpy.data.objects:
    print("OBJ", o.type, o.name, len(o.data.vertices) if o.type == "MESH" else "", [m.type for m in getattr(o, "modifiers", [])])

# niente subdivision; i modificatori "mask" (parti di corpo sotto i vestiti) si applicano all'esportazione
for o in meshes:
    for m in list(o.modifiers):
        if m.type == "SUBSURF":
            o.modifiers.remove(m)
    if o.data.shape_keys:
        # la forma del corpo (uomo, giovane, asciutto…) è nelle shape key: si "cuoce" nella mesh
        bpy.context.view_layer.objects.active = o
        o.select_set(True)
        bpy.ops.object.shape_key_remove(all=True, apply_mix=True)
        o.select_set(False)

# texture ridotte (il cavaliere si vede piccolo): 1024 px per pelle e vestiti, 256 per il resto
for img in bpy.data.images:
    if img.size[0] > 0:
        big = any(k in img.name.lower() for k in ("skin", "young", "suit", "diffuse", "normal"))
        side = 1024 if big else 256
        if img.size[0] > side:
            img.scale(side, side)


bpy.ops.object.select_all(action="DESELECT")
arm.select_set(True)
for o in meshes:
    o.select_set(True)
bpy.context.view_layer.objects.active = arm
bpy.ops.export_scene.gltf(
    filepath=out,
    export_format="GLB",
    use_selection=True,
    export_apply=True,
    export_morph=False,
    export_animations=False,
    export_image_format="JPEG",
    export_jpeg_quality=82,
    export_yup=True,
)
print("EXPORTED", out)
