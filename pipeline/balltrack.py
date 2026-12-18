import numpy as np,pickle,sys
from geom import load,fit3d
CAM=load()
def merge(res,rad=11):
    out=[]
    for c,b in res:
        if len(c)>1:
            c=c[np.argsort(-c[:,2])]; keep=[];used=np.zeros(len(c),bool)
            for i in range(len(c)):
                if used[i]: continue
                d=np.hypot(c[:,0]-c[i,0],c[:,1]-c[i,1]); g=(d<rad)&~used; used|=g
                w=c[g,2]; r=c[i].copy(); r[0]=(c[g,0]*w).sum()/w.sum(); r[1]=(c[g,1]*w).sum()/w.sum(); r[2]=w.sum(); keep.append(r)
            c=np.array(keep,np.float32)
        out.append((c,b))
    return out
def isolated(res,heat=None):
    """per frame: boolean mask of candidates not touching big foreground blobs / static hot spots"""
    out=[]
    for c,b in res:
        ok=np.ones(len(c),bool)
        if len(c) and len(b):
            x=c[:,0][:,None]; y=c[:,1][:,None]; m=5
            ins=(x>b[:,0]-m)&(x<b[:,0]+b[:,2]+m)&(y>b[:,1]-m)&(y<b[:,1]+b[:,3]+m)
            ok&=~ins.any(1)
        if len(c) and heat is not None:
            ok&=heat[np.clip(c[:,1].astype(int)//4,0,179),np.clip(c[:,0].astype(int)//4,0,319)]<1
        ok&=(c[:,2]>=6)&(c[:,2]<=220) if len(c) else ok
        out.append(ok)
    return out
def heatmap(res):
    h=np.zeros((180,320),np.float32)
    for c,_ in res:
        if len(c): np.add.at(h,(np.clip(c[:,1].astype(int)//4,0,179),np.clip(c[:,0].astype(int)//4,0,319)),1)
    return h
def fitq(f,x,y,deg=2):
    t0=f[0]; t=f-t0; A=np.vander(t,deg+1,increasing=True)
    cx=np.linalg.lstsq(A,x,rcond=None)[0]; cy=np.linalg.lstsq(A,y,rcond=None)[0]
    return t0,cx,cy
def pred(m,f):
    t0,cx,cy=m; t=f-t0; return sum(c*t**i for i,c in enumerate(cx)),sum(c*t**i for i,c in enumerate(cy))
def seeds(res,iso,f0,f1):
    act=[];done=[]
    for fi in range(f0,f1):
        c=res[fi][0][iso[fi]]; used=np.zeros(len(c),bool)
        for t in act:
            p=t; dt=fi-p[-1][0]
            v=np.array([p[-1][1]-p[-2][1],p[-1][2]-p[-2][2]])/(p[-1][0]-p[-2][0])
            pr=np.array(p[-1][1:3])+v*dt+np.array([0,0.3*dt*dt])
            if len(c):
                d=np.hypot(c[:,0]-pr[0],c[:,1]-pr[1]); d[used]=1e9; j=int(np.argmin(d))
                if d[j]<6+3.0*dt: p.append((fi,float(c[j,0]),float(c[j,1]),float(c[j,2]))); used[j]=True
        keep=[]
        for t in act:
            (done if fi-t[-1][0]>4 else keep).append(t)
        act=keep
        if fi>f0:
            pc=res[fi-1][0][iso[fi-1]]
            for j in np.nonzero(~used)[0]:
                if not len(pc): break
                d=np.hypot(pc[:,0]-c[j,0],pc[:,1]-c[j,1]); i=int(np.argmin(np.where(d>1.0,d,1e9)))
                if 1.0<d[i]<45: act.append([(fi-1,float(pc[i,0]),float(pc[i,1]),float(pc[i,2])),(fi,float(c[j,0]),float(c[j,1]),float(c[j,2]))])
        act=[t for t in act if not(len(t)==2 and fi-t[-1][0]>=3)]
    done+=act
    return [np.array(t) for t in done if len(t)>=4]
def extend(res,s,f0,f1):
    """model-based extension of a seed through clutter, both directions"""
    pts={int(r[0]):(r[1],r[2],r[3]) for r in s}
    def model(direction):
        f=np.array(sorted(pts)); f=f[-14:] if direction>0 else f[:14]
        xy=np.array([pts[k][:2] for k in f]); return fitq(f.astype(float),xy[:,0],xy[:,1],2 if len(f)>=5 else 1)
    for direction in (1,-1):
        miss=0; fi=(max(pts) if direction>0 else min(pts))+direction
        while f0<=fi<f1 and miss<6:
            m=model(direction); px,py=pred(m,fi); c=res[fi][0]; got=False
            if len(c):
                d=np.hypot(c[:,0]-px,c[:,1]-py); j=int(np.argmin(d))
                if d[j]<5+1.2*miss: pts[fi]=(float(c[j,0]),float(c[j,1]),float(c[j,2])); got=True
            miss=0 if got else miss+1; fi+=direction
    f=np.array(sorted(pts)); p=np.array([(k,)+pts[k] for k in f],float)
    m=fitq(p[:,0],p[:,1],p[:,2],2)
    p0,v0,r,P=fit3d(CAM,p[:,0],p[:,1:3])
    k=r<5
    if k.sum()>=5 and not k.all():
        p=p[k]; m=fitq(p[:,0],p[:,1],p[:,2],2); p0,v0,r,P=fit3d(CAM,p[:,0],p[:,1:3])
    return p,m,float(np.sqrt((r**2).mean())),p0,v0,P
def flights(res,iso,f0,f1):
    out=[]
    for s in seeds(res,iso,f0,f1):
        if len(s)<4: continue
        p,m,rms,p0,v0,P=extend(res,s,f0,f1)
        if len(p)<6 or rms>(2.6 if len(p)>=14 else 1.9): continue
        if np.hypot(p[-1,1]-p[0,1],p[-1,2]-p[0,2])<20 and np.ptp(p[:,2])<20: continue
        if np.abs(P[:,0]).max()>11 or np.abs(P[:,1]).max()>16 or P[:,2].min()<-0.6 or P[:,2].max()>9: continue
        sp=np.linalg.norm(v0)
        if sp>32: continue
        out.append(dict(p=p,m=m,rms=rms,ay=2*m[2][2],f0=int(p[0,0]),f1=int(p[-1,0]),p0=p0,v0=v0,P=P))
    out.sort(key=lambda d:-len(d['p'])); fin=[]
    for d in out:
        dup=False
        for e in fin:
            lo=max(d['f0'],e['f0']); hi=min(d['f1'],e['f1'])
            if hi-lo>=0.5*(d['f1']-d['f0']):
                fm=(lo+hi)/2; a=pred(d['m'],fm); b=pred(e['m'],fm)
                if np.hypot(a[0]-b[0],a[1]-b[1])<8: dup=True;break
        if not dup: fin.append(d)
    fin.sort(key=lambda d:d['f0'])
    changed=True
    while changed:
        changed=False
        for i in range(len(fin)):
            for j in range(i+1,len(fin)):
                a,b=fin[i],fin[j]
                if b['f0']-a['f1']>8: continue
                d={int(r[0]):r for r in a['p']}; 
                for r in b['p']: d.setdefault(int(r[0]),r)
                p=np.array([d[k] for k in sorted(d)])
                p0,v0,r,P=fit3d(CAM,p[:,0],p[:,1:3])
                if (r<5).mean()>0.85 and np.sqrt((r[r<5]**2).mean())<2.6:
                    p=p[r<5]; p0,v0,r,P=fit3d(CAM,p[:,0],p[:,1:3])
                    fin[i]=dict(p=p,m=fitq(p[:,0],p[:,1],p[:,2],2),rms=float(np.sqrt((r**2).mean())),ay=0,f0=int(p[0,0]),f1=int(p[-1,0]),p0=p0,v0=v0,P=P)
                    del fin[j]; changed=True; break
            if changed: break
    return fin
