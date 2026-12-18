import numpy as np,pickle,sys
import cfg
from geom import load
from scipy.optimize import linear_sum_assignment
cam=load(); STEP=5; HZ=30/STEP
def dets_ground(bx,cols):
    """filter detections to plausible on-court players; return ground xy, team guess, conf"""
    if not len(bx): return np.zeros((0,2)),np.zeros(0,int),np.zeros(0),np.zeros((0,3))
    foot=np.c_[(bx[:,0]+bx[:,2])/2,bx[:,3]]; g=cam.ground(foot)[:,:2]
    h=bx[:,3]-bx[:,1]
    top=cam.proj(np.c_[g,np.full(len(g),1.7)]); hexp=np.abs(foot[:,1]-top[:,1])
    ratio=h/np.maximum(hexp,1)
    ok=(ratio>0.45)&(ratio<1.45)&(np.abs(g[:,0])<5.6)&(np.abs(g[:,1])<12.5)&(bx[:,3]<715)
    # colour: red team has R>B, blue team B>=R ; libero unknown
    rb=cols[:,2]-cols[:,0]
    team=np.where(g[:,1]>0,1,0)   # 1=blue (near, y>0), 0=red
    near=np.abs(g[:,1])<0.9
    team=np.where(near,np.where(rb>12,0,1),team)
    # coach (black shirt, stands outside near sideline x<-4.8,y>1) : drop detections outside left sideline unless clearly player-coloured
    for z in cfg.EXCLUDE:   # persone che non giocano: zona a terra, opzionalmente solo se vestite di scuro
        inz=(g[:,0]>z.get('xmin',-99))&(g[:,0]<z.get('xmax',99))&(g[:,1]>z.get('ymin',-99))&(g[:,1]<z.get('ymax',99))
        if z.get('dark_only'): inz&=cols.max(1)<95
        ok&=~inz
    return g[ok],team[ok],bx[ok,4],cols[ok]
def track(frames,nfr):
    """frames: list of (n,boxes,cols) sampled every STEP. returns dict team-> array [T,6,3] (x,y,observed) at sample times, and sample frame numbers"""
    ns=[f[0] for f in frames]; T=len(frames)
    out={}
    D=[dets_ground(b,c) for _,b,c in frames]
    for team in (0,1):
        tr=[]  # each: dict(pos, last, hist{ti:(x,y)})
        for ti in range(T):
            g,tm,cf,cl=D[ti]; g=g[tm==team]; cf=cf[tm==team]; cl=cl[tm==team]
            # suppress duplicates (two boxes on one player)
            if len(g)>1:
                keep=[]
                for i in np.argsort(-cf):
                    if all(np.hypot(*(g[i]-g[j]))>0.55 for j in keep): keep.append(i)
                g=g[keep]; cf=cf[keep]; cl=cl[keep]
            used=np.zeros(len(g),bool)
            if tr and len(g):
                C=np.zeros((len(tr),len(g)))
                for i,t in enumerate(tr):
                    miss=ti-t['last']; gate=1.1+0.55*min(miss-1,6)
                    d=np.hypot(g[:,0]-t['pos'][0],g[:,1]-t['pos'][1]); C[i]=np.where(d<gate,d,50)
                ri,ci=linear_sum_assignment(C)
                for i,j in zip(ri,ci):
                    if C[i,j]<50:
                        t=tr[i]; t['pos']=g[j].copy(); t['last']=ti; t['hist'][ti]=g[j].copy(); t['cols'].append(cl[j]); used[j]=True
            for j in np.nonzero(~used)[0]:
                if cf[j]<0.35: continue
                if all(np.hypot(*(g[j]-t['pos']))>0.9 for t in tr):
                    tr.append(dict(pos=g[j].copy(),last=ti,hist={ti:g[j].copy()},born=ti,cols=[cl[j]]))
        # keep the 6 tracks with most observations; merge fragments: a track born after another died nearby
        tr=[t for t in tr if len(t['hist'])>=3]
        tr.sort(key=lambda t:t['born'])
        merged=True
        while merged:
            merged=False
            for i in range(len(tr)):
                for j in range(len(tr)):
                    if i==j: continue
                    a,b=tr[i],tr[j]; ea=max(a['hist']); sb=min(b['hist'])
                    if sb>ea and sb-ea<=HZ*4:
                        d=np.hypot(*(a['hist'][ea]-b['hist'][sb]))
                        if d<1.0+0.7*(sb-ea)/HZ*1.5:
                            a['hist'].update(b['hist']); a['cols']+=b['cols']; del tr[j]; merged=True; break
                if merged: break
        tr.sort(key=lambda t:-len(t['hist'])); tr=tr[:6]
        arr=np.full((T,6,3),np.nan)
        for k,t in enumerate(tr):
            ks=sorted(t['hist']); xs=np.array([t['hist'][i] for i in ks])
            # median filter (3) against jump outliers, then interpolate
            if len(ks)>=3:
                xm=xs.copy()
                for i in range(1,len(ks)-1): xm[i]=np.median(xs[i-1:i+2],0)
                xs=xm
            arr[:,k,0]=np.interp(np.arange(T),ks,xs[:,0]); arr[:,k,1]=np.interp(np.arange(T),ks,xs[:,1])
            ob=np.zeros(T); ob[ks]=1; arr[:,k,2]=ob
        out[team]=arr; out[('col',team)]=[np.median(np.array(t['cols']),0) for t in tr]
    return np.array(ns),out
