"""clay turntable: preview.py out.png obj.npz[,obj2.npz] [cam=x,y,z,tx,ty,tz,scale ...]"""
from lib import *
def clay(out, meshes, cams, res=(520, 700), spp=24, colors=None, ortho=True, sun=(0.7, 0.5, 0.6)):
    b = reset(); import mathutils
    sc = b.context.scene
    for i, (V, Q) in enumerate(meshes):
        o = to_object('m%d' % i, V, Q); o.data.polygons.foreach_set('use_smooth', [True] * len(o.data.polygons)); m = b.data.materials.new('c%d' % i); m.use_nodes = True; p = m.node_tree.nodes['Principled BSDF']; p.inputs['Base Color'].default_value = (*((colors[i] if colors else (.55, .53, .5))), 1); p.inputs['Roughness'].default_value = .55; o.data.materials.append(m)
    sc.render.engine = 'CYCLES'; sc.cycles.samples = spp; sc.cycles.use_denoising = False; sc.render.threads_mode = 'FIXED'; sc.render.threads = 3; sc.render.resolution_x, sc.render.resolution_y = res; w = b.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.32, .36, .42, 1); sc.view_settings.view_transform = 'Standard'
    l = b.data.objects.new('s', b.data.lights.new('s', 'SUN')); l.data.energy = 3.2; sc.collection.objects.link(l); cd = b.data.cameras.new('c'); c = b.data.objects.new('c', cd); sc.collection.objects.link(c); sc.camera = c; cd.type = 'ORTHO' if ortho else 'PERSP'; fs = []
    for i, (p, t, s) in enumerate(cams):
        p, t = mathutils.Vector(p), mathutils.Vector(t); z = (p - t).normalized(); y = mathutils.Vector((0, 1, 0)); 
        if abs(z.dot(y)) > .99: y = mathutils.Vector((0, 0, 1))
        x = y.cross(z).normalized(); y = z.cross(x); c.matrix_world = mathutils.Matrix((( x.x, y.x, z.x, p.x), (x.y, y.y, z.y, p.y), (x.z, y.z, z.z, p.z), (0, 0, 0, 1))); cd.ortho_scale = s; cd.clip_start = .001; cd.clip_end = 100
        sd = (x * sun[0] + y * sun[1] + z * sun[2]).normalized(); l.matrix_world = sd.to_track_quat('Z', 'Y').to_matrix().to_4x4(); f = out.replace('.png', f'_{i}.png'); sc.render.filepath = f; b.ops.render.render(write_still=True); fs.append(f)
    from PIL import Image
    ims = [Image.open(f).convert('RGB') for f in fs]; o = Image.new('RGB', (sum(i.width for i in ims), ims[0].height)); x = 0
    for i in ims: o.paste(i, (x, 0)); x += i.width
    o.save(out); [os.remove(f) for f in fs]
def mirror(V, Q): return V * [-1, 1, 1], np.asarray(Q)[:, ::-1]
