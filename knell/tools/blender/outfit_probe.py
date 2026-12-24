import bpy,sys
bpy.ops.wm.read_factory_settings(use_empty=True)
for f in sys.argv[1:]:
    bpy.ops.import_scene.gltf(filepath=f)
for o in bpy.data.objects:
    if o.type=='MESH': print(o.name,len(o.data.vertices),len(o.data.polygons),[m.name for m in o.data.materials],'uv',[u.name for u in o.data.uv_layers],'parent',o.parent.name if o.parent else None, [round(x,2) for x in o.dimensions])
for m in bpy.data.materials:
    print(m.name,[ (n.image.name,tuple(n.image.size)) for n in m.node_tree.nodes if n.type=='TEX_IMAGE'])
