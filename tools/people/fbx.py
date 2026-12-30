"""A small reader for binary FBX files."""
import struct,zlib,numpy as np
def parse(path):
    b=open(path,'rb').read(); ver=struct.unpack_from('<I',b,23)[0]; big=ver>=7500
    def prop(p):
        t=chr(b[p]);p+=1
        if t=='Y':return struct.unpack_from('<h',b,p)[0],p+2
        if t=='C':return bool(b[p]),p+1
        if t=='I':return struct.unpack_from('<i',b,p)[0],p+4
        if t=='F':return struct.unpack_from('<f',b,p)[0],p+4
        if t=='D':return struct.unpack_from('<d',b,p)[0],p+8
        if t=='L':return struct.unpack_from('<q',b,p)[0],p+8
        if t in 'SR':
            n=struct.unpack_from('<I',b,p)[0];p+=4;return b[p:p+n],p+n
        n,enc,cl=struct.unpack_from('<III',b,p);p+=12;d=b[p:p+cl]
        if enc:d=zlib.decompress(d)
        return np.frombuffer(d,{'f':'<f4','d':'<f8','l':'<i8','i':'<i4','b':'u1'}[t],n),p+cl
    def node(p):
        if big:e,n,l=struct.unpack_from('<QQQ',b,p);p+=24
        else:e,n,l=struct.unpack_from('<III',b,p);p+=12
        nl=b[p];p+=1;name=b[p:p+nl].decode();p+=nl
        if e==0:return None,p
        ps=[]
        for _ in range(n):
            v,p=prop(p);ps.append(v)
        ch=[]
        while p<e:
            c,p=node(p)
            if c is None:break
            ch.append(c)
        return (name,ps,ch),e
    p=27;out=[]
    while True:
        c,p=node(p)
        if c is None:break
        out.append(c)
    return out
def kid(n,name):
    return next((c for c in n[2] if c[0]==name),None)
def kids(n,name): return [c for c in n[2] if c[0]==name]
