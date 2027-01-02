"""World-anchored aeolian relief for the existing Desert ground setting.

The editor mirrors this numerical terrain in static/dunes.js. Geometry supplies
the silhouettes and shadowing; centimetre ripples and grains are material
detail, not millions of extra triangles. This is procedural terrain, not a scan.
"""
import math
from functools import lru_cache
import numpy as np

RINGS, SEGS = 132, 192

def smooth(a,b,x):
    u=np.clip((x-a)/(b-a),0,1)
    return u*u*(3-2*u)

def center(x,z):
    return math.floor(x/16+.5)*16, math.floor(z/16+.5)*16

def legacy_height(x,z,far):
    a=.925*x+.38*z
    b=-.38*x+.925*z
    warp=14*np.sin(b*.016)+5*np.sin(b*.048+np.sin(a*.009)*1.1)+2.2*np.sin(b*.103+a*.016)
    p=np.mod((a+warp)/52,1)
    f=np.where(p<.79,(p/.79)**1.26,(1-p)/.21)
    amp=4.3+1.6*np.sin(b*.011+np.sin(a*.007)*1.6)
    q=np.mod((a+3*np.sin(b*.066)-9)/27,1)
    small=np.where(q<.76,(q/.76)**1.13,(1-q)/.24)
    # Filter only detail too fine for distant geometry. Broad ridges remain.
    h=amp*(f-.43)*(1-smooth(220,650,far))+.8*(small-.45)*(1-smooth(100,330,far))
    h+=.8*np.sin(a*.005)+.45*np.sin(b*.008)
    h+=(3.2*np.sin(a*.013+1.6*np.sin(b*.008))+.9*np.sin(b*.017+a*.009))*smooth(180,650,far)
    return h*smooth(3,35,np.hypot(x,z))

def dune_profile(phase,height,spacing,windward=1.35,angle=27):
    # Reserve slope for overlapping scales; dry sand repose is ~32 degrees.
    crest=1-np.clip(height/(spacing*math.tan(math.radians(angle))),.14,.55)
    p=np.mod(phase,1)
    return np.where(p<crest,(p/crest)**windward,(1-p)/(1-crest))


def height(x,z,far):
    a=.925*x+.38*z;b=-.38*x+.925*z
    # Wind direction and ridge spacing change slowly across a connected
    # dune field. Compound dunes keep their large silhouettes at distance.
    warp=25*np.sin(b*.009)+9*np.sin(b*.027+np.sin(a*.005)*1.3)+3*np.sin(b*.066+a*.009)
    phase=(a+warp+14*np.sin(a*.004+b*.006))/112
    amp=12.5+5.5*np.sin(b*.005+a*.002)+3*np.sin(b*.013-a*.005)
    amp*=.77+.23*np.sin(a*.007+np.sin(b*.004)*1.6)
    primary=amp*(dune_profile(phase,amp,112)-.41)
    secondary_amp=.85+.35*np.sin(b*.045+a*.015)
    secondary=secondary_amp*(dune_profile((a+5*np.sin(b*.07)+.17*b-14)/31,secondary_amp,31,1.2,20)-.43)
    crest=1-np.clip(amp/(112*math.tan(math.radians(27))),.14,.55)
    p=np.mod(phase,1)
    lee=smooth(crest-.06,crest+.035,p)*(1-smooth(.92,1.,p))
    secondary*=1-.72*lee
    broad_amp=13+5*np.sin(b*.0024+a*.0013)
    broad_phase=(a+70*np.sin(b*.0028)+18*np.sin(b*.009))/530
    broad=broad_amp*(.5*np.sin(math.tau*broad_phase)+.16*np.sin(b*.012+a*.006))
    raw=primary*(1-smooth(350,1050,far))+secondary*(1-smooth(105,330,far))+broad
    # Maintain the existing close origin (where many saved camera/prop
    # layouts begin); larger terrain rolls into the surrounding scene.
    blend=smooth(18,145,np.hypot(x,z))
    return legacy_height(x,z,far)*(1-blend)+raw*blend


@lru_cache(maxsize=1)
def grid():
    r=.35*(1.055**np.arange(1,RINGS+1)-1)/.055
    a=np.arange(SEGS)*math.tau/SEGS
    x=np.concatenate(([0.],(r[:,None]*np.cos(a)).ravel()))
    z=np.concatenate(([0.],(r[:,None]*np.sin(a)).ravel()))
    far=np.concatenate(([0.],np.repeat(r,SEGS)))
    faces=[(0,1+(j+1)%SEGS,1+j) for j in range(SEGS)]
    for i in range(RINGS-1):
        row,nxt=1+i*SEGS,1+(i+1)*SEGS
        for j in range(SEGS):
            j2=(j+1)%SEGS
            faces.append((row+j,row+j2,nxt+j2,nxt+j))
    return x,z,far,faces

