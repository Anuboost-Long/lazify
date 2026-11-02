"""Lazify Code Atlas: original editable 7-floor cutaway office building.

Run: python generate_cutaway.py
Needs: numpy, trimesh, Pillow (optional, only for materials).
Outputs:
  lazify_cutaway_office.glb -- importable into Blender or use in Three.js
  floor_01_monitoring.glb ... floor_07_tests.glb -- individually swappable floor assets
  model_manifest.json -- floor semantic identities, selection names, source metadata

The geometry is entirely procedural and original. Z-up for Blender and Three.js (glTF importer handles axes).
"""
from pathlib import Path
from collections import defaultdict
import math, json, random
import numpy as np
import trimesh
from trimesh.visual.material import PBRMaterial
from trimesh.visual.texture import TextureVisuals

OUT = Path(__file__).resolve().parent
RNG = random.Random(2077)

# Muted, architectural palette: accent for selection, not a constant arcade glow.
PALETTE = {
    'base':       ('#0C1422','#000000',.68,.81),
    'pavement':   ('#263143','#000000',.24,.84),
    'concrete':   ('#343A4A','#000000',.38,.74),
    'bevel':      ('#596376','#000000',.62,.47),
    'frame':      ('#232C3D','#000000',.78,.38),
    'facade':     ('#29364D','#000000',.38,.64),
    'wall':       ('#485369','#000000',.11,.89),
    'backglass':  ('#254158','#000000',.26,.25),
    'window':     ('#354D67','#000000',.18,.19),
    'metal':      ('#8592A2','#000000',.70,.43),
    'warmglass':  ('#CCB38E','#0C0803',.06,.22),
    'interior':   ('#667083','#000000',.18,.84),
    'wood':       ('#947B66','#000000',.10,.67),
    'chair':      ('#1C2738','#000000',.13,.67),
    'screen':     ('#23446D','#070C12',.16,.20),
    'screenlit':  ('#5288BB','#101B2A',.14,.35),
    'plant':      ('#386658','#000000',.07,.91),
    'planter':    ('#7B7D83','#000000',.35,.76),
    'purple':     ('#946BC7','#30154C',.38,.49),
    'purplelight':('#B994E2','#56327B',.31,.46),
    'amber':      ('#E0B77D','#3A210C',.22,.45),
    'emergency':  ('#DF846E','#582217',.15,.48),
    'white':      ('#D4DDE4','#222B2E',.11,.64),
}

def rgba(hexcode):
    h=hexcode.lstrip('#');return [int(h[i:i+2],16) for i in (0,2,4)]+[255]
def emissive(hexcode):
    h=hexcode.lstrip('#');return [int(h[i:i+2],16)/255 for i in (0,2,4)]

class Builder:
    def __init__(self):
        self.groups=defaultdict(lambda: defaultdict(list))
        self.stats=defaultdict(int)
    def add(self, mesh, group, kind, mat):
        self.groups[group][(kind,mat)].append(mesh)
        self.stats[group]+=len(mesh.faces)
    def box(self, group, kind, mat, x,y,z, w,d,h):
        if min(w,d,h)<=0: return
        m=trimesh.creation.box(extents=(w,d,h));m.apply_translation((x,y,z));self.add(m,group,kind,mat)
    def cyl(self,group,kind,mat,x,y,z,r,h,n=12):
        if r<=0 or h<=0:return
        m=trimesh.creation.cylinder(radius=r,height=h,sections=n);m.apply_translation((x,y,z));self.add(m,group,kind,mat)
    def sphere(self,group,kind,mat,x,y,z,r,subdiv=1):
        m=trimesh.creation.icosphere(subdivisions=subdiv,radius=r);m.apply_translation((x,y,z));self.add(m,group,kind,mat)
    def tube(self,group,kind,mat,a,b,r=.032,sections=8):
        a=np.array(a,float);b=np.array(b,float);dv=b-a
        if np.linalg.norm(dv)<.001:return
        m=trimesh.creation.cylinder(radius=r,height=np.linalg.norm(dv),sections=sections)
        t=trimesh.geometry.align_vectors([0,0,1],dv/np.linalg.norm(dv));m.apply_transform(t);m.apply_translation((a+b)/2)
        self.add(m,group,kind,mat)
    def export(self,filepath, groups=None):
        scene=trimesh.Scene()
        valid=set(groups) if groups else None
        for group in sorted(self.groups):
            if valid is not None and group not in valid: continue
            for (kind,mat),parts in sorted(self.groups[group].items()):
                if not parts:continue
                combo=trimesh.util.concatenate(parts)
                color,emi,metal,rough=PALETTE[mat]
                p=PBRMaterial(name=mat,baseColorFactor=rgba(color),emissiveFactor=emissive(emi),metallicFactor=metal,roughnessFactor=rough,doubleSided=True)
                combo.visual=TextureVisuals(material=p)
                name=f'{group}__{kind}__{mat}'
                scene.add_geometry(combo,geom_name=name,node_name=name)
        scene.export(filepath)
        return scene

