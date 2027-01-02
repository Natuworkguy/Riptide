"""Renderer-owned, unlit, untextured authored VRM 1.0 outline hulls.

The source mesh, rig, weights and materials are untouched. The native hull
comes from evaluated camera-frame geometry, with world or projected screen
width and a transparent front / opaque backface material. Unsupported
alpha cards retain the existing Cel path. Eligible material slots alone get
a hull, including ordinary glTF primitives joined by Blender.
"""
import math
import numpy as np


def _info(mat):
    if not mat or not mat.get('_riptide_native_mtoon_subset') or mat.get('_riptide_native_cel_mask') or mat.get('noToon') or mat.get('noInk'):
        return None
    extensions=mat.get('gltfExtensions')
    ext=extensions.get('VRMC_materials_mtoon') if hasattr(extensions,'get') else None
    if not hasattr(ext,'get') or ext.get('specVersion')!='1.0' or ext.get('outlineWidthMultiplyTexture') is not None:return None
    try:
        mode=ext.get('outlineWidthMode','none');width=ext.get('outlineWidthFactor',0);color=tuple(ext.get('outlineColorFactor',(0,0,0)));mix=ext.get('outlineLightingMixFactor',1)
        number=lambda v:isinstance(v,(int,float)) and not isinstance(v,bool) and math.isfinite(v)
        if (mode not in ('worldCoordinates','screenCoordinates') or not number(width) or not 0<width<=(1 if mode=='worldCoordinates' else .25)
                or len(color)!=3 or not all(number(v) and 0<=v<=1 for v in color)
                or not number(mix) or not 0<=mix<=1 or (mix!=0 and any(color))):return None
        return mode,width,color
    except (TypeError,ValueError):return None


def clear(world):
    bpy=world.bpy
    for ob,mesh,material in getattr(world,'_mtoon_outline_hulls',[]):
        try:bpy.data.objects.remove(ob,do_unlink=True)
        except ReferenceError:pass
        if not mesh.users:bpy.data.meshes.remove(mesh)
        if not material.users:bpy.data.materials.remove(material)
    world._mtoon_outline_hulls=[];world._mtoon_outline_sources=set();world._mtoon_outline_key=None


def _material(bpy,color):
    mat=bpy.data.materials.new('Riptide authored outline');mat.use_nodes=True;t=mat.node_tree;t.nodes.clear()
    geom=t.nodes.new('ShaderNodeNewGeometry');transparent=t.nodes.new('ShaderNodeBsdfTransparent');emit=t.nodes.new('ShaderNodeEmission')
    emit.inputs['Color'].default_value=(*color,1.);emit.inputs['Strength'].default_value=1.
    mix=t.nodes.new('ShaderNodeMixShader');out=t.nodes.new('ShaderNodeOutputMaterial')
    t.links.new(geom.outputs['Backfacing'],mix.inputs[0]);t.links.new(transparent.outputs[0],mix.inputs[1]);t.links.new(emit.outputs[0],mix.inputs[2]);t.links.new(mix.outputs[0],out.inputs['Surface'])
    return mat


def _hull_arrays(mesh,slot,info,matrix,normal_matrix,view,projection,inverse,camera_matrix,aspect):
    """Vectorized evaluated corner normals and projection. Preserve first
    occurrence order and split-normal seams without a Python object/dict
    entry and matrix multiplication for every triangle corner.
    """
    mode,width,_=info;count=len(mesh.polygons);num_loops=len(mesh.loops)
    starts=np.empty(count,np.int32);totals=np.empty(count,np.int32);slots=np.empty(count,np.int32)
    mesh.polygons.foreach_get('loop_start',starts);mesh.polygons.foreach_get('loop_total',totals);mesh.polygons.foreach_get('material_index',slots)
    chosen=slots==slot;lengths=totals[chosen]
    if not len(lengths):return [],[]
    if np.array_equal(starts,np.cumsum(totals)-totals):selected=np.flatnonzero(np.repeat(chosen,totals))
    else:selected=np.concatenate([np.arange(i,i+n,dtype=np.int32) for i,n in zip(starts[chosen],lengths)])
    del starts,totals,slots,chosen
    loop_vi=np.empty(num_loops,np.int32);mesh.loops.foreach_get('vertex_index',loop_vi);vi=loop_vi[selected]
    if len(mesh.corner_normals)==num_loops:
        norms=np.empty((num_loops,3),np.float32);mesh.corner_normals.foreach_get('vector',norms.ravel());norms=norms[selected]
    else:
        norms=np.empty((len(mesh.vertices),3),np.float32);mesh.vertices.foreach_get('normal',norms.ravel());norms=norms[vi]
    if not np.isfinite(norms).all():return [],[]
    # A compact quantized key retains actual split normals and the original
    # first-seen vertex order, matching the scalar six-decimal seam key.
    key=np.empty((len(vi),4),np.int32);key[:,0]=vi;key[:,1:]=np.rint(norms.astype(np.float64)*1e6).astype(np.int32)
    _,first,ids=np.unique(key,axis=0,return_index=True,return_inverse=True)
    order=np.argsort(first,kind='stable');remap=np.empty(len(order),np.int32);remap[order]=np.arange(len(order));ids=remap[ids];first=first[order]
    del _,key,loop_vi,selected,order,remap
    co=np.empty((len(mesh.vertices),3),np.float32);mesh.vertices.foreach_get('co',co.ravel());xyz=co[vi[first]].astype(np.float64)
    mat=np.asarray(matrix,dtype=np.float64);points=xyz@mat[:3,:3].T+mat[:3,3]
    if not np.isfinite(points).all():return [],[]
    outward=norms[first].astype(np.float64)@np.asarray(normal_matrix,dtype=np.float64).T
    if not np.isfinite(outward).all():return [],[]
    del co,xyz,norms,vi,first
    outward/=np.maximum(np.linalg.norm(outward,axis=1,keepdims=True),1e-12)
    if mode=='worldCoordinates':points+=outward*width
    else:
        v=np.asarray(view,dtype=np.float64);p=points@v[:3,:3].T+v[:3,3];n=outward@v[:3,:3].T
        proj=np.asarray(projection,dtype=np.float64);clip=p@proj[:,:3].T+proj[:,3];nd=n@proj[:,:3].T
        tangent=(nd[:,:2]*clip[:,3:4]-clip[:,:2]*nd[:,3:4])*np.array([aspect,1.])
        length=np.linalg.norm(tangent,axis=1);valid=(clip[:,3]>1e-8)&(length>1e-8)
        clip[valid,:2]+=tangent[valid]/length[valid,None]/np.array([aspect,1.])*(2*width*clip[valid,3:4])
        new=clip[valid]@np.asarray(inverse,dtype=np.float64).T;valid_ids=np.flatnonzero(valid);nonzero=np.abs(new[:,3])>1e-8
        cam=np.asarray(camera_matrix,dtype=np.float64);points[valid_ids[nonzero]]=new[nonzero,:3]/new[nonzero,3:4]@cam[:3,:3].T+cam[:3,3]
        del p,n,clip,nd,tangent,length,valid,new,valid_ids,nonzero
    del outward
    faces=[];at=0
    for length in lengths:
        face=ids[at:at+length].tolist();at+=length
        if len(set(face))>=3:faces.append(face)
    return points.tolist(),faces


