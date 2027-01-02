"""Bounded, world-anchored animated ocean geometry for native Cycles.

Seven gravity-wave components correspond to the editor's sea shader. A fixed
camera-relative concentric mesh samples an absolute world-space field; there
are no per-frame mesh allocations for ordinary waves or the authored breaker.
This models the ocean surface and effective deep-water body, not underwater
volume transport or a fluid simulator.
"""
from __future__ import annotations

import math
from functools import lru_cache

import numpy as np

WAVES = ((.8,.6,48.),(.95,-.31,27.),(.6,.8,15.),(.99,.1,8.3),
         (.4,-.92,4.6),(.86,.5,2.4),(.2,.98,1.3))
RINGS, SEGS = 172, 192
EARTH = 6371000.


def value(v, default=0., lo=-1e9, hi=1e9):
    try:
        f = float(v)
    except (TypeError, ValueError):
        f = default
    return max(lo, min(hi, f)) if math.isfinite(f) else default


def smooth(a, b, x):
    u = np.clip((x-a)/(b-a), 0, 1)
    return u*u*(3-2*u)


def components(x, z, t, amplitude, chop, distance):
    """Return height, horizontal displacement and crest compression (metres)."""
    h = np.zeros_like(x, dtype=np.float64)
    sx, sz, comp = h.copy(), h.copy(), h.copy()
    amplitude, chop = value(amplitude, .6, 0, 6), value(chop, .5, 0, 1.5)
    # Ensure combined horizontal displacement cannot fold the nonbreaking
    # grid over itself. A separate authored breaker can overturn.
    amps = [amplitude*(1-i*.22 if i<3 else .22*chop/(i-1)) for i in range(7)]
    steep = sum(.6*a*math.tau/w[2] for a,w in zip(amps,WAVES))
    q = min(.6, .6*.78/max(steep,1e-6))
    fade = 1-smooth(100,400,distance)
    for i,(dx,dz,wl) in enumerate(WAVES):
        k = math.tau/wl
        a = amps[i]*(1-smooth(wl*5,wl*12,distance))
        phase = k*(dx*x+dz*z)-math.sqrt(9.8*k)*t+i*1.7
        sp,cp = np.sin(phase),np.cos(phase)
        h += a*sp
        sx += dx*a*q*cp*fade
        sz += dz*a*q*cp*fade
        comp += q*a*k*sp
    if amplitude <= 1e-8 or chop <= 1e-8:
        foam = np.zeros_like(h)
    else:
        foam = smooth(.12,.45,comp)*smooth(.55,1.5,h/amplitude)*min(chop,1)
    return h,sx,sz,foam


@lru_cache(maxsize=1)
def grid():
    r = .25*(1.06**np.arange(1,RINGS+1)-1)/.06
    a = np.arange(SEGS)*math.tau/SEGS
    x = np.concatenate(([0.],(r[:,None]*np.cos(a)).ravel()))
    z = np.concatenate(([0.],(r[:,None]*np.sin(a)).ravel()))
    far = np.concatenate(([0.],np.repeat(r,SEGS)))
    faces = [(0,1+(j+1)%SEGS,1+j) for j in range(SEGS)]
    for i in range(RINGS-1):
        row, nxt = 1+i*SEGS, 1+(i+1)*SEGS
        for j in range(SEGS):
            j2=(j+1)%SEGS
            faces.append((row+j,row+j2,nxt+j2,nxt+j))
    return x,z,far,faces


def surface(cx, cz, t, o):
    x,z,far,_=grid()
    x=x+cx; z=z+cz
    h,sx,sz,foam=components(x,z,t,o.get("waves",.6),value(o.get("chop"),50,0,150)/100,far)
    # Local tangent plane under the camera: curvature is negligible near
    # props and becomes visible only at the distant horizon.
    h -= far*far/(2*EARTH)*smooth(500,1000,far)
    return np.stack([x+sx,-z-sz,h],axis=1).astype(np.float32),foam.astype(np.float32)


def cubic(p0,p1,p2,p3,t):
    return .5*(2*p1+(-p0+p2)*t+(2*p0-5*p1+4*p2-p3)*t*t+(-p0+3*p1-3*p2+p3)*t*t*t)


