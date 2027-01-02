"""Original textured stylized hair cards. Real glTF MASK alpha threshold,
opaque backing, and a separate BLEND swatch. No third-party artwork."""
import io,json,math,os,struct,sys
from pathlib import Path
from PIL import Image
out=Path(sys.argv[1]);out.parent.mkdir(parents=True,exist_ok=True)
im=Image.new('RGBA',(128,128))
for y in range(128):
    for x in range(128):
        u=(x+.5)/128;v=(y+.5)/128
        top=.15+.12*((u-.5)/.30)**2;bottom=.59+.13*math.sin(u*43)+.055*math.sin(u*91)
        edge=min(u-.22,.78-u,v-top,bottom-v)
        alpha=255 if edge>.016 else 176 if edge>.006 else 112 if edge>-.004 else 0
        stripe=.5+.5*math.cos(u*110+v*8)
        im.putpixel((x,y),(int(88+40*stripe),int(38+21*stripe),int(31+15*stripe),alpha))
png=io.BytesIO();im.save(png,format='PNG');png=png.getvalue()
data=bytearray();views=[];accessors=[]
def append(blob,target=None):
    while len(data)%4:data.append(0)
    off=len(data);data.extend(blob);item={'buffer':0,'byteOffset':off,'byteLength':len(blob)}
    if target:item['target']=target
    views.append(item);return len(views)-1
def acc(vals,kind,fmt,ctype,target,bounds=False):
    flat=[a for v in vals for a in v] if isinstance(vals[0],tuple) else vals
    view=append(struct.pack('<'+fmt*len(flat),*flat),target)
    d={'bufferView':view,'componentType':ctype,'count':len(vals),'type':kind}
    if bounds:d.update(min=[min(v[i] for v in vals) for i in range(len(vals[0]))],max=[max(v[i] for v in vals) for i in range(len(vals[0]))])
    accessors.append(d);return len(accessors)-1
def card(name,x0,x1,y0,y1,z,mat):
    pos=[(x0,y0,z),(x1,y0,z),(x1,y1,z),(x0,y1,z)]
    return {'name':name,'primitives':[{'attributes':{'POSITION':acc(pos,'VEC3','f',5126,34962,True),
      'NORMAL':acc([(0.,0.,1.)]*4,'VEC3','f',5126,34962),'TEXCOORD_0':acc([(0.,1.),(1.,1.),(1.,0.),(0.,0.)],'VEC2','f',5126,34962)},
      'indices':acc([0,1,2,0,2,3],'SCALAR','H',5123,34963),'material':mat}]}
meshes=[card('HairCard',-.5,.5,0,1,.025,0),card('OpaqueFace',-.27,.27,.12,.9,-.045,1),
        card('BlendSwatch',.35,.46,.11,.24,.01,2)]
transformed=os.getenv('RIPTIDE_CEL_ALPHA_VARIANT')=='transform'
if transformed:
    meshes[0]['primitives'][0]['attributes']['COLOR_0']=acc([(1.,1.,1.,.83),(1.,1.,1.,.98),(1.,1.,1.,.98),(1.,1.,1.,.83)],'VEC4','f',5126,34962)
image=append(png)
materials=[
 {'name':'Hair cutout','alphaMode':'MASK','alphaCutoff':.55,'doubleSided':True,'pbrMetallicRoughness':{'baseColorTexture':{'index':0},'metallicFactor':0,'roughnessFactor':.72},'extras':{'toon':'hair'}},
 {'name':'Opaque face','doubleSided':True,'pbrMetallicRoughness':{'baseColorFactor':[.65,.34,.19,1.0],'metallicFactor':0,'roughnessFactor':.8},'extras':{'toon':'skin'}},
 {'name':'True blend swatch','alphaMode':'BLEND','doubleSided':True,'pbrMetallicRoughness':{'baseColorFactor':[.18,.4,.65,.35],'metallicFactor':0,'roughnessFactor':.55}}]
g={'asset':{'version':'2.0','generator':'Riptide original matte fixture'},'scene':0,'scenes':[{'nodes':[0,1,2]}],
 'nodes':[{'name':m['name'],'mesh':i} for i,m in enumerate(meshes)],'meshes':meshes,'materials':materials,
 'images':[{'bufferView':image,'mimeType':'image/png'}],'textures':[{'source':0,'sampler':0}],'samplers':[{'magFilter':9729,'minFilter':9729,'wrapS':33071,'wrapT':33071}],
 'bufferViews':views,'accessors':accessors,'buffers':[{'byteLength':len(data)}]}
if transformed:
    g['extensionsUsed']=['KHR_texture_transform']
    materials[0]['pbrMetallicRoughness']['baseColorTexture']['extensions']={'KHR_texture_transform':{'offset':[.10,.04],'scale':[.80,.90]}}
    materials[2]['pbrMetallicRoughness']['baseColorTexture']={'index':0}
payload=json.dumps(g,separators=(',',':')).encode();payload+=b' '*(-len(payload)%4);data.extend(b'\0'*(-len(data)%4))
out.write_bytes(struct.pack('<4sII',b'glTF',2,12+8+len(payload)+8+len(data))+struct.pack('<I4s',len(payload),b'JSON')+payload+struct.pack('<I4s',len(data),b'BIN\0')+data)
print('original matte fixture',out)
