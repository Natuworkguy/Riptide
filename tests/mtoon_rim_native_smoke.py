"""Actual native Cycles view-angle rim and real light/emit mix, source
mask texture, alpha and reversible ordinary material output."""
import io,json,struct,sys
from pathlib import Path
from PIL import Image
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from native.world import World
from native import anime
root=Path(sys.argv[1]);source_root=Path(sys.argv[2]) if len(sys.argv)>2 else Path('/tmp/riptide-mtoon-rim-fixtures');out=root/'native';out.mkdir(exist_ok=True);w=World();results={}
def material():return next(m for m in anime.materials(w.props) if 'Authored material' in m.name)
def inspect():
    m=material();t=m.node_tree;surf=anime._surface(m);node=lambda n:t.nodes.get('RiptideCel.mtoon-rim-'+n)
    fresnel=node('fresnel');angle=node('facing-angle');blend=node('light-mix');mask=t.nodes.get(anime._IMAGE_PREFIX+'rim-image');source=t.nodes.get(m.get(anime._FLAG,''))
    return {'source':source.name if source else None,'output':surf.links[0].from_node.name,'rim':bool(fresnel),
      'power':fresnel.inputs[1].default_value if fresnel else None,'lift':angle.inputs[0].default_value-1 if angle else None,
      'emit':bool(node('emission')),'lit':bool(node('lit')),'mix':blend.inputs[0].default_value if blend else None,
      'rimMask':bool(mask and mask.image.packed_file and mask.image.colorspace_settings.name=='sRGB' and t.nodes[anime._IMAGE_PREFIX+'rim-uv'].uv_map=='UVMap.001' and node('color-mask')),'alpha':bool(m.get(anime._MASK)),'mtoon':bool(m.get(anime._MTOON))}
def render(asset,style='toon',power=100):
    d=next(x for x in root.iterdir() if x.name.split('-',1)[-1]==f'{asset}-toon' and (x/'job.json').exists());job=json.loads((d/'job.json').read_text());job.update(glb=str(d/'scene.glb'),width=320,height=240,samples=16);job['world'].update(style=style,sunPower=power)
    if asset=='mask':
        def glb(p):
            raw=p.read_bytes();n=struct.unpack_from('<I',raw,12)[0];return json.loads(raw[20:20+n]),raw[28+n:]
        def pixels(g,data,index):
            view=g['bufferViews'][g['images'][g['textures'][index]['source']]['bufferView']];o=view.get('byteOffset',0)
            with Image.open(io.BytesIO(data[o:o+view['byteLength']])) as im:return im.convert('RGB').tobytes()
        g,b=glb(d/'scene.glb');sg,sb=glb(source_root/'mask.glb');row=g['materials'][0]['extras']['riptideMtoonTextures']['rim']
        assert row['channel']==1 and pixels(g,b,row['index'])==pixels(sg,sb,1)
    name=f'{asset}-{style}'+('-dark' if power==0 else '');w.frame(job,out/f'{name}.png');i=inspect();results[name]=i;print(name,i,flush=True);return i
for asset in ('off','emission','lit','half','wide','lift','zero','red','mask','mask-invalid','masked-rim','masked-off','default-shade'):
    i=render(asset);assert i['mtoon'];assert i['rim']==(asset not in ('off','mask-invalid','masked-off'))
assert results['emission-toon']['emit'] and not results['emission-toon']['lit']
assert results['lit-toon']['lit'] and not results['lit-toon']['emit']
assert results['half-toon']['mix']==.5 and results['half-toon']['emit'] and results['half-toon']['lit']
assert results['wide-toon']['power']==2 and abs(results['lift-toon']['lift']-.45)<1e-6 and abs(results['zero-toon']['power']-1e-5)<1e-8
assert results['mask-toon']['rimMask'] and results['masked-rim-toon']['alpha']
before=render('emission');m=material();anime.apply(w,{'style':'natural'});after=inspect();assert material() is m and not after['rim'] and after['output']==before['source'];anime.apply(w,{'style':'toon'});assert inspect()==before
for asset in ('emission','off','masked-rim','masked-off'):render(asset,'natural')
for asset in ('emission','lit','off'):render(asset,power=0)
def pic(name,style='toon',dark=False):
    with Image.open(out/f'{name}-{style}{"-dark" if dark else ""}.png') as im:return im.convert('RGB').tobytes()
assert pic('off')==pic('mask-invalid') and pic('emission')!=pic('off') and pic('lit')!=pic('emission') and pic('half')!=pic('lit')
assert all(pic(x)!=pic('emission') for x in ('wide','lift','zero','red','mask'))
assert pic('emission','natural')==pic('off','natural') and pic('masked-rim','natural')==pic('masked-off','natural') and pic('masked-rim')!=pic('masked-off')
def delta(a,b,r0,r1,dark=False):
    A=pic(a,dark=dark);B=pic(b,dark=dark);v=[sum(max(0,A[i*3+k]-B[i*3+k]) for k in range(3)) for i in range(320*240) if r0*r0<=(i%320-160)**2+(i//320-120)**2<=r1*r1];return sum(v)/len(v)
center=delta('emission','off',0,25);edge=delta('emission','off',80,86)
assert edge>center+5,(center,edge)
assert delta('wide','off',45,70)>delta('emission','off',45,70)+2
emit_dark=delta('emission','off',80,86,True);lit_dark=delta('lit','off',80,86,True)
assert emit_dark>lit_dark+5,(emit_dark,lit_dark)
assert not any(im.name.startswith('MToon imported rim') for im in w.bpy.data.images)
print('Rim center/edge, emission/lit dark sRGB delta',center,edge,emit_dark,lit_dark,flush=True)
(out/'materials.json').write_text(json.dumps(results,indent=2));print('PASS native authored rim angular shape, light mix, mask and source restoration.')
