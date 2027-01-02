"""Authored sculpted terrain's masked, real-scale CC0 rock material.

Preserve imported glTF vertex colors and ordinary paint/snow/shore weights.
Use actual source texels for color, roughness and tiny rock relief only.
"""
from . import mountain_rock
import numpy as np


def _image(world):
    old=getattr(world,'_shaped_rock_tile',None)
    try:
        if old is not None and world.bpy.data.images.get(old.name)==old:
            return old
    except ReferenceError:
        pass
    data,_=mountain_rock.read()
    im=world.bpy.data.images.new('tile-shaped-land-rock-06',width=256,height=256,alpha=True,float_buffer=False)
    im.colorspace_settings.name='Non-Color';im.alpha_mode='CHANNEL_PACKED'
    pixels=data.astype(np.float32);pixels*=1/255;im.pixels.foreach_set(pixels.ravel());im.update()
    # Captured by scoped native import ownership; no global orphan purge.
    world._shaped_rock_tile=im
    return im


def dress(world,mat,b):
    if not mat.name.startswith('Riptide sculpted land surface'):
        return False
    attr=None
    for ob in world.props:
        if ob.type!='MESH' or not any(slot.material==mat for slot in ob.material_slots):
            continue
        weight_attr=next((a for a in ob.data.attributes if a.name.lower()=='_land_rock'),None)
        if weight_attr:
            values=np.empty(len(weight_attr.data),np.float32);weight_attr.data.foreach_get('value',values)
            # A photographic surface without authored rock paint needs no
            # additional rock image or shading nodes. Preserve exact albedo.
            if np.any(values>1e-6):attr=weight_attr.name;break
    if not attr:
        return False
    if mat.node_tree.nodes.get('Riptide rock microstructure'):
        return True
    base=b.inputs['Base Color']
    if not base.is_linked:
        return False
    source=base.links[0].from_socket
    k=world.nodes_of(mat)
    weight=k.n('ShaderNodeAttribute',attribute_name=attr).outputs['Fac']
    geo=k.n('ShaderNodeNewGeometry')
    pos=k.n('ShaderNodeVectorMath',operation='SCALE',inputs={0:geo.outputs['Position'],'Scale':1/1.5}).outputs[0]
    scan=k.n('ShaderNodeTexImage',image=_image(world),projection='BOX',projection_blend=.22,extension='REPEAT',interpolation='Linear',inputs={'Vector':pos})
    scan.name='Riptide rock microstructure'
    channels=k.n('ShaderNodeSeparateColor',mode='RGB',inputs={'Color':scan.outputs['Color']})
    mod=k.math('ADD',.45,k.math('MULTIPLY',channels.outputs['Red'],1.10))
    color=k.n('ShaderNodeMixRGB',blend_type='MULTIPLY',inputs={0:weight,1:source,2:mod}).outputs[0]
    k.l(color,base)
    rough=b.inputs['Roughness'];src=rough.links[0].from_socket if rough.is_linked else rough.default_value
    mix=k.n('ShaderNodeMix',data_type='FLOAT',clamp_factor=True,inputs={0:weight,2:src,3:k.math('ADD',.32,k.math('MULTIPLY',channels.outputs['Green'],.68))})
    k.l(mix.outputs[0],rough)
    bump=k.n('ShaderNodeBump',inputs={'Strength':weight,'Distance':.014,'Height':channels.outputs['Blue']})
    normal=b.inputs['Normal']
    if normal.is_linked:k.l(normal.links[0].from_socket,bump.inputs['Normal'])
    k.l(bump.outputs['Normal'],normal)
    return True