def profile(c,n,lip):
    f=np.linspace(0,1,n)
    if lip:
        length=.12+1.35*c; th=.15+1.95*c; rr=length/max(.05,th)
        ph=-.15+f*th
        return np.column_stack([-.12+rr*(np.sin(ph)+math.sin(.15)),
                                1+.04*c-rr*(np.cos(.15)-np.cos(ph)),f])
    p=np.array([[-3.4,-.12],[-1.7,.35],[-.7,.8],[-.12,1+.04*c],[.1-.06*c,.93],
                [.24-.14*c,.68],[.5-.18*c,.34],[1.,.04],[1.6,-.16]])
    u=f*(len(p)-1); i=np.minimum(len(p)-2,np.floor(u).astype(int))
    t=(u-i)[:,None]
    xy=cubic(p[np.maximum(0,i-1)],p[i],p[i+1],p[np.minimum(len(p)-1,i+2)],t)
    return np.column_stack([xy,f])


@lru_cache(maxsize=1)
def breaker_faces():
    faces=[]; base=0
    for rows in (44,22):
        for i in range(150):
            for j in range(rows-1):
                a=base+i*rows+j; b=a+rows
                faces.append((a,b,b+1,a+1))
        base+=151*rows
    return faces


def breaker(o):
    H=value(o.get("swell"),0,0,25); curl=value(o.get("curl"),.5,0,1)
    angle=math.radians(value(o.get("waveAngle"),0,-360,360))
    ca,sa=math.cos(angle),math.sin(angle)
    dist=value(o.get("waveDist"),45,-10000,10000)
    coords=[]; foams=[]; thins=[]
    for rows,lip in ((44,False),(22,True)):
        for i in range(151):
            x=i/150
            lump=1+.16*math.sin(x*13.1+1.3)+.08*math.sin(x*31.7+.4)
            height=max(.05,H*lump*(.18+.82*float(smooth(0,.85,x))**1.4)
                       *float(smooth(0,.06,x))*(1-float(smooth(.96,1,x))))
            c=max(0,min(1,curl*1.25+(x-.72)*.9+.1*math.sin(x*9.3)))
            pr=profile(c,rows,lip)
            u,v,f=pr.T; localx=(x-.72)*150; localz=u*height
            wx=ca*localx+sa*localz; wz=-sa*localx+ca*localz-dist
            coords.extend(zip(wx,-wz,v*height-.35))
            thin=.55+.45*f if lip else np.clip((v-.78)*1.4,0,.3)*np.where(u>-.3,1,.4)
            thin=np.asarray(thin)
            foam=np.clip((.2+.8*thin)*float(smooth(.15,.6,c))*(1 if lip else smooth(.55,.82,f)),0,1)
            thins.extend(thin);foams.extend(foam)
    return np.asarray(coords,np.float32),np.asarray(foams,np.float32),np.asarray(thins,np.float32)


def owned_objects(world):
    if not hasattr(world,"_ocean_objects"):
        world._ocean_objects={}
    return world._ocean_objects


def owned_materials(world):
    if not hasattr(world,"_ocean_materials"):
        world._ocean_materials={}
    return world._ocean_materials


