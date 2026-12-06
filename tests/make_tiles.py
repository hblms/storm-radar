"""Draws the mock radar scene for tests/smoke.cjs: 7 pictures, 10 minutes apart, as 2x2 tiles of 512 px (zoom 6).
Run:  python3 tests/make_tiles.py     (needs Pillow)
You stand at 32.7,35.3. Everything moves FROM 250 degrees at 50 km/h (the mocked model wind says 60 km/h).
In the newest picture (f0; its timestamp is 8 minutes old and the app adds LAT=2, so the rain in it is 10 minutes old):
  - light rain (24 dBZ) over you, its back edge 25 km upwind  -> it stops ~20 min from now
  - a strong cell (30 dBZ rim, 45 dBZ core) from 50 to 64 km upwind -> it arrives ~50 min from now
  - two clouds off your track that never reach you"""
import math,os
from PIL import Image,ImageDraw
LAT,LON,FROM,KMH=32.7,35.3,250,50
WORLD=256*128
ux=(LON+180)/360*WORLD;r=math.radians(LAT);uy=(1-math.log(math.tan(r)+1/math.cos(r))/math.pi)/2*WORLD
tx,ty=round(ux/512)-1,round(uy/512)-1;ux-=tx*512;uy-=ty*512
KM=40075*math.cos(r)/WORLD
b=math.radians(FROM);UP=(math.sin(b),-math.cos(b))          # pixel direction towards where the clouds come from
CR=(-UP[1],UP[0])
COL={24:(0x00,0x7f,0xb4),30:(0x00,0x55,0x88),45:(0xff,0x44,0x00),20:(0x00,0xa3,0xe0)}
def ell(d,s0,s1,c,half,dbz,shift):
    """ellipse from s0..s1 km upwind of you, centred c km to the side, +-half km wide; shift = km moved back upwind"""
    cs=(s0+s1)/2+shift;a=(s1-s0)/2;pts=[]
    for i in range(72):
        t=i*math.pi/36;s=cs+a*math.cos(t);q=c+half*math.sin(t)
        pts.append((ux+(UP[0]*s+CR[0]*q)/KM,uy+(UP[1]*s+CR[1]*q)/KM))
    d.polygon(pts,fill=COL[dbz]+(255,))
out=os.path.join(os.path.dirname(os.path.abspath(__file__)),'tiles')
for k in range(7):
    im=Image.new('RGBA',(1024,1024),(0,0,0,0));d=ImageDraw.Draw(im);sh=k*KMH/6
    ell(d,-35,25,0,40,24,sh);ell(d,50,64,0,12,30,sh);ell(d,54,60,0,6,45,sh)
    ell(d,20,45,70,14,30,sh);ell(d,-60,-30,-55,18,20,sh);ell(d,90,120,-60,20,24,sh);ell(d,-20,5,110,12,30,sh)
    os.makedirs(os.path.join(out,'f%d'%k),exist_ok=True)
    for dx in (0,1):
        for dy in (0,1):
            im.crop((dx*512,dy*512,dx*512+512,dy*512+512)).save(os.path.join(out,'f%d'%k,'%d_%d.png'%(tx+dx,ty+dy)),optimize=True)
Image.new('RGBA',(512,512),(0,0,0,0)).save(os.path.join(out,'empty.png'),optimize=True)   # SCENE=dry
print('tiles',tx,ty,'user px',round(ux),round(uy))
