"""Original sphere and original two-joint textured sleeve rig fixtures.
Change only the glTF-authored MToon outline metadata; skeleton/weights,
texture images, source normals and animations are retained exactly."""
import json,struct,sys
from pathlib import Path
sphere,rig,masked,out=map(Path,sys.argv[1:5]);out.mkdir(parents=True,exist_ok=True)
base={'outlineColorFactor':[.9,.018,.50],'outlineLightingMixFactor':0.}
world={**base,'outlineWidthMode':'worldCoordinates','outlineWidthFactor':.025}
screen={**base,'outlineWidthMode':'screenCoordinates','outlineWidthFactor':.02}
variants={'off':(sphere,{}),'world':(sphere,world),'screen':(sphere,screen),'black-default':(sphere,{'outlineWidthMode':'worldCoordinates','outlineWidthFactor':.025}),'lit-unsupported':(sphere,{**world,'outlineLightingMixFactor':1.}),
 'width-map-unsupported':(sphere,{**world,'outlineWidthMultiplyTexture':{'index':1}}),'mask-off':(masked,{}),'mask-unsupported':(masked,world),
 'rig-off':(rig,{}),'rig-world':(rig,world),'rig-screen':(rig,screen)}
for name,(src,values) in variants.items():
 raw=src.read_bytes();n=struct.unpack_from('<I',raw,12)[0];g=json.loads(raw[20:20+n]);data=raw[28+n:]
 m=next(x for x in g['materials'] if 'cloth' in x.get('name','').lower()) if name.startswith('rig-') else g['materials'][0]
 ext=m.setdefault('extensions',{}).setdefault('VRMC_materials_mtoon',{'specVersion':'1.0','shadeColorFactor':[.2,.16,.23],'shadingShiftFactor':-.15,'shadingToonyFactor':.84});ext.update(values)
 used=g.setdefault('extensionsUsed',[])
 if 'VRMC_materials_mtoon' not in used:used.append('VRMC_materials_mtoon')
 payload=json.dumps(g,separators=(',',':')).encode();payload+=b' '*(-len(payload)%4)
 out.joinpath(name+'.glb').write_bytes(struct.pack('<4sII',b'glTF',2,12+8+len(payload)+8+len(data))+struct.pack('<I4s',len(payload),b'JSON')+payload+struct.pack('<I4s',len(data),b'BIN\0')+data)
print('Original source outline assets',list(variants))
