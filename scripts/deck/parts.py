import bpy, bmesh, math, os, sys
from math import sin, cos, pi, radians
from mathutils import Vector, Matrix
from pathlib import Path

root=Path(__file__).resolve().parents[2]
assets=root/'public'/'deck'
dest=Path(sys.argv[sys.argv.index('--')+1]) if '--' in sys.argv else root/'KR-01.blend'
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.unit_settings.system='METRIC'
scene.unit_settings.length_unit='MILLIMETERS'
mats={}
def mat(name, rgb, metal=0, rough=.4):
    m=bpy.data.materials.new(name)
    m.use_nodes=True
    bs=m.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value=(*rgb,1)
    bs.inputs['Metallic'].default_value=metal
    bs.inputs['Roughness'].default_value=rough
    m.diffuse_color=(*rgb,1)
    mats[name]=m
    return m

mat('Walnut',(.16,.047,.015),0,.28)
mat('Enamel',(.024,.022,.026),.55,.32)
mat('Felt',(.014,.013,.014),0,.84)
mat('Ebony',(.008,.007,.009),.18,.38)
mat('Ink',(.002,.002,.002),.05,.53)
mat('Aluminum',(.63,.6,.55),.9,.3)
mat('Chrome',(.57,.55,.52),.96,.2)
mat('Brass',(.97,.50,.12),.89,.27)
mat('Faceplate',(.56,.46,.34),.85,.35)
mat('Knurled',(.52,.48,.4),.85,.34)
mat('Dial',(.68,.62,.52),.92,.26)
mat('Vinyl',(.009,.007,.009),.43,.23)
mat('Paper',(.54,.46,.35),0,.72)
mat('Sleeve',(.4,.36,.32),0,.63)
mat('Label',(.42,.39,.36),0,.58)
mat('Glass',(.004,.003,.002),.19,.21)
mat('Display',(.01,.006,.002),0,.42)
mat('Lamp',(1,.35,.018),.24,.2)
mat('Ruby',(.48,.018,.01),.25,.28)

# Geometry is authored in millimetres, then converted to metres before export.
def node(name, xyz=(0,0,0), parent=None):
    o=bpy.data.objects.new(name,None)
    scene.collection.objects.link(o)
    o.parent=parent
    o.location=xyz
    o.empty_display_size=6
    return o
def mesh(name,verts,faces,material,loc,parent=None,bevel=0,smooth=False):
    data=bpy.data.meshes.new(name)
    data.from_pydata(verts,[],faces)
    data.update()
    data.materials.append(mats[material])
    o=bpy.data.objects.new(name,data)
    scene.collection.objects.link(o)
    o.location=loc
    o.parent=parent
    if smooth:
        for p in data.polygons:p.use_smooth=True
    if bevel:
        mod=o.modifiers.new('Machined edges','BEVEL')
        mod.limit_method='ANGLE'
        mod.angle_limit=.45
        mod.width=bevel
        mod.segments=4 if bevel>=1 else 2
        mod.harden_normals=True
        norm=o.modifiers.new('Weighted normals','WEIGHTED_NORMAL')
        norm.keep_sharp=True
    return o

