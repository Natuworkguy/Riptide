"""Reproducible native evaluated outline geometry benchmark, no user assets.
Run with Riptide's pinned bpy Python. Optional sphere segment count (256
produces 32,768 faces). Scalar reference and vectorized production arrays
must retain exact polygon topology and <.01 pixel projection error; timings
are reported, not asserted on a congested machine.
"""
import sys,time
from pathlib import Path
import numpy as np,bpy
from mathutils import Vector
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from native.world import World
from native import mtoon_outline

def scalar(mesh,slot,info,matrix,normal_matrix,view,projection,inverse,camera_matrix,aspect):
 mode,width,_=info;vertices=[];faces=[];index={};normals=mesh.corner_normals
 for poly in mesh.polygons:
  if poly.material_index!=slot:continue
  face=[]
  for li in poly.loop_indices:
   vi=mesh.loops[li].vertex_index;n=normals[li].vector if len(normals)==len(mesh.loops) else mesh.vertices[vi].normal
   key=(vi,round(n.x,6),round(n.y,6),round(n.z,6))
   if key not in index:
    p=matrix@mesh.vertices[vi].co;outward=(normal_matrix@n).normalized()
    if mode=='worldCoordinates':p+=outward*width
    else:
     q=view@p;v=view.to_3x3()@outward;clip=projection@Vector((*q,1.));nd=projection@Vector((*v,0.))
     if clip.w>1e-8:
      tangent=Vector(((nd.x*clip.w-clip.x*nd.w)*aspect,nd.y*clip.w-clip.y*nd.w))
      if tangent.length>1e-8:
       tangent.normalize();clip.x+=tangent.x/aspect*2*width*clip.w;clip.y+=tangent.y*2*width*clip.w;new=inverse@clip
       if abs(new.w)>1e-8:p=camera_matrix@Vector((new.x/new.w,new.y/new.w,new.z/new.w))
    index[key]=len(vertices);vertices.append(tuple(p))
   face.append(index[key])
  if len(set(face))>=3:faces.append(face)
 return vertices,faces

segments=int(sys.argv[1]) if len(sys.argv)>1 else 256
w=World();w.camera({'pos':[0,.55,4],'dir':[0,0,-1],'up':[0,1,0],'fov':40},320,240)
bpy.ops.mesh.primitive_uv_sphere_add(segments=segments,ring_count=segments//2,radius=.5);o=bpy.context.object;o.location=(.14,.2,.12);o.scale=(1.2,.8,1.5);o.rotation_euler=(.1,.3,.2)
for p in o.data.polygons:p.use_smooth=True
bpy.context.view_layer.update();deps=bpy.context.evaluated_depsgraph_get();ev=o.evaluated_get(deps);mesh=ev.to_mesh();projection=w.cam.calc_matrix_camera(deps,x=320,y=240,scale_x=1.,scale_y=1.);view=w.cam.matrix_world.inverted();matrix=ev.matrix_world;normal_matrix=matrix.to_3x3().inverted().transposed()
try:
 for mode,width in [('worldCoordinates',.025),('screenCoordinates',.02)]:
  args=(mesh,0,(mode,width,(.9,.018,.5)),matrix,normal_matrix,view,projection,projection.inverted(),w.cam.matrix_world,320/240)
  t=time.perf_counter();a,af=scalar(*args);scalar_sec=time.perf_counter()-t
  t=time.perf_counter();b,bf=mtoon_outline._hull_arrays(*args);vector_sec=time.perf_counter()-t
  assert af==bf and len(a)==len(b)
  projection_view=np.asarray(projection@view,dtype=np.float64);pa=np.asarray(a)@projection_view[:,:3].T+projection_view[:,3];pb=np.asarray(b)@projection_view[:,:3].T+projection_view[:,3]
  error=float(np.linalg.norm((pa[:,:2]/pa[:,3:4]-pb[:,:2]/pb[:,3:4])*np.array([160,120]),axis=1).max())
  assert error<.01,error
  print(mode,'vertices',len(a),'faces',len(af),'scalar seconds',scalar_sec,'vector seconds',vector_sec,'maximum projected pixel error',error,flush=True)
finally:ev.to_mesh_clear()
