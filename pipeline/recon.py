import numpy as np,pickle,sys
import cfg
from geom import load,fit3d
import phys
from phys import sim,fitdrag
from rallies import R,PRE,POST
cam=load(); FPS=30.0; BR=0.105
GV=np.array([0,0,-9.81])
def plausible(P,v0):
    return np.abs(P[:,0]).max()<9 and np.abs(P[:,1]).max()<14.5 and P[:,2].min()>-0.8 and P[:,2].max()<8.5 and np.linalg.norm(v0)<30
def refit(p,init=None):
    if init is None:
        p0,v0,r,P=fit3d(cam,p[:,0],p[:,1:3])
    else: p0,v0=init
    p0,v0,e,P,V=fitdrag(cam,p[:,0],p[:,1:3],p0,v0)
    k=e<6
    if k.sum()>=6 and not k.all():
        p=p[k]; p0,v0,e,P,V=fitdrag(cam,p[:,0],p[:,1:3],P[k][0],V[k][0])
    return dict(p=p,p0=p0,v0=v0,P=P,V=V,rms=float(np.sqrt((e**2).mean())),f0=int(p[0,0]),f1=int(p[-1,0]))
def pieces(fl,fa,fb):
    out=[]
    for f in fl:
        if f['f0']<fa or f['f1']>fb or len(f['p'])<7: continue
        g=refit(f['p'])
        if g['rms']>3.3 or not plausible(g['P'],g['v0']): continue
        if len(g['p'])<9 and g['rms']>1.6: continue
        out.append(g)
    out.sort(key=lambda g:g['f0'])
    # merge
    ch=True
    while ch:
        ch=False
        for i in range(len(out)-1):
            a,b=out[i],out[i+1]
            if b['f0']-a['f1']>10: continue
            d={int(r[0]):r for r in a['p']}
            for r in b['p']: d.setdefault(int(r[0]),r)
            p=np.array([d[k] for k in sorted(d)]); g=refit(p)
            if g['rms']<max(a['rms'],b['rms'])+0.9 and len(g['p'])>=0.85*len(p) and plausible(g['P'],g['v0']):
                out[i]=g; del out[i+1]; ch=True; break
    # resolve overlaps: keep longer
    ch=True
    while ch:
        ch=False
        for i in range(len(out)-1):
            a,b=out[i],out[i+1]
            if b['f0']<=a['f1']-2:
                lose=i if len(a['p'])<len(b['p']) else i+1
                w=out[1-lose+2*i] if False else (b if lose==i else a); l=out[lose]
                # trim loser to non-overlapping part
                keep=l['p'][(l['p'][:,0]<w['f0'])|(l['p'][:,0]>w['f1'])]
                if len(keep)>=8:
                    g=refit(keep)
                    if g['rms']<3 and plausible(g['P'],g['v0']) and (g['f1']<w['f0'] or g['f0']>w['f1']): out[lose]=g
                    else: del out[lose]
                else: del out[lose]
                out.sort(key=lambda g:g['f0']); ch=True; break
    return out
def pos_at(g,f):
    """3D position of flight g at frame f (extrapolating ballistically outside its span)"""
    t=(f-g['f0'])/FPS; T=(g['f1']-g['f0'])/FPS
    if t<0: return g['p0']+g['v0']*t+0.5*GV*t*t
    if t>T:
        d=t-T; return g['P'][-1]+g['V'][-1]*d+0.5*GV*d*d
    P,_=sim(g['p0'],g['v0'],[t]); return P[0]
def vel_at(g,f):
    t=(f-g['f0'])/FPS; T=(g['f1']-g['f0'])/FPS
    if t<0: return g['v0']+GV*t
    if t>T: return g['V'][-1]+GV*(t-T)
    _,V=sim(g['p0'],g['v0'],[t]); return V[0]
