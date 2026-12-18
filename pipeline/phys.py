import numpy as np
from scipy.optimize import least_squares
KD=0.03   # quadratic drag coefficient [1/m] (assumed: Cd~0.4, 21 cm ball, 270 g)
G=9.81; DT=1/120.
def sim(p0,v0,T):
    """integrate with gravity+drag; return positions at times T (sorted, >=0) and final velocity"""
    T=np.asarray(T,float); n=int(np.ceil(max(T.max(),0)/DT))+1
    P=np.empty((n+1,3)); V=np.empty((n+1,3)); P[0]=p0; V[0]=v0
    p=np.array(p0,float); v=np.array(v0,float)
    for i in range(n):
        def acc(v): return np.array([0,0,-G])-KD*np.linalg.norm(v)*v
        k1=acc(v); k2=acc(v+0.5*DT*k1); k3=acc(v+0.5*DT*k2); k4=acc(v+DT*k3)
        p=p+DT*v+DT*DT/6*(k1+k2+k3); v=v+DT/6*(k1+2*k2+2*k3+k4); P[i+1]=p; V[i+1]=v
    x=T/DT; i0=np.clip(np.floor(x).astype(int),0,n-1); w=(x-i0)[:,None]
    return P[i0]*(1-w)+P[i0+1]*w, V[i0]*(1-w)+V[i0+1]*w
def fitdrag(cam,f,uv,p0,v0,fps=30.0):
    t=(np.asarray(f,float)-f[0])/fps; uv=np.asarray(uv,float)
    def res(x):
        P,_=sim(x[:3],x[3:],t); return (cam.proj(P)-uv).ravel()
    r=least_squares(res,np.r_[p0,v0],loss='soft_l1',f_scale=2.0,x_scale=[1,1,1,3,3,3],max_nfev=40)
    P,V=sim(r.x[:3],r.x[3:],t); e=np.hypot(*(cam.proj(P)-uv).T)
    return r.x[:3],r.x[3:],e,P,V
