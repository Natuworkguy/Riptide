"""Original authored cel material fixture: source PBR, independent shade
and packed shifting texture, nonuniform UV transform and secondary UV."""
import io,json,math,struct,sys
from pathlib import Path
from PIL import Image
source=Path(sys.argv[1]);out=Path(sys.argv[2]);out.mkdir(parents=True,exist_ok=True)
raw=source.read_bytes();jlen=struct.unpack_from('<I',raw,12)[0];g0=json.loads(raw[20:20+jlen]);buf0=raw[28+jlen:]
variant={'constant':{},'shade':{'shadeMultiplyTexture':{'index':1,'texCoord':1}},
 'shade-uv0':{'shadeMultiplyTexture':{'index':1}},
 'shade-transform':{'shadeMultiplyTexture':{'index':1,'texCoord':1,'extensions':{'KHR_texture_transform':{'rotation':.31,'offset':[.2,.13],'scale':[1.35,.65]}}}},
 'shift':{'shadingShiftTexture':{'index':2,'scale':.85,'texCoord':1}},
 'shift-red':{'shadingShiftTexture':{'index':3,'scale':.85,'texCoord':1}},
 'shift-green':{'shadingShiftTexture':{'index':4,'scale':.85,'texCoord':1}},
 'shift-negative':{'shadingShiftTexture':{'index':2,'scale':-.85,'texCoord':1}},
 'both':{'shadeMultiplyTexture':{'index':1,'texCoord':1},'shadingShiftTexture':{'index':2,'scale':.85,'texCoord':1}},
 'shared-shift':{'shadingShiftTexture':{'index':0,'scale':.85}},
 'both-mask':{'shadeMultiplyTexture':{'index':1,'texCoord':1},'shadingShiftTexture':{'index':2,'scale':.85,'texCoord':1}},
 'ordinary-mask':None,'ordinary':None}
for name,info in variant.items():
    g=json.loads(json.dumps(g0));data=bytearray(buf0)
    def append(blob):
        while len(data)%4:data.append(0)
        off=len(data);data.extend(blob);g['bufferViews'].append({'buffer':0,'byteOffset':off,'byteLength':len(blob)});return len(g['bufferViews'])-1
    prim=g['meshes'][0]['primitives'][0];uv=g['accessors'][prim['attributes']['TEXCOORD_0']];view=g['bufferViews'][uv['bufferView']]
    vals=struct.unpack_from('<'+'f'*uv['count']*2,data,view.get('byteOffset',0)); vals2=[val for u,v in zip(vals[::2],vals[1::2]) for val in (v,1-u)]
    g['accessors'].append({**uv,'bufferView':append(struct.pack('<'+'f'*len(vals2),*vals2))});prim['attributes']['TEXCOORD_1']=len(g['accessors'])-1
    for role in ('shade','shift','shift-red','shift-green'):
        im=Image.new('RGB',(64,64))
        for y in range(64):
            for x in range(64):
                if role=='shade':rgb=(245,50,40) if x<32 else (40,240,70)
                else:
                    r=255 if x<32 else 0
                    rgb=(r,0,170) if role=='shift' else ((r,255,20) if role=='shift-red' else (0,r,170))
                im.putpixel((x,y),rgb)
        png=io.BytesIO();im.save(png,format='PNG');g['images'].append({'bufferView':append(png.getvalue()),'mimeType':'image/png'});g['textures'].append({'source':len(g['images'])-1,'sampler':0})
    if name.endswith('-mask'):
        base=g['images'][0];v=g['bufferViews'][base['bufferView']];offset=v.get('byteOffset',0);im=Image.open(io.BytesIO(data[offset:offset+v['byteLength']])).convert('RGBA')
        for y in range(im.height):
            for x in range(im.width):
                r,gc,b,_=im.getpixel((x,y));im.putpixel((x,y),(r,gc,b,0 if x//5%4==0 else 255))
        png=io.BytesIO();im.save(png,format='PNG');base['bufferView']=append(png.getvalue());g['materials'][0].update(alphaMode='MASK',alphaCutoff=.55)
    ext=g['materials'][0].get('extensions',{}).get('VRMC_materials_mtoon')
    if info is None:g['materials'][0].pop('extensions');g.pop('extensionsUsed',None)
    else:
        ext.update(shadeColorFactor=[.5,.5,.5],shadingShiftFactor=-.33,shadingToonyFactor=.95,**info)
        if name=='shade-transform':g['extensionsUsed'].append('KHR_texture_transform')
    payload=json.dumps(g,separators=(',',':')).encode();data.extend(b'\0'*(-len(data)%4));g['buffers'][0]['byteLength']=len(data);payload=json.dumps(g,separators=(',',':')).encode();payload+=b' '*(-len(payload)%4)
    out.joinpath(name+'.glb').write_bytes(struct.pack('<4sII',b'glTF',2,12+8+len(payload)+8+len(data))+struct.pack('<I4s',len(payload),b'JSON')+payload+struct.pack('<I4s',len(data),b'BIN\0')+data)
print(len(variant),'original texture variants')
