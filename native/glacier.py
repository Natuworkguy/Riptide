"""The glacier ground as in static/glacier.js: metre-scale geometry for Cycles.

The same terrain equation drives both renderers, with near detail and a
wide non-uniform grid for distant ridges. The existing public-domain tile
provides only local ice grain; no replacement photograph or baked film.
"""
import base64
import json
from pathlib import Path
import numpy as np
from .terrain import fbm, noise, smooth

N = 384
_MAP_PATH = Path(__file__).resolve().parents[1] / 'static' / 'glacier-relief.js'
try:
    _raw = json.loads(_MAP_PATH.read_text().split('window.RiptideGlacierRelief = ', 1)[1].strip().rstrip(';'))
    _survey = np.frombuffer(base64.b64decode(_raw['base64']), dtype='<i2').reshape((_raw['n'], _raw['n']))
    if _survey.shape != (257, 257) or _raw['span'] != 6000:
        _survey = None
except (OSError, ValueError, KeyError, IndexError):
    _survey = None


def photo_tile(world):
    bpy=world.bpy
    name="glacier-photo-grain"
    old=getattr(world,"_glacier_photo",None)
    if old is not None:return old
    try:
        raw = json.loads((_MAP_PATH.parent / 'glacier-texture.js').read_text().split('window.RiptideGlacierTexture = ',1)[1].strip().rstrip(';'))
        if raw['n'] != 256:
            return None
        rgb=np.frombuffer(base64.b64decode(raw['base64']), dtype=np.uint8).reshape((256,256,3)).astype(np.float32)/255
    except (OSError, ValueError, KeyError, IndexError):
        return None
    rgba=np.concatenate([rgb, np.ones((256,256,1),np.float32)],-1)
    im=bpy.data.images.new(name,width=256,height=256,alpha=True,float_buffer=True)
    im.colorspace_settings.name='Non-Color'
    im.pixels.foreach_set(np.ascontiguousarray(rgba[::-1]).ravel())
    im.update()
    world._glacier_photo=im
    return im


def surveyed(o):
    return o.get('glacierRelief') == 'surveyed' and _survey is not None


def surveyed_height(x, z):
    if _survey is None:
        return np.zeros_like(np.asarray(x, float))
    n, span = _raw['n'], _raw['span']
    u = np.clip((np.asarray(x) / span + 1) * (n - 1) / 2, 0, n - 1)
    v = np.clip((np.asarray(z) / span + 1) * (n - 1) / 2, 0, n - 1)
    i = np.minimum(n - 2, np.floor(u).astype(int))
    j = np.minimum(n - 2, np.floor(v).astype(int))
    f, g = u - i, v - j
    return ((_survey[j,i]*(1-f)+_survey[j,i+1]*f)*(1-g)+(_survey[j+1,i]*(1-f)+_survey[j+1,i+1]*f)*g)*_raw['unit']



def number(value, default):
    try:
        n = float(value)
        return n if np.isfinite(n) else default
    except (TypeError, ValueError):
        return default


def fracture(x, z):
    f = z * .69 + x * .21 + (fbm(x * .28 + 8, z * .24, 4) - .5) * 4.4 + np.sin(x * .34) * .45
    return 1 - smooth(.018, .16, np.abs(np.sin(f * np.pi)))


def flow_fracture(x,z):
    # Smooth curved transverse stress lines: resolved at the actual near mesh
    # sampling rate, with variable spacing, depth and interruptions.
    phase=z*.24+x*.065+(noise(x*.11+8,z*.10)-.5)*1.15+np.sin(x*.16)*.24
    width=.30+.20*noise(x*.17+4,z*.14-5)
    d=np.abs(np.sin(phase*np.pi))
    active=smooth(.19,.59,noise(x*.21+13,z*.075+7))
    return (1-smooth(.06,width,d))*active


def flow_surface(x,z):
    flow=(noise(x*.15,z*.10)-.5)*1.25+(noise(x*.39+6,z*.24+11)-.5)*.45+(noise(x*.92+8,z*.73)-.5)*.10
    depth=.40+1.05*noise(x*.11,z*.095)
    cut=flow_fracture(x,z)
    # Broken smaller blocks near the active stress line, without sub-grid spikes.
    broken=(noise(x*.82+4,z*.55+19)-.5)*.22*cut
    # Fine water channels in the direction of glacial flow, not sharp
    # sub-grid spikes. Surface relief below this scale belongs in BSDF bump.
    channel=(1-smooth(.045,.42,np.abs(np.sin((x*.52+noise(x*.14,z*.17)*.78)*np.pi))))*.018*smooth(.24,.74,noise(x*.31+2,z*.27-9))
    return flow-cut*depth-channel+broken


