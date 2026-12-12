"""Build the KR-01 mechanism. Run from project root with Blender --background --factory-startup -P scripts/deck/build.py -- /path/to/master.blend"""
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).parent))
from parts import *

frame=node('Cabinet')
rect('Solid walnut',(0,0,43),440,340,70,15,'Walnut',frame,4.4)
rect('Inset gasket',(0,0,78),411,319,1.25,10,'Ink',frame,.32)
rect('Powder coated chassis',(0,0,78.8),409,317,1.25,9,'Enamel',frame,.5)
for x in [-175,175]:
    for y in [-137,137]:
        cyl('Isolation foot',(x,y,5),24,10,'Ebony',frame)
        cyl('Foot trim',(x,y,5),24.2,4,'Chrome',frame)
for x in [-195,195]:
    for y in [-149,149]:screw('Bolt',x,y,79.55,1.65,frame)
panel('Panel seam',0,-170,43,403,55,1.3,5,'Ink',frame)
panel('Brushed faceplate',0,-171,43,402,54,2.7,4.8,'Faceplate',frame,.62)
for x in [-196,196]:
    for z in [21.6,64.4]:screw('Recess',x,-172.4,z,.98,frame,True)
# Engraving is converted to outlines, so the file requires no installed CJK font.
font=Path('/System/Library/Fonts/Supplemental/Songti.ttc')
if font.exists():
    c=bpy.data.curves.new('Signature','FONT')
    c.resolution_u=3;c.body='保持理智'
    c.font=bpy.data.fonts.load(str(font))
    c.align_x='CENTER';c.align_y='CENTER';c.size=10;c.space_character=1.15;c.offset=.044
    o=bpy.data.objects.new('Signature',c);scene.collection.objects.link(o)
    o.rotation_euler.x=pi/2;o.location=(-155,-172.41,43);o.parent=frame;c.materials.append(mats['Ink'])
    bpy.context.view_layer.objects.active=o;o.select_set(True)
    bpy.ops.object.convert(target='MESH');o.select_set(False)
for r,w in [(4.55,.54),(2.9,.23),(1.2,.66)]:
    o=ring('Badge',(-185,-172.49,43),r,w,.12,'Ink',frame,48);o.rotation_euler.x=pi/2
for name,x,width in [('Prev',-110,23),('Play',-73,44),('Pause',-36,23),('Stop',-6,23),('Next',24,23)]:
    panel('Key well',x,-172.6,43,width+3,26,1,2,'Ink',frame)
    key=node(name,(x,-173,43))
    panel('Switch',0,-2.1,0,width-.6,21,6,1.4,'Ebony',key)
    panel('Keycap',0,-5,0,width,20.8,9,1.6,'Brass' if name=='Play' else 'Aluminum',key,1.05)
    if name in ('Prev','Next','Play'):
        sign=-1 if name=='Prev' else 1
        a=4.6 if name=='Play' else 3.5
        poly=[(-a*.74,-a),(a*.91,0),(-a*.74,a)]
        if sign==-1:poly=[(-u,v) for u,v in reversed(poly)]
        solid('Inlay',(0,-9.57,0),poly,.12,'Ink',key,0,True)
        if name!='Play':panel('Bar',sign*3.8,-9.57,0,1.12,7,.12,.15,'Ink',key,.03)
    elif name=='Pause':
        for d in [-1.95,1.95]:panel('Inlay',d,-9.57,0,2.05,7.2,.12,.15,'Ink',key,.03)
    else:panel('Inlay',0,-9.57,0,7.3,7.3,.12,.32,'Ink',key,.03)
cyl('Pilot bezel',(-73,-172.7,61.2),2.3,1.1,'Chrome',frame,40,.27,True)
cyl('Pilot lens',(-73,-173.45,61.2),1.5,.92,'Lamp',frame,40,.36,True)
panel('Bezel',88,-172.88,43,88,26,2.5,2.9,'Ebony',frame,.78)
panel('Glass inset',88,-174.1,43,85,23,1,2.2,'Glass',frame,.36)
display=plane('Readout',(88,-174.68,43),80,18,'Display',frame)
display.rotation_euler.x=pi/2
for i in range(41):
    a=(i-20)*radians(6.8)
    length=4.2 if i%5==0 else 2
    dist=21.4+length/2
    tick=panel('Volume scale',165+dist*sin(a),-172.47,43+dist*cos(a),.67 if i%5==0 else .4,length,.16,.085,'Ink',frame,.025)
    tick.rotation_euler.y=a
