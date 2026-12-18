import cv2,numpy as np,sys
sys.path.insert(0,'code'); import calib; from calib import *
m=cv2.imread('bgmed.png'); lab=cv2.cvtColor(m,cv2.COLOR_BGR2LAB)
L=lab[...,0].astype(np.int16); Lm=cv2.medianBlur(lab[...,0],25).astype(np.int16)
white=((L-Lm)>18)&(lab[...,2]<135)
yel=np.load('yel.npy')>70
def run(tpR,p):
    def mdl(d):
        F=calib.model(d); F['tp']=arc(0,12.425,tpR,180,360,400); return F
    def res(p,obs):
        F=mdl(p[9]); out=[]
        for k,pts in obs.items():
            d,_=cKDTree(proj(F[k],p)).query(pts); out.append(d*(3 if k in('side','end') else 1)/np.sqrt(len(pts))*10)
        return np.concatenate(out)
    for it,thr in enumerate([10,6,4,3]):
        F=mdl(p[9]); obs={}
        for k,P in F.items():
            if k.startswith('post'): obs[k]=np.array({'postL':[(380,428),(373,279)],'postR':[(823,370),(823,283)]}[k],float); continue
            mask=yel if k in('side','end') else white
            q=proj(P,p); ys,xs=np.nonzero(mask); ok=(ys>340)
            pts=np.c_[xs[ok],ys[ok]].astype(float)
            d,_=cKDTree(q).query(pts); sel=pts[d<thr]
            # exclude pixels nearer to another feature
            if len(sel)>5: obs[k]=sel
        r=least_squares(res,p,args=(obs,),loss='soft_l1',f_scale=3,x_scale=[100,.1,.1,.1,.1,.1,1,1,1,.3]); p=r.x
    return p,obs,mdl,np.sqrt(np.mean(np.concatenate([cKDTree(proj(mdl(p[9])[k],p)).query(v)[0] for k,v in obs.items()])**2))
p0=np.load('cam1.npy')
for tpR in (6.75,6.25):
    p,obs,mdl,e=run(tpR,p0.copy()); R,_=cv2.Rodrigues(p[3:6])
    print(tpR,'rms px',round(e,2),p.round(3),'cam',(-R.T@p[6:9]).round(2),{k:len(v) for k,v in obs.items()})
    im=m.copy()
    for k,P in mdl(p[9]).items():
        cv2.polylines(im,[proj(P,p).astype(np.int32)],False,(0,0,255),1,cv2.LINE_AA)
    cv2.imwrite(f'calib2_{tpR}.jpg',im[250:720]); np.save(f'cam2_{tpR}.npy',p)