B=Builder()
W,D=8.75,7.40
H=1.69
GROUND=2.15
LEVELS=[
    ('Monitoring','Monitoring & Activity',35),
    ('Panels','UI Panels',42),
    ('Modals','Modal Components',32),
    ('Hooks','State & Hooks',26),
    ('Previews','Preview Components',24),
    ('Utilities','Shared Utilities',21),
    ('Tests','Tests & Validation',20),
]

def base():
    g='BASE_Foundation'
    B.box(g,'foundation','base',0,0,.13,12.25,10.35,.34)
    B.box(g,'paving','pavement',0,0,.36,11.7,9.85,.11)
    for x in [-5.89,5.89]:B.box(g,'border','purple',x,0,.44,.038,9.88,.055)
    for y in [-4.94,4.94]:B.box(g,'border','purple',0,y,.44,11.78,.038,.055)
    for x in [-5.35,-4.65,-3.95,-3.25,3.25,3.95,4.65,5.35]:
        B.box(g,'tile-lines','frame',x,-4.12,.427,.022,1.58,.01)
    for x in [-4.9,-3.5,3.5,4.9]:
        B.box(g,'bollard','metal',x,-4.35,.62,.13,.13,.4)
        B.box(g,'bollard-light','amber',x,-4.35,.85,.12,.12,.10)
    # Planted ground strips, original hero asset dressing
    for x in [-4.82,4.82]:
        B.box(g,'garden','planter',x,2.75,.63,.78,2.1,.38)
        for j in range(4):
            yy=1.95+j*.55
            B.cyl(g,'shrubs','plant',x,yy,1.03,.19,.34,8)
    # steps / front entrance, lobby entrance faces camera y=-D/2
    B.box(g,'steps','concrete',0,-4.04,.53,2.7,.75,.23)
    B.box(g,'steps','bevel',0,-4.46,.47,3.25,.22,.09)
    B.box(g,'podium','facade',0,0,1.25,W+.55,D+.45,1.70)
    B.box(g,'podium-top','bevel',0,0,2.07,W+.88,D+.74,.20)
    B.box(g,'lobby-front','frame',0,-D/2-.25,1.18,2.85,.15,1.80)
    B.box(g,'lobby-glass','warmglass',0,-D/2-.35,1.16,2.48,.075,1.36)
    B.box(g,'lobby-midline','metal',0,-D/2-.43,1.17,.045,.06,1.48)
    B.box(g,'lobby-handle','metal',-.12,-D/2-.48,1.20,.05,.05,.34)
    B.box(g,'lobby-handle','metal',.12,-D/2-.48,1.20,.05,.05,.34)
    B.box(g,'canopy','concrete',0,-D/2-.58,2.0,3.5,1.13,.16)
    B.box(g,'canopy-light','amber',0,-D/2-1.04,1.91,2.7,.055,.03)
    # warm lower story ribbon, use inset tiny illuminated strips instead of neon whole walls
    for yy in [D/2+.24,-D/2-.24]:
        for xx in [-3.1,3.1]:B.box(g,'podium-glazing','warmglass',xx,yy,1.22,2.12,.055,.67)
    for xx in [-W/2-.25,W/2+.25]:
        for yy in [-2.2,0,2.2]:B.box(g,'podium-glazing','warmglass',xx,yy,1.22,.055,1.76,.67)
    for x in [-4.1,4.1]:
        B.box(g,'corner-post','metal',x,-D/2-.40,1.31,.10,.12,1.4)
    # Rooftop anchor body appended later


