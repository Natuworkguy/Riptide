"""Bounded, world-anchored animated ocean geometry for native Cycles.

Fifty-one directional gravity-wave components correspond to the editor's sea shader. A fixed
camera-relative concentric mesh samples an absolute world-space field; there
are no per-frame mesh allocations for ordinary waves or the authored breaker.
This models the ocean surface and effective deep-water body, not underwater
volume transport or a fluid simulator.
"""
from __future__ import annotations

import math
from functools import lru_cache

import numpy as np

# Direction, wavelength (m), spectral amplitude, wind-dependent flag, phase.
WAVES = (
    (0.96727077, 0.25374643, 43.29679, 0.46978967, 0, 0.61714099),
    (0.78848263, 0.61505702, 52.112935, 0.59562619, 0, 5.0753173),
    (0.74729194, 0.66449587, 58.36422, 0.36073135, 0, 5.38165347),
    (0.62374675, -0.78162651, 34.986869, 0.34674952, 0, 2.92983422),
    (0.72332276, -0.69051009, 40.234746, 0.43962885, 0, 2.87414959),
    (0.93101338, -0.36498504, 47.459626, 0.26625409, 0, 6.05937659),
    (0.95017602, 0.31171385, 27.514533, 0.29529636, 0, 5.02343539),
    (0.93807469, 0.34643307, 32.120041, 0.3743936, 0, 4.20035935),
    (0.81199733, 0.58366115, 36.778318, 0.22674542, 0, 2.4805675),
    (0.49265678, 0.87022371, 21.107364, 0.22818355, 0, 5.29738163),
    (0.34257513, 0.93949043, 24.144803, 0.28930415, 0, 0.30450123),
    (0.12461233, 0.99220551, 26.959666, 0.17521237, 0, 3.29782156),
    (0.95089409, -0.30951643, 16.622246, 0.19462715, 0, 5.26028168),
    (0.99956902, -0.02935591, 19.0138, 0.24675942, 0, 4.84834524),
    (0.99228105, 0.12400937, 21.506284, 0.14944585, 0, 3.46149064),
    (0.88317998, 0.46903425, 11.830936, 0.16107074, 0, 1.62786167),
    (0.69839089, 0.71571654, 14.190385, 0.20421469, 0, 1.14756329),
    (0.47659896, 0.87912083, 16.335883, 0.12367932, 0, 3.43968064),
    (0.42320571, -0.90603363, 9.344856, 0.1409369, 0, 2.68204325),
    (0.68303478, -0.73038585, 10.770435, 0.17868786, 0, 1.1360636),
    (0.80907419, -0.58770653, 12.58263, 0.10821941, 0, 3.65836218),
    (0.99986124, -0.01665864, 7.454139, 0.1073805, 0, 1.36965566),
    (0.95749898, 0.28843665, 8.352947, 0.13614313, 0, 0.27956936),
    (0.93144162, 0.36389079, 9.695976, 0.08245288, 0, 5.55620575),
    (0.10387475, 0.99459039, 5.688919, 0.08724665, 0, 2.80049233),
    (-0.2856175, 0.9583437, 6.707194, 0.11061629, 0, 4.43154552),
    (-0.38465887, 0.9230588, 7.654518, 0.06699297, 0, 3.8245357),
    (0.99538279, -0.09598486, 4.530141, 0.11274952, 1, 4.45910485),
    (0.97402033, 0.22646061, 5.32533, 0.14295029, 1, 2.55447926),
    (0.76519642, 0.64379689, 6.284049, 0.08657552, 1, 2.08196736),
    (0.84851793, -0.52916663, 3.613366, 0.090826, 1, 5.97517878),
    (0.91813381, -0.3962705, 4.239065, 0.1151544, 1, 4.37821691),
    (0.99837939, 0.05690866, 4.83528, 0.0697414, 1, 2.83595848),
    (0.90913299, 0.41650594, 2.90886, 0.07516635, 1, 5.97802417),
    (0.69740615, 0.71667612, 3.319531, 0.09530019, 1, 3.58890328),
    (0.44764452, 0.8942116, 3.948681, 0.05771702, 1, 1.4425586),
    (0.78722764, 0.61666251, 2.324231, 0.05888031, 1, 3.57522213),
    (0.45495798, 0.89051291, 2.746629, 0.07465182, 1, 4.39128255),
    (0.28396416, 0.95883489, 3.140888, 0.04521166, 1, 4.46724705),
    (0.32239243, -0.94660611, 1.751436, 0.04697897, 1, 6.09421687),
    (0.60801972, -0.79392192, 1.963318, 0.05956262, 1, 0.83795237),
    (0.93087599, -0.36533532, 2.335347, 0.03607314, 1, 5.85103679),
    (0.9570552, -0.28990575, 1.313734, 0.03758317, 1, 0.52044813),
    (0.9809555, 0.19423262, 1.464015, 0.0476501, 1, 1.14380177),
    (0.95228242, 0.30521829, 1.744865, 0.02885851, 1, 2.80189566),
    (0.4416563, 0.89718433, 1.055107, 0.02818738, 1, 2.4187111),
    (-0.02048157, 0.99979023, 1.181807, 0.03573757, 1, 1.87091793),
    (-0.31689923, 0.94845921, 1.357892, 0.02164388, 1, 5.54042298),
    (0.8511189, -0.52497297, 0.795629, 0.02192352, 1, 2.41993864),
    (0.94863077, -0.3163853, 0.918237, 0.02779589, 1, 6.17974855),
    (0.99088014, 0.13474621, 1.049816, 0.01683413, 1, 4.80093317),
)
RINGS, SEGS = 172, 192
RADIAL_START,RADIAL_GROWTH=.12,1.065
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
    x,z,distance=np.asarray(x),np.asarray(z),np.asarray(distance)
    h=np.zeros_like(x,dtype=np.float64)
    sx,sz,comp,prev_comp,prev_h,variance=h.copy(),h.copy(),h.copy(),h.copy(),h.copy(),h.copy()
    amplitude,chop=value(amplitude,.6,0,6),value(chop,.5,0,1.5)
    amps=[amplitude*w[3]*(chop if w[4] else 1.) for w in WAVES]
    # Bound horizontal compression even when all phases coincide.
    steep=sum(a*math.tau/w[2] for a,w in zip(amps,WAVES))
    q=min(.82,.78/max(steep,1e-6))
    fade=1-smooth(100,400,distance)
    ordered=distance.ndim==1 and distance.shape==x.shape==z.shape and np.all(distance[:-1]<=distance[1:])
    for i,(dx,dz,wl,_,__,initial) in enumerate(WAVES):
        # The native radial grid is ordered by distance. Do not evaluate
        # waves on its distant rings once their band has filtered out.
        cutoff=max(0,(wl*.48-RADIAL_START)/(RADIAL_GROWTH-1))
        active=slice(0,int(np.searchsorted(distance,cutoff))) if ordered else Ellipsis
        if ordered and active.stop==0:continue
        k=math.tau/wl;omega=math.sqrt(9.8*k)
        footprint=RADIAL_START+(RADIAL_GROWTH-1)*distance[active]
        a=amps[i]*(1-smooth(.22,.48,footprint/wl))
        if amplitude>1e-8:variance[active]+=.5*(a/amplitude)**2
        phase=k*(dx*x[active]+dz*z[active])-omega*t+initial
        sp,cp=np.sin(phase),np.cos(phase)
        harmonic=.45*a*np.minimum(k*a,.28)
        h[active]+=a*sp+harmonic*(2*sp*sp-1)
        sx[active]+=dx*a*q*cp*fade[active];sz[active]+=dz*a*q*cp*fade[active]
        comp[active]+=q*a*k*sp
        last=np.sin(phase+omega*.6)
        prev_comp[active]+=q*a*k*last
        prev_h[active]+=a*last+harmonic*(2*last*last-1)
    if amplitude>1e-8:
        h+=.075*min(amplitude,1.5)*np.clip((h/amplitude)**2-variance,-1.,3.)
        prev_h+=.075*min(amplitude,1.5)*np.clip((prev_h/amplitude)**2-variance,-1.,3.)
    if amplitude<=1e-8 or chop<=1e-8:
        foam=np.zeros_like(h)
    else:
        crest=smooth(.32,.72,comp/max(q,1e-8))*smooth(.55,1.65,h/amplitude)
        wake=smooth(.40,.80,prev_comp/max(q,1e-8))*smooth(.55,1.65,prev_h/amplitude)*.35
        foam=np.maximum(crest,wake)*min(chop*1.25,1.)
    return h,sx,sz,foam


