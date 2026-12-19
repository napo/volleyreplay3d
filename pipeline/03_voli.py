"""Step 3: ball flights. Links candidates into paths and keeps those that agree
with a ballistic flight in 3D seen from the calibrated camera."""
import pickle,numpy as np,sys,time
import cfg, balltrack as bt
res=bt.merge(pickle.load(open(cfg.w('pass1.pkl'),'rb'))); N=len(res)
h=bt.heatmap(res); hot=(h>N*0.004).astype(np.float32)
import cv2; hot=cv2.dilate(hot,np.ones((3,3),np.uint8))
print('hot cells',int(hot.sum()),flush=True)
iso=bt.isolated(res,hot)
out=[];t0=time.time()
for a in range(0,N,1500):
    fl=bt.flights(res,iso,max(0,a-90),min(N,a+1500+90))
    out+=[f for f in fl if a<=f['f0']<a+1500]
    print(a,len(out),time.time()-t0,flush=True)
pickle.dump(out,open(cfg.w('flights.pkl'),'wb')); print(len(out),'flights ->',cfg.w('flights.pkl'))
