"""Actual Cycles native MToon constant subset, source socket and style
restoration. The lobe is an honest native approximation, not full MToon."""
import json,os,sys,math
from pathlib import Path
from PIL import Image
sys.path.insert(0,os.getenv('RIPTIDE_MTOON_NATIVE_ENGINE',str(Path(__file__).resolve().parents[1])))
from native.world import World
from native import anime
root=Path(sys.argv[1]);out=root/'native';out.mkdir(exist_ok=True)
w=World();results={}
def inspect():
    m=next(m for m in anime.materials(w.props) if 'Authored material' in m.name)
    tree=m.node_tree;n=tree.nodes.get(m.get(anime._FLAG,'')) if m.get(anime._FLAG) else None
    surf=anime._surface(m);active=surf.links[0].from_node
    source=n or active;lit=tree.nodes.get('RiptideCel.mtoon-lit');shade=tree.nodes.get('RiptideCel.mtoon-shade')
    mask=tree.nodes.get('RiptideCel.mtoon-cutout')
    base=None
    if source.type=='BSDF_PRINCIPLED':base=source.inputs['Base Color']
    else:
        emit=next((x for x in tree.nodes if x.type=='EMISSION' and not x.get(anime._FLAG)),None)
        if emit:base=emit.inputs['Color']
    same=bool(lit and base and base.is_linked and lit.inputs['Color'].is_linked and base.links[0].from_socket==lit.inputs['Color'].links[0].from_socket)
    return {'mtoon':bool(m.get('_riptide_native_mtoon_subset')),'converted':bool(m.get(anime._FLAG)),
        'source':source.type,'surface':active.type,'sourceName':source.name,'surfaceName':active.name,'surfaceSocket':surf.links[0].from_socket.name,'originalSocket':m.get('_riptide_native_cel_source_socket','BSDF'),'sameBaseSocket':same,
        'shade':list(shade.inputs['Color'].default_value) if shade else None,
        'size':lit.inputs['Size'].default_value if lit else None,'smooth':lit.inputs['Smooth'].default_value if lit else None,
        'mask':bool(mask and mask.inputs[0].is_linked),'flagMask':bool(m.get('_riptide_native_cel_mask'))}
def render(asset,style):
    d=next(x for x in sorted(root.glob(f'*-{asset}-toon')) if (x/'job.json').exists());job=json.loads((d/'job.json').read_text());job.update(glb=str(d/'scene.glb'),width=320,height=240,samples=16)
    job['world']['style']=style;w.frame(job,out/f'{asset}-{style}.png');info=inspect()
    results[f'{asset}-{style}']=info;print(asset,style,info,flush=True)
for name in ['blue','red','soft','unlit','unlit-mask','ordinary','ordinary-unlit','unsupported','vertex','ordinary-vertex']:
    if list(root.glob(f'*-{name}-toon')):render(name,'toon')
for name in ['blue','unlit','unlit-mask']:
    if list(root.glob(f'*-{name}-toon')):
        # Directly switch the same renderer-owned material to Natural before
        # asking for the next frame, so restoration cannot be masked by a
        # fresh glTF import.
        render(name,'toon')
        before=inspect()
        anime.apply(w,{'style':'natural'})
        after=inspect()
        assert not after['converted'] and after['surfaceName']==before['sourceName']
        if before['mtoon']:assert after['surfaceSocket']==before['originalSocket']
        render(name,'natural')
(out/'materials.json').write_text(json.dumps(results,indent=2))
def pic(asset,style='toon'):
    with Image.open(out/f'{asset}-{style}.png') as im:return im.convert('RGB').tobytes()
if os.getenv('RIPTIDE_MTOON_EXPECT')=='baseline':
    assert not any(x['mtoon'] for x in results.values())
    assert pic('blue')==pic('red')==pic('soft')==pic('ordinary')==pic('unsupported')
    assert pic('unlit')==pic('ordinary-unlit')
elif os.getenv('RIPTIDE_MTOON_EXPECT')=='fixed':
    for name in ('blue','red','soft','unlit','unlit-mask'):
        i=results[f'{name}-toon'];assert i['mtoon'] and i['converted'] and i['sameBaseSocket'],(name,i)
    for name,shade in [('blue',[.025,.065,.62]),('red',[.62,.025,.045]),('soft',[.025,.065,.62])]:
        assert all(abs(a-b)<1e-6 for a,b in zip(results[f'{name}-toon']['shade'][:3],shade))
    assert results['soft-toon']['smooth']>results['blue-toon']['smooth'] and results['soft-toon']['size']!=results['blue-toon']['size']
    assert results['unlit-mask-toon']['mask'] and results['unlit-mask-toon']['flagMask']
    for name in ('ordinary','ordinary-unlit','unsupported','vertex','ordinary-vertex'):
        if f'{name}-toon' in results:assert not results[f'{name}-toon']['mtoon']
    assert results['blue-natural']['surface']=='BSDF_PRINCIPLED' and results['unlit-natural']['surface']=='MIX_SHADER'
    assert results['unlit-mask-natural']['surface']=='MIX_SHADER'
    assert not any(results[f'{n}-natural']['converted'] for n in ('blue','unlit','unlit-mask'))
    assert pic('blue')!=pic('red') and pic('blue')!=pic('soft') and pic('unlit')!=pic('ordinary-unlit')
    assert pic('ordinary')==pic('unsupported')
    if 'vertex-toon' in results:assert pic('vertex')==pic('ordinary-vertex')
    baseline=os.getenv('RIPTIDE_MTOON_BASELINE')
    if baseline:
        for name,style in [('ordinary','toon'),('unsupported','toon'),('ordinary-unlit','toon'),('blue','natural'),('unlit','natural')]:
            with Image.open(Path(baseline)/'native'/f'{name}-{style}.png') as im:assert pic(name,style)==im.convert('RGB').tobytes(),(name,style)
print('PASS actual native MToon authored material subset, source fidelity and unrelated fallback parity.')
