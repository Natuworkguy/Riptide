"""Original glTF spheres with identical geometry/base texture and distinct
explicit VRMC_materials_mtoon 1.0 factors. No third-party character assets."""
import io,json,math,struct,sys
from pathlib import Path
from PIL import Image
out=Path(sys.argv[1]);out.mkdir(parents=True,exist_ok=True)
im=Image.new('RGB',(64,64))
for y in range(64):
    for x in range(64):
        k=.88+.12*math.cos((x+y*.2)*.36)
        im.putpixel((x,y),(round(238*k),round(224*k),round(206*k)))
png=io.BytesIO();im.save(png,format='PNG');png=png.getvalue()
variants={
 'blue':({'shadeColorFactor':[.025,.065,.62],'shadingShiftFactor':-.2,'shadingToonyFactor':.95},False),
 'red':({'shadeColorFactor':[.62,.025,.045],'shadingShiftFactor':-.2,'shadingToonyFactor':.95},False),
 'soft':({'shadeColorFactor':[.025,.065,.62],'shadingShiftFactor':.25,'shadingToonyFactor':.30},False),
 'unlit':({'shadeColorFactor':[.025,.065,.62],'shadingShiftFactor':-.2,'shadingToonyFactor':.95},True),
 'unlit-mask':({'shadeColorFactor':[.025,.065,.62],'shadingShiftFactor':-.2,'shadingToonyFactor':.95},True),
 'ordinary':(None,False),'ordinary-unlit':(None,True),
 'vertex':({'shadeColorFactor':[.025,.065,.62],'shadingShiftFactor':-.2,'shadingToonyFactor':.95},False),'ordinary-vertex':(None,False),
 'unsupported':({'shadeColorFactor':[.025,.065,.62],'shadingShiftFactor':-.2,'shadingToonyFactor':.95,'shadeMultiplyTexture':{'index':999}},False),
}
for name,(ext,unlit) in variants.items():
    data=bytearray();views=[];accessors=[]
    def append(blob,target=None):
        while len(data)%4:data.append(0)
        off=len(data);data.extend(blob);v={'buffer':0,'byteOffset':off,'byteLength':len(blob)}
        if target:v['target']=target
        views.append(v);return len(views)-1
    def acc(vals,kind,fmt,ctype,target,bounds=False):
        flat=[a for v in vals for a in v] if isinstance(vals[0],tuple) else vals
        index=append(struct.pack('<'+fmt*len(flat),*flat),target);d={'bufferView':index,'componentType':ctype,'count':len(vals),'type':kind}
        if bounds:d.update(min=[min(v[i] for v in vals) for i in range(len(vals[0]))],max=[max(v[i] for v in vals) for i in range(len(vals[0]))])
        accessors.append(d);return len(accessors)-1
    nx,ny=64,40;pos=[];norm=[];uv=[];idx=[]
    for j in range(ny+1):
        th=j*math.pi/ny
        for i in range(nx+1):
            ph=i*math.tau/nx;x=math.sin(th)*math.cos(ph);y=math.cos(th);z=math.sin(th)*math.sin(ph)
            pos.append((.45*x,.45+.45*y,.45*z));norm.append((x,y,z));uv.append((i/nx,j/ny))
    for j in range(ny):
        for i in range(nx):
            a=j*(nx+1)+i;b=a+nx+1
            if j>0:idx.extend((a,a+1,b))
            if j<ny-1:idx.extend((b,a+1,b+1))
    mesh={'name':'Original sphere','primitives':[{'attributes':{'POSITION':acc(pos,'VEC3','f',5126,34962,True),
        'NORMAL':acc(norm,'VEC3','f',5126,34962),'TEXCOORD_0':acc(uv,'VEC2','f',5126,34962)},
        'indices':acc(idx,'SCALAR','H',5123,34963),'material':0}]}
    if name in ('vertex','ordinary-vertex'):
        mesh['primitives'][0]['attributes']['COLOR_0']=acc([(.4,.9,.35,1.)]*len(pos),'VEC4','f',5126,34962)
    image_bytes=png
    if name=='unlit-mask':
        rgba=im.convert('RGBA')
        for y in range(64):
            for x in range(64):
                r,g,b,_=rgba.getpixel((x,y));rgba.putpixel((x,y),(r,g,b,255 if (x//5)%4!=0 else 0))
        masked=io.BytesIO();rgba.save(masked,format='PNG');image_bytes=masked.getvalue()
    image=append(image_bytes)
    mat={'name':'Authored material','doubleSided':False,'pbrMetallicRoughness':{'baseColorFactor':[.64,.33,.17,1.0],'baseColorTexture':{'index':0},'metallicFactor':0,'roughnessFactor':.82}}
    if name=='unlit-mask':mat.update(alphaMode='MASK',alphaCutoff=.55)
    extensions={}
    if ext:extensions['VRMC_materials_mtoon']={'specVersion':'1.0',**ext}
    if unlit:extensions['KHR_materials_unlit']={}
    if extensions:mat['extensions']=extensions
    g={'asset':{'version':'2.0','generator':'Riptide original MToon subset fixture'},'scene':0,'scenes':[{'nodes':[0]}],
        'nodes':[{'name':'Original sphere','mesh':0}],'meshes':[mesh],'materials':[mat],
        'images':[{'bufferView':image,'mimeType':'image/png'}],'textures':[{'source':0,'sampler':0}],
        'samplers':[{'magFilter':9729,'minFilter':9729,'wrapS':10497,'wrapT':10497}],
        'bufferViews':views,'accessors':accessors,'buffers':[{'byteLength':len(data)}]}
    if extensions:g['extensionsUsed']=list(extensions)
    payload=json.dumps(g,separators=(',',':')).encode();payload+=b' '*(-len(payload)%4);data.extend(b'\0'*(-len(data)%4))
    (out/(name+'.glb')).write_bytes(struct.pack('<4sII',b'glTF',2,12+8+len(payload)+8+len(data))+struct.pack('<I4s',len(payload),b'JSON')+payload+struct.pack('<I4s',len(data),b'BIN\0')+data)
print('Original MToon subset assets',list(variants))
