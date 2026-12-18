import cv2,numpy as np,json
import cfg
_c=json.load(open(cfg.CALIB,encoding='utf-8'))
W,H=int(_c['width']),int(_c['height'])
class Cam:
    def __init__(s,p):
        s.p=p; s.f=p[0]; s.K=np.array([[p[0],0,W/2],[0,p[0],H/2],[0,0,1.]]); s.D=np.array([p[1],p[2],0,0,0.])
        s.R,_=cv2.Rodrigues(p[3:6]); s.t=p[6:9]; s.C=-s.R.T@s.t
    def proj(s,P):
        q,_=cv2.projectPoints(np.asarray(P,float).reshape(-1,1,3),s.p[3:6],s.t,s.K,s.D); return q.reshape(-1,2)
    def rays(s,uv):
        n=cv2.undistortPoints(np.asarray(uv,float).reshape(-1,1,2),s.K,s.D).reshape(-1,2)
        d=np.c_[n,np.ones(len(n))]@s.R  # R^T d
        return d/np.linalg.norm(d,axis=1)[:,None]
    def ground(s,uv,z=0.0):
        d=s.rays(uv); lam=(z-s.C[2])/d[:,2]; return s.C+d*lam[:,None]
def load():
    """camera from calib.json (tool: tools/calibra.html)"""
    return Cam(np.array([_c['f'],_c['k1'],_c['k2'],*_c['rvec'],*_c['tvec']],float))
G=np.array([0,0,-9.81])
def fit3d(cam,f,uv,fps=30.0):
    """closed-form ballistic fit: returns p0 (at t=f[0]), v0, reproj residuals (px), positions"""
    t=(np.asarray(f,float)-f[0])/fps; d=cam.rays(uv); n=len(t)
    A=np.zeros((3*n,6)); b=np.zeros(3*n)
    for i in range(n):
        dx,dy,dz=d[i]; S=np.array([[0,-dz,dy],[dz,0,-dx],[-dy,dx,0]])
        A[3*i:3*i+3,:3]=S; A[3*i:3*i+3,3:]=S*t[i]; b[3*i:3*i+3]=S@(cam.C-0.5*G*t[i]**2)
    x=np.linalg.lstsq(A,b,rcond=None)[0]; p0,v0=x[:3],x[3:]
    P=p0+v0*t[:,None]+0.5*G*t[:,None]**2
    r=np.hypot(*(cam.proj(P)-np.asarray(uv)).T)
    return p0,v0,r,P
