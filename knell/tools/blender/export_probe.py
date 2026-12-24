# quick outfit export used by the grey-box / anim lab
import bpy,sys
src,out=sys.argv[1:3]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
for o in list(bpy.data.objects):
    if o.name.startswith('Icosphere'): bpy.data.objects.remove(o)
arm=[o for o in bpy.data.objects if o.type=='ARMATURE'][0]
for b in arm.data.bones:
    if b.name=='Head': b.name='head'
for im in bpy.data.images:
    if im.size[0]>1024: im.scale(1024,1024)
ms=[o for o in bpy.data.objects if o.type=='MESH']
for o in ms:
    uv=o.data.uv_layers
    if len(uv)>1:
        for l in list(uv)[1:]: pass
bpy.ops.object.select_all(action='DESELECT')
for o in ms: o.select_set(True)
bpy.context.view_layer.objects.active=ms[0]; bpy.ops.object.join()
bpy.ops.export_scene.gltf(filepath=out,export_format='GLB',export_image_format='WEBP',export_image_quality=85,export_animations=False,export_skins=True,export_yup=True)