@lru_cache(maxsize=1)
def grid():
    r=RADIAL_START*(RADIAL_GROWTH**np.arange(1,RINGS+1)-1)/(RADIAL_GROWTH-1)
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
    if breaker_material:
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
        capillary=k.n("ShaderNodeTexNoise",noise_dimensions="4D",inputs={"Scale":24.,"Detail":2,"Roughness":.64,"Distortion":.65})
        capillary.name="Sea capillary ripples";k.l(stretch2.outputs[0],capillary.inputs["Vector"])
        micro=k.n("ShaderNodeValue");micro.name="Sea micro strength";micro.outputs[0].default_value=.16
        h=k.math("ADD",h,k.math("MULTIPLY",capillary.outputs["Fac"],micro.outputs[0]))
        # A stochastic anisotropic gravity-capillary field avoids a repeating
        # two-sine interference grid across the reflective surface. One Bump
        # node evaluates the combined surface once instead of nested derivatives.
        bump=k.n("ShaderNodeBump",inputs={"Strength":.55,"Distance":.025})
        bump.name="Sea ripple height"
        k.l(h,bump.inputs["Height"])
        rough_field=noise.outputs["Fac"]
    else:
        # Two continuously advected height fields, generated once and shared
        # with WebGL. No per-ray 4D multi-octave procedural derivative stack.
        from . import foam_atlas
        atlas=foam_atlas.image(world)
        def field(name,offset,channel):
            drift=k.n("ShaderNodeVectorMath",operation="ADD",inputs={0:pos,1:offset});drift.name=name+" drift"
            uv=k.n("ShaderNodeVectorMath",operation="SCALE",inputs={0:drift.outputs[0],"Scale":1/foam_atlas.SPAN}).outputs[0]
            tex=k.n("ShaderNodeTexImage",image=atlas,extension="REPEAT",interpolation="Linear",inputs={"Vector":uv});tex.name=name
            if channel=="Alpha":return tex.outputs["Alpha"]
            return k.n("ShaderNodeSeparateColor",mode="RGB",inputs={"Color":tex.outputs["Color"]}).outputs[channel]
        wind=field("Sea ripples",(0,0,0),"Blue")
        cross=field("Sea capillary ripples",(0,0,0),"Alpha")
        micro=k.n("ShaderNodeValue");micro.name="Sea micro strength";micro.outputs[0].default_value=.16
        h=k.math("ADD",k.math("MULTIPLY",wind,.68),k.math("MULTIPLY",cross,micro.outputs[0]))
        rough_field=wind
        bump=k.n("ShaderNodeBump",inputs={"Strength":.55,"Distance":.018});bump.name="Sea ripple height"
        k.l(h,bump.inputs["Height"])
    color=k.n("ShaderNodeRGB");color.name="Sea body colour";color.outputs[0].default_value=srgb("#0b4a46")
    rough=k.n("ShaderNodeValue");rough.name="Sea base roughness";rough.outputs[0].default_value=.036
    water=k.n("ShaderNodeBsdfPrincipled",inputs={"Metallic":0,"IOR":1.333,"Specular IOR Level":.5})
    k.l(k.math("ADD",rough.outputs[0],k.math("MULTIPLY",rough_field,.025)),water.inputs["Roughness"])
    k.l(bump.outputs["Normal"],water.inputs["Normal"])
    if breaker_material:
        thin=k.n("ShaderNodeAttribute",attribute_name="sea_thin").outputs["Fac"]
        k.l(k.mix(k.math("MULTIPLY",thin,.7),color.outputs[0],srgb("#248b79")),water.inputs["Base Color"])
        k.l(k.math("MULTIPLY",thin,.55),water.inputs["Transmission Weight"])
    else:
        # Effective deep-water scattering: true Fresnel reflection of scene
        # and sky, not a transparent view through an unclosed sea surface.
        crest=k.n("ShaderNodeAttribute",attribute_name="sea_crest").outputs["Fac"]
        lighter=k.n("ShaderNodeMixRGB",blend_type="MULTIPLY",inputs={0:k.math("MULTIPLY",crest,.55),1:color.outputs[0],2:(1.38,1.85,1.72,1)})
        k.l(lighter.outputs[0],water.inputs["Base Color"])
    whites=k.n("ShaderNodeBsdfDiffuse",inputs={"Color":srgb("#e5ebdf"),"Roughness":.63})
    # The whitewater mask comes from resolved crest compression. At the
    # centimetre scale, bubbles are stretched, displaced and torn by wind
    # shear; a naked Voronoi edge shader produces conspicuously regular cells.
    drift=k.n("ShaderNodeVectorMath",operation="ADD",inputs={0:pos,1:(0,0,0)})
    drift.name="Sea foam drift"
    dp=drift.outputs[0]
    if breaker_material:
        cells=k.n("ShaderNodeTexVoronoi",distance="EUCLIDEAN",feature="DISTANCE_TO_EDGE",inputs={"Scale":18.})
        k.l(dp,cells.inputs["Vector"])
        lace=k.ramp(cells.outputs["Distance"],.12,.025)
        patch=k.ramp(k.noise(dp,1.6,4),.34,.68)
        tiny=k.ramp(k.noise(dp,14.,3),.37,.65)
        detail=k.math("MAXIMUM",k.math("MULTIPLY",lace,.82),k.math("MULTIPLY",tiny,.75))
        mottled=k.math("MULTIPLY",k.ramp(foam,.06,.48),k.math("MULTIPLY",k.math("ADD",.35,k.math("MULTIPLY",patch,.65)),k.math("ADD",.45,k.math("MULTIPLY",detail,.55))))
        core=k.math("MULTIPLY",k.ramp(foam,.22,.52),k.math("ADD",.62,k.math("MULTIPLY",patch,.38)))
    else:
        # Cached scalar tile holds irregular warped strands and coverage,
        # while actual crest compression still controls where foam exists.
        # This avoids repeatedly evaluating costly 3D noise derivatives.
        from . import foam_atlas
        uv=k.n("ShaderNodeVectorMath",operation="SCALE",inputs={0:dp,"Scale":1/foam_atlas.SPAN}).outputs[0]
        tex=k.n("ShaderNodeTexImage",image=foam_atlas.image(world),extension="REPEAT",interpolation="Linear",inputs={"Vector":uv})
        channels=k.n("ShaderNodeSeparateColor",mode="RGB",inputs={"Color":tex.outputs["Color"]})
        detail=channels.outputs["Red"];patch=channels.outputs["Green"]
        mottled=k.math("MULTIPLY",k.ramp(foam,.29,.73),k.math("MULTIPLY",k.math("ADD",.10,k.math("MULTIPLY",patch,.90)),detail))
        core=k.math("MULTIPLY",k.ramp(foam,.85,.995),k.math("MULTIPLY",patch,.23))
        foam_bump=k.n("ShaderNodeBump",inputs={"Strength":.45,"Distance":.0012,"Height":detail})
        k.l(foam_bump.outputs[0],whites.inputs["Normal"])
    mix=k.n("ShaderNodeMixShader")
    k.l(k.math("MAXIMUM",mottled,core),mix.inputs[0]);k.l(water.outputs[0],mix.inputs[1]);k.l(whites.outputs[0],mix.inputs[2])
    k.l(mix.outputs[0],k.n("ShaderNodeOutputMaterial").inputs["Surface"])
    return m


