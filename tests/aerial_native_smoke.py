"""Actual native sky/ground framing test, with an unchanged distant panel.

Use RIPTIDE_AIR_BASELINE=1 on the previous checkout to record the old
framing-dependent haze. New code should keep radiance on the same panel
stable when the horizon leaves the picture.
"""
import json,math,os,sys
from pathlib import Path
import numpy as np
import OpenEXR
sys.path.insert(0,os.environ.get("RIPTIDE_SOURCE_ROOT",str(Path(__file__).resolve().parents[1])))
from native.world import World
from PIL import Image
out=Path(os.getenv("AIR_OUTPUT","/tmp/riptide-aerial"));out.mkdir(parents=True,exist_ok=True)
w=World();bpy=w.bpy
# Same original neutral panel and physically lit ground, no external asset.
bpy.ops.mesh.primitive_cube_add(size=2,location=(0,200,15))
ob=bpy.context.object;ob.name="aerial test panel";ob.scale=(10,.15,10)
mat=bpy.data.materials.new("neutral diffuse panel");mat.use_nodes=True
nt=mat.node_tree;nt.nodes.clear()
diff=nt.nodes.new("ShaderNodeBsdfDiffuse");diff.inputs["Color"].default_value=(.35,.32,.28,1)
outn=nt.nodes.new("ShaderNodeOutputMaterial");nt.links.new(diff.outputs[0],outn.inputs["Surface"]);ob.data.materials.append(mat)
point=np.array([0.,199.85,15.])
original=w.air;records=[];label=""
def wrapped(exr,o,cam):
    ch={}
    with OpenEXR.File(str(exr),separate_channels=True) as f:
        for part in f.parts:
            for name,c in part.channels.items():ch[name]=np.asarray(c.pixels)
    def get(s):return next(v for n,v in ch.items() if n.endswith(s))
    P=np.stack([get("Position."+axis) for axis in "XYZ"],-1)
    rgb=np.stack([get("Combined."+c) for c in "RGB"],-1)
    dist=np.sum((P-point)**2,axis=2)
    row,col=np.unravel_index(np.argmin(dist),dist.shape)
    assert dist[row,col]<4, (label,P[row,col],dist[row,col])
    final=original(exr,o,cam)
    sy=slice(max(0,row-1),row+2);sx=slice(max(0,col-1),col+2)
    records.append({"name":label,"pixel":[int(row),int(col)],"point":P[row,col].tolist(),
                    "skyPixels":int(np.count_nonzero(get("Depth.Z")>1e8)),
                    "raw":rgb[sy,sx].mean(axis=(0,1)).tolist(),
                    "composited":final[sy,sx].mean(axis=(0,1)).tolist()})
    return final
w.air=wrapped
o={"sky":"sunset","ground":"floor","groundColor":"#9a9185","sunEl":10,"sunAz":0,"sunPower":100,"clouds":0,"haze":35,"hazeFall":250,"hazeGlow":60,"fog":0,"filmResponse":"agx"}
for label,pitch in (("horizon",-5),("down",-32)):
    a=math.radians(pitch)
    job={"world":o,"camera":{"pos":[0,60,0],"dir":[0,math.sin(a),-math.cos(a)],"up":[0,math.cos(a),math.sin(a)],"fov":50},"width":320,"height":180,"samples":16,"quality":"good"}
    w.frame(job,out/(label+".png"))
print(json.dumps(records,indent=2),flush=True);(out/"records.json").write_text(json.dumps(records,indent=2))
a,b=records
assert a["skyPixels"]>1000 and b["skyPixels"]<10
if os.getenv("RIPTIDE_AIR_BASELINE")!="1":
    # Actual stochastic render samples differ slightly, not byte-equivalent
    # pixels. The contrast-changing haze error must nevertheless disappear.
    ar=np.array(a["composited"]);br=np.array(b["composited"])
    assert np.mean(np.abs(ar-br))/max(.05,np.mean((ar+br)*.5))<.12,(ar,br)
    from native.atmosphere import palette,direction_colour
    p=palette(o,60)
    assert np.isfinite(p).all()
    c=direction_colour(np.array([[[0.,1.,0.],[0.,-1.,0.]]],np.float32),np.array([0,1,.2]),p)
    assert c[0,0,0]>c[0,1,0]
    flat=palette({**o,"sunPower":0},60);assert np.max(np.abs(flat-flat[0]))<1e-7
print("PASS native actual camera-framing aerial perspective" if os.getenv("RIPTIDE_AIR_BASELINE")!="1" else "BASELINE native framing")
