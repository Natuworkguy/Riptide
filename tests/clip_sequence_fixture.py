"""Derive a second *original* source animation from our synthetic skinned
face fixture. Real glTF bone keyframes, two opposite motion clips and the
original separate facial animation. No third-party or user models."""
import copy,json,math,struct,sys
from pathlib import Path
source,out=map(Path,sys.argv[1:3])
raw=source.read_bytes();magic,version,total=struct.unpack_from('<4sII',raw,0);assert magic==b'glTF' and version==2 and total==len(raw)
n,kind=struct.unpack_from('<I4s',raw,12);assert kind==b'JSON';g=json.loads(raw[20:20+n])
bn,kind=struct.unpack_from('<I4s',raw,20+n);assert kind==b'BIN\0';data=bytearray(raw[28+n:28+n+bn])
a=next(a for a in g['animations'] if a['name'].startswith('Head turn'))
b=copy.deepcopy(a);b['name']='Head turn other "side"'
ch=next(c for c in a['channels'] if c['target']['path']=='rotation');si=ch['sampler'];sam=a['samplers'][si];acc=g['accessors'][sam['output']];view=g['bufferViews'][acc['bufferView']]
assert acc['componentType']==5126 and acc['type']=='VEC4' and not view.get('byteStride')
at=view.get('byteOffset',0)+acc.get('byteOffset',0);count=acc['count']
def turn(q,mul):
    x,y,z,w=q;angle=math.acos(max(-1,min(1,w)));s=math.sin(angle)
    if abs(s)<1e-7:return (0,0,0,1)
    k=math.sin(angle*mul)/s;return (x*k,y*k,z*k,math.cos(angle*mul))
opposite=[]
for i in range(count):
    q=struct.unpack_from('<4f',data,at+i*16)
    struct.pack_into('<4f',data,at+i*16,*turn(q,5))
    opposite.extend(turn(q,-5))
while len(data)%4:data.append(0)
start=len(data);data.extend(struct.pack('<'+'f'*len(opposite),*opposite))
g['bufferViews'].append({'buffer':0,'byteOffset':start,'byteLength':len(opposite)*4})
other={k:v for k,v in acc.items() if k not in ('min','max','byteOffset','bufferView')}
other['bufferView']=len(g['bufferViews'])-1;g['accessors'].append(other);b['samplers'][si]['output']=len(g['accessors'])-1
g['animations'].append(b);g['buffers'][0]['byteLength']=len(data)
payload=json.dumps(g,separators=(',',':')).encode();payload+=b' '*(-len(payload)%4);data.extend(b'\0'*(-len(data)%4))
out.parent.mkdir(parents=True,exist_ok=True);out.write_bytes(struct.pack('<4sII',b'glTF',2,12+8+len(payload)+8+len(data))+struct.pack('<I4s',len(payload),b'JSON')+payload+struct.pack('<I4s',len(data),b'BIN\0')+data)
print('Original source cue fixture:',out,[x['name'] for x in g['animations']])
