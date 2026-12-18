"""Generate original modular Lazify Code Atlas neon-district GLB assets.

Requirements: pip install trimesh numpy
Usage: python build_assets.py
All geometry and palette created procedurally; no external 3D models.
"""
from pathlib import Path
from collections import defaultdict
import math, random
import numpy as np
import trimesh
from trimesh.transformations import rotation_matrix
from trimesh.visual.material import PBRMaterial
from trimesh.visual.texture import TextureVisuals

OUT = Path(__file__).parent
rng = random.Random(4261)

PALETTE = {
 'ground': ((13,24,44,255),(0,0,0),.58,.72),
 'platform': ((26,43,66,255),(0,0,0),.65,.48),
 'facade': ((29,48,76,255),(0,0,0),.45,.34),
 'facade2': ((37,63,97,255),(0,0,0),.50,.30),
 'roof': ((23,40,67,255),(0,0,0),.68,.38),
 'blackglass': ((6,27,55,255),(0,0,0),.24,.1),
 'steel': ((66,97,120,255),(0,0,0),.74,.33),
 'light': ((171,208,224,255),(.2,.3,.38),.38,.38),
 'warm': ((250,172,98,255),(.88,.35,.06),.1,.4),
 'purple': ((171,94,255,255),(.65,.17,.9),.3,.35),
 'pink': ((255,62,138,255),(.96,.10,.32),.3,.35),
 'cyan': ((66,232,255,255),(.12,.82,.95),.35,.35),
 'blue': ((62,132,255,255),(.12,.35,.90),.32,.35),
 'mint': ((56,255,176,255),(.1,.9,.54),.25,.35),
 'gold': ((255,179,68,255),(.95,.48,.05),.3,.38),
 'solar': ((17,57,90,255),(.03,.08,.15),.4,.25),
 'coral': ((255,111,97,255),(.95,.30,.24),.3,.35),
 'red': ((255,78,90,255),(.95,.12,.16),.3,.35),
 'tree': ((23,81,83,255),(.0,.05,.04),.2,.7),
}