def material(world, name, breaker_material=False):
    from .world import Nodes, srgb
    bpy=world.bpy
    materials=owned_materials(world)
    m=materials.get(name)
    if m is not None:
        return m
    m=bpy.data.materials.new(name);m.use_nodes=True
    materials[name]=m
    k=Nodes(m.node_tree)
    pos=k.n("ShaderNodeNewGeometry").outputs["Position"]
    foam=k.n("ShaderNodeAttribute",attribute_name="sea_foam").outputs["Fac"]
    noise=k.n("ShaderNodeTexNoise",noise_dimensions="4D",
              inputs={"Scale":2.7,"Detail":4,"Roughness":.63})
    noise.name="Sea ripples";k.l(pos,noise.inputs["Vector"])
    fine=k.n("ShaderNodeTexNoise",noise_dimensions="4D",
             inputs={"Scale":9.1,"Detail":2,"Roughness":.55})
    fine.name="Sea small ripples";k.l(pos,fine.inputs["Vector"])
    # Irregular directional wind ripples, not repeating sine stripes:
    # stretch independent noise fields along two different directions.
    direction=k.n("ShaderNodeVectorRotate",rotation_type="AXIS_ANGLE",
                  inputs={"Axis":(0,0,1),"Angle":.58})
    k.l(pos,direction.inputs["Vector"])
    stretch=k.n("ShaderNodeVectorMath",operation="MULTIPLY",inputs={1:(.35,3.6,1.)})
    k.l(direction.outputs[0],stretch.inputs[0])
    band=k.n("ShaderNodeTexNoise",noise_dimensions="4D",inputs={"Scale":3.8,"Detail":3,"Roughness":.56,"Distortion":.35})
    band.name="Sea wind train";k.l(stretch.outputs[0],band.inputs["Vector"])
    cross=k.n("ShaderNodeVectorRotate",rotation_type="AXIS_ANGLE",inputs={"Axis":(0,0,1),"Angle":-.9})
    k.l(pos,cross.inputs["Vector"])
    stretch2=k.n("ShaderNodeVectorMath",operation="MULTIPLY",inputs={1:(.6,3.1,1.)})
    k.l(cross.outputs[0],stretch2.inputs[0])
    band2=k.n("ShaderNodeTexNoise",noise_dimensions="4D",inputs={"Scale":6.2,"Detail":2,"Roughness":.6})
    band2.name="Sea cross ripples";k.l(stretch2.outputs[0],band2.inputs["Vector"])
    h=k.math("ADD",k.math("MULTIPLY",noise.outputs["Fac"],.62),k.math("MULTIPLY",fine.outputs["Fac"],.27))
    h=k.math("ADD",h,k.math("MULTIPLY",band.outputs["Fac"],.72))
    h=k.math("ADD",h,k.math("MULTIPLY",band2.outputs["Fac"],.28))
    bump=k.n("ShaderNodeBump",inputs={"Strength":.55,"Distance":.018})
    bump.name="Sea ripple height"
    k.l(h,bump.inputs["Height"])
    color=k.n("ShaderNodeRGB");color.name="Sea body colour";color.outputs[0].default_value=srgb("#0b4a46")
    rough=k.n("ShaderNodeValue");rough.name="Sea base roughness";rough.outputs[0].default_value=.036
    water=k.n("ShaderNodeBsdfPrincipled",inputs={"Metallic":0,"IOR":1.333,"Specular IOR Level":.5})
    k.l(k.math("ADD",rough.outputs[0],k.math("MULTIPLY",noise.outputs["Fac"],.025)),water.inputs["Roughness"])
    k.l(bump.outputs["Normal"],water.inputs["Normal"])
    if breaker_material:
        thin=k.n("ShaderNodeAttribute",attribute_name="sea_thin").outputs["Fac"]
        k.l(k.mix(k.math("MULTIPLY",thin,.7),color.outputs[0],srgb("#248b79")),water.inputs["Base Color"])
        k.l(k.math("MULTIPLY",thin,.55),water.inputs["Transmission Weight"])
    else:
        # Effective deep-water scattering: true Fresnel reflection of scene
        # and sky, not a transparent view through an unclosed sea surface.
        k.l(color.outputs[0],water.inputs["Base Color"])
    whites=k.n("ShaderNodeBsdfPrincipled",inputs={"Base Color":srgb("#e5ebdf"),"Roughness":.63,"IOR":1.333})
    k.l(bump.outputs["Normal"],whites.inputs["Normal"])
    # Whitecaps break into fine lace and droplets within the compression
    # mask. Broad bright sheets of painted foam are not convincing.
    cells=k.n("ShaderNodeTexVoronoi",distance="EUCLIDEAN",feature="DISTANCE_TO_EDGE",inputs={"Scale":18.})
    k.l(pos,cells.inputs["Vector"])
    lace=k.ramp(cells.outputs["Distance"],.12,.025)
    patch=k.ramp(k.noise(pos,2.3,4),.34,.68)
    tiny=k.ramp(k.noise(pos,14.,3),.37,.65)
    detail=k.math("MAXIMUM",k.math("MULTIPLY",lace,.82),k.math("MULTIPLY",tiny,.75))
    mottled=k.math("MULTIPLY",k.ramp(foam,.10,.60),k.math("MULTIPLY",patch,detail))
    mix=k.n("ShaderNodeMixShader")
    k.l(k.math("ADD",mottled,k.math("MULTIPLY",k.ramp(foam,.5,1.),.25),clamp=True),mix.inputs[0]);k.l(water.outputs[0],mix.inputs[1]);k.l(whites.outputs[0],mix.inputs[2])
    k.l(mix.outputs[0],k.n("ShaderNodeOutputMaterial").inputs["Surface"])
    return m


