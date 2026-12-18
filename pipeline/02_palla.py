"""Step 2: ball candidates. For every frame (30/s) it looks for small moving blobs that differ
from the background; it also saves the boxes of large blobs (people)."""
import cv2,numpy as np,subprocess,sys,pickle,time
import cfg
from geom import W,H
T0=cfg.T0; DUR=cfg.T1-cfg.T0
out=cfg.w('pass1.pkl')
bg=cv2.imread(cfg.w('bgmed.png'))
k=np.ones((3,3),np.uint8)
E=cv2.subtract(cv2.dilate(bg,k),cv2.erode(bg,k)); E=E[...,0].astype(np.uint16)+E[...,1]+E[...,2]
thr=np.clip(45+1.2*E,0,765).astype(np.float32)
p=subprocess.Popen(['ffmpeg','-v','error','-ss',cfg.ss(T0),'-t',str(DUR),'-i',cfg.VIDEO,'-vf','fps=30','-f','rawvideo','-pix_fmt','bgr24','-'],stdout=subprocess.PIPE,bufsize=W*H*3*4)
prev=[];res=[];n=0;t0=time.time()
while True:
    buf=p.stdout.read(W*H*3)
    if len(buf)<W*H*3: break
    f=np.frombuffer(buf,np.uint8).reshape(H,W,3)
    d=cv2.absdiff(f,bg); ds=cv2.transform(d,np.ones((1,3),np.float32))  # sum channels float? keep uint8 saturate
    ds=d[...,0].astype(np.float32)+d[...,1]+d[...,2]
    m=(ds>thr).astype(np.uint8)
    balls=[];blobs=[]
    if len(prev)>=2:
        mv=cv2.absdiff(f,prev[-2]); mvs=(mv.max(2)>18).astype(np.uint8); mvs=cv2.dilate(mvs,np.ones((5,5),np.uint8))
        nl,lab,st,cen=cv2.connectedComponentsWithStats(m,connectivity=8)
        for i in range(1,nl):
            x,y,w,h,a=st[i]
            if a<5: continue
            if a<=220 and w<=24 and h<=24:
                if a/(w*h)<0.4 or max(w,h)/max(1,min(w,h))>2.6: continue
                sub=lab[y:y+h,x:x+w]==i
                if mvs[y:y+h,x:x+w][sub].mean()<0.5: continue
                col=f[y:y+h,x:x+w][sub].mean(0)
                balls.append((cen[i][0],cen[i][1],a,w,h,float(ds[y:y+h,x:x+w][sub].mean()),*col))
            elif a>=120:
                blobs.append((x,y,w,h,a))
    res.append((np.array(balls,np.float32).reshape(-1,9),np.array(blobs,np.int32).reshape(-1,5)))
    prev.append(f.copy()); prev=prev[-3:]; n+=1
    if n%3000==0: print(n,time.time()-t0,flush=True)
pickle.dump(res,open(out,'wb'))
print('done',n,time.time()-t0)