def surface_height(x, z, o):
    x, z = np.asarray(x, float), np.asarray(z, float)
    d, across = -z, np.abs(x - 9 * np.sin(z * .008))
    broad = 36 * np.tanh(d / 90) + .09 * d
    wing, far = smooth(18, 220, across), smooth(45, 310, np.hypot(x, z))
    mass = .25 + .75 * smooth(.26, .78, fbm(x * .0019 + 11, z * .0016 - 3, 4))
    ar = 1 - np.abs(noise(x * .0044 + (fbm(x * .0018, z * .0018) - .5) * 2, z * .0052 + 7) * 2 - 1)
    peaks = np.clip(number(o.get("peaks"), 900), 0, 2500)
    strata = 1 - np.abs(noise(x * .018 + 9, z * .023 - 4) * 2 - 1)
    ribs = 1 - np.abs(noise(x * .059, z * .061 + 13) * 2 - 1)
    rock_height = peaks * wing * far * mass * (.16 + .57 * ar ** 1.5 + .15 * strata ** 2 + .06 * ribs ** 2 + .06 * fbm(x * .025, z * .023))
    if surveyed(o):
        ice=flow_surface(x,z)
    else:
        chipped = 1 - np.abs(noise(x * 1.8 + fbm(x * .9, z * .9) * 1.3, z * 1.6 + 8) * 2 - 1)
        ice = ((fbm(x * .31, z * .28, 5) - .5) * 1.2
               + (fbm(x * 1.55 + 5, z * 1.35, 5) - .5) * .7
               + (chipped ** 4 - .35) * .30 + (fbm(x * 5.4 + 7, z * 5.1, 3) - .5) * .10
               - fracture(x, z) * (.16 + .65 * fbm(x * .16, z * .2)))
    old = broad + rock_height + ice * (1 - smooth(40, 105, across)) + (fbm(x * .045, z * .045, 4) - .5) * 5 * wing
    if not surveyed(o):
        return old
    r = np.hypot(x, z)
    real = surveyed_height(x,z) * peaks / 930
    blend = smooth(20,145,r)
    fine = (fbm(x*.017,z*.018,5)-.5)*6 + ((1-np.abs(noise(x*.053,z*.047)*2-1))**3-.3)*3
    return old*(1-blend) + (real+fine*smooth(60,220,r))*blend


def crevasse_field(x,z):
    return flow_fracture(x,z)*(1-smooth(16,28,np.hypot(x,z)))

def crevasse_depth(x,z):
    return 1.4+2.2*noise(x*.12+6,z*.1+8)

def height(x,z,o):
    result=surface_height(x,z,o)
    if surveyed(o):
        from .crevasse import LIMIT
        return result-np.where(crevasse_field(x,z)>LIMIT,crevasse_depth(x,z),0)
    return result


def colours(x, y, z, up, o, srgb):
    across = np.abs(x - 9 * np.sin(z * .008))
    patch = fbm(x * .85 + 5, z * .72 + 11, 5)
    ridge_snow = smooth(.46, .69, up) * smooth(0, 1, patch * 1.8)
    snow = smooth(.36, .73, patch) * (1 - smooth(.52, .82, 1 - up))
    high = smooth(120, 550, y + (50 - number(o.get("snow"), 60)) * 5)
    r = np.hypot(x,z)
    rock = smooth(25,140,r)*smooth(.69,.25,up) if surveyed(o) else smooth(18, 85, across)

    def c(v):
        return np.array(srgb(v)[:3])

    def mix(a, b, t):
        return a + (b - a) * np.asarray(t)[..., None]

    f = flow_fracture(x,z) if surveyed(o) else fracture(x, z)
    col = mix(c("#28536d"), c(o.get("groundColor") or "#87b1c5"), smooth(.19, .6, patch))
    col = mix(col, c("#d3e3ed"), np.clip(snow * (1 - f) * .9 + high * .22, 0, 1))
    col = mix(col, mix(mix(c("#565e67"), c("#89919a"), patch), c("#d3e3ed"), high * ridge_snow), rock)
    if surveyed(o):
        col = mix(col, c("#d3e3ed"), smooth(25,130,r)*smooth(.48,.86,up)*(.65+.35*high))
    dirt = smooth(.35, .50, 1 - up) * smooth(.4, .67, fbm(x * 1.6 + 18, z * 1.8, 4))
    col = mix(col, c('#43565f'), dirt * .65 * (1 - smooth(18, 90, across)))
    return col * ((1 - f * .46 * (1 - smooth(18, 90, across))) * (.83 + .34 * fbm(x * 5.6, z * 5.2, 3)))[..., None]