cyl('Dial recess',(165,-172.9,43),20,1.5,'Ebony',frame,96,.4,True)
knob=node('Volume',(165,-173,43))
turn('Dial rim',(0,0,0),[(0,0),(17.9,0),(18.6,1.3),(18.6,12),(18.25,12.8),(17.6,13.2),(0,13.2)],'Knurled',knob,112,True)
cyl('Machined face',(0,-13,0),17.7,1.35,'Dial',knob,112,.5,True)
panel('Marker',0,-13.8,14.35,1.35,6.05,.28,.4,'Ink',knob,.08)
# The record, its label and platter have separate pivots so the record can leave the deck.
cx,cy=-18,-6
cyl('Bearing',(cx,cy,80.5),151,3,'Ink',frame,144)
platter=node('Platter',(cx,cy,81))
turn('Machined platter',(0,0,0),[(0,0),(150.5,0),(152,1),(152,2.6),(151.8,2.8),(152,3),(152,12.1),(151,13.1),(149,13.1),(149,13.6),(0,13.6)],'Chrome',platter,224)
cyl('Rubber mat',(0,0,14.4),149.8,2.4,'Felt',platter,192,.42)
for r in [52,54,74,96,118,140,144,146,147.5]:
    ring('Strobe',(0,0,15.65),r,.65,.18,'Ebony',platter,160)
turn('Spindle',(cx,cy,96),[(0,0),(3.55,0),(3.55,10.6),(3.45,11.1),(3.05,11.55),(2.55,11.76),(0,11.76)],'Chrome',frame,48)
disc=node('Record',(cx,cy,97.73))
turn('Lacquer',(0,0,0),[(3.65,-1.01),(148,-1.01),(149.6,-1.16),(150,-.82),(150,.77),(149.55,1.14),(148,1.14),(147,.95),(53,.95),(51,1.07),(3.65,1.07),(3.65,-1.01)],'Vinyl',disc,240)
label=ring('Paper label',(0,0,1.13),50.1,46.43,.06,'Label',disc,152)
uv=label.data.uv_layers.new(name='UVMap')
for i,loop in enumerate(label.data.loops):
    pt=label.data.vertices[loop.vertex_index].co;uv.data[i].uv=(.5+pt.x/100.2,.5+pt.y/100.2)
ring('Pressed ridge',(0,0,1.22),9.9,.24,.06,'Paper',disc,96)
sleeve=node('Jacket',(-55,218,99))
sleeve_faces(sleeve)
sleeve.rotation_euler.x=radians(82)
sleeve.scale=(.61,)*3


# Horizontal bearing and gimbal: 211 mm pivot-to-stylus, contact at z=98.68 mm.
for z,r,h,m in [(80,29,2,'Ink'),(83,28,5,'Chrome'),(86,24,2,'Ebony'),(89,20,5,'Chrome'),(97,16.5,12,'Aluminum'),(104,17,2,'Ink'),(107,16,5,'Chrome')]:
    cyl('Bearing housing',(158,96,z),r,h,m,frame,72)
for theta in [0,2*pi/3,4*pi/3]:
    screw('Bearing bolt',158+23*cos(theta),96+23*sin(theta),85.56,1.6,frame)
yaw=node('Yaw',(158,96,124))
rect('Gimbal base',(0,0,-13),35,24,6,4,'Aluminum',yaw,1)
for sign in [-1,1]:
    rect('Gimbal',(sign*14,0,-2),6,24,27,2.6,'Chrome',yaw,1.1)
    shaft('Pin',(sign*10,0,0),(sign*19,0,0),7.7,'Ebony',yaw)
    shaft('Pivot screw',(sign*19,0,0),(sign*21,0,0),5.4,'Brass',yaw)
arm=node('Lift',(0,0,0),yaw)
rect('Yoke',(0,0,0),20,31,21,3,'Aluminum',arm,1.4)
shaft('Tube collar',(0,-13,0),(0,-19,0),7,'Ebony',arm)
shaft('Barrel',(0,10,0),(0,59,0),6.6,'Chrome',arm)
for y,l,r,m in [(23,4,12,'Ebony'),(27,2,16,'Chrome'),(29,6,17,'Ebony'),(35,18,17.5,'Aluminum'),(53,2,17,'Chrome'),(55,2,16,'Ink')]:
    shaft('Counterweight',(0,y,0),(0,y+l,0),r,m,arm,72)
# Continuously swept S-bend.
def rail(t):return Vector((12.25*sin(pi*t)**2*t**1.6*2.25,-17-162*t,-5*t*t))
vs=[];fs=[]
for i in range(49):
    t=i/48; c=rail(t)
    tangent=(rail(min(1,t+.001))-rail(max(0,t-.001))).normalized()
    u=Vector((0,0,1)).cross(tangent).normalized();v=tangent.cross(u)
    for j in range(20):
        a=2*pi*j/20;vs.append(c+4.25*(u*cos(a)+v*sin(a)))
        if i:
            k=i*20+j;q=i*20+(j+1)%20;fs.append((k-20,q-20,q,k))