def update_material(m,o,t):
    from .world import srgb
    n=m.node_tree.nodes
    n["Sea body colour"].outputs[0].default_value=srgb(o.get("water") or "#0b4a46")
    chop=value(o.get("chop"),50,0,150)/100
    waves=value(o.get("waves"),.6,0,6)
    n["Sea base roughness"].outputs[0].default_value=.015+.024*min(chop,1.5)
    n["Sea ripple height"].inputs["Strength"].default_value=min(.7,.08+.32*chop+.12*waves) if chop or waves else 0
    n["Sea ripples"].inputs["W"].default_value=t*.17
    n["Sea small ripples"].inputs["W"].default_value=-t*.23
    n["Sea wind train"].inputs["W"].default_value=t*.29
    n["Sea cross ripples"].inputs["W"].default_value=-t*.4


def mesh(world,name,coords,faces,foam,thin=None):
    bpy=world.bpy;objects=owned_objects(world);ob=objects.get(name)
    if ob is None:
        me=bpy.data.meshes.new(name);me.from_pydata(coords.tolist(),[],faces);me.update()
        ob=bpy.data.objects.new(name,me);world.col.objects.link(ob)
        objects[name]=ob
        for p in me.polygons:p.use_smooth=True
        me.materials.append(material(world,name+"-material",thin is not None))
        me.attributes.new("sea_foam","FLOAT","POINT")
        if thin is not None:me.attributes.new("sea_thin","FLOAT","POINT")
    me=ob.data
    me.vertices.foreach_set("co",coords.ravel())
    me.attributes["sea_foam"].data.foreach_set("value",foam)
    if thin is not None:me.attributes["sea_thin"].data.foreach_set("value",thin)
    me.update();ob.update_tag(refresh={"DATA"})
    return ob


def remove_surface(world,name):
    from . import resources
    ob=owned_objects(world).pop(name,None)
    if ob is not None:
        resources.remove_generated_meshes(world.bpy,[ob])
    world.keys.pop(name,None)


def clear(world):
    # Directly tracked IDs, not name-prefix deletion: a user's imported
    # object or material can have the same name without belonging to us.
    for name in list(owned_objects(world)):
        remove_surface(world,name)
    for name,m in list(owned_materials(world).items()):
        world.keys.pop(m.name+"-state",None)
        if m.users==0:
            world.bpy.data.materials.remove(m)
        owned_materials(world).pop(name,None)


def set_material(world,ob,o,t):
    m=ob.data.materials[0]
    if world.changed(m.name+"-state",[o.get("water"),o.get("waves"),o.get("chop"),t]):
        update_material(m,o,t)


def build(world,o,camera,t):
    # Input camera position is in Riptide coordinates.
    cx,cz=float(camera[0]),float(camera[2]);t=value(t,0,-1e7,1e7)
    if world.changed("ocean-surface",[cx,cz,t,o.get("waves"),o.get("chop")]):
        co,foam=surface(cx,cz,t,o)
        ob=mesh(world,"ocean-surface",co,grid()[3],foam)
    else:
        ob=owned_objects(world)["ocean-surface"]
    set_material(world,ob,o,t)
    if value(o.get("swell"),0,0,25)>0:
        if world.changed("ocean-breaker",[o.get(k) for k in ("swell","curl","waveAngle","waveDist")]):
            co,foam,thin=breaker(o)
            br=mesh(world,"ocean-breaker",co,breaker_faces(),foam,thin)
        else:br=owned_objects(world)["ocean-breaker"]
        set_material(world,br,o,t)
    else:
        remove_surface(world,"ocean-breaker")
