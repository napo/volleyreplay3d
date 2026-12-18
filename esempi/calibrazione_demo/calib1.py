import cv2,numpy as np,sys
sys.path.insert(0,'code'); from calib import *
obj=np.array([(-4.5,9,0),(-2.45,8.2,0),(2.45,8.2,0),(0,0,0),(-5.3,0,0),(5.3,0,0),(-1.8,0,0),(1.8,0,0),(-5.3,0,2.55),(5.3,0,2.55)],float)
img=np.array([(806,532),(887,478),(1077,420),(641,398),(380,428),(823,370),(553,400),(730,395),(373,279),(823,283)],float)
best=None
for f in range(400,1500,50):
    K=np.array([[f,0,W/2],[0,f,H/2],[0,0,1.]])
    ok,rv,tv=cv2.solvePnP(obj,img,K,None,flags=cv2.SOLVEPNP_ITERATIVE)
    q,_=cv2.projectPoints(obj,rv,tv,K,None); e=np.sqrt(np.mean((q.reshape(-1,2)-img)**2))
    R,_=cv2.Rodrigues(rv); C=(-R.T@tv).ravel()
    print(f,round(e,1),C.round(1))
    if C[2]>0 and (best is None or e<best[0]): best=(e,f,rv,tv)
e,f,rv,tv=best
p0=np.r_[f,0,0,rv.ravel(),tv.ravel(),0.8]
obs={'side':[(517,448),(600,471),(700,500),(790,527)],'end':[(820,527),(900,502),(1000,470),(1100,438)],
 'cc':[(553,400),(730,395),(640,388),(643,410)],'ftline':[(887,478),(1077,420),(960,455)],
 'keyn':[(887,478),(1280,547),(1080,512)],'keyf':[(1077,420),(1273,438)],
 'ftc':[(865,447),(960,423)],'tp':[(900,420),(700,497),(683,533),(710,597),(890,715)],
 'postL':[(380,428),(378,300)],'postR':[(823,370),(823,290)]}
obs={k:np.array(v,float) for k,v in obs.items()}
r=least_squares(resid,p0,args=(obs,{}),loss='soft_l1',f_scale=3,x_scale=[100,.1,.1,.1,.1,.1,1,1,1,.3])
p=r.x; print(p.round(3),'rms',np.sqrt(np.mean(r.fun**2)))
R,_=cv2.Rodrigues(p[3:6]); print('cam pos',-R.T@p[6:9])
np.save('cam1.npy',p)
im=cv2.imread('bgmed.png')
for k,P in model(p[9]).items():
    q=proj(P,p).astype(np.int32); cv2.polylines(im,[q],False,(0,0,255),1,cv2.LINE_AA)
cv2.imwrite('calib1.jpg',im[250:720])
