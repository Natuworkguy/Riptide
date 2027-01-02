"""Wind-swept wheat in native Cycles: bounded instances, not copied meshes.

Plants are placed in an absolute world lattice with hashed jitter and a
camera-centred density/LOD envelope. The small shared source meshes have
different ear/leaf shapes and phase-bent stems. A field is not a flat floor.
"""
from __future__ import annotations
import math
import numpy as np
from . import flora, resources

PHASES=8
LEVELS=((0.,14.,.23),(11.,43.,.48),(38.,115.,1.15))

def smooth(a,b,x):
    u=np.clip((x-a)/(b-a),0,1)
    return u*u*(3-2*u)

def hash2(x,z,seed):
    # All calculations modulo unsigned 32 bits, deterministic for negatives.
    x=np.asarray(x,dtype=np.int64).astype(np.uint32)
    z=np.asarray(z,dtype=np.int64).astype(np.uint32)
    h=x*np.uint32(0x9e3779b1)^z*np.uint32(0x85ebca77)^np.uint32(seed)
    h ^= h >> np.uint32(16);h*=np.uint32(0x7feb352d)
    h ^= h >> np.uint32(15);h*=np.uint32(0x846ca68b);h ^= h>>np.uint32(16)
    return h.astype(np.float64)/4294967296.

def center(x,z):
    return math.floor(x/8+.5)*8,math.floor(z/8+.5)*8

def terrain_height(x,z):
    r=np.hypot(x,z)
    return .5*smooth(5,35,r)*(1.5*np.sin(x*.015+z*.013)+1.05*np.sin(z*.025+.75*np.sin(x*.011))+.4*np.sin(x*.065+z*.042))

def terrain_coords(cx,cz,share=0.,height=.9):
    from .desert import grid
    x,z,far,_=grid();x=x+cx;z=z+cz
    canopy=smooth(42,100,far)*min(1,share*1.6)*height*(.59+.09*np.sin(x*.47+z*.25)*np.cos(z*.43))
    return np.stack([x,-z,terrain_height(x,z)+canopy],axis=1).astype(np.float32)

def points(cx,cz,share,height,lod):
    inner,outer,step=LEVELS[lod]
    xx,zz=np.meshgrid(np.arange(math.floor((cx-outer)/step),math.ceil((cx+outer)/step)+1),
                      np.arange(math.floor((cz-outer)/step),math.ceil((cz+outer)/step)+1))
    i,j=xx.ravel(),zz.ravel()
    x=(i+.12+.76*hash2(i,j,11+lod))*step
    z=(j+.12+.76*hash2(i,j,29+lod))*step
    r=np.hypot(x-cx,z-cz)
    cover=(1-smooth(outer-4,outer,r))*(smooth(inner,inner+3,r) if lod else 1)
    # The source scene has a 3.5m opening for props at its origin; keep it.
    patch=.8+.2*np.sin(x*.29+1.2*np.sin(z*.16))*np.cos(z*.23)
    keep=(np.hypot(x,z)>3.5)&(hash2(i,j,89+lod)<cover*share*patch)
    i,j,x,z=i[keep],j[keep],x[keep],z[keep]
    h=height*(.76+.32*hash2(i,j,49+lod))*(.95+.07*np.sin(x*.26+z*.12))
    # Eight phase groups follow a spatial wind wave, while local jitter
    # prevents one uniform rocking carpet.
    angle=(x*1.16+z*.78+.7*hash2(i,j,117))%math.tau
    which=np.floor(angle/math.tau*PHASES).astype(np.int32)
    rot=np.column_stack([(.5-hash2(i,j,111))*.12,(.5-hash2(i,j,112))*.12,np.zeros(len(x))])
    return np.column_stack([x,-z,terrain_height(x,z)]),rot,h,which

