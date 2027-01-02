"""Native authored hull from actual evaluation of the imported rig, camera
projection measurements, exact source restoration and owned mesh cleanup."""
import json,struct,sys
from pathlib import Path
from PIL import Image
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from native.world import World
from native import anime,mtoon_outline
root=Path(sys.argv[1]);out=root/'native';out.mkdir(exist_ok=True);w=World();results={}

def render(name):
 d=root/name;job=json.loads((d/'job.json').read_text());job.update(glb=str(d/'scene.glb'),width=320,height=240,samples=16)
 w.frame(job,out/f'{name}.png');h=w._mtoon_outline_hulls;rows=[{'vertices':len(mesh.vertices),'faces':len(mesh.polygons),'source':ob['riptideMtoonOutlineHull'],'color':list(mat.node_tree.nodes['Emission'].inputs['Color'].default_value),'ptr':ob.as_pointer()} for ob,mesh,mat in h]
 sources=[ob for ob in w.props if ob.type=='MESH' and ob.as_pointer() in w._mtoon_outline_sources]
 i={'hulls':rows,'sources':len(sources),'sourceMeshes':[(len(o.data.vertices),len(o.data.polygons),len(o.data.materials)) for o in sources], 'freestyle':bool(w.sc.render.use_freestyle)};results[name]=i;print(name,i,flush=True);return i
names=('off-near','off-far','world-near','world-far','screen-near','screen-far','world-ink','black-near','black-ink','lit-unsupported','map-unsupported','mask-off','mask-unsupported','world-natural','off-natural','rig-world-0','rig-world-1','rig-off-0','rig-off-1','rig-screen-1')
for name in names:
 i=render(name)
 if name.startswith(('world-','screen-','black-','rig-world-','rig-screen-')) and not name.endswith('natural'):
  assert len(i['hulls'])==1 and i['sources']==1,(name,i)
  assert i['hulls'][0]['faces']>0 and i['hulls'][0]['vertices']>0 and i['hulls'][0]['source'] and abs(i['hulls'][0]['color'][0]-(0 if name.startswith('black-') else .9))<1e-6
 else:assert not i['hulls'] and not i['sources'],(name,i)
 if name in ('world-ink','black-ink'):assert not i['freestyle']
# Actual source mesh/skin attributes are unchanged in the frozen handoff.
def geom(path):
 raw=path.read_bytes();n=struct.unpack_from('<I',raw,12)[0];g=json.loads(raw[20:20+n]);b=raw[28+n:];data=[]
 for mesh in g['meshes']:
  for prim in mesh['primitives']:
   attrs={}
   for name,num in prim['attributes'].items():
    a=g['accessors'][num];v=g['bufferViews'][a['bufferView']];start=v.get('byteOffset',0);attrs[name]=(a.get('byteOffset',0),a['count'],a['type'],b[start:start+v['byteLength']])
   data.append(attrs)
 return data,len(g.get('skins',[]))
for pose in ('0','1'):
 assert geom(root/f'rig-world-{pose}'/'scene.glb')==geom(root/f'rig-off-{pose}'/'scene.glb')
 assert geom(root/f'rig-world-{pose}'/'scene.glb')[1]>0
# Same exact static state reuses the native hull. Switching away from Cel
# removes its objects/mesh/material without replacing the original source.
a=render('world-near');ptr=a['hulls'][0]['ptr'];b=render('world-near');assert b['hulls'][0]['ptr']==ptr
original=next(ob for ob in w.props if ob.as_pointer() in w._mtoon_outline_sources);anime.apply(w,{'style':'natural','ink':0});assert not w._mtoon_outline_hulls and original in w.props
assert not any(x.name.startswith('Riptide authored outline') for x in w.bpy.data.objects) and not any(x.name.startswith('Riptide authored outline') for x in w.bpy.data.meshes) and not any(x.name.startswith('Riptide authored outline') for x in w.bpy.data.materials)
def pic(name):
 with Image.open(out/f'{name}.png') as im:return im.convert('RGB').tobytes()
def magenta(rgb):r,g,b=rgb;return r>70 and r>g*1.3 and b>g*1.2
def row_width(name):
 v=pic(name);return sum(magenta(v[i:i+3]) for i in range(120*320*3,121*320*3,3))
def amount(name):
 v=pic(name);return sum(magenta(v[i:i+3]) for i in range(0,len(v),3))
widths={name:row_width(name) for name in ('world-near','world-far','screen-near','screen-far','world-ink')};print('Native actual authored outline row width',widths,flush=True)
assert widths['world-near']>widths['world-far']+2 and widths['world-far']>0,widths
assert abs(widths['screen-near']-widths['screen-far'])<=2 and widths['screen-near']>=6,widths
assert abs(widths['world-ink']-widths['world-near'])<=2,widths
def black_width(name):
 v=pic(name);return sum(max(v[i:i+3])<12 for i in range(120*320*3,121*320*3,3))
assert black_width('black-near')>=6 and abs(black_width('black-near')-black_width('black-ink'))<=2
assert pic('world-natural')==pic('off-natural') and pic('lit-unsupported')==pic('off-near') and pic('map-unsupported')==pic('off-near') and pic('mask-unsupported')==pic('mask-off')
assert all(not magenta(pic(name)[i:i+3]) for name in ('rig-world-0','rig-world-1') for i in range(0,320*3,3))
assert all(not magenta(pic(name)[i:i+3]) for name in ('rig-world-0','rig-world-1') for i in range(239*320*3,240*320*3,3))
assert amount('rig-world-0')>20 and amount('rig-world-1')>20 and pic('rig-world-0')!=pic('rig-world-1') and pic('rig-world-0')!=pic('rig-off-0') and pic('rig-world-1')!=pic('rig-off-1')
(out/'state.json').write_text(json.dumps(results,indent=2));print('PASS actual native projected/world outline geometry and posed original rig, no duplicate generic outline, exact source restore, owned cleanup.')
