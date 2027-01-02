"""Render the browser's exact exported character and camera through real Cycles.
Use anime_character_smoke.py first. Exercise persistent worker look switches."""
import json
import sys
from pathlib import Path
from PIL import Image
import numpy as np

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from native.world import World
from native import anime

root=Path(sys.argv[1])
world=World()
results=[]
# A real linked user texture remains the base colour source both during and
# after conversion; alpha/transmission are never forced opaque.
bpy=world.bpy
m=bpy.data.materials.new("Texture-preserving cel test")
m["toon"]="hair"
m.use_nodes=True
p=next(n for n in m.node_tree.nodes if n.type=="BSDF_PRINCIPLED")
img=bpy.data.images.new("Generated test colour",width=2,height=2)
tex=m.node_tree.nodes.new("ShaderNodeTexImage");tex.image=img
m.node_tree.links.new(tex.outputs["Color"],p.inputs["Base Color"])
assert anime._convert(m)
toon=next(n for n in m.node_tree.nodes if n.type=="BSDF_TOON")
assert toon.inputs["Color"].links[0].from_node==tex
shadow=m.node_tree.nodes.get(anime._PREFIX+"shadow-palette")
reflection=m.node_tree.nodes.get(anime._PREFIX+"graphic-reflection")
assert shadow.inputs[1].links[0].from_node==tex
assert reflection and reflection.component=="GLOSSY"
anime._clear(m)
assert p.inputs["Base Color"].links[0].from_node==tex and not m.get(anime._FLAG)
m.node_tree.links.new(tex.outputs["Alpha"],p.inputs["Alpha"])
assert not anime._convert(m), "Alpha material must retain original transparency"
bpy.data.materials.remove(m)
bpy.data.images.remove(img)


def render(case, style, name):
    d=root/case
    job=json.loads((d/"job.json").read_text())
    job["world"]["style"]=style
    job.update(glb=str(d/"scene.glb"),width=400,height=400,samples=20)
    p=d/name
    stats=world.frame(job,p)
    im=np.array(Image.open(p).convert("RGB"))
    mats=anime.materials(world.props)
    converted=sum(bool(m.get(anime._FLAG)) for m in mats)
    unlit=sum(bool(m.get("noToon")) for m in mats)
    rows={"case":case,"style":style,"converted":converted,"unlit":unlit,
          "freestyle":world.sc.render.use_freestyle,"range":int(im.max()-im.min())}
    results.append(rows)
    print(rows,flush=True)
    assert rows["range"]>40
    if style=="toon":
        assert converted>=3, rows
        assert unlit>=2, rows
        assert all(not m.get(anime._FLAG) for m in mats if m.get("noToon"))
        assert any(m.node_tree.nodes.get(anime._PREFIX+"graphic-reflection") for m in mats if m.get("toon")=="hair" and m.get(anime._FLAG))
        style=world.sc.view_layers[0].freestyle_settings.linesets[0].linestyle
        taper=style.thickness_modifiers.get(anime._TAPER)
        assert taper and taper.mapping=="CURVE" and len(taper.curve.curves[0].points)==4
    else:
        assert converted==0 and not rows["freestyle"], rows
        assert not getattr(world,"_cel_studio_key",None)
        assert all(not n.get(anime._FLAG) for m in mats for n in m.node_tree.nodes)
    return im
natural=render("anime-front","natural","native-natural.png")
cel=render("anime-front","toon","native-cel.png")
assert np.mean(np.abs(cel.astype(float)-natural.astype(float)))>1
again=render("anime-front","natural","native-natural-again.png")
assert np.max(np.abs(natural.astype(float)-again.astype(float)))<=1, "Native worker style was not reversed"
render("anime-three-quarter","toon","native-cel.png")
(root/"native-results.json").write_text(json.dumps(results,indent=2))
print("PASS: actual Cycles cel toon/contour style, source face ink preserved, native style reset.",flush=True)
