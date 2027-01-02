"""Original authored MToon rim materials from prior generated sphere.
Vary only official color/power/lift/mix or independently mapped rim tint."""
import json,struct,sys
from pathlib import Path
root=Path(sys.argv[1]);out=Path(sys.argv[2]);out.mkdir(parents=True,exist_ok=True)
base={'parametricRimColorFactor':[.05,.65,1.],'parametricRimFresnelPowerFactor':6.,'parametricRimLiftFactor':0.,'rimLightingMixFactor':0.}
variants={'off':{},'emission':base,'lit':{**base,'rimLightingMixFactor':1.},'half':{**base,'rimLightingMixFactor':.5},
 'wide':{**base,'parametricRimFresnelPowerFactor':2.},'lift':{**base,'parametricRimLiftFactor':.45},
 'zero':{**base,'parametricRimFresnelPowerFactor':0.},'red':{**base,'parametricRimColorFactor':[1.,.03,.02]},
 'mask':{**base,'parametricRimColorFactor':[1.,1.,1.],'rimMultiplyTexture':{'index':1,'texCoord':1}},
 'mask-invalid':{**base,'rimMultiplyTexture':{'index':999}},'masked-rim':base,'masked-off':{},'default-shade':base}
for name,values in variants.items():
    source=root/('both-mask.glb' if name.startswith('masked-') else 'constant.glb')
    raw=source.read_bytes();n=struct.unpack_from('<I',raw,12)[0];g=json.loads(raw[20:20+n]);data=raw[28+n:]
    ext=g['materials'][0]['extensions']['VRMC_materials_mtoon'];ext.update(values)
    if name=='default-shade':ext.pop('shadeColorFactor')
    payload=json.dumps(g,separators=(',',':')).encode();payload+=b' '*(-len(payload)%4)
    (out/(name+'.glb')).write_bytes(struct.pack('<4sII',b'glTF',2,12+8+len(payload)+8+len(data))+struct.pack('<I4s',len(payload),b'JSON')+payload+struct.pack('<I4s',len(data),b'BIN\0')+data)
print('Original parametric rim fixture',list(variants))
