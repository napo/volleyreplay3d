import cv2,numpy as np,json,sys
from scipy.optimize import least_squares
from scipy.spatial import cKDTree
W,H=1280,720
def arc(cx,cy,r,a0,a1,n=200):
    a=np.radians(np.linspace(a0,a1,n)); return np.c_[cx+r*np.cos(a),cy+r*np.sin(a),np.zeros(n)]
def seg(p,q,n=200):
    p=np.array(p,float);q=np.array(q,float);t=np.linspace(0,1,n)[:,None]; r=p+(q-p)*t
    return np.c_[r,np.zeros(n)] if r.shape[1]==2 else r
# world: x along net (+ = far sideline from camera), y along court (+ = near/blue end), z up
def model(post_d):
    F={}
    F['side']=seg((-4.5,0),(-4.5,9)); F['end']=seg((-4.5,9),(4.5,9))
    F['cc']=arc(0,0,1.8,0,360,400)
    F['ftline']=seg((-2.45,8.2),(2.45,8.2))
    F['keyn']=seg((-2.45,8.2),(-2.45,14)); F['keyf']=seg((2.45,8.2),(2.45,14))
    F['ftc']=arc(0,8.2,1.8,180,360)
    F['tp']=arc(0,12.425,6.75,180,360,400)
    F['postL']=seg((-4.5-post_d,0,0),(-4.5-post_d,0,2.55)); F['postR']=seg((4.5+post_d,0,0),(4.5+post_d,0,2.55))
    return F
def proj(P,p):
    f,k1,k2=p[0],p[1],p[2]; rv=p[3:6]; tv=p[6:9]
    K=np.array([[f,0,W/2],[0,f,H/2],[0,0,1]])
    q,_=cv2.projectPoints(np.asarray(P,float).reshape(-1,1,3),rv,tv,K,np.array([k1,k2,0,0,0.]))
    return q.reshape(-1,2)
def resid(p,obs,wts):
    F=model(p[9]); out=[]
    for k,pts in obs.items():
        m=proj(F[k],p); d,_=cKDTree(m).query(pts)
        out.append(d*wts.get(k,1))
    return np.concatenate(out)
def cam_init():
    # camera approx at (-11,15,4.5) looking at (0,3,1)
    C=np.array([-11,15,4.5]); T=np.array([1,3,1.]); z=T-C; z/=np.linalg.norm(z)
    x=np.cross(z,[0,0,1]); x/=np.linalg.norm(x); y=np.cross(z,x)
    R=np.stack([x,y,z]); rv,_=cv2.Rodrigues(R); tv=-R@C
    return np.r_[700,-0.2,0.0,rv.ravel(),tv,0.8]
if __name__=='__main__':
    obs={'side':[(517,448),(600,471),(700,500),(790,527)],'end':[(820,527),(900,502),(1000,470),(1100,438)],
     'cc':[(553,400),(730,395),(640,388),(643,410)],'ftline':[(887,478),(1077,420),(960,455)],
     'keyn':[(887,478),(1280,547),(1080,512)],'keyf':[(1077,420),(1273,438)],
     'ftc':[(865,447),(960,423)],'tp':[(900,420),(700,497),(683,533),(710,597),(890,715)],
     'postL':[(380,428),(378,300)],'postR':[(823,370),(823,290)]}
    obs={k:np.array(v,float) for k,v in obs.items()}
    p0=cam_init()
    r=least_squares(resid,p0,args=(obs,{}),loss='soft_l1',f_scale=5,x_scale=[100,.1,.1,.1,.1,.1,1,1,1,.3])
    p=r.x; print(p, 'rms',np.sqrt(np.mean(r.fun**2)))
    R,_=cv2.Rodrigues(p[3:6]); print('cam pos',-R.T@p[6:9])
    np.save('cam0.npy',p)
    im=cv2.imread('bgmed.png')
    for k,P in model(p[9]).items():
        q=proj(P,p).astype(np.int32); cv2.polylines(im,[q],False,(0,0,255),1,cv2.LINE_AA)
    cv2.imwrite('calib0.jpg',im[250:720])
