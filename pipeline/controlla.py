"""Visual check: draws the reconstructed ball and players over the real frames.
Usage: python controlla.py <rally number from 1> <times separated by commas>   e.g. controlla.py 4 4.0,5.2,9.0"""
import json,sys,os,numpy as np,cv2,subprocess
import cfg
from geom import load
cam=load(); D=json.load(open(os.path.join(cfg.OUT,'data.json'),encoding='utf-8'))
ri=int(sys.argv[1])-1; ts=[float(x) for x in sys.argv[2].split(',')]; r=D['rallies'][ri]; tiles=[]
for t in ts:
    raw=subprocess.run(['ffmpeg','-v','error','-ss',cfg.ss(r['t0']+t),'-i',cfg.VIDEO,'-frames:v','1','-f','image2pipe','-vcodec','png','-'],stdout=subprocess.PIPE).stdout
    im=cv2.imdecode(np.frombuffer(raw,np.uint8),1); i10=min(len(r['pl'][0]['x'])-1,int(round(t*10)))
    for p in r['pl']:
        x,y=p['x'][i10],p['y'][i10]; a=cam.proj([(x,y,0)])[0]; b=cam.proj([(x,y,1.7)])[0]; col=(60,60,255) if p['team']=='R' else (255,160,40)
        cv2.line(im,(int(a[0]),int(a[1])),(int(b[0]),int(b[1])),col,2 if p['o'][i10]=='1' else 1); cv2.putText(im,p['id'],(int(b[0])-8,int(b[1])-4),0,.4,col,1)
    f=min(len(r['ball']['p'])-1,int(round(t*30))); bp=r['ball']['p'][f]
    if bp:
        u=cam.proj([bp])[0]; cv2.circle(im,(int(u[0]),int(u[1])),9,(0,255,0) if r['ball']['s'][f]=='1' else (0,165,255),2)
    for q in [cam.proj([q])[0] for q in r['ball']['p'][max(0,f-25):f] if q]: cv2.circle(im,(int(q[0]),int(q[1])),1,(0,255,255),-1)
    cv2.putText(im,f'scambio {ri+1}  t={t}',(8,24),0,.7,(0,255,255),2); tiles.append(im)
out=cfg.w(f'controllo_{ri+1}.jpg'); cv2.imwrite(out,np.vstack(tiles)); print(out)
