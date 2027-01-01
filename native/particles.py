"""Camera-facing native surface sprites from the exact evaluated editor particle buffer.

Approximation: soft transparent emissive surfaces (not participating media). They
are depth-tested in Cycles and use the same positions, size, colors and lifecycle.
"""
import math
from mathutils import Vector

MAX_PARTICLES = 8192

def clean(rows):
    if not isinstance(rows, list):
        return []
    result = []
    for row in rows[:MAX_PARTICLES]:
        if not isinstance(row, list) or len(row) != 9:
            continue
        if not all(isinstance(v, (int, float)) and not isinstance(v, bool) and -1e9 <= v <= 1e9 and math.isfinite(v) for v in row):
            continue
        if any(abs(v)>1e6 for v in row[:3]) or row[3] <= 0 or row[4] <= 0:
            continue
        x,y,z,size,alpha,r,g,b,add=row
        result.append((x,y,z,min(30,size),min(1,alpha),*(max(0,min(1,c)) for c in (r,g,b)),bool(add)))
    return result

def material(world, additive):
    bpy=world.bpy
    name="Particle glow" if additive else "Particle mist"
    mat=bpy.data.materials.get(name)
    if mat:
        return mat
    mat=bpy.data.materials.new(name)
    mat.use_nodes=True
    tree=mat.node_tree
    tree.nodes.clear()
    n=tree.nodes.new
    link=tree.links.new
    uv=n('ShaderNodeTexCoord')
    sub=n('ShaderNodeVectorMath'); sub.operation='SUBTRACT';sub.inputs[1].default_value=(.5,.5,0)
    link(uv.outputs['UV'],sub.inputs[0])
    dist=n('ShaderNodeVectorMath');dist.operation='LENGTH';link(sub.outputs['Vector'],dist.inputs[0])
    def calc(op,a,b):
        node=n('ShaderNodeMath');node.operation=op
        for i,v in enumerate((a,b)):
            if isinstance(v,(float,int)):node.inputs[i].default_value=v
            else:link(v,node.inputs[i])
        return node.outputs[0]
    d=calc('MULTIPLY',dist.outputs['Value'],2)
    radial=calc('MAXIMUM',0,calc('SUBTRACT',1,calc('MULTIPLY',d,d)))
    opacity=n('ShaderNodeAttribute');opacity.attribute_name='particle_alpha'
    factor=calc('MULTIPLY',calc('MULTIPLY',radial,radial),opacity.outputs['Fac'])
    col=n('ShaderNodeAttribute');col.attribute_name='particle_color'
    emission=n('ShaderNodeEmission');link(col.outputs['Color'],emission.inputs['Color'])
    emission.inputs['Strength'].default_value=1.8 if additive else 1.0
    transparent=n('ShaderNodeBsdfTransparent')
    mix=n('ShaderNodeMixShader');link(factor,mix.inputs[0]);link(transparent.outputs[0],mix.inputs[1]);link(emission.outputs[0],mix.inputs[2])
    out=n('ShaderNodeOutputMaterial');link(mix.outputs[0],out.inputs['Surface'])
    return mat

def build(world, rows):
    bpy=world.bpy
    # Replace only previous particle sprites; don't modify imported user geometry.
    for ob in getattr(world,'particle_sprites',[]):
        mesh=ob.data
        bpy.data.objects.remove(ob,do_unlink=True)
        if mesh.users==0:bpy.data.meshes.remove(mesh)
    world.particle_sprites=[]
    valid=clean(rows)
    if not valid:return
    q=world.sc.camera.matrix_world.to_quaternion()
    right=q@Vector((1,0,0));up=q@Vector((0,1,0))
    corners=[(-1,-1),(1,-1),(1,1),(-1,1)]
    for additive in (False,True):
        group=[row for row in valid if row[-1]==additive]
        if not group:continue
        vertices=[];faces=[];colors=[];alphas=[]
        for x,y,z,size,alpha,r,g,b,_ in group:
            pos=Vector((x,-z,y));i=len(vertices)
            for u,v in corners:
                vertices.append(pos+(right*u+up*v)*(size/2))
                colors.extend((r,g,b,1));alphas.append(alpha)
            faces.append((i,i+1,i+2,i+3))
        mesh=bpy.data.meshes.new("Particle sprites")
        mesh.from_pydata(vertices,[],faces);mesh.update()
        uv=mesh.uv_layers.new(name="UVMap")
        uv.data.foreach_set('uv',[v for _ in group for pair in [(0,0),(1,0),(1,1),(0,1)] for v in pair])
        ca=mesh.color_attributes.new(name='particle_color',type='FLOAT_COLOR',domain='POINT')
        ca.data.foreach_set('color',colors)
        at=mesh.attributes.new(name='particle_alpha',type='FLOAT',domain='POINT')
        at.data.foreach_set('value',alphas)
        mesh.materials.append(material(world,additive))
        ob=bpy.data.objects.new("Particle sprites",mesh);world.col.objects.link(ob)
        ob.visible_shadow=False;ob.visible_diffuse=False;ob.visible_glossy=False
        world.particle_sprites.append(ob)