class Kit:
 def __init__(self, accent):
  self.parts=defaultdict(list)
  self.accent=accent
 def add(self,m,material):
  if len(m.faces): self.parts[material].append(m)
 def box(self, x,y,z, w,h,d, material='facade'):
  m=trimesh.creation.box(extents=[w,h,d])
  m.apply_translation([x,y,z]);self.add(m,material)
 def cyl(self,x,y,z,r,h,mat='steel',sections=16):
  m=trimesh.creation.cylinder(radius=r,height=h,sections=sections)
  m.apply_transform(rotation_matrix(math.pi/2,[1,0,0]))
  m.apply_translation([x,y,z]);self.add(m,mat)
 def cone(self,x,y,z,r,h,mat='roof'):
  m=trimesh.creation.cone(radius=r,height=h,sections=8)
  m.apply_transform(rotation_matrix(-math.pi/2,[1,0,0]))
  m.apply_translation([x,y-h/2,z]);self.add(m,mat)
 def ring(self,x,y,z,r,r2,height=.12,mat=None):
  m=trimesh.creation.annulus(r_min=r,r_max=r2,height=height,sections=32)
  m.apply_transform(rotation_matrix(math.pi/2,[1,0,0]));m.apply_translation([x,y,z]);self.add(m,mat or self.accent)
 def pipe(self,points,r=.09,mat='steel'):
  # cylinder between each two points
  for a,b in zip(points,points[1:]):
   a=np.array(a,float);b=np.array(b,float);vec=b-a;dist=np.linalg.norm(vec)
   if dist<1e-5: continue
   m=trimesh.creation.cylinder(radius=r,height=dist,sections=8)
   tr=trimesh.geometry.align_vectors([0,0,1],vec/dist)
   m.apply_transform(tr);m.apply_translation((a+b)/2)
   self.add(m,mat)
 def foundation(self, accent=None):
  a=accent or self.accent
  self.box(0,.06,0,9.2,.45,9.2,'ground')
  self.box(0,.32,0,8.7,.14,8.7,'platform')
  self.box(0,.40,0,8.4,.065,8.4,a)
  self.box(0,.46,0,8.17,.20,8.17,'platform')
  for v in [-4.1,4.1]:
   self.box(v,.44,0,.14,.14,8.2,'steel')
   self.box(0,.44,v,8.2,.14,.14,'steel')
  for sx in [-1,1]:
   for sz in [-1,1]:
    self.box(sx*3.84,.75,sz*3.84,.42,.67,.42,'facade2')
    self.box(sx*3.84,1.11,sz*3.84,.34,.10,.34,a)
 def building(self, x,z,w,d,h,accent=None, windows=True):
  a=accent or self.accent
  b=.58
  self.box(x,b+h/2,z,w,h,d,'facade')
  self.box(x,b+h*.66,z,w+.12,h*.09,d+.12,'facade2')
  self.box(x,b+h+.22,z,w+.45,.44,d+.45,'roof')
  self.box(x,b+h+.47,z,w+.25,.08,d+.25,a)
  self.box(x,b+.13,z,w+.35,.17,d+.35,'steel')
  if windows:
   floors=max(1,int((h-.5)/.88)); nx=max(2,int(w/.68));nz=max(2,int(d/.68))
   for floor in range(floors):
    yy=b+.72+floor*.86
    if yy>b+h-.25: continue
    for i in range(nx):
     xx=x-w/2+(i+.5)*w/nx
     self.box(xx,yy,z-d/2-.023,w/nx*.55,.38,.055,a if (i+floor)%5!=0 else 'blackglass')
     self.box(xx,yy,z+d/2+.023,w/nx*.55,.38,.055,a if (i+floor+1)%6!=0 else 'blackglass')
    for i in range(nz):
     zz=z-d/2+(i+.5)*d/nz
     self.box(x-w/2-.023,yy,zz,.055,.38,d/nz*.54,a if (i+floor)%4!=0 else 'blackglass')
     self.box(x+w/2+.023,yy,zz,.055,.38,d/nz*.54,a if (i+floor+2)%5!=0 else 'blackglass')
 def lights(self):
  for i in range(7):
   v=-3+i
   self.box(v,.55,-3.8,.1,.03,.2,self.accent)
   self.box(v,.55,3.8,.1,.03,.2,self.accent)
 def export(self,name):
  scene=trimesh.Scene()
  for mat,meshes in self.parts.items():
   m=trimesh.util.concatenate(meshes)
   color,emit,metal,rough=PALETTE[mat]
   p=PBRMaterial(name=mat,baseColorFactor=list(color),emissiveFactor=list(emit),metallicFactor=metal,roughnessFactor=rough, doubleSided=False)
   m.visual=TextureVisuals(material=p)
   scene.add_geometry(m,node_name=mat,geom_name=f'{name}-{mat}')
  path=OUT/f'{name}.glb'
  scene.export(path)
  return path, sum(len(m.faces) for m in self.parts.values() for m in meshes) if False else sum(len(m.faces) for meshes in self.parts.values() for m in meshes)

def service_forge():
 k=Kit('mint');k.foundation();k.lights()
 k.building(0,0,4.8,4.6,5.3)
 # Cooling towers and red reactor stack
 for x in [-1.3,1.3]:
  k.cyl(x,6.25,0,.65,1.0,'steel',12)
  k.cyl(x,6.79,0,.76,.15,'mint',20)
  k.cyl(x,7.11,0,.42,.68,'facade2',12)
  k.ring(x,7.45,0,.3,.47,.14,'mint')
 for x in [-3.2,3.2]:
  k.building(x,1.3,1.2,1.6,2.0,'red')
  k.pipe([(x,2.4,1.3),(x,3.1,1.3),(x*.65,3.1,1.3),(x*.65,4.2,1.3)],.13,'steel')
 k.box(0,6.0,-2.6,2.6,.15,.3,'mint')
 k.box(0,2.45,-2.53,2.4,.75,.06,'blackglass')
 k.box(0,2.42,-2.6,2.2,.045,.1,'mint')
 k.cyl(0,6.4,0,.35,.65,'gold',12)
 return k.export('services_forge')

