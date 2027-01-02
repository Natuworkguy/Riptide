"""Layer-integrated procedural clouds in the native world shader.

A finite-thickness cloud deck is sampled at four heights instead of painting
one noisy flat plane. Extinction is integrated back-to-front and each layer's
sun-facing side gets a short directional optical-depth estimate. This is an
efficient single-scattering approximation, not a full scene volume simulator.
"""
import math

def attach(k,sky,cover,kind,el,az,power):
    d=k.n("ShaderNodeTexCoord").outputs["Generated"]
    sep=k.n("ShaderNodeSeparateXYZ",inputs={0:d})
    up=k.math("MAXIMUM",sep.outputs["Z"],.012)
    ray=k.n("ShaderNodeCombineXYZ",inputs={"X":k.math("DIVIDE",sep.outputs["X"],up),"Y":k.math("DIVIDE",sep.outputs["Y"],up)})
    move=k.n("ShaderNodeCombineXYZ");move.name="Cloud wind offset"
    horizon=k.ramp(sep.outputs["Z"],.014,.12)
    sun=(math.sin(math.radians(az))*math.cos(math.radians(el)),math.cos(math.radians(az))*math.cos(math.radians(el)),math.sin(math.radians(el)))
    threshold=.675-cover*.265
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
    for h,weight in ((3.15,.65),(2.6,.95),(2.05,1.),(1.5,.8)):
        # Metres are represented as km here. The layer has finite vertical
        # thickness; UVs therefore shift with height and billows overlap.
        scale=k.n("ShaderNodeVectorMath",operation="MULTIPLY_ADD",
                  inputs={0:ray.outputs[0],1:(h,h,0),2:move.outputs[0]})
        position=k.n("ShaderNodeVectorMath",operation="ADD",inputs={0:scale.outputs[0],1:(0,0,h*1.35)})
        p=position.outputs[0]
        broad=k.noise(p,.17,2,.57)
        cell=k.n("ShaderNodeTexVoronoi",feature="F1",distance="EUCLIDEAN",inputs={"Scale":.92,"Vector":p})
        billow=k.math("SUBTRACT",1,k.math("MULTIPLY",cell.outputs["Distance"],1.12),clamp=True)
        form=k.math("ADD",k.math("MULTIPLY",broad,.66),k.math("MULTIPLY",billow,.34))
        detail=k.noise(p,3.3,3,.64)
        body=k.math("ADD",form,k.math("MULTIPLY",k.math("SUBTRACT",detail,.5),.09))
        altitude=(h-1.5)/1.65
        weather=k.noise(p,.045,2,.6)
        body=k.math("ADD",body,k.math("MULTIPLY",k.math("SUBTRACT",weather,.5),.46 if kind!="overcast" else .16))
        low=threshold+altitude*altitude*.065-(1-weight)*.01
        den=k.ramp(body,low-.04,low+.045)
        den=k.math("MULTIPLY",den,weight)
        # Beer-Lambert extinction through the slab at grazing angles.
        optical=k.math("DIVIDE",k.math("MULTIPLY",den,-.89),k.math("MAXIMUM",up,.065))
        alpha=k.math("MULTIPLY",k.math("SUBTRACT",1,k.math("EXPONENT",optical)),horizon)
        # A short sample in the sun's direction gives the soft bright rims
        # and shaded bellies that an alpha noise overlay cannot represent.
        to_light=k.n("ShaderNodeVectorMath",operation="ADD",inputs={0:p,1:(sun[0]*.50,sun[1]*.50,max(.08,sun[2]*.5))})
        shadow_n=k.noise(to_light.outputs[0],.72,3,.61)
        shadow=k.ramp(shadow_n,low-.08,low+.14)
        visible=k.math("EXPONENT",k.math("MULTIPLY",shadow,-3.1))
        edge=k.math("MULTIPLY",glint,k.math("SUBTRACT",1,den))
        lighting=k.math("ADD",k.math("ADD",k.math("MULTIPLY",visible,.66+.2*altitude),.095),k.math("MULTIPLY",edge,.27),clamp=True)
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