def update_material(m,o,t):
    from .world import srgb
    n=m.node_tree.nodes
    n["Sea body colour"].outputs[0].default_value=srgb(o.get("water") or "#0b4a46")
    chop=value(o.get("chop"),50,0,150)/100
    waves=value(o.get("waves"),.6,0,6)
    n["Sea base roughness"].outputs[0].default_value=.017+.068*min(chop,1.5)
    n["Sea ripple height"].inputs["Strength"].default_value=min(.85,.10+.38*chop+.15*waves) if chop or waves else 0
    if n.get("Sea ripples drift") is not None:
        n["Sea ripples drift"].inputs[1].default_value=(t*.30,-t*.20,0)
        n["Sea capillary ripples drift"].inputs[1].default_value=(-t*.22,t*.35,0)
    else:
        n["Sea ripples"].inputs["W"].default_value=t*.17
        n["Sea small ripples"].inputs["W"].default_value=-t*.23
        n["Sea wind train"].inputs["W"].default_value=t*.29
        n["Sea cross ripples"].inputs["W"].default_value=-t*.4
        n["Sea capillary ripples"].inputs["W"].default_value=t*.75
    n["Sea micro strength"].outputs[0].default_value=min(.25,.075+.14*chop) if chop or waves else 0
    n["Sea foam drift"].inputs[1].default_value=(t*.16,t*.06,0)


