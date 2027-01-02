"""Actual Cycles imported MToon texture sources and exact style restoration.
Native shade is independent authored texture; native shift lobe is the
explicit Cycles angular approximation, not a false pixel-parity claim."""
import io,json,struct,sys
from pathlib import Path
from PIL import Image
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from native.world import World
from native import anime
root=Path(sys.argv[1]);source=Path(sys.argv[2]);out=root/'native';out.mkdir(exist_ok=True)
w=World();results={}
def glb(path):
    raw=path.read_bytes();n=struct.unpack_from('<I',raw,12)[0];return json.loads(raw[20:20+n]),raw[28+n:]
def image(desc,data,index):
    tex=desc['textures'][index];im=desc['images'][tex['source']];view=desc['bufferViews'][im['bufferView']];i=view.get('byteOffset',0)
    with Image.open(io.BytesIO(data[i:i+view['byteLength']])) as p:return p.convert('RGB').tobytes()
def material():return next(m for m in anime.materials(w.props) if 'Authored material' in m.name)
def inspect():
    m=material();tree=m.node_tree;n=tree.nodes.get(m.get(anime._FLAG,''));surf=anime._surface(m);lit=tree.nodes.get('RiptideCel.mtoon-lit');shade=tree.nodes.get('RiptideCel.mtoon-shade')
    imgs={}
    for role in ('shade','shift'):
        ni=tree.nodes.get(anime._IMAGE_PREFIX+role+'-image')
        if ni:imgs[role]={'space':ni.image.colorspace_settings.name,'packed':bool(ni.image.packed_file),'wrap':ni.extension,'uv':tree.nodes[anime._IMAGE_PREFIX+role+'-uv'].uv_map,'matrix':bool(tree.nodes.get(anime._IMAGE_PREFIX+role+'-transform')),'scale':ni['riptideMtoonScale']}
    return {'converted':bool(m.get(anime._MTOON)),'source':n.name if n else None,'surface':surf.links[0].from_node.name,'images':imgs,
        'lit':bool(lit and lit.inputs['Color'].is_linked and n and n.inputs['Base Color'].links[0].from_socket==lit.inputs['Color'].links[0].from_socket),
        'shadeLinked':bool(shade and shade.inputs['Color'].is_linked),'shiftLinked':bool(lit and lit.inputs['Size'].is_linked and lit.inputs['Smooth'].is_linked),'mask':bool(m.get(anime._MASK))}
def render(asset,style):
    d=next(x for x in root.iterdir() if x.name.split('-',1)[-1]==f'{asset}-toon' and (x/'job.json').exists());job=json.loads((d/'job.json').read_text());job.update(glb=str(d/'scene.glb'),width=320,height=240,samples=16);job['world']['style']=style
    w.frame(job,out/f'{asset}-{style}.png');info=inspect();results[f'{asset}-{style}']=info;print(asset,style,info,flush=True)
    exported,eb=glb(d/'scene.glb');original,ob=glb(source/f'{asset}.glb')
    ext=original['materials'][0].get('extensions',{}).get('VRMC_materials_mtoon',{})
    md=next(m for m in exported['materials'] if m.get('name','').startswith('Authored material'))
    rows=md.get('extras',{}).get('riptideMtoonTextures',{})
    for role,prop in [('shade','shadeMultiplyTexture'),('shift','shadingShiftTexture')]:
        if prop not in ext:assert role not in rows;continue
        row=rows[role];assert image(exported,eb,row['index'])==image(original,ob,ext[prop]['index']),(asset,role,'pixel data')
        assert row['channel']==ext[prop].get('texCoord',0) and row['scale']==(ext[prop].get('scale',1) if role=='shift' else 1)
        if asset=='shared-shift':
            base=md['pbrMetallicRoughness']['baseColorTexture']['index']
            assert exported['textures'][base]['source']==exported['textures'][row['index']]['source']
    return info
for name in ['constant','shade','shade-uv0','shade-transform','shift','shift-red','shift-green','shift-negative','both','shared-shift','both-mask','ordinary-mask','ordinary']:
    i=render(name,'toon')
    assert i['converted']==(not name.startswith('ordinary'))
    if not name.startswith('ordinary'):assert i['lit']
    if name.startswith('shade') or name in ('both','both-mask'):assert i['shadeLinked'] and i['images']['shade']['space']=='sRGB'
    if name.startswith('shift') or name in ('both','both-mask','shared-shift'):assert i['shiftLinked'] and i['images']['shift']['space']=='Non-Color'
    assert all(row['packed'] for row in i['images'].values())
    if i['images'] and name not in ('shade-uv0','shared-shift'):assert all(row['uv']=='UVMap.001' for row in i['images'].values())
assert results['shade-transform-toon']['images']['shade']['matrix'] and results['both-mask-toon']['mask']
before=render('both','toon');m=material();images=[n.image for n in m.node_tree.nodes if n.name.startswith(anime._IMAGE_PREFIX) and n.type=='TEX_IMAGE'];anime.apply(w,{'style':'natural'});after=inspect();assert not after['converted'] and after['surface']==before['source'] and material() is m
assert [n.image for n in m.node_tree.nodes if n.name.startswith(anime._IMAGE_PREFIX) and n.type=='TEX_IMAGE']==images
anime.apply(w,{'style':'toon'});assert inspect()==before
render('both','natural');render('shared-shift','natural');render('both-mask','natural');render('ordinary-mask','natural');render('ordinary','natural')
# Replacing the textured props owns no stale images once the ordinary model
# is imported. The import snapshot includes the extension-only packed maps.
assert not any(im.name.startswith('MToon imported') for im in w.bpy.data.images)
def pic(name,style='toon'):
    with Image.open(out/f'{name}-{style}.png') as p:return p.convert('RGB').tobytes()
assert pic('shade')!=pic('constant') and pic('shade')!=pic('shade-uv0') and pic('shade')!=pic('shade-transform')
assert pic('shift')!=pic('constant') and pic('shift')==pic('shift-red') and pic('shift-negative')!=pic('shift')
# Connected angular math with all-red-zero differs only by roundoff from
# the scalar native lobe; no green/blue texture channel contributes.
zero_delta=[abs(a-b) for a,b in zip(pic('shift-green'),pic('constant'))]
assert max(zero_delta)<=1 and sum(v>0 for v in zero_delta)<50
assert pic('both')!=pic('shade') and pic('both')!=pic('shift')
assert pic('both','natural')==pic('shared-shift','natural')==pic('ordinary','natural')
assert pic('both-mask','natural')==pic('ordinary-mask','natural')
assert pic('both-mask')!=pic('both') and pic('both-mask')!=pic('ordinary-mask')
(out/'materials.json').write_text(json.dumps(results,indent=2))
print('PASS real native MToon texture images, exact source pixels and UV, red channel, direct restore and owned image cleanup.')