def controller_spire():
 k=Kit('blue');k.foundation();k.lights()
 k.building(0,0,3.35,3.35,7.1,'blue')
 for x,z in [(-2.65,-2.5),(2.65,-2.5),(-2.65,2.5),(2.65,2.5)]:
  k.building(x,z,1.25,1.25,3.2,'cyan')
  k.box(x,4.17,z,1.7,.14,1.7,'steel')
 for h in [2.2,4.2,6.15]:
  k.box(0,h,0,3.85,.17,3.85,'steel')
  k.box(0,h+.12,0,3.6,.05,3.6,'blue')
 k.cyl(0,8.35,0,.60,1.2,'steel')
 k.ring(0,9.0,0,.49,.65,.13,'cyan')
 k.cone(0,9.8,0,.68,1.7,'blue')
 k.box(0,10.55,0,.18,1.5,.18,'cyan')
 return k.export('controller_spire')

def api_terminal():
 k=Kit('cyan');k.foundation();k.lights()
 k.building(-1.5,0,3.2,4.2,4.4,'warm')
 k.building(1.8,.2,2.35,3.5,3.2,'cyan')
 k.box(0,2.8,-1.2,2.1,.25,1.3,'steel')
 for x,z in [(-2.9,-2.5),(2.9,-2.5),(-2.9,2.5),(2.9,2.5)]:
  k.box(x,1.65,z,.5,2.2,.5,'facade2')
  k.box(x,2.85,z,.67,.17,.67,'cyan')
 for y in [5.3,5.9,6.5]:
  k.ring(-1.5,y,0,.56,.76,.1,'warm')
 k.cyl(-1.5,5.89,0,.30,1.2,'steel')
 for x in [-2.5,-1.5,-.5]:
  k.pipe([(x,5.1,2.1),(x,5.8,2.1),(x,5.8,2.85)],.06,'cyan')
 return k.export('api_terminal')

def component_arcade():
 k=Kit('purple');k.foundation();k.lights()
 k.building(-1.45,-1.35,2.8,2.7,3.2,'purple')
 k.building(1.5,-1.35,2.8,2.7,4.5,'pink')
 k.building(0,1.75,5.3,2.3,2.6,'purple')
 for x in [-2.25,0,2.25]:
  k.box(x,3.6,1.75,.24,1.1,.3,'steel')
  k.box(x,4.15,1.75,.35,.2,.3,'purple')
 for x,z in [(-1.45,-1.35),(1.5,-1.35)]:
  k.cyl(x,4.9,z,.75,.6,'facade2')
  k.ring(x,5.22,z,.6,.78,.14,'purple')
 k.ring(0,3.53,1.75,1.15,1.36,.13,'pink')
 k.cyl(0,3.9,1.75,.58,.72,'steel')
 k.cone(0,4.7,1.75,.6,.9,'purple')
 return k.export('component_arcade')

def database_vault():
 k=Kit('coral');k.foundation();k.lights()
 k.building(0,0,5.7,4.9,3.0,'coral')
 for x in [-1.75,0,1.75]:
  k.cyl(x,4.65,0,.74,1.4,'steel',16)
  for y in [4.15,4.68,5.14]:
   k.ring(x,y,0,.76,.84,.09,'coral')
  k.cyl(x,5.39,0,.82,.17,'facade2')
 k.box(0,1.95,-2.51,2.3,2.3,.14,'blackglass')
 k.box(0,3.08,-2.61,2.55,.13,.12,'coral')
 for x in [-3.2,3.2]:
  k.building(x,0,1.05,3.2,2.15,'cyan')
  k.pipe([(x,2.7,-1.2),(x,3.6,-1.2),(x*.55,3.6,-1.2)],.12,'steel')
 k.ring(0,5.95,0,.25,.48,.14,'cyan')
 return k.export('database_vault')

if __name__=='__main__':
 for builder in (service_forge,controller_spire,api_terminal,component_arcade,database_vault):
  path,face_count=builder()
  test=trimesh.load(path)
  print(f'{path.name}: {path.stat().st_size/1024:.1f} KiB, faces={face_count}, geometry={len(test.geometry)}')
