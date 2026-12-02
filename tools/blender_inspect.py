# Uso: blender -b FILE.blend --python tools/blender_inspect.py
# Elenca oggetti, modificatori, sistemi di particelle, materiali e animazioni del file.
import bpy

print("=== OGGETTI ===")
for o in bpy.data.objects:
    mods = [f"{m.type}:{m.name}" for m in o.modifiers]
    ps = [f"{p.name}({p.settings.type},{p.settings.count})" for p in getattr(o, "particle_systems", [])]
    nverts = len(o.data.vertices) if o.type == "MESH" else ""
    print(f"{o.name} | {o.type} | verts {nverts} | parent {o.parent.name if o.parent else '-'} | mods {mods} | particles {ps} | uv {len(o.data.uv_layers) if o.type=='MESH' else ''}")
print("=== MATERIALI ===")
for m in bpy.data.materials:
    nodes = [n.type for n in m.node_tree.nodes] if m.use_nodes and m.node_tree else []
    print(m.name, "|", ",".join(sorted(set(nodes))))
print("=== AZIONI ===")
for a in bpy.data.actions:
    print(a.name, "| frames", tuple(a.frame_range), "| users", a.users)
print("=== NLA ===")
for o in bpy.data.objects:
    if o.animation_data:
        print(o.name, "action:", o.animation_data.action.name if o.animation_data.action else None)
        for t in o.animation_data.nla_tracks:
            print("  track", t.name, [ (s.name, s.action.name if s.action else None, s.frame_start, s.frame_end) for s in t.strips])
print("=== IMMAGINI ===")
for i in bpy.data.images:
    print(i.name, i.size[:], i.filepath)