def desk(g,x,y,z,s=1.0):
    # desktop with two-legged polished frame; monitors face camera (negative y)
    B.box(g,'desk-top','wood',x,y,z+.71*s,1.12*s,.61*s,.076*s)
    for dx in [-.45,.45]:
        B.box(g,'desk-legs','metal',x+dx*s,y,z+.36*s,.052*s,.44*s,.68*s)
    B.box(g,'desk-display','frame',x,y+.04*s,z+1.01*s,.48*s,.045*s,.35*s)
    B.box(g,'desk-screen','screenlit',x,y-.003*s,z+1.01*s,.40*s,.015*s,.26*s)
    B.box(g,'desk-stand','metal',x,y+.04*s,z+.83*s,.038*s,.045*s,.15*s)
    B.box(g,'keyboard','chair',x,y-.22*s,z+.77*s,.43*s,.17*s,.02*s)
    B.box(g,'chair-seat','chair',x,y-.73*s,z+.42*s,.47*s,.41*s,.11*s)
    B.box(g,'chair-back','chair',x,y-.95*s,z+.72*s,.45*s,.10*s,.63*s)
    B.cyl(g,'chair-base','metal',x,y-.73*s,z+.17*s,.035*s,.34*s,8)
    for dx in [-.20,.20]:
        B.box(g,'chair-base','metal',x+dx*s,y-.73*s,z+.11*s,.43*s,.045*s,.035*s)

def plant(g,x,y,z,h=.62):
    B.cyl(g,'plant-pot','planter',x,y,z+.14,.155,.28,10)
    B.cyl(g,'plant-trunk','wood',x,y,z+.39,.027,.34,7)
    for dx,dy in [(-.18,.0),(.18,0),(0,-.18),(0,.18)]:
        B.sphere(g,'plant-leaves','plant',x+dx,y+dy,z+.63,h*.30,1)
    B.sphere(g,'plant-leaves','plant',x,y,z+.85,h*.29,1)

def shelves(g,x,y,z):
    for hh in [.23,.64,1.04]:B.box(g,'shelf','wood',x,y,z+hh,1.18,.24,.055)
    for dx in [-.52,.52]:B.box(g,'shelf','metal',x+dx,y,z+.6,.04,.28,1.22)
    for dx in [-.35,0,.32]:
        B.box(g,'shelf-items','facade',x+dx,y,z+.82,.17,.20,.20)

def board(g,x,y,z):
    B.box(g,'whiteboard-frame','metal',x,y,z+.94,1.42,.075,.77)
    B.box(g,'whiteboard','screen',x,y-.049,z+.94,1.34,.03,.68)
    for j in range(5):
        B.box(g,'board-data','screenlit',x-.45+j*.20,y-.072,z+.90+(j%3)*.08,.09,.011,.022)

def monitor_wall(g,z):
    for i in range(5):
        B.box(g,'video-wall-border','frame',-2.9+i*1.42,3.47,z+.98,1.20,.04,.64)
        B.box(g,'video-wall-screen','screenlit',-2.9+i*1.42,3.44,z+.98,1.11,.015,.55)
        for j in range(3): B.box(g,'screen-data','white',-3.28+i*1.42+j*.26,3.42,z+.87+j*.067,.12,.012,.017)

