"""Layer-integrated procedural clouds in the native world shader.

A finite-thickness cloud deck is sampled at four heights instead of painting
one noisy flat plane. Extinction is integrated back-to-front and each layer's
sun-facing side gets a short directional optical-depth estimate. This is an
efficient single-scattering approximation, not a full scene volume simulator.
"""
import math

def atlas(world):
    from .cloud_atlas import build, SIZE
    import numpy as np
    old=getattr(world,"_cloud_atlas",None)
    if old is not None:return old
    image=world.bpy.data.images.new("cloud-density-atlas",width=SIZE,height=SIZE,alpha=True,float_buffer=False)
    image.colorspace_settings.name="Non-Color"
    image.alpha_mode="CHANNEL_PACKED"
    pixels=build().astype(np.float32)
    pixels *= 1/255
    image.pixels.foreach_set(pixels.ravel())
    image.update()
    world._cloud_atlas=image
    return image


def release(world):
    image=getattr(world,"_cloud_atlas",None)
    if image is not None and image.users==0:
        world.bpy.data.images.remove(image)
        world._cloud_atlas=None


def field(k, image, pos, layer):
    from .cloud_atlas import SPAN_KM
    uv=k.n("ShaderNodeVectorMath",operation="SCALE",inputs={0:pos,"Scale":1/SPAN_KM})
    tex=k.n("ShaderNodeTexImage",image=image,extension="REPEAT",interpolation="Linear",inputs={"Vector":uv.outputs[0]})
    if layer==3:return tex.outputs["Alpha"]
    rgb=k.n("ShaderNodeSeparateColor",mode="RGB",inputs={"Color":tex.outputs["Color"]})
    return rgb.outputs[("Red","Green","Blue")[layer]]


def attach(world,k,sky,cover,kind,el,az,power):
    d=k.n("ShaderNodeTexCoord").outputs["Generated"]
    sep=k.n("ShaderNodeSeparateXYZ",inputs={0:d})
    up=k.math("MAXIMUM",sep.outputs["Z"],.012)
    ray=k.n("ShaderNodeCombineXYZ",inputs={"X":k.math("DIVIDE",sep.outputs["X"],up),"Y":k.math("DIVIDE",sep.outputs["Y"],up)})
    move=k.n("ShaderNodeCombineXYZ");move.name="Cloud wind offset"
    horizon=k.ramp(sep.outputs["Z"],.025,.18)
    sun=(math.sin(math.radians(az))*math.cos(math.radians(el)),math.cos(math.radians(az))*math.cos(math.radians(el)),math.sin(math.radians(el)))
    threshold=.78-cover*.25
    # Daylight white, warm low sun and blue-gray shadow. Values are scene
    # linear radiance, not display RGB; the existing film response grades them.
    sunset=1-max(0,min(1,(el-3)/23))
    light=(12.0+sunset*3.8,13.1-sunset*3.2,14.2-sunset*7.4,1.)
    shade=(1.05+sunset*.28,1.55-sunset*.24,2.2-sunset*.65,1.)
    if kind=="overcast":light=(6.2,6.8,7.0,1.);shade=(2.0,2.5,3.0,1.)
    if kind=="night":light=(.45,.52,.7,1.);shade=(.16,.20,.34,1.)
    illumination=max(.12,.25+.75*max(0,min(2,power)))
    light=tuple(x*illumination for x in light[:3])+(1.,)
    shade=tuple(x*(.5+.5*illumination) for x in shade[:3])+(1.,)
    facing=k.n("ShaderNodeVectorMath",operation="DOT_PRODUCT",inputs={0:d,1:sun})
    glint=k.math("POWER",k.math("MAXIMUM",facing.outputs["Value"],0),14.)
    col=sky
    density_atlas=atlas(world)
    for layer,(h,weight) in enumerate(((3.15,.65),(2.6,.95),(2.05,1.),(1.5,.8))):
        # Metres are represented as km here. The layer has finite vertical
        # thickness; UVs therefore shift with height and billows overlap.
        scale=k.n("ShaderNodeVectorMath",operation="MULTIPLY_ADD",
                  inputs={0:ray.outputs[0],1:(h,h,0),2:move.outputs[0]})
        p=scale.outputs[0]
        altitude=(h-1.5)/1.65
        body=field(k,density_atlas,p,layer)
        low=threshold+altitude*altitude*.035-(1-weight)*.01
        den=k.ramp(body,low-.021,low+.031)
        den=k.math("MULTIPLY",den,weight)
        # Beer-Lambert extinction through the slab at grazing angles.
        optical=k.math("DIVIDE",k.math("MULTIPLY",den,-.89),k.math("MAXIMUM",up,.065))
        alpha=k.math("MULTIPLY",k.math("SUBTRACT",1,k.math("EXPONENT",optical)),horizon)
        # A short sample in the sun's direction gives the soft bright rims
        # and shaded bellies that an alpha noise overlay cannot represent.
        solar_up=max(.16,sun[2])
        # One additional lookup along the light ray: top slices sample
        # their neighboring billow, lower slices sample the overlying deck.
        distance=.55/solar_up if layer else .22
        shadow_p=k.n("ShaderNodeVectorMath",operation="ADD",inputs={0:p,1:(sun[0]*distance,sun[1]*distance,0)})
        shadow=k.ramp(field(k,density_atlas,shadow_p.outputs[0],max(0,layer-1)),low-.07,low+.10)
        visible=k.math("EXPONENT",k.math("MULTIPLY",shadow,-(.9+.65/solar_up)))
        edge=k.math("MULTIPLY",glint,k.math("SUBTRACT",1,den))
        lighting=k.math("ADD",k.math("ADD",k.math("MULTIPLY",visible,.66+.12*altitude),.16),k.math("MULTIPLY",edge,.27),clamp=True)
        colour=k.mix(lighting,shade,light)
        col=k.mix(alpha,col,colour)
    return col

def update(world,t,wind):
    from .ocean import value
    n=world.world.node_tree.nodes.get("Cloud wind offset")
    if n is not None:
        t=value(t,0,-1e7,1e7);wind=value(wind,0,0,100)
        n.inputs["X"].default_value=t*wind*.001
        n.inputs["Y"].default_value=t*wind*.0004