def surface(cx,cz):
    x,z,far,_=grid()
    x=x+cx;z=z+cz
    return np.stack([x,-z,height(x,z,far)],axis=1).astype(np.float32)

def material(world):
    from .world import Nodes,srgb
    m=world.bpy.data.materials.new("Aeolian sand")
    m.use_nodes=True
    k=Nodes(m.node_tree)
    geo=k.n("ShaderNodeNewGeometry");pos=geo.outputs["Position"]
    base=k.n("ShaderNodeRGB");base.name="Sand tint";base.outputs[0].default_value=srgb("#c69b6a")
    macro=k.noise(pos,.08,4,.6)
    grain=k.noise(pos,430,2,.65)
    color=k.n("ShaderNodeMixRGB",blend_type="MULTIPLY",inputs={0:.38,1:base.outputs[0]})
    k.l(k.mix(k.ramp(macro,.15,.85),(.56,.45,.33,1),(1,.94,.82,1)),color.inputs[2])
    # A wind-aligned phase, imperfect crests and smaller grains. Phase
    # modulation breaks the repetitive stripes of clean sine ripples.
    dot=k.n("ShaderNodeVectorMath",operation="DOT_PRODUCT",inputs={0:pos,1:(.925,-.38,0)})
    phase=k.math("ADD",k.math("MULTIPLY",dot.outputs["Value"],52.36),k.math("MULTIPLY",k.noise(pos,2.6,4,.68),14.))
    wave=k.math("POWER",k.math("ADD",k.math("MULTIPLY",k.math("SINE",phase),.5),.5),2.)
    ripple=k.math("MULTIPLY",wave,k.ramp(k.noise(pos,1.65,4,.62),.29,.72))
    ripple=k.math("ADD",ripple,k.math("MULTIPLY",k.noise(pos,17,3,.62),.18))
    # Avalanche-smoothed lee faces carry fewer wind ripples than the
    # windward approach. Keep the grain normal at millimetre scale.
    face=k.n("ShaderNodeVectorMath",operation="DOT_PRODUCT",inputs={0:geo.outputs["Normal"],1:(.925,-.38,0)})
    lee=k.ramp(face.outputs["Value"],.10,.55)
    ripple=k.math("MULTIPLY",ripple,k.math("SUBTRACT",1,k.math("MULTIPLY",lee,.82)))
    micro=k.n("ShaderNodeBump",inputs={"Strength":.5,"Distance":.00045,"Height":grain})
    bump=k.n("ShaderNodeBump",inputs={"Strength":.72,"Distance":.0032,"Height":ripple,"Normal":micro.outputs["Normal"]})
    sand=k.n("ShaderNodeBsdfPrincipled",inputs={"Base Color":color.outputs[0],"Roughness":.86,"IOR":1.46,"Specular IOR Level":.25,"Normal":bump.outputs["Normal"]})
    k.l(sand.outputs[0],k.n("ShaderNodeOutputMaterial").inputs["Surface"])
    return m

def clear(world):
    from . import resources
    ob=getattr(world,"_desert_object",None)
    if ob is not None:
        m=ob.data.materials[0]
        resources.remove_generated_meshes(world.bpy,[ob])
        if m.users==0:world.bpy.data.materials.remove(m)
        world._desert_object=None
    world.keys.pop("desert-grid",None)

def build(world,o,camera):
    from .world import srgb
    anchor=o.get("duneCenter")
    if isinstance(anchor,(tuple,list)) and len(anchor)==2:
        try:
            ax,az=map(float,anchor)
            if not math.isfinite(ax) or not math.isfinite(az) or max(abs(ax),abs(az))>1e7:raise ValueError()
            cx,cz=center(ax,az)
        except (TypeError,ValueError,OverflowError):
            cx,cz=center(float(camera[0]),float(camera[2]))
    else:
        cx,cz=center(float(camera[0]),float(camera[2]))
    ob=getattr(world,"_desert_object",None)
    if world.changed("desert-grid",[cx,cz]) or ob is None:
        coords=surface(cx,cz)
        if ob is None:
            from .flora import mesh_object
            ob=mesh_object(world.bpy,"Aeolian dunes",coords,grid()[3],collection=world.col,smooth=True)
            world._desert_object=ob
            ob.data.materials.append(material(world))
        else:
            ob.data.vertices.foreach_set("co",coords.ravel());ob.data.update();ob.update_tag(refresh={"DATA"})
    ob.data.materials[0].node_tree.nodes["Sand tint"].outputs[0].default_value=srgb(o.get("groundColor") or "#c69b6a")