def material_fractions(x,y,z,up,o):
    """Match the geometric colour transitions, but preserve distinct optics."""
    across=np.abs(x-9*np.sin(z*.008));r=np.hypot(x,z)
    patch=fbm(x*.85+5,z*.72+11,5)
    ridge_snow=smooth(.46,.69,up)*smooth(0,1,patch*1.8)
    snow=smooth(.36,.73,patch)*(1-smooth(.52,.82,1-up))
    high=smooth(120,550,y+(50-number(o.get("snow"),60))*5)
    f=flow_fracture(x,z) if surveyed(o) else fracture(x,z)
    snow=np.clip(snow*(1-f)*.9+high*.22,0,1)
    rock=smooth(25,140,r)*smooth(.69,.25,up) if surveyed(o) else smooth(18,85,across)
    ice=(1-snow)*(1-rock);snow=snow*(1-rock)+rock*high*ridge_snow;rock=rock*(1-high*ridge_snow)
    if surveyed(o):
        extra=smooth(25,130,r)*smooth(.48,.86,up)*(.65+.35*high)
        ice*=1-extra;rock*=1-extra;snow=snow*(1-extra)+extra
    dirt=smooth(.35,.50,1-up)*smooth(.4,.67,fbm(x*1.6+18,z*1.8,4))*.65*(1-smooth(18,90,across))
    ice*=1-dirt;snow*=1-dirt;rock=rock*(1-dirt)+dirt
    return np.stack([ice,snow,rock],axis=-1)

def clear(world,reset_key=True):
    from . import resources
    entry=getattr(world,"_glacier_ground",None)
    if entry is not None:
        ob,mats=entry
        resources.remove_generated_meshes(world.bpy,[ob])
        for mat in mats:
            if mat.users==0:world.bpy.data.materials.remove(mat)
        world._glacier_ground=None
    if reset_key:
        im=getattr(world,"_glacier_photo",None)
        if im is not None and im.users==0:
            world.bpy.data.images.remove(im);world._glacier_photo=None
        world.keys.pop("glacier",None)

def surface_material(world,kind,photo):
    from .world import Nodes
    bpy=world.bpy
    mat=bpy.data.materials.new("glacier-"+kind);mat.use_nodes=True;k=Nodes(mat.node_tree)
    vcol=k.n("ShaderNodeVertexColor",layer_name="IceColor")
    tex=k.n("ShaderNodeTexCoord").outputs["Object"]
    # Three physically distinct roughness/microrelief scales. Ice is
    # dielectric, polished where bare; snow grains are much finer and
    # near-diffuse; rock has larger irregular chips and a duller lobe.
    lo,hi,scale,micro,distance,contrast,ior={
      "ice":(.14,.40,22,145,.011,.17,1.31),
      "snow":(.79,.96,76,340,.0032,.055,1.31),
      "rock":(.57,.88,12,74,.036,.26,1.52),
    }[kind]
    fine=k.noise(tex,scale,3,.65);grain=k.noise(tex,micro,2,.6)
    rough=k.math("ADD",lo,k.math("MULTIPLY",fine,hi-lo))
    base=k.n("ShaderNodeMixRGB",blend_type="MULTIPLY",inputs={0:contrast,1:vcol.outputs["Color"],2:k.mix(k.ramp(fine,.18,.82),(.65,.7,.74,1),(1.07,1.08,1.08,1))})
    col=base.outputs[0]
    relief=k.math("ADD",k.math("MULTIPLY",fine,.65),k.math("MULTIPLY",grain,.35))
    if kind=="ice":
        # Sub-centimetre frozen flow striations on bare ice, interrupted
        # by noise rather than identical parallel grooves.
        direction=k.n("ShaderNodeVectorMath",operation="MULTIPLY",inputs={0:tex,1:(1.8,.4,1.)})
        striae=k.noise(direction.outputs[0],17,3,.56)
        relief=k.math("ADD",relief,k.math("MULTIPLY",striae,.32))
        if photo is not None:
            coords=k.n("ShaderNodeVectorMath",operation="SCALE",inputs={0:tex,"Scale":2.0})
            image=k.n("ShaderNodeTexImage",image=photo,projection="BOX",projection_blend=.28,inputs={"Vector":coords.outputs[0]})
            lum=k.n("ShaderNodeRGBToBW",inputs={0:image.outputs["Color"]})
            photo_value=k.math("ADD",.78,k.math("MULTIPLY",lum.outputs[0],.23))
            multiply=k.n("ShaderNodeMixRGB",blend_type="MULTIPLY",inputs={0:1.,1:col,2:photo_value})
            col=multiply.outputs[0]
            relief=k.math("ADD",relief,k.math("MULTIPLY",lum.outputs[0],.22))
    bsdf=k.n("ShaderNodeBsdfPrincipled",inputs={"Base Color":col,"Roughness":rough,"IOR":ior,"Specular IOR Level":.48 if kind=="ice" else .37})
    bump=k.n("ShaderNodeBump",inputs={"Strength":.70,"Distance":distance,"Height":relief})
    k.l(bump.outputs["Normal"],bsdf.inputs["Normal"])
    k.l(bsdf.outputs[0],k.n("ShaderNodeOutputMaterial").inputs["Surface"])
    return mat


