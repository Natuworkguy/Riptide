"""Actual native import, alpha socket topology, Cel response and restoration."""
import json,os,sys
from pathlib import Path
from PIL import Image
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from native.world import World
from native import anime
root=Path(sys.argv[1]);job=json.loads((root/'job.json').read_text());job.update(glb=str(root/'scene.glb'),width=400,height=300,samples=16)
w=World();p=root/'native-cel.png';w.frame(job,p)
def describe():
    out=[]
    for mat in anime.materials(w.props):
        orig=mat.node_tree.nodes.get(mat.get(anime._FLAG,'')) if mat.get(anime._FLAG) else None
        if orig is None:orig=next((n for n in mat.node_tree.nodes if n.type=='BSDF_PRINCIPLED'),None)
        alpha=orig.inputs.get('Alpha') if orig else None
        link=alpha.links[0] if alpha and alpha.is_linked else None
        mask=mat.node_tree.nodes.get('RiptideCel.cutout')
        mask_link=mask.inputs[0].links[0] if mask and mask.inputs[0].is_linked else None
        comparator=link.from_node.inputs[1].links[0].from_node if link and link.from_node.type=='MATH' and link.from_node.operation=='SUBTRACT' and link.from_node.inputs[1].is_linked else None
        cutoff=comparator.inputs[1].default_value if comparator and comparator.type=='MATH' and comparator.operation=='LESS_THAN' else None
        out.append({'name':mat.name,'converted':bool(mat.get(anime._FLAG)),'alpha':None if alpha is None else alpha.default_value,
          'alphaNode':link.from_node.type if link else None,'operation':getattr(link.from_node,'operation',None) if link else None,'cutoff':cutoff,'sameAlphaSocket':bool(mask_link and link and mask_link.from_socket==link.from_socket),
          'contour':any(mat in ob.data.materials[:] for ob in (getattr(w,'_cel_collection',None).objects if getattr(w,'_cel_collection',None) else []))})
    return out
info=describe();print('Actual native alpha material graph',info,flush=True);(root/'native-materials.json').write_text(json.dumps(info,indent=2))
hair=next(x for x in info if 'Hair cutout' in x['name']);blend=next(x for x in info if 'True blend' in x['name'])
assert hair['alphaNode'] and not blend['converted']
if os.getenv('RIPTIDE_CEL_ALPHA_VARIANT')=='transform':assert blend['alphaNode'],blend
if os.getenv('RIPTIDE_CEL_ALPHA_EXPECT')=='fixed':assert hair['converted'] and not hair['contour'] and hair['sameAlphaSocket'] and abs(hair['cutoff']-.55)<1e-6
elif os.getenv('RIPTIDE_CEL_ALPHA_EXPECT')=='baseline':assert not hair['converted']
job['world']['style']='natural';w.frame(job,root/'native-natural.png')
restored=describe();assert not any(x['converted'] for x in restored)
assert not any(x['sameAlphaSocket'] for x in restored)
baseline=os.getenv('RIPTIDE_CEL_ALPHA_BASELINE')
if baseline:
    with Image.open(Path(baseline)/'native-natural.png') as a,Image.open(root/'native-natural.png') as b:
        assert a.convert('RGB').tobytes()==b.convert('RGB').tobytes()
    for name in ('preview-0.png','preview-2.png'):
        with Image.open(Path(baseline)/name) as a,Image.open(root/name) as b:
            assert a.convert('RGB').tobytes()==b.convert('RGB').tobytes()
print('Native alpha inspection passed')
