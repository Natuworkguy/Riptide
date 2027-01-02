"""Original synthetic glTF face fixture: exact named targets, unknown channel,
a real clip and skin, plus a morph-only direct-VRM-style version."""
import bpy, math, sys
from pathlib import Path
out=Path(sys.argv[-1]);out.mkdir(parents=True,exist_ok=True)
def material(name,col):
    m=bpy.data.materials.new(name);m.diffuse_color=(*col,1);m.use_nodes=True
    bs=m.node_tree.nodes.get('Principled BSDF');bs.inputs['Base Color'].default_value=(*col,1);bs.inputs['Roughness'].default_value=.78;return m
for profile in ('arkit','vrm'):
    bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=40,ring_count=24,location=(0,0,1.5))
    head=bpy.context.object;head.scale=(.19,.135,.235);head.data.materials.append(material('Warm ceramic',(.72,.39,.25)))
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    for p in head.data.polygons:p.use_smooth=True
    verts=[];faces=[];mats=[];parts={}
    def ellipse(name,x,z,rx,rz,y,mat):
        start=len(verts);verts.append((x,y,z))
        for k in range(32):
            a=2*math.pi*k/32;verts.append((x+rx*math.cos(a),y,z+rz*math.sin(a)))
        for k in range(32):faces.append((start,start+1+k,start+1+(k+1)%32));mats.append(mat)
        parts[name]=(range(start,len(verts)),x,z)
    ellipse('mouth',0,1.423,.047,.009,-.136,0)
    for k,x in [('L',.068),('R',-.068)]:
        ellipse('eye'+k,x,1.56,.047,.029,-.136,1)
        ellipse('iris'+k,x,1.56,.018,.021,-.138,0)
    ellipse('accent',-.075,1.47,.013,.009,-.137,2)
    mesh=bpy.data.meshes.new('Editable face');mesh.from_pydata(verts,[],faces)
    for name,color in [('Ink',(.015,.009,.017)),('Paper',(.9,.84,.72)),('Accent',(.62,.045,.08))]:mesh.materials.append(material(name,color))
    for p,mat in zip(mesh.polygons,mats):p.material_index=mat
    face=bpy.data.objects.new('Face',mesh);bpy.context.collection.objects.link(face)
    face.shape_key_add(name='Basis')
    def key(name,labels,sx=1,sz=1,dx=0,dz=0):
        k=face.shape_key_add(name=name);k.value=0
        for label in labels:
            ids,x,z=parts[label]
            for i in ids:
                co=k.data[i].co;co.x=x+(co.x-x)*sx+dx;co.z=z+(co.z-z)*sz+dz
        return k
    if profile=='arkit':
        jaw=key('jawOpen',['mouth'],sz=4);key('mouthClose',['mouth'],sz=.06);key('mouthFunnel',['mouth'],sx=.65,sz=2);key('mouthPucker',['mouth'],sx=.5)
        key('mouthPressLeft',['mouth'],sz=.3);key('mouthStretchLeft',['mouth'],sx=1.4);key('mouthRollLower',['mouth'],dz=.004)
        for k,side in [('L','Left'),('R','Right')]:
            key('eyeBlink'+side,['eye'+k,'iris'+k],sz=.08);key('eyeLookOut'+side,['iris'+k],dx=.012 if k=='L' else -.012);key('eyeLookIn'+side,['iris'+k],dx=-.012 if k=='L' else .012)
            key('eyeLookUp'+side,['iris'+k],dz=.009);key('eyeLookDown'+side,['iris'+k],dz=-.009)
    else:
        jaw=key('aa',['mouth'],sz=4)
        for name,x,z in [('ih',1.3,1.2),('ou',.55,2),('ee',1.5,2.3),('oh',.75,3.3)]:key(name,['mouth'],sx=x,sz=z)
        for k,side in [('L','Left'),('R','Right')]:key('blink'+side,['eye'+k,'iris'+k],sz=.08)
        for n,x,z in [('lookLeft',-.012,0),('lookRight',.012,0),('lookUp',0,.009),('lookDown',0,-.009)]:key(n,['irisL','irisR'],dx=x,dz=z)
    unknown=key('customAccent',['accent'],sx=1.8);jaw.value=.15;unknown.value=.27
    key('Smile "soft" <take>',['mouth'],sx=1.65,sz=.6,dz=.012)
    key('Brow up',['eyeL','irisL','eyeR','irisR'],dz=.012)
    for f,a,b in [(1,.15,.27),(25,.4,.61)]:
        jaw.value=a;jaw.keyframe_insert('value',frame=f);unknown.value=b;unknown.keyframe_insert('value',frame=f)
    face.data.shape_keys.animation_data.action.name='Base expression'
    if profile=='arkit':
        bpy.ops.object.armature_add(location=(0,0,0))
        rig=bpy.context.object;rig.name='Character skeleton'
        bpy.ops.object.mode_set(mode='EDIT');bone=rig.data.edit_bones[0];bone.name='Head';bone.head=(0,0,1.2);bone.tail=(0,0,1.7);bpy.ops.object.mode_set(mode='OBJECT')
        for obj in (face,head):
            group=obj.vertex_groups.new(name='Head');group.add(range(len(obj.data.vertices)),1,'REPLACE')
            m=obj.modifiers.new('Source skin','ARMATURE');m.object=rig;obj.parent=rig
        p=rig.pose.bones['Head'];p.rotation_mode='XYZ'
        for f,v in [(1,0),(25,.12)]:p.rotation_euler[1]=v;p.keyframe_insert('rotation_euler',frame=f)
        rig.animation_data.action.name='Head turn'
    bpy.context.scene.frame_set(1);bpy.context.scene.render.fps=24
    for k in face.data.shape_keys.key_blocks:
        if k.name not in ('Basis',jaw.name,unknown.name):k.value=0
    bpy.ops.export_scene.gltf(filepath=str((out/(profile+'.glb')).resolve()),export_format='GLB',export_animations=True)
    print(profile,'fixture created')