def plant(lod,seed):
    rng=np.random.default_rng(seed)
    v=[];f=[];m=[]
    def poly(pts,faces,mat):
        start=len(v);v.extend(pts);f.extend([[start+i for i in face] for face in faces]);m.extend([mat]*len(faces))
    def rings(zs,rs,sides,mat):
        pts=[(r*math.cos(a*math.tau/sides),r*math.sin(a*math.tau/sides),z) for z,r in zip(zs,rs) for a in range(sides)]
        faces=[(i*sides+a,i*sides+(a+1)%sides,(i+1)*sides+(a+1)%sides,(i+1)*sides+a) for i in range(len(zs)-1) for a in range(sides)]
        faces.append(tuple(range((len(zs)-1)*sides,len(zs)*sides)))
        poly(pts,faces,mat)
    sides=4 if lod==0 else 3
    rings((0,.38,.72,.87),(.0044,.0037,.0026,.0019),sides,0)
    head=float(.82+rng.uniform(-.025,.025))
    if lod==0:
        # Alternating spikelets are true little grain volumes, with separated
        # feather tips and awns. The stalk owns its own material.
        for row in range(7):
            z=head+row*.018
            radius=.017*math.sin(math.pi*(row+1)/8)**.55
            for side in range(3):
                a=side*math.tau/3+row*.77+seed
                d=np.array([math.cos(a),math.sin(a),0.]);n=np.array([-math.sin(a),math.cos(a),0.])
                c=d*radius+np.array([0,0,z])
                pts=[c+d*.010,c-d*.006,c+n*.006,c-n*.006,c+[0,0,.019],c-[0,0,.012]]
                poly(pts,[(0,2,4),(2,1,4),(1,3,4),(3,0,4),(2,0,5),(1,2,5),(3,1,5),(0,3,5)],1)
                tip=c+d*.006+np.array([0,0,.013])
                poly([tip-n*.00065,tip+n*.00065,tip+d*.012+np.array([0,0,.047])],[(0,1,2)],1)
        rings((head-.025,head+.05,head+.145),(.004,.011,.001),5,1)
    else:
        rings((head-.018,head+.025,head+.092,head+.143),(.006,.019,.016,.001),4 if lod==1 else 3,1)
    for i in range(2 if lod<2 else 1):
        a=seed*1.1+i*2.6;d=np.array([math.cos(a),math.sin(a),0.]);n=np.array([-d[1],d[0],0.])
        root=np.array([0.,0.,.30+i*.22])
        pts=[root-n*.004,root+n*.004,root+d*.085+[0,0,.12]-n*.014,root+d*.085+[0,0,.12]+n*.014,
             root+d*.18+[0,0,.065]]
        poly(pts,[(0,1,3,2),(2,3,4)],0)
    return np.asarray(v,np.float32),f,np.asarray(m,np.int32)

def clump(lod,seed):
    # A realistic crop is dozens of stems per square metre, not isolated
    # decorative blades. Share a small tuft prototype instead of copying
    # individual kernels into the world mesh for every planted stem.
    rng=np.random.default_rng(seed+931)
    count=(6,7,8)[lod]
    radius=(.095,.21,.51)[lod]
    coords=[];faces=[];mats=[];offset=0
    for stem in range(count):
        co,ff,mi=plant(lod,seed*13+stem)
        a=rng.uniform(0,math.tau);r=radius*math.sqrt((stem+.4)/count)
        theta=rng.uniform(0,math.tau);c,s=math.cos(theta),math.sin(theta)
        co[:, :2]=co[:, :2]@np.array([[c,s],[-s,c]],np.float32)
        co[:,0]+=r*math.cos(a);co[:,1]+=r*math.sin(a)
        co[:,2]*=rng.uniform(.82,1.1)
        coords.append(co);faces.extend([[offset+v for v in f] for f in ff]);mats.extend(mi)
        offset+=len(co)
    return np.concatenate(coords),faces,np.asarray(mats,np.int32)

def material(world,name,ear):
    from .world import Nodes,srgb
    m=world.bpy.data.materials.new(name);m.use_nodes=True
    k=Nodes(m.node_tree)
    base=k.n("ShaderNodeRGB");base.name="Crop colour";base.outputs[0].default_value=srgb("#c9a45a")
    pos=k.n("ShaderNodeNewGeometry").outputs["Position"]
    noise=k.noise(pos,4.3,3,.63)
    multiplier=k.mix(k.ramp(noise,.18,.8),(.54,.39,.19,1) if not ear else (.76,.61,.36,1),(1.05,1.05,.91,1) if not ear else (1.16,1.08,.88,1))
    col=k.n("ShaderNodeMixRGB",blend_type="MULTIPLY",inputs={0:1.,1:base.outputs[0],2:multiplier})
    bsdf=k.n("ShaderNodeBsdfPrincipled",inputs={"Base Color":col.outputs[0],"Roughness":.76 if ear else .69,"Specular IOR Level":.32})
    tr=k.n("ShaderNodeBsdfTranslucent",inputs={"Color":col.outputs[0]})
    blend=k.n("ShaderNodeMixShader",inputs={0:.2 if ear else .32,1:bsdf.outputs[0],2:tr.outputs[0]})
    k.l(blend.outputs[0],k.n("ShaderNodeOutputMaterial").inputs["Surface"])
    return m

def ground_material(world):
    from .world import Nodes,srgb
    m=world.bpy.data.materials.new("Field soil");m.use_nodes=True;k=Nodes(m.node_tree)
    pos=k.n("ShaderNodeNewGeometry").outputs["Position"]
    soil=k.n("ShaderNodeRGB");soil.name="Soil colour";soil.outputs[0].default_value=srgb("#796447")
    plant=k.n("ShaderNodeRGB");plant.name="Far crop colour";plant.outputs[0].default_value=srgb("#c9a45a")
    detail=k.noise(pos,6,4,.7)
    cam=k.n("ShaderNodeCameraData").outputs["View Distance"]
    coverage=k.n("ShaderNodeValue");coverage.name="Crop coverage";coverage.outputs[0].default_value=.65
    f=k.math("MULTIPLY",k.ramp(cam,30,125),coverage.outputs[0])
    col=k.mix(f,soil.outputs[0],k.mix(.57,plant.outputs[0],srgb("#644822")))
    worn=k.n("ShaderNodeMixRGB",blend_type="MULTIPLY",inputs={0:.6,1:col,2:k.mix(k.ramp(detail,.1,.9),(.27,.20,.12,1),(.82,.75,.59,1))})
    bump=k.n("ShaderNodeBump",inputs={"Strength":.5,"Distance":.015,"Height":k.noise(pos,55,3,.65)})
    p=k.n("ShaderNodeBsdfPrincipled",inputs={"Base Color":worn.outputs[0],"Roughness":.9,"Normal":bump.outputs["Normal"]})
    k.l(p.outputs[0],k.n("ShaderNodeOutputMaterial").inputs["Surface"])
    return m