def solid(name,pos,ring,depth,material,parent=None,bevel=0,front=False):
    n=len(ring)
    pts=[(x,y,z) for z in [-depth/2,depth/2] for x,y in ring]
    if front:pts=[(x,-z,y) for x,y,z in pts]
    faces=[tuple(reversed(range(n))),tuple(range(n,n*2))]+[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    return mesh(name,pts,faces,material,pos,parent,bevel)
def rect(name,pos,w,h,depth,rad,material,parent=None,b=.15,front=False):
    ring=[]
    for i,(sx,sy) in enumerate([(1,1),(-1,1),(-1,-1),(1,-1)]):
        for j in range(9):
            a=pi/2*(i+j/8)
            ring.append((sx*(w/2-rad)+rad*cos(a),sy*(h/2-rad)+rad*sin(a)))
    return solid(name,pos,ring,depth,material,parent,b,front)
def panel(name,x,y,z,w,h,d,r,matl,parent=None,b=.18):
    return rect(name,(x,y,z),w,h,d,r,matl,parent,b,True)

def turn(name,pos,profile,material,parent=None,n=64,front=False):
    # Lathed profile (radius, axial distance), sharp rings retained at machined breaks.
    vs=[]; fs=[]
    for (r,z),(R,Z) in zip(profile,profile[1:]):
        base=len(vs)
        for i in range(n):
            t=2*pi*i/n
            for rho,a in ((r,z),(R,Z)):
                x,y=rho*cos(t),rho*sin(t)
                vs.append((x,-a,y) if front else (x,y,a))
        for i in range(n):
            k=base+i*2; j=base+((i+1)%n)*2
            if r<.0001:fs.append((k,j+1,k+1))
            elif R<.0001:fs.append((k,j,k+1))
            else:fs.append((k,j,j+1,k+1))
    return mesh(name,vs,fs,material,pos,parent,0,True)
def cyl(name,pos,r,h,material,parent=None,n=48,b=.22,front=False):
    b=min(b,h*.43,r*.32)
    v=h/2
    return turn(name,pos,[(0,-v),(r-b,-v),(r,-v+b),(r,v-b),(r-b,v),(0,v)],material,parent,n,front)
def ring(name,pos,r,w,h,material,parent=None,n=96):
    v=h/2
    return turn(name,pos,[(r-w,-v),(r,-v),(r,v),(r-w,v),(r-w,-v)],material,parent,n)
def shaft(name,p,q,r,material,parent=None,n=32):
    a,z=Vector(p),Vector(q)
    o=cyl(name,(a+z)/2,r,(z-a).length,material,parent,n,min(.12,r*.25))
    o.rotation_euler=(z-a).to_track_quat('Z','Y').to_euler()
    return o
def screw(name,x,y,z,r,parent=None,front=False):
    cyl(name,(x,y,z),r,.6,'Chrome',parent,24,.16,front)
    if front:panel('Slot',x,y-.32,z,r*1.34,.38,.08,.1,'Ink',parent,.01)
    else:
        a=rect('Slot',(x,y,z+.32),r*1.37,.36,.08,.1,'Ink',parent,.01)
        a.rotation_euler.z=x*.36
def plane(name,pos,w,h,material,parent=None):
    o=mesh(name,[(-w/2,-h/2,0),(w/2,-h/2,0),(w/2,h/2,0),(-w/2,h/2,0)],[(0,1,2,3)],material,pos,parent)
    uv=o.data.uv_layers.new(name='UVMap')
    for i,v in enumerate([(0,0),(1,0),(1,1),(0,1)]):uv.data[i].uv=v
    return o


def sleeve_faces(sleeve):
    for side in [1,-1]:
        rect('Sleeve fold',(0,0,side*2.5),313,313,1.05,1.2,'Paper',sleeve,.3)
        art=plane('Cover art',(0,0,side*3.08),312.6,312.6,'Sleeve',sleeve)
        if side==-1:art.rotation_euler.x=pi
    rect('Spine',(-155.8,0,0),1.2,312,5.2,.4,'Paper',sleeve)
    for y in (-156,156):rect('Fold',(0,y,0),312,1,5,.36,'Paper',sleeve)


def bake():
    # Apply bevels and merge static pieces by parent and material to minimize draw calls.
    bpy.context.view_layer.update()
    deps=bpy.context.evaluated_depsgraph_get()
    buckets={}
    for obj in list(scene.objects):
        if obj.type!='MESH':continue
        geo=bpy.data.meshes.new_from_object(obj.evaluated_get(deps),depsgraph=deps)
        obj.modifiers.clear();obj.data=geo
        if obj.parent:
            buckets.setdefault((obj.parent,obj.active_material),[]).append(obj)
    for (parent,material),parts in buckets.items():
        bpy.ops.object.select_all(action='DESELECT')
        for o in parts:o.select_set(True)
        ob=parts[0];bpy.context.view_layer.objects.active=ob
        if len(parts)>1:bpy.ops.object.join()
        ob.name=parent.name+'_'+material.name
        ob.data.transform(ob.matrix_basis)
        ob.matrix_basis=Matrix.Identity(4)
        ob.data.update()
    for obj in list(scene.objects):
        obj.location*=.001
        if obj.type=='MESH':obj.data.transform(Matrix.Scale(.001,4))
        else:obj.empty_display_size=.008

def texture(name,filename):
    m=mats[name]
    nodes=m.node_tree.nodes;links=m.node_tree.links
    t=nodes.new('ShaderNodeTexImage')
    t.image=bpy.data.images.load(str(assets/filename),check_existing=True)
    t.location=(-470,100)
    if name=='Walnut':
        t.projection='BOX'
        co=nodes.new('ShaderNodeTexCoord');co.location=(-720,80)
        links.new(co.outputs['Generated'],t.inputs['Vector'])
    links.new(t.outputs[0],nodes.get('Principled BSDF').inputs['Base Color'])
def aim(o,location,at):
    o.location=Vector(location)*.001
    o.rotation_euler=(Vector(at)-Vector(location)).to_track_quat('-Z','Y').to_euler()

def save():
    for a in bpy.context.screen.areas:
        if a.type=='VIEW_3D':
            a.spaces.active.region_3d.view_perspective='CAMERA'
            a.spaces.active.overlay.show_overlays=False
            a.spaces.active.shading.color_type='MATERIAL'
            a.spaces.active.clip_start=.001
    bpy.data.orphans_purge(do_recursive=True)
    bpy.ops.file.pack_all()
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.wm.save_as_mainfile(filepath=str(dest),compress=True)