def grid(o):
    u = np.linspace(-1, 1, N + 1)
    def spread(span, near):
        a = np.abs(u)
        q = np.maximum(0, (a - .6) / .4)
        return np.sign(u) * np.where(a <= .6, near * a / .6, near + (span - near) * (.02 * q + .98 * q * q))
    xs, zs = spread(5950 if surveyed(o) else 820, 12), 1 + spread(5950 if surveyed(o) else 1200, 18)
    x, z = np.meshgrid(xs, zs)
    y = surface_height(x, z, o)
    dz, dx = np.gradient(y, zs, xs)
    up = 1 / np.sqrt(1 + dx * dx + dz * dz)
    return x, y, z, up


def build(world, o):
    from .world import Nodes, srgb

    if not world.changed("glacier", [o.get("peaks"), o.get("snow"), o.get("groundColor"),o.get("glacierRelief")]):
        return
    bpy=world.bpy
    clear(world,reset_key=False)
    x, y, z, up = grid(o)
    verts = np.stack((x, -z, y), axis=-1).reshape(-1, 3)
    ids = np.arange((N + 1) ** 2).reshape(N + 1, N + 1)
    faces = np.stack((ids[:-1, :-1], ids[1:, :-1], ids[1:, 1:], ids[:-1, 1:]), -1).reshape(-1, 4)
    rgba=np.concatenate([colours(x,y,z,up,o,srgb),np.ones((*x.shape,1))],-1).reshape(-1,4)
    fractions=material_fractions(x,y,z,up,o)
    weights=(fractions[:-1,:-1]+fractions[1:,:-1]+fractions[1:,1:]+fractions[:-1,1:])*.25
    material_ids=np.argmax(weights,axis=-1).ravel().astype(np.int32)
    stats={"walls":0,"cut_cells":0,"added_vertices":0}
    if surveyed(o):
        from .crevasse import cut
        verts,faces,rgba,material_ids,stats=cut(verts,faces,rgba,material_ids,crevasse_field(x,z),crevasse_depth(x,z))
    # Bulk mesh writes retain uncut quads at full resolution. Only
    # fracture-crossing cells add geometry for actual walls and floors.
    from . import flora
    ob=flora.mesh_object(bpy,"glacier-ground",verts,faces,collection=world.col,smooth=True)
    mesh=ob.data
    ob["crevasse_walls"]=stats["walls"];ob["crevasse_cells"]=stats["cut_cells"]
    attr=mesh.color_attributes.new(name="IceColor",type="FLOAT_COLOR",domain="POINT")
    attr.data.foreach_set("color",np.float32(rgba).ravel())
    photo=photo_tile(world) if surveyed(o) else None
    mats=[surface_material(world,kind,photo) for kind in ("ice","snow","rock")]
    for m in mats:mesh.materials.append(m)
    mesh.polygons.foreach_set("material_index",material_ids)
    world._glacier_ground=(ob,mats)