def owned(world):
    if not hasattr(world,"_field"):
        world._field={"sources":[],"scatters":[],"materials":[],"ground":None}
    return world._field

def free_scatter(world):
    data=owned(world)
    for ob,group,ng in data["scatters"]:
        resources.remove_generated_meshes(world.bpy,[ob])
        if ng.users==0:world.bpy.data.node_groups.remove(ng)
        world.bpy.data.collections.remove(group,do_unlink=True)
    data["scatters"].clear()

def clear(world):
    data=owned(world);free_scatter(world)
    resources.remove_generated_meshes(world.bpy,[o for o,_,_ in data["sources"]]+([data["ground"]] if data["ground"] else []))
    for m in data["materials"]:
        if m.users==0:world.bpy.data.materials.remove(m)
    data.update(sources=[],materials=[],ground=None)
    for key in ("field-layout","field-wind"):world.keys.pop(key,None)

def init(world,data):
    bpy=world.bpy
    mats=[material(world,"Wheat stems",False),material(world,"Wheat ears",True),ground_material(world)]
    data["materials"]=mats
    from .desert import grid
    me=bpy.data.meshes.new("Field soil")
    me.from_pydata(terrain_coords(0,0).tolist(),[],grid()[3]);me.update()
    for p in me.polygons:p.use_smooth=True
    ob=bpy.data.objects.new("Field soil",me);world.col.objects.link(ob);me.materials.append(mats[2]);data["ground"]=ob
    for lod in range(3):
        for phase in range(PHASES):
            co,faces,mi=clump(lod,phase+16*lod)
            ob=flora.mesh_object(bpy,f"Wheat source {lod}-{phase}",co,faces,collection=world.lib,smooth=True)
            for mat in mats[:2]:ob.data.materials.append(mat)
            ob.data.polygons.foreach_set("material_index",mi)
            data["sources"].append((ob,co,phase))

def build(world,o,camera,t,duration):
    from .world import srgb
    data=owned(world)
    if data["ground"] is None:init(world,data)
    from .ocean import value
    share=value(o.get("grass"),60,0,100)/100
    height=value(o.get("grassH"),.9,.05,4)
    t=value(t,0,-1e7,1e7);duration=value(duration,0,0,1e7)
    cx,cz=center(float(camera[0]),float(camera[2]))
    if world.changed("field-layout",[cx,cz,share,height]):
        free_scatter(world)
        ground=data["ground"];ground.data.vertices.foreach_set("co",terrain_coords(cx,cz,share,height).ravel());ground.data.update();ground.update_tag(refresh={"DATA"})
        for lod in range(3):
            places,rot,scale,which=points(cx,cz,share,height,lod)
            if not len(places):continue
            ob=world.scatter(f"Wheat level {lod}",[x[0] for x in data["sources"][lod*PHASES:(lod+1)*PHASES]],places,rot,scale,which)
            ng=ob.modifiers[0].node_group
            group=next(n.inputs["Collection"].default_value for n in ng.nodes if n.bl_idname=="GeometryNodeCollectionInfo")
            data["scatters"].append((ob,group,ng))
    wind=value(o.get("sway",o.get("wind",0)),0,0,100)
    f1,f2=1.7,3.1
    if o.get("swayLoop") and duration>0:
        f1=math.tau*max(1,math.floor(f1*duration/math.tau+.5))/duration
        f2=math.tau*max(1,math.floor(f2*duration/math.tau+.5))/duration
    if world.changed("field-wind",[wind,t,f1,f2]):
        for ob,rest,phase in data["sources"]:
            ph=phase*math.tau/PHASES
            bend=wind*.018*(math.sin(t*f1+ph)*.6+math.sin(t*f2+ph*2.7)*.25)
            co=rest.copy();co[:,0]+=bend*co[:,2]**2;co[:,1]-=.4*bend*co[:,2]**2
            ob.data.vertices.foreach_set("co",co.ravel());ob.data.update();ob.update_tag(refresh={"DATA"})
    for m in data["materials"][:2]:m.node_tree.nodes["Crop colour"].outputs[0].default_value=srgb(o.get("plants") or "#c9a45a")
    n=data["materials"][2].node_tree.nodes
    n["Soil colour"].outputs[0].default_value=srgb(o.get("groundColor") or "#796447")
    n["Far crop colour"].outputs[0].default_value=srgb(o.get("plants") or "#c9a45a")
    n["Crop coverage"].outputs[0].default_value=min(1,share*1.55)