def _build(world,ev,mesh,slot,info,projection,inverse,view,aspect):
    bpy=world.bpy;mode,width,color=info;ob=None;data=None;material=None
    try:
        if not mesh or not mesh.polygons:return None
        matrix=ev.matrix_world.copy();normal_matrix=matrix.to_3x3().inverted_safe().transposed()
        vertices,faces=_hull_arrays(mesh,slot,info,matrix,normal_matrix,view,projection,inverse,world.cam.matrix_world,aspect)
        if not faces:return None
        data=bpy.data.meshes.new('Riptide authored outline evaluated mesh');data.from_pydata(vertices,[],faces);data.update()
        material=_material(bpy,color);data.materials.append(material)
        ob=bpy.data.objects.new('Riptide authored outline (render only)',data);world.col.objects.link(ob)
        ob['riptideMtoonOutlineHull']=True
        for name in ('visible_shadow','visible_diffuse','visible_glossy','visible_transmission','visible_volume_scatter'):
            if hasattr(ob,name):setattr(ob,name,False)
        return ob,data,material
    except (ValueError,RuntimeError,TypeError,AttributeError,MemoryError):
        if ob and ob.name in bpy.data.objects:bpy.data.objects.remove(ob,do_unlink=True)
        if data and not data.users:bpy.data.meshes.remove(data)
        if material and not material.users:bpy.data.materials.remove(material)
        return None


def apply(world,enabled):
    if not enabled:clear(world);return
    sources=[]
    for ob in world.props:
        if ob.type!='MESH' or ob.hide_render:continue
        for slot,mat in enumerate(ob.data.materials):
            info=_info(mat)
            if info:sources.append((ob,slot,info))
    if not sources:clear(world);return
    bpy=world.bpy;cam=world.cam;sc=world.sc;aspect=sc.render.resolution_x/max(1,sc.render.resolution_y)
    # An unchanged world-coordinate hull stays allocated. A screen-space
    # hull is recomputed only when evaluated props/camera/framing changes.
    screen=any(info[0]=='screenCoordinates' for _,_,info in sources)
    key=(getattr(world,'props_key',None),tuple((ob.as_pointer(),slot,info) for ob,slot,info in sources),
         (tuple(tuple(row) for row in cam.matrix_world),cam.data.angle_y,aspect) if screen else None)
    if key==getattr(world,'_mtoon_outline_key',None):return
    clear(world);depsgraph=bpy.context.evaluated_depsgraph_get();view=cam.matrix_world.inverted()
    projection=cam.calc_matrix_camera(depsgraph,x=sc.render.resolution_x,y=sc.render.resolution_y,scale_x=1.,scale_y=1.) if screen else None
    inverse=projection.inverted() if projection else None
    # Multiple authored primitive slots share one evaluated skin snapshot,
    # never repeatedly evaluate or allocate the full character per material.
    grouped={}
    for ob,slot,info in sources:grouped.setdefault(ob,[]).append((slot,info))
    for ob,slots in grouped.items():
        ev=ob.evaluated_get(depsgraph)
        try:
            mesh=ev.to_mesh()
            for slot,info in slots:
                row=_build(world,ev,mesh,slot,info,projection,inverse,view,aspect)
                if row:world._mtoon_outline_hulls.append(row);world._mtoon_outline_sources.add(ob.as_pointer())
        except (RuntimeError,ValueError,TypeError,AttributeError,MemoryError):
            pass  # preserve the ordinary Cel surface if a hull is unsupported
        finally:ev.to_mesh_clear()
    world._mtoon_outline_key=key