def floor(i,name):
    label=f'F{i:02d}_{name}'
    z=GROUND+(i-1)*H
    # Structural slab with clearly separated deck and restrained active LED trim
    B.box(label,'slab','concrete',0,0,z+.05,W+.31,D+.28,.23)
    B.box(label,'slab-edge-front','bevel',0,-D/2-.15,z+.02,W+.38,.095,.15)
    B.box(label,'slab-edge-right','bevel',W/2+.12,0,z+.02,.075,D+.32,.15)
    B.box(label,'slab-edge-back','frame',0,D/2+.13,z+.04,W+.34,.05,.13)
    B.box(label,'floor-finish','interior',0,0,z+.21,W-.26,D-.22,.055)
    # Sturdy rear and left panels, fully cut away along the front and right to expose the scene.
    B.box(label,'back-wall','wall',0,D/2-.09,z+.98,W-.11,.18,1.29)
    B.box(label,'left-wall','wall',-W/2+.05,0,z+.98,.11,D-.16,1.29)
    # high, segmented rear windows; inner glowing curtains visible behind interior props
    for xx in [-3.56,-2.48,-1.40,-.32,.76,1.84,2.92,3.65]:
        B.box(label,'rear-window','backglass',xx,D/2-.205,z+1.17,.85,.018,.55)
        B.box(label,'rear-sill','metal',xx,D/2-.24,z+.87,.87,.045,.04)
    # side windows and realistic small trim rhythm
    for yy in [-2.78,-1.76,-.74,.28,1.30,2.32]:
        B.box(label,'side-window','window',-W/2+.123,yy,z+1.14,.018,.80,.52)
    for xx in [-W/2+.13,0,W/2-.13]:
        B.box(label,'support-columns','frame',xx,-D/2+.06,z+H/2+.25,.11,.12,H-.22)
    for yy in [-D/2+.05,0,D/2-.08]:
        B.box(label,'support-columns','frame',W/2-.06,yy,z+H/2+.26,.12,.12,H-.21)
    # Ceiling fixtures under next deck; use real emissive shapes, not 2D art
    for xx in [-2.6,0,2.6]:
        B.box(label,'ceiling-fixture','frame',xx,0,z+H-.08,1.05,.21,.06)
        B.box(label,'ceiling-light','white',xx,0,z+H-.117,.85,.11,.022)
    # Furniture positions with visible negative space between desks
    for xx,yy in [(-2.25,-1.65),(0,-1.60),(2.28,-1.65),(-2.25,.95),(0,.95),(2.28,.95)]:
        desk(label,xx,yy,z+.23,.90)
    plant(label,-3.55,-2.65,z+.24,.55)
    plant(label,3.65,2.62,z+.24,.61)
    shelves(label,-3.20,2.98,z+.23)
    if name=='Monitoring':
        monitor_wall(label,z+.22)
        B.box(label,'central-console','frame',0,0,z+.37,1.24,1.01,.20)
    elif name=='Panels':
        B.box(label,'demo-workstation','facade',0,0,z+.47,1.70,1.0,.29)
        B.box(label,'demo-glass','screenlit',0,-.48,z+.82,1.23,.045,.38)
    elif name=='Modals':
        for x in [-.62,.62]:B.box(label,'modal-display','purple',x,3.40,z+1.02,.46,.09,.52)
    elif name=='Hooks':
        for xx in [-.85,0,.85]:
            B.cyl(label,'data-tower','metal',xx,2.18,z+.62,.23,.72,10)
            B.cyl(label,'data-light','purple',xx,2.18,z+1.02,.19,.07,10)
    elif name=='Previews':
        for xx in [-1.15,0,1.15]:
            B.box(label,'preview-frame','metal',xx,3.41,z+1.02,.89,.07,.71)
            B.box(label,'preview-screen','screenlit',xx,3.37,z+1.02,.81,.013,.61)
    elif name=='Utilities':
        for xx in [-1.8,1.8]:
            B.box(label,'server-rack','facade',xx,2.47,z+.71,.78,.42,.92)
            for k in range(4):B.box(label,'rack-led','amber',xx-.22,2.24,z+.43+k*.18,.10,.015,.03)
    elif name=='Tests':
        B.box(label,'testing-console','facade',0,2.28,z+.61,1.70,.70,.66)
        B.box(label,'testing-display','screenlit',0,1.87,z+.89,1.49,.018,.33)
    # Selectable thin accent strip per level: default warm white/purple not full building neon.
    B.box(label,'floor-active-edge','purple',0,-D/2-.22,z+.015,W+.3,.048,.040)
    return label