def mesh(world,name,coords,faces,foam,thin=None,crest=None):
    bpy=world.bpy;objects=owned_objects(world);ob=objects.get(name)
    if ob is None:
        from .flora import mesh_object
        ob=mesh_object(bpy,name,coords,faces,collection=world.col,smooth=True)
        objects[name]=ob;me=ob.data
        me.materials.append(material(world,name+"-material",thin is not None))
        me.attributes.new("sea_foam","FLOAT","POINT")
        if thin is not None:me.attributes.new("sea_thin","FLOAT","POINT")
        if crest is not None:me.attributes.new("sea_crest","FLOAT","POINT")
    me=ob.data
    me.vertices.foreach_set("co",coords.ravel())
    me.attributes["sea_foam"].data.foreach_set("value",foam)
    if thin is not None:me.attributes["sea_thin"].data.foreach_set("value",thin)
    if crest is not None:me.attributes["sea_crest"].data.foreach_set("value",crest)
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
    from . import foam_atlas
    foam_atlas.release(world)


def set_material(world,ob,o,t):
    m=ob.data.materials[0]
    if world.changed(m.name+"-state",[o.get("water"),o.get("waves"),o.get("chop"),t]):
        update_material(m,o,t)


def build(world,o,camera,t):
    # Input camera position is in Riptide coordinates.
    cx,cz=float(camera[0]),float(camera[2]);t=value(t,0,-1e7,1e7)
    if world.changed("ocean-surface",[cx,cz,t,o.get("waves"),o.get("chop")]):
        co,foam=surface(cx,cz,t,o)
        crest=smooth(.1,1.35,co[:,2]/max(.05,value(o.get("waves"),.6,0,6))).astype(np.float32)
        ob=mesh(world,"ocean-surface",co,grid()[3],foam,crest=crest)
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