mesh('Bent tonearm',vs,fs,'Chrome',(0,0,0),arm,0,True)
shaft('Chuck',(0,-171,-4.5),(0,-182,-5.3),5.5,'Chrome',arm)
for y in [-173,-175,-177]:shaft('Grip',(0,y,-4.8),(0,y-.65,-4.8),5.62,'Ebony',arm)
rect('Headshell',(0,-197,-5.5),17,38,4.6,2.1,'Ebony',arm,.6)
rect('Cartridge',(0,-201,-13),14.6,26,11,1.4,'Brass',arm,.45)
rect('Stylus mount',(0,-203,-20),12,19,4.1,1.6,'Ink',arm,.45)
shaft('Cantilever',(0,-202,-21.6),(0,-211,-24.72),.56,'Aluminum',arm,12)
shaft('Diamond',(0,-211,-24.5),(0,-211,-25.32),.29,'Ruby',arm,10)
for x in [-5,5]:
    screw('Cartridge bolt',x,-206,-3,1.38,arm)
    rect('Headshell slot',(x,-190,-3.13),2.1,9,.2,.9,'Ink',arm,.04)
shaft('Finger lift',(6,-197,-6),(18,-197,-5),1.1,'Chrome',arm)
shaft('Finger lift',(18,-197,-5),(25,-197,1),1.1,'Chrome',arm)
# Place the cradle against an actual cross-section of the curved pipe.
# Both empty nodes are retained so web tests can check the exported geometry.
station=24/48
park=.09
yaw_at_rest=Matrix.Rotation(park,3,'Z')
centre=Vector((158,96,124))+yaw_at_rest@rail(station)
tangent=yaw_at_rest@(rail(station+.0001)-rail(station-.0001))
turn_angle=math.atan2(tangent.x,-tangent.y)
sx,sy,sz=centre
node('TubeCentre',rail(station),arm)
node('RestCentre',centre,frame)
print('Seated tube centre in mm:',tuple(centre))
cyl('Arm rest',(sx,sy,97.0),5.2,36,'Chrome',frame)
cyl('Pedestal',(sx,sy,81.3),9.6,4.1,'Ebony',frame)
cyl('Ferrule',(sx,sy,84.3),6.2,3,'Brass',frame)
cyl('Collar',(sx,sy,113),6.8,5,'Chrome',frame)
def saddle(rad,outer,lip,depth,material,offset):
    # The rubber liner has 0.35 mm of side clearance with zero bottom gap.
    pts=[(-outer,-8),(outer,-8),(outer,lip),(rad+.8,lip),(rad,.35)]
    pts+=[(rad*cos(i*pi/32),.35-rad*sin(i*pi/32)) for i in range(1,33)]
    pts+=[(-rad-.8,lip),(-outer,lip)]
    obj=solid('Cradle',(sx,sy+offset,sz),pts,depth,material,frame,.18,True)
    obj.rotation_euler.z=turn_angle
saddle(5.25,10.4,2.3,8,'Brass',0)
saddle(4.60,7.0,2.5,8.35,'Ebony',0)
for side in [-1,1]:
    vec=Matrix.Rotation(turn_angle,3,'Z')@Vector((8.6*side,0,0))
    cyl('Keeper',(sx+vec.x,sy+vec.y,sz+2.45),1.6,.42,'Chrome',frame,24)


bake()
yaw.rotation_euler.z=-.35
bpy.ops.object.select_all(action='DESELECT')
bpy.ops.export_scene.gltf(filepath=str(assets/'kr01.glb'),export_format='GLB',export_yup=True,export_animations=False,export_cameras=False,export_lights=False,export_extras=False)

# The editable master gets its own studio rig, textures and camera.
texture('Label','1701.png');texture('Sleeve','1701.png');texture('Walnut','walnut.jpg')
for loc,target,color,size,watts in [
    ((-310,160,395),(-35,0,70),(1,.54,.24),.23,6),
    ((45,-390,235),(0,-120,45),(1,.84,.65),.46,3),
    ((410,185,260),(140,60,130),(.36,.58,1),.24,5)]:
    data=bpy.data.lights.new('Softbox','AREA')
    data.shape='DISK';data.size=size;data.color=color;data.energy=watts
    light=bpy.data.objects.new('Softbox',data);scene.collection.objects.link(light);aim(light,loc,target)
cam=bpy.data.objects.new('Listening position',bpy.data.cameras.new('60 mm'))
scene.collection.objects.link(cam);cam.data.lens=2610*36/1586
aim(cam,(0,-940*cos(.397),76+940*sin(.397)),(0,0,76));scene.camera=cam
scene.render.resolution_x=1586;scene.render.resolution_y=992
scene.render.engine='CYCLES';scene.cycles.samples=8;scene.render.film_transparent=True
scene.world=bpy.data.worlds.new('Studio');scene.world.color=(.15,.13,.105)
save()
