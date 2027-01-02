"""Clip the surface into real narrow crevasses, not displaced triangles.

The uncut mesh stays mostly quads. Only cells crossing an implicit fracture
are clipped, and the shared edge intersection is computed once. The exposed
wall and floor use actual geometry with a separate normal seam at the rim.
"""
import numpy as np

LIMIT=.78
WALL_LAYERS=6

def cut(verts,faces,colors,materials,field,depth):
    field=np.asarray(field).ravel()
    depth=np.asarray(depth).ravel()
    interior=field>LIMIT
    affected=np.any(interior[faces],axis=1)
    if not affected.any():
        return verts,faces,colors,materials,{"walls":0,"cut_cells":0,"added_vertices":0}
    out_faces=list(faces[~affected])
    out_mats=list(materials[~affected])
    extra_v=[];extra_c=[]
    intersections={};bottoms={};wallverts={}
    count=len(verts);walls=0
    # Darker, blue ice below direct surface light. The renderer still
    # computes real occlusion and reflection; these are material colours.
    floor_tint=np.array([.19,.43,.55,1],dtype=float)
    def add(v,c):
        i=count+len(extra_v);extra_v.append(np.asarray(v));extra_c.append(np.asarray(c));return i
    def vertex(i):
        return verts[i] if i<count else extra_v[i-count]
    def color(i):
        return colors[i] if i<count else extra_c[i-count]
    def low(i):
        i=int(i)
        if i not in bottoms:
            v=verts[i].copy();v[2]-=depth[i]
            bottoms[i]=add(v,colors[i]*floor_tint)
        return bottoms[i]
    def crossing(i,j):
        i,j=sorted((int(i),int(j)));key=(i,j)
        if key not in intersections:
            f=float((LIMIT-field[i])/(field[j]-field[i]))
            if f<=1e-8 or f>=1-1e-8:
                v=i if f<=1e-8 else j
                intersections[key]=(v,low(v))
                return intersections[key]
            v=verts[i]+(verts[j]-verts[i])*f
            c=colors[i]+(colors[j]-colors[i])*f
            bottom=v.copy();bottom[2]-=depth[i]+(depth[j]-depth[i])*f
            intersections[key]=(add(v,c),add(bottom,c*floor_tint))
        return intersections[key]
    def wallpair(a,b):
        if a not in wallverts:
            tint=np.array([.72,.89,.98,1.])
            v0,v1=vertex(a),vertex(b);c0,c1=color(a)*tint,color(b)
            ids=[]
            for j in range(WALL_LAYERS+1):
                d=j/WALL_LAYERS;v=v0+(v1-v0)*d;c=c0+(c1-c0)*d
                # Layered bubbles and fine sediment follow world altitude
                # instead of each separate face. Subtle only, with actual
                # skylight and self-shadowing still driving the wall.
                if 0<j<WALL_LAYERS:
                    x,z,h=float(v[0]),-float(v[1]),float(v[2])
                    band=.91+.13*np.sin(11*h+1.6*np.sin(x*.7)+1.05*np.sin(z*.5))+.06*np.sin(4.3*h+np.sin(x*.32-z*.19))
                    c=c*np.array([band,band,band,1.])
                ids.append(add(v,c))
            wallverts[a]=ids
        return wallverts[a]
    def face(ids,mat):
        ids=list(dict.fromkeys(ids))
        if len(ids)>=3:
            out_faces.append(ids);out_mats.append(mat)
    def tri(ids,mat):
        nonlocal walls
        if all(interior[i] for i in ids):
            face([low(i) for i in ids],0);return
        if not any(interior[i] for i in ids):
            face(ids,mat);return
        top=[];bottom=[];pairs={}
        for pos,i in enumerate(ids):
            j=ids[(pos+1)%3]
            (bottom if interior[i] else top).append(low(i) if interior[i] else int(i))
            if interior[i]!=interior[j]:
                a,b=crossing(i,j);top.append(a);bottom.append(b);pairs[a]=b
        top=list(dict.fromkeys(top));bottom=list(dict.fromkeys(bottom))
        face(top,mat);face(bottom,0)
        # Top boundary and wall have opposite winding along their common edge.
        for k,a in enumerate(top):
            b=top[(k+1)%len(top)]
            if a in pairs and b in pairs:
                at=wallpair(a,pairs[a]);bt=wallpair(b,pairs[b])
                for j in range(WALL_LAYERS):
                    face([bt[j],at[j],at[j+1],bt[j+1]],0)
                walls+=1;break
    for i in np.flatnonzero(affected):
        a,b,c,d=faces[i]
        tri([a,b,d],materials[i]);tri([b,c,d],materials[i])
    stats={"walls":walls,"cut_cells":int(affected.sum()),"added_vertices":len(extra_v),"wall_faces":walls*WALL_LAYERS}
    return np.concatenate([verts,np.asarray(extra_v)]),out_faces,np.concatenate([colors,np.asarray(extra_c)]),np.asarray(out_mats,np.int32),stats
