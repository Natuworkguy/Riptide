"""Render the editor's real shallow-liquid state in Cycles.

The wire format is bounded, fixed-size numeric data. The native worker does
not simulate a different fluid or bake a picture: it builds a retained bed
mesh and a closed, clipped water/mud/lava surface from the actual time slice.
"""
from __future__ import annotations
import base64
import hashlib
import math
import zlib
from functools import lru_cache
import numpy as np

N=200
CELL=.25
SIZE=N*CELL
LIMIT=.0015
KINDS={"water","mud","lava"}


def decode(payload):
    if not isinstance(payload,dict) or payload.get("version")!=1 or payload.get("n")!=N or payload.get("cell")!=CELL:
        raise ValueError("Invalid native liquid patch")
    kind=payload.get("kind")
    if not isinstance(kind,str) or kind not in KINDS:raise ValueError("Invalid liquid kind")
    def finite(v,low,high):
        try:f=float(v)
        except (TypeError,ValueError,OverflowError) as e:raise ValueError("Invalid liquid coordinate") from e
        if not math.isfinite(f) or not low<=f<=high:raise ValueError("Invalid liquid coordinate")
        return f
    x0,z0=finite(payload.get("x0"),-1e5,1e5),finite(payload.get("z0"),-1e5,1e5)
    def array(name,dtype,count):
        item=np.dtype(dtype).itemsize;size=count*item
        text=payload.get(name)
        if not isinstance(text,str) or len(text)!=4*((size+2)//3):raise ValueError("Invalid liquid data length")
        try:raw=base64.b64decode(text,validate=True)
        except Exception as e:raise ValueError("Invalid liquid data encoding") from e
        if len(raw)!=size:raise ValueError("Invalid liquid array")
        return np.frombuffer(raw,dtype=dtype)
    encoding=payload.get("encoding")
    if encoding=="deflate-f32-u8":
        count=N*N;expected=count*12
        text=payload.get("data")
        if not isinstance(text,str) or len(text)>4*((expected+4096+2)//3):
            raise ValueError("Invalid compressed liquid length")
        try:
            compressed=base64.b64decode(text,validate=True)
            decoder=zlib.decompressobj()
            raw=decoder.decompress(compressed,expected+1)
            if len(raw)!=expected or not decoder.eof or decoder.unused_data or decoder.unconsumed_tail:
                raise ValueError("Invalid decompressed liquid length")
        except (ValueError,zlib.error) as e:
            raise ValueError("Invalid compressed liquid data") from e
        bed=np.frombuffer(raw,dtype="<f4",count=count)
        depth=np.frombuffer(raw,dtype="<f4",offset=count*4,count=count)
        extra=np.frombuffer(raw,dtype=np.uint8,offset=count*8,count=count*4).reshape(-1,4)
    elif encoding is None:
        bed=array("bed","<f4",N*N)
        depth=array("depth","<f4",N*N)
        extra=array("extra",np.uint8,N*N*4).reshape(-1,4)
    else:
        raise ValueError("Unsupported liquid encoding")
    if not np.isfinite(bed).all() or np.max(np.abs(bed))>1e4 or not np.isfinite(depth).all() or np.min(depth)<0 or np.max(depth)>100:
        raise ValueError("Invalid liquid heights")
    streams=payload.get("streams",[])
    if not isinstance(streams,list) or len(streams)>64:raise ValueError("Invalid liquid streams")
    checked=[]
    for s in streams:
        if not isinstance(s,dict):raise ValueError("Invalid liquid stream")
        checked.append({k:finite(s.get(k),a,b) for k,a,b in [
          ("sx",-1e5,1e5),("sz",-1e5,1e5),("x",-1e5,1e5),("z",-1e5,1e5),("h",.2,40),("flow",0,4),("width",.01,6)]})
    return x0,z0,kind,bed,depth,extra,checked


@lru_cache(maxsize=1)
def grid():
    p=(np.arange(N,dtype=np.float32)+.5)*CELL
    x,z=np.meshgrid(p,p)
    ids=np.arange(N*N,dtype=np.int32).reshape(N,N)
    faces=np.stack([ids[:-1,:-1],ids[1:,:-1],ids[1:,1:],ids[:-1,1:]],axis=-1).reshape(-1,4)
    return x.ravel(),z.ravel(),faces


def upsample(values):
    # Same bilinear 2x cell-center refinement as the preview. Only used
    # for a wet frame; no extra physical simulation steps or dry geometry.
    source=np.asarray(values,dtype=np.float32).reshape(N,N,-1)
    r=2*N-1;out=np.empty((r,r,source.shape[2]),np.float32)
    out[::2,::2]=source
    out[::2,1::2]=(source[:,:-1]+source[:,1:])*.5
    out[1::2,::2]=(source[:-1]+source[1:])*.5
    out[1::2,1::2]=(source[:-1,:-1]+source[:-1,1:]+source[1:,:-1]+source[1:,1:])*.25
    return out.reshape(r*r,-1)


def geometry(x0,z0,bed,depth,extra,ground):
    if not np.any(depth>LIMIT):
        return np.empty((0,3),np.float32),[],np.empty((0,4),np.float32),"dry",0
    r=2*N-1;depth=upsample(depth).ravel()
    h=upsample(bed).ravel() if ground=="desert" else np.zeros_like(depth)
    extra=upsample(extra)
    inside=depth>LIMIT;wet=inside.reshape(r,r)
    affected=wet[:-1,:-1]|wet[1:,:-1]|wet[1:,1:]|wet[:-1,1:]
    def coord(i):
        return x0+CELL*.5+(i%r)*CELL*.5,z0+CELL*.5+(i//r)*CELL*.5
    verts=[];data=[];faces=[];cache={};edges={}
    def add_pair(key,xp,zp,hp,dp,attributes):
        if key in cache:return cache[key]
        a=len(verts);b=a+1
        verts.extend([(xp,-zp,hp+dp+.0002),(xp,-zp,hp-.0003)])
        attr=np.asarray(attributes,np.float32)/255
        data.extend([attr, np.array([attr[0],0,attr[2],attr[3]],np.float32)])
        cache[key]=(a,b)
        return cache[key]
    def point(i):
        i=int(i)
        xp,zp=coord(i)
        return add_pair(("v",i),xp,zp,h[i],depth[i],extra[i])
    def cross(i,j):
        i,j=sorted((int(i),int(j)));key=("e",i,j)
        if key in cache:return cache[key]
        f=float((LIMIT-depth[i])/(depth[j]-depth[i]))
        if f<=1e-7:return point(i)
        if f>=1-1e-7:return point(j)
        def mix(a,b):return a+(b-a)*f
        xa,za=coord(i);xb,zb=coord(j)
        return add_pair(key,mix(xa,xb),mix(za,zb),mix(float(h[i]),float(h[j])),LIMIT,
                        mix(extra[i],extra[j]))
    def polygon(pairs):
        pairs=list(dict.fromkeys(pairs))
        if len(pairs)<3:return
        top=[a for a,b in pairs];bottom=[b for a,b in pairs]
        faces.append(top);faces.append(bottom[::-1])
        for i,a in enumerate(top):
            b=top[(i+1)%len(top)];edge=(min(a,b),max(a,b))
            if edge in edges:edges.pop(edge)
            else:edges[edge]=(a,b,bottom[i],bottom[(i+1)%len(top)])
    def triangle(ids):
        out=[]
        for k,i in enumerate(ids):
            j=ids[(k+1)%3]
            if inside[i]:out.append(point(i))
            if inside[i]!=inside[j]:out.append(cross(i,j))
        polygon(out)
    for j,i in np.argwhere(affected):
        a=int(j*r+i);b=a+r;c=b+1;d=a+1
        triangle([a,b,d]);triangle([b,c,d])
    for a,b,ab,bb in edges.values():faces.append([b,a,ab,bb])
    digest=hashlib.blake2b(inside.tobytes(),digest_size=16)
    if faces:
        digest.update(np.asarray([len(f) for f in faces],np.uint8).tobytes())
        digest.update(np.concatenate(faces).astype(np.int32).tobytes())
    return (np.asarray(verts,np.float32).reshape(-1,3),faces,np.asarray(data,np.float32).reshape(-1,4),
            digest.hexdigest(),len(edges))


def attributes(mesh,data,names):
    for i,name in enumerate(names):
        attr=mesh.attributes.get(name)
        if attr is None:attr=mesh.attributes.new(name,type="FLOAT",domain="POINT")
        attr.data.foreach_set("value",np.ascontiguousarray(data[:,i],dtype=np.float32))


def release_object(world,key):
    from . import resources
    objs=getattr(world,"_liquid_objects",{})
    ob=objs.pop(key,None)
    if ob is not None:resources.remove_generated_meshes(world.bpy,[ob])


def objects(world):
    if not hasattr(world,"_liquid_objects"):world._liquid_objects={}
    return world._liquid_objects


def materials(world):
    if not hasattr(world,"_liquid_materials"):world._liquid_materials={}
    return world._liquid_materials


def hole(world,rect=None):
    """A scoped transparent cut in the original terrain, underneath the bed."""
    from .world import Nodes
    previous=getattr(world,"_liquid_hole",None)
    if previous is not None and rect is None:
        mat,old,surface,nodes,_=previous
        try:
            tree=mat.node_tree
            for n in nodes:tree.nodes.remove(n)
            tree.links.new(old,surface)
        except ReferenceError:pass
        world._liquid_hole=None
        return
    if rect is None:return
    terrain=getattr(world,"_desert_object",None)
    if terrain is None:return
    mat=terrain.data.materials[0]
    if previous is not None and previous[0]!=mat:
        hole(world);previous=None
    if previous is None:
        tree=mat.node_tree;k=Nodes(tree,keep=True)
        output=next(n for n in tree.nodes if n.type=="OUTPUT_MATERIAL")
        surface=output.inputs["Surface"];old=surface.links[0].from_socket
        before=set(tree.nodes)
        p=k.n("ShaderNodeNewGeometry").outputs["Position"]
        xy=k.n("ShaderNodeSeparateXYZ",inputs={0:p})
        vals=[k.n("ShaderNodeValue") for i in range(4)]
        for v,value in zip(vals,rect):v.outputs[0].default_value=value
        checks=[k.math("GREATER_THAN",xy.outputs["X"],vals[0].outputs[0]),
                k.math("LESS_THAN",xy.outputs["X"],vals[1].outputs[0]),
                k.math("GREATER_THAN",xy.outputs["Y"],vals[2].outputs[0]),
                k.math("LESS_THAN",xy.outputs["Y"],vals[3].outputs[0])]
        mask=k.math("MULTIPLY",k.math("MULTIPLY",checks[0],checks[1]),k.math("MULTIPLY",checks[2],checks[3]))
        trans=k.n("ShaderNodeBsdfTransparent")
        mix=k.n("ShaderNodeMixShader",inputs={0:mask,1:old,2:trans.outputs[0]})
        k.l(mix.outputs[0],surface)
        nodes=list(set(tree.nodes)-before)
        world._liquid_hole=(mat,old,surface,nodes,vals)
    else:
        for node,value in zip(previous[4],rect):node.outputs[0].default_value=value


def clear(world):
    hole(world)
    for key in list(objects(world)):release_object(world,key)
    for mat in list(materials(world).values()):
        if mat.users==0:world.bpy.data.materials.remove(mat)
    materials(world).clear()
    world._liquid_water_key=None
    world._liquid_bed_key=None
    world._liquid_stream_key=None


def bed_material(world,o):
    from . import desert
    from .world import Nodes,srgb
    cache=materials(world)
    if "bed" not in cache:
        mat=desert.material(world);mat.name="Liquid wet sand";cache["bed"]=mat
        k=Nodes(mat.node_tree,keep=True)
        shader=next(n for n in mat.node_tree.nodes if n.type=="BSDF_PRINCIPLED")
        original=shader.inputs["Base Color"].links[0].from_socket
        wet=k.n("ShaderNodeAttribute",attribute_name="liquid_wet").outputs["Fac"]
        rock=k.n("ShaderNodeAttribute",attribute_name="liquid_rock").outputs["Fac"]
        tint=k.n("ShaderNodeMixRGB",blend_type="MULTIPLY",inputs={0:1,1:original,2:k.math("SUBTRACT",1,k.math("MULTIPLY",wet,.52))})
        col=k.mix(rock,tint.outputs[0],srgb("#292523"))
        k.l(col,shader.inputs["Base Color"])
        k.l(k.math("SUBTRACT",.86,k.math("MULTIPLY",wet,.48)),shader.inputs["Roughness"])
    mat=cache["bed"]
    mat.node_tree.nodes["Sand tint"].outputs[0].default_value=srgb(o.get("groundColor") or "#c69b6a")
    return mat


def medium(world,kind,turbidity,t=0.):
    from .world import Nodes,srgb
    cache=materials(world)
    if kind not in cache:
        mat=world.bpy.data.materials.new("Liquid "+kind);mat.use_nodes=True;cache[kind]=mat
        k=Nodes(mat.node_tree)
        foam=k.n("ShaderNodeAttribute",attribute_name="liquid_foam").outputs["Fac"]
        temp=k.n("ShaderNodeAttribute",attribute_name="liquid_turbid").outputs["Fac"]
        if kind=="lava":
            glow=k.mix(temp,srgb("#4a110a"),(2.4,.4,.035,1))
            surface=k.n("ShaderNodeBsdfPrincipled",inputs={"Base Color":srgb("#241b18"),"Roughness":.72,
                "Emission Color":glow,"Emission Strength":k.math("MULTIPLY",k.math("MULTIPLY",temp,temp),3.5)})
            out=k.n("ShaderNodeOutputMaterial");k.l(surface.outputs[0],out.inputs["Surface"])
        else:
            col=k.mix(temp,srgb("#e0f2ed"),srgb("#ab8861"))
            rough=k.math("ADD",k.math("ADD",.022,k.math("MULTIPLY",temp,.05)),k.math("MULTIPLY",foam,.06))
            surface=k.n("ShaderNodeBsdfPrincipled",inputs={"Base Color":col,"IOR":1.333,"Metallic":0,
                "Roughness":rough,"Transmission Weight":k.math("SUBTRACT",1,k.math("MULTIPLY",temp,.72)) if kind=="water" else .21})
            pos=k.n("ShaderNodeNewGeometry").outputs["Position"]
            time=k.n("ShaderNodeValue");time.name="Liquid ripple time"
            small=k.n("ShaderNodeTexNoise",noise_dimensions="4D",inputs={"Vector":pos,"Scale":8.5,"Detail":2,"Roughness":.6,"W":time.outputs[0]})
            ripple=k.n("ShaderNodeBump",inputs={"Strength":.55,"Distance":.0011,"Height":small.outputs["Fac"]})
            k.l(ripple.outputs["Normal"],surface.inputs["Normal"])
            # Whitewater is a broken array of centimetre-scale bubbles,
            # not a smooth solid-white slab wherever the solver has foam.
            warp=k.n("ShaderNodeVectorMath",operation="SCALE",inputs={0:small.outputs["Color"],"Scale":.035})
            coord=k.n("ShaderNodeVectorMath",operation="ADD",inputs={0:pos,1:warp.outputs[0]})
            cell=k.n("ShaderNodeTexVoronoi",feature="DISTANCE_TO_EDGE",distance="EUCLIDEAN",inputs={"Vector":coord.outputs[0],"Scale":29.})
            lace=k.ramp(cell.outputs["Distance"],.13,.025)
            flecks=k.ramp(k.noise(pos,46,2,.6),.48,.72)
            pattern=k.math("ADD",k.math("MULTIPLY",lace,.68),k.math("MULTIPLY",flecks,.32),clamp=True)
            amount=k.math("MULTIPLY",k.ramp(foam,.18,.78),k.math("ADD",.13,k.math("MULTIPLY",pattern,.77)))
            leaves=k.n("ShaderNodeBump",inputs={"Strength":.48,"Distance":.0015,"Height":lace})
            whites=k.n("ShaderNodeBsdfDiffuse",inputs={"Color":srgb("#e7eee6"),"Roughness":.7,"Normal":leaves.outputs["Normal"]})
            mix=k.n("ShaderNodeMixShader",inputs={0:amount,1:surface.outputs[0],2:whites.outputs[0]})
            out=k.n("ShaderNodeOutputMaterial");k.l(mix.outputs[0],out.inputs["Surface"])
            if kind=="water":
                density=k.n("ShaderNodeValue");density.name="Liquid absorption density"
                vol=k.n("ShaderNodeVolumeAbsorption",inputs={"Color":srgb("#75aba3"),"Density":density.outputs[0]})
                k.l(vol.outputs[0],out.inputs["Volume"])
    mat=cache[kind]
    density=mat.node_tree.nodes.get("Liquid absorption density")
    if density:density.outputs[0].default_value=.04+3.0*turbidity
    clock=mat.node_tree.nodes.get("Liquid ripple time")
    if clock:clock.outputs[0].default_value=float(t)*.65
    return mat


def stream_geometry(x0,z0,bed,streams,ground):
    """Actual falling streams following the editor's source/landing positions."""
    verts=[];faces=[]
    def sample(x,z):
        if ground=="floor":return 0.
        u=np.clip((x-x0)/CELL-.5,0,N-1);v=np.clip((z-z0)/CELL-.5,0,N-1)
        i=min(N-2,int(u));j=min(N-2,int(v));a=u-i;b=v-j
        g=bed.reshape(N,N)
        return float((1-b)*((1-a)*g[j,i]+a*g[j,i+1])+b*((1-a)*g[j+1,i]+a*g[j+1,i+1]))
    steps,sides=32,12
    for s in streams:
        flow=s["flow"]
        if flow<=1e-6:continue
        start=np.array([s["sx"],-s["sz"],sample(s["sx"],s["sz"])+s["h"]],float)
        end=np.array([s["x"],-s["z"],sample(s["x"],s["z"])+.007],float)
        if start[2]<=end[2]+.025:continue
        v0=.7+.9*math.sqrt(flow);drop=start[2]-end[2]
        offset=len(verts);rr=np.arange(sides)*math.tau/sides
        for j in range(steps+1):
            t=j/steps
            center=start+(end-start)*t;center[2]=start[2]-drop*t*t
            tangent=end-start;tangent[2]=-2*drop*t
            tangent=tangent/max(np.linalg.norm(tangent),1e-8)
            right=np.cross(tangent,[0,0,1.])
            if np.linalg.norm(right)<1e-8:right=np.cross(tangent,[0,1,0.])
            if np.linalg.norm(right)<1e-8:right=np.array([1.,0,0])
            right=right/np.linalg.norm(right);up=np.cross(tangent,right)
            speed=math.sqrt(v0*v0+2*9.81*drop*t*t)
            radius=math.sqrt(.12*flow/(math.pi*max(speed,.1)))
            radius=min(max(radius,.006),.35)
            for f in rr:verts.append(center+radius*(right*math.cos(f)+up*math.sin(f)))
        for j in range(steps):
            for k in range(sides):
                a=offset+j*sides+k;b=offset+j*sides+(k+1)%sides
                faces.append([a,b,b+sides,a+sides])
        faces.append(list(range(offset+sides-1,offset-1,-1)))
        last=offset+steps*sides;faces.append(list(range(last,last+sides)))
    return np.asarray(verts,np.float32).reshape(-1,3),faces


def build_stream(world,x0,z0,bed,streams,ground,kind,turb,t=0.):
    from .flora import mesh_object
    verts,faces=stream_geometry(x0,z0,bed,streams,ground)
    if not len(verts):
        release_object(world,"stream");world._liquid_stream_key=None;return
    key=(kind,len(verts))
    ob=objects(world).get("stream")
    if ob is None or getattr(world,"_liquid_stream_key",None)!=key:
        release_object(world,"stream");ob=mesh_object(world.bpy,"liquid-native-stream",verts,faces,collection=world.col,smooth=True)
        objects(world)["stream"]=ob;world._liquid_stream_key=key
        ob.data.materials.append(medium(world,kind,turb,t))
    else:
        ob.data.vertices.foreach_set("co",verts.ravel());ob.data.update();ob.update_tag(refresh={"DATA"})
    medium(world,kind,turb,t)
    attrs=np.zeros((len(verts),4),np.float32)
    attrs[:,2]=1 if kind=="lava" else turb
    attributes(ob.data,attrs,("liquid_wet","liquid_foam","liquid_turbid","liquid_rock"))


def build(world,payload,o,t=0.):
    if not payload or o.get("ground") not in ("desert","floor"):
        if getattr(world,"_liquid_objects",None) or getattr(world,"_liquid_hole",None) or getattr(world,"_liquid_materials",None):
            clear(world)
        return
    try:
        from .flora import mesh_object
        x0,z0,kind,bed,depth,extra,streams=decode(payload)
        ground=o["ground"];x,z,faces=grid()
        if ground=="desert":
            key=(x0,z0)
            ob=objects(world).get("bed")
            pos=np.stack([x+x0,-z-z0,bed],axis=1).astype(np.float32)
            if ob is None or getattr(world,"_liquid_bed_key",None)!=key:
                release_object(world,"bed")
                ob=mesh_object(world.bpy,"liquid-native-bed",pos,faces,collection=world.col,smooth=True)
                objects(world)["bed"]=ob;world._liquid_bed_key=key
                ob.data.materials.append(bed_material(world,o))
            else:
                ob.data.vertices.foreach_set("co",pos.ravel());ob.data.update();ob.update_tag(refresh={"DATA"});bed_material(world,o)
            attributes(ob.data,extra[:,[0,3]].astype(np.float32)/255,("liquid_wet","liquid_rock"))
            hole(world,(x0+CELL*.5,x0+SIZE-CELL*.5,-z0-SIZE+CELL*.5,-z0-CELL*.5))
        else:
            release_object(world,"bed");hole(world)
        verts,polys,data,mask,walls=geometry(x0,z0,bed,depth,extra,ground)
        turb=0.
        if len(polys):
            key=(x0,z0,kind,mask,ground)
            active=depth>LIMIT;turb=float(np.average(extra[active,2],weights=depth[active]))/255
            mat=medium(world,kind,turb,t)
            ob=objects(world).get("water")
            if ob is None or getattr(world,"_liquid_water_key",None)!=key:
                release_object(world,"water")
                ob=mesh_object(world.bpy,"liquid-native-"+kind,verts,polys,collection=world.col,smooth=True)
                objects(world)["water"]=ob;world._liquid_water_key=key;ob.data.materials.append(mat)
            else:
                ob.data.vertices.foreach_set("co",verts.ravel());ob.data.update();ob.update_tag(refresh={"DATA"})
            attributes(ob.data,data,("liquid_wet","liquid_foam","liquid_turbid","liquid_rock"))
            ob["liquid_boundary_walls"]=walls
        else:
            release_object(world,"water");world._liquid_water_key=None
        build_stream(world,x0,z0,bed,streams,ground,kind,turb,t)
    except Exception:
        clear(world);raise