def roof():
    g='ROOF_Hvac'
    z=GROUND+7*H+.10
    B.box(g,'roof-deck','frame',0,0,z,W+.75,D+.55,.37)
    B.box(g,'roof-parapet-back','bevel',0,D/2+.2,z+.28,W+.72,.16,.24)
    B.box(g,'roof-parapet-left','bevel',-W/2-.32,0,z+.28,.16,D+.6,.24)
    B.box(g,'roof-parapet-right','bevel',W/2+.32,0,z+.28,.16,D+.6,.24)
    B.box(g,'roof-parapet-front','bevel',0,-D/2-.22,z+.28,W+.72,.16,.24)
    B.box(g,'roof-neon-edge','purple',0,-D/2-.27,z+.20,W+.61,.032,.036)
    B.box(g,'roof-neon-edge','purple',W/2+.39,0,z+.20,.032,D+.50,.036)
    # tangible mechanical details: AC vents, electrical boxes, capped fan, pipes
    for xx,yy in [(-1.85,.45),(2.12,1.31),(1.95,-1.67)]:
        B.box(g,'hvac-base','metal',xx,yy,z+.48,1.26,.80,.57)
        for j in range(5):
            B.box(g,'hvac-slats','frame',xx-.46+j*.20,yy-.405,z+.47,.065,.03,.30)
        B.box(g,'hvac-top','frame',xx,yy,z+.80,1.27,.82,.12)
    B.cyl(g,'roof-fan','frame',-.15,1.38,z+.58,.63,.51,16)
    B.cyl(g,'roof-fan-cap','metal',-.15,1.38,z+.88,.48,.09,16)
    for xx in [-3.8,3.8]:
        B.tube(g,'roof-pipes','metal',[xx,2.7,z+.4],[xx,2.7,z+1.20],.055)
    B.cyl(g,'warning-pole','metal',3.56,-3.00,z+.70,.045,.94,10)
    B.sphere(g,'warning-light','emergency',3.56,-3.00,z+1.19,.115,2)
    # Guard rail around perimeter in place of bright arcade roof billboards
    for xx in [-W/2-.22,W/2+.22]:
        for yy in [-D/2-.05,D/2+.05]:
            B.box(g,'roof-rail-post','metal',xx,yy,z+.64,.032,.032,.59)
    for yy in [-D/2-.10,D/2+.10]:
        B.box(g,'roof-rail','metal',0,yy,z+.92,W+.44,.033,.034)
    for xx in [-W/2-.23,W/2+.23]:
        B.box(g,'roof-rail','metal',xx,0,z+.92,.033,D+.28,.034)

base()
for k,(name,_,_) in enumerate(LEVELS,1):floor(k,name)
roof()

main=OUT/'lazify_cutaway_office.glb'
scene=B.export(main)

# Three-level compact version for small real directories (e.g. Motor / 10 files).
# Identical art language, roof relocated to the top of floor 3.
compact=Builder()
for group in ['BASE_Foundation','F01_Monitoring','F02_Panels','F03_Modals']:
    compact.groups[group] = B.groups[group]
for (kind,mat),meshes in B.groups['ROOF_Hvac'].items():
    for mesh in meshes:
        moved=mesh.copy()
        moved.apply_translation([0,0,-4*H])
        compact.add(moved,'ROOF_Hvac',kind,mat)
compact_path=OUT/'lazify_cutaway_office_3floor.glb'
compact_scene=compact.export(compact_path)
print('COMPACT',compact_path,compact_path.stat().st_size,'bytes')

manifest={
 'format':'glTF 2.0 binary GLB',
 'asset':'Lazify Code Atlas / Modular Cutaway Office Building',
 'modelFile':main.name,
 'zUp':True,
 'theme':'dark slate / graphite / muted violet / warm interiors',
 'units':'meters-like arbitrary scene units',
 'selectionContract':'Meshes belonging to a floor are prefixed FNN_FloorName__; map floor number to group via that prefix.',
 'floorCount':len(LEVELS),
 'floors':[],
 'rootParts':['BASE_Foundation','ROOF_Hvac'],
 'metadataWarning':'Demo file counts in the manifest are illustrative and must be replaced by the actual project graph.'
}
for i,(name,display,count) in enumerate(LEVELS,1):
    g=f'F{i:02d}_{name}'
    path=OUT/f'floor_{i:02d}_{name.lower()}.glb'
    B.export(path,[g])
    manifest['floors'].append({'index':i,'id':g,'label':display,'demoFileCount':count,'glb':path.name,'meshNamePrefix':g+'__','baseElevation':round(GROUND+(i-1)*H,3)})
(OUT/'model_manifest.json').write_text(json.dumps(manifest,indent=2))
print('FULL',main,main.stat().st_size,'bytes')
for f in manifest['floors']:
    path=OUT/f['glb'];print('FLOOR',f['id'],path.stat().st_size,'bytes')
print('vertices',sum(len(g.vertices) for g in scene.geometry.values()), 'faces',sum(len(g.faces) for g in scene.geometry.values()), 'named meshes',len(scene.geometry))
