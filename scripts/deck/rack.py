"""Build one web-ready display bay and a complete, packed Blender library."""
import json, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from parts import *

# 362 mm bays. Open fronts, a leaning jacket, a hand rail, recessed label
# holder and felt-lined channel. The neighbouring uprights share a seam.
bay=node('Bay')
mat('Backing',(.055,.018,.008))
mat('Badge',(.036,.022,.014),.4)
panel('Bookmatched back',0,77,0,362,396,9,1,'Backing',bay,.4)
for side in (-1,1):
    x=side*175
    rect('Stile',(x,7,0),12,139,396,1.1,'Walnut',bay,1)
    panel('Fluting',x,-62.9,0,1.6,395,.7,.4,'Brass',bay)
    for z in (-156,184):
        cyl('Dowel cap',(x,-63.8,z),3.8,1.6,'Brass',bay,20,.4,True)
rect('Ledge',(0,1,-175),362,157,46,2,'Walnut',bay,1.5)
rect('Footing',(0,-28,-151),337,80,2,1,'Felt',bay)
rect('Stop',(0,-47,-147),326,7,10,1,'Walnut',bay,1)
rect('Canopy',(0,6,193),362,139,10,1.4,'Walnut',bay,1)
rect('Strip light',(0,-47,187),307,9,2,1,'Lamp',bay)
for x in (-161,161):
    cyl('Stanchion',(x,-55,-140),4,23,'Brass',bay,24)
    cyl('Foot',(x,-55,-149),7,4,'Brass',bay,24)
    cyl('Finial',(x,-55,-128),4.6,4,'Brass',bay,24)
shaft('Brass guard',(-162,-55,-133),(162,-55,-133),2.4,'Brass',bay,24)
panel('Surround',0,-78,-174,300,34,2,3,'Brass',bay,.65)
panel('Plaque',0,-79.2,-174,295,30,1,1.7,'Badge',bay)
for x in (-139,139):screw('Pin',x,-80,-174,2.4,bay,True)
jacket=node('Jacket',(0,-5,6))
sleeve_faces(jacket)
jacket.rotation_euler.x=radians(79)
bake()
bpy.ops.export_scene.gltf(filepath=str(assets/'rack.glb'),export_format='GLB',
    export_animations=False,export_cameras=False,export_lights=False,export_yup=True)

texture('Walnut','walnut.jpg')
mats['Lamp'].node_tree.nodes.get('Principled BSDF').inputs['Emission Color'].default_value=(1,.65,.25,1)
mats['Lamp'].node_tree.nodes.get('Principled BSDF').inputs['Emission Strength'].default_value=4
def copy_tree(base,name,pos):
    obj=base.copy()
    scene.collection.objects.link(obj)
    obj.location+=Vector(pos)
    obj.name=name
    for piece in base.children:
        child=piece.copy()
        scene.collection.objects.link(child)
        child.parent=obj
    return obj
library=json.loads((root/'src/data/catalogue.json').read_text())['albums']
for i in range(24):
    offset=((i%6-2.5)*.362,0,(1.5-i//6)*.396)
    copy_tree(bay,'Bay %02d'%(i+1),offset)
    if i==len(library): break
    a=library[i]
    name=a['name']
    cover=copy_tree(jacket,name,offset)
    mat(name,(.65,.61,.57),0,.55)
    texture(name,'covers/'+a['tracks'][0]['id']+'.jpg')
    for face in cover.children:
        if face.active_material==mats['Sleeve']:
            face.material_slots[0].link='OBJECT'
            face.material_slots[0].material=mats[name]
    text=bpy.data.curves.new('Catalogue no.','FONT')
    text.body='%02d    /    %d    /    %02d tracks'%(i+1,a['year'],len(a['tracks']))
    text.size=.019;text.align_x='CENTER';text.align_y='CENTER'
    stamp=bpy.data.objects.new('Lettering',text)
    stamp.location=Vector(offset)+Vector((0,-.0801,-.174))
    stamp.rotation_euler.x=pi/2
    scene.collection.objects.link(stamp);text.materials.append(mats['Brass'])
for base in (bay,jacket):
    for child in list(base.children):bpy.data.objects.remove(child,do_unlink=True)
    bpy.data.objects.remove(base,do_unlink=True)
for x in (-720,0,720):
    light=bpy.data.lights.new('Gallery light','AREA')
    light.size=1.2;light.energy=14;light.color=(1,.83,.65)
    obj=bpy.data.objects.new('Gallery light',light)
    scene.collection.objects.link(obj)
    aim(obj,(x,-950,760),(x,0,0))
cam=bpy.data.objects.new('Library view',bpy.data.cameras.new('Gallery'))
scene.collection.objects.link(cam);cam.data.lens=65
aim(cam,(0,-4500,100),(0,0,0));scene.camera=cam
scene.render.resolution_x=1620;scene.render.resolution_y=1180
scene.render.engine='CYCLES';scene.cycles.samples=6;scene.render.film_transparent=True
scene.world=bpy.data.worlds.new('Studio');scene.world.color=(.22,.18,.14)
save()
