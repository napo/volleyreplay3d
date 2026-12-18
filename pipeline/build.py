import numpy as np,pickle,sys,json
import cfg
from recon import *
import ptrack
from rallies import R,PRE,POST,windows
def shoot(p0,p1,T):
    T=max(T,1e-3); v=(p1-p0)/T-0.5*GV*T
    for _ in range(4):
        P,_=sim(p0,v,[T]); v=v-(P[0]-p1)/T
    return v
def ray_snap(uv,cands,zr=(0.15,3.5)):
    """point on camera ray of pixel uv closest to the vertical line of one of the candidate ground points. returns (P,idx,dist)"""
    d=cam.rays([uv])[0]; C=cam.C; best=None
    for i,(x,y) in enumerate(cands):
        # minimise horizontal distance: (C+l d)_xy - (x,y)
        l=((x-C[0])*d[0]+(y-C[1])*d[1])/(d[0]**2+d[1]**2); P=C+l*d
        if P[2]<zr[0] or P[2]>zr[1]: continue
        dist=np.hypot(P[0]-x,P[1]-y)
        if best is None or dist<best[2]: best=(P,i,dist)
    return best
def is_toss(g):
    hv=np.hypot(g['v0'][0],g['v0'][1]); return abs(g['P'][0,1])>8.8 and hv<4.5 and g['v0'][2]>2.5 and abs(g['P'][-1,1])>7.5
def build(ri,fl,Y,server):
    a,b,winner,score=R[ri]; t0=max(cfg.T0,a-PRE); fa=int(round((t0-cfg.T0)*30)); n=Y[ri]['n']; fb=fa+n
    ns,tr=ptrack.track(Y[ri]['frames'],n)
    # ---- players: resample to 10 Hz
    T10=np.arange(0,n/30,0.1); players=[]
    for team in (0,1):
        A=tr[team]
        for k in range(6):
            if np.isnan(A[0,k,0]): continue
            x=A[:,k,0].copy(); y=A[:,k,1].copy(); o=A[:,k,2]
            if (np.abs(x)>4.9).mean()>0.85 and np.ptp(x)<1.5 and np.ptp(y)<2.5: continue   # static bystander outside court
            ker=np.array([.25,.5,.25]); xs=np.convolve(np.pad(x,1,mode='edge'),ker,'valid'); ys=np.convolve(np.pad(y,1,mode='edge'),ker,'valid')
            ts=ns/30
            # observed if a real detection within 0.25 s
            ot=ts[o>0]; ob=np.array([np.abs(ot-t).min()<0.26 if len(ot) else False for t in T10])
            players.append(dict(team='R' if team==0 else 'B',x=np.interp(T10,ts,xs),y=np.interp(T10,ts,ys),o=ob,col=tr[('col',team)][k]))
    def ppos(t,team=None):
        i=min(len(T10)-1,max(0,int(round(t/0.1))))
        return [(k,p['x'][i],p['y'][i]) for k,p in enumerate(players) if team is None or p['team']==team]
    # ---- ball pieces (local frames)
    pcs=pieces(fl,fa,fb)
    toss=[g for g in pcs if is_toss(g)]; pcs=[g for g in pcs if not is_toss(g)]
    nodes=[]  # dict(f,P,kind,obs,player,team)
    def mknode(f,uv,Pfit,obs,kind='contact'):
        team='B' if Pfit[1]>0 else 'R'
        cand=ppos((f-fa)/30,None); P=Pfit.copy(); pl=None
        if cand:
            # prefer players whose position is close to fit position
            c2=[(k,x,y) for k,x,y in cand if np.hypot(x-Pfit[0],y-Pfit[1])<3.2]
            if c2:
                S=ray_snap(uv,[(x,y) for _,x,y in c2])
                if S and S[2]<1.2: P=S[0]; pl=c2[S[1]][0]; team=players[pl]['team']
        P=P.copy(); P[2]=float(np.clip(P[2],0.25,3.6))
        return dict(f=float(f),P=P,kind=kind,obs=obs,player=pl,team=team)
    srv_sign=1 if server=='B' else -1
    segs=[]  # (node_i,node_j,piece or None)
    if pcs:
        g=pcs[0]
        hv=g['v0'][1]
        is_serve=(np.sign(g['P'][0,1])==srv_sign or abs(g['P'][0,1])<2.5) and hv*srv_sign<-5 and (g['f0']-fa)/30<PRE+2.0
        if is_serve:
            y0=abs(g['p0'][1]); vy=abs(g['v0'][1])
            dtf=float(np.clip((9.6-y0)/max(vy,1)*30,2,14)); f=g['f0']-dtf
            P=pos_at(g,f).copy(); P[1]=srv_sign*max(abs(P[1]),9.2); P[2]=float(np.clip(P[2],1.6,3.3))
            nd=dict(f=float(f),P=P,kind='serve',obs=True,player=None,team=server)
            cs=[(k,x,y) for k,x,y in ppos((f-fa)/30,server) if np.hypot(x-P[0],y-P[1])<2.0]
            if cs: nd['player']=min(cs,key=lambda c:np.hypot(c[1]-P[0],c[2]-P[1]))[0]
            nodes.append(nd)
        else:
            # serve not tracked: estimated serve from behind the end line to the first tracked contact
            f1=g['f0']-2; P1=pos_at(g,f1); uv=cam.proj([P1])[0]
            recv=mknode(f1,uv,P1,False)
            xs=3.0*srv_sign if server=='B' else -1.0
            P0=np.array([xs if not toss else toss[-1]['P'][-1,0],srv_sign*10.0,2.4]); dist=np.linalg.norm(recv['P'][:2]-P0[:2]); Ts=max(0.7,dist/14.0)
            f0=f1-Ts*30
            if toss: f0=max(f0,toss[-1]['f1']); 
            f0=max(f0,fa+15)
            if f1-f0<10: f0=f1-10
            nodes.append(dict(f=float(f0),P=P0,kind='serve',obs=False,player=None,team=server))
            segs.append((0,1,None)); nodes.append(recv)
        for i,g in enumerate(pcs):
            start=len(nodes)-1
            if i+1<len(pcs):
                h=pcs[i+1]; gap=h['f0']-g['f1']
                single=False
                if gap<=45:
                    fs=np.arange(min(g['f1'],h['f0'])-1,min(h['f0']+8,h['f1']-6)+0.01,0.5)
                    ua=np.array([cam.proj([pos_at(g,f)])[0] for f in fs]); ub=np.array([cam.proj([pos_at(h,f)])[0] for f in fs])
                    dd=np.hypot(*(ua-ub).T); k=int(np.argmin(dd)); single=dd[k]<(25 if gap>14 else 60)+max(gap,0)*0.6
                if single:
                    fc=fs[k]; uv=(ua[k]+ub[k])/2; Pf=(pos_at(g,fc)+pos_at(h,fc))/2
                    nodes.append(mknode(fc,uv,Pf,True)); segs.append((start,len(nodes)-1,g))
                else:
                    e=min(3,max(gap,4)/4); fA=g['f1']+e; fB=max(h['f0']-e,fA+4)
                    PA=pos_at(g,fA); nodes.append(mknode(fA,cam.proj([PA])[0],PA,True)); segs.append((start,len(nodes)-1,g))
                    nh=int(np.ceil((fB-fA)/42.0)); PB=pos_at(h,fB); nb=mknode(fB,cam.proj([PB])[0],PB,True)
                    prev=len(nodes)-1
                    for j in range(1,nh):
                        w=j/nh; fm=fA+(fB-fA)*w; Pm=nodes[prev if j==1 else -1]['P']*0+ (nodes[start+1]['P']*(1-w)+nb['P']*w); Pm[2]=1.0
                        cand=ppos((fm-fa)/30,None)
                        pl=None
                        if cand:
                            c=min(cand,key=lambda c:np.hypot(c[1]-Pm[0],c[2]-Pm[1]))
                            if np.hypot(c[1]-Pm[0],c[2]-Pm[1])<2.5: Pm[0],Pm[1]=c[1],c[2]; pl=c[0]
                        nodes.append(dict(f=float(fm),P=Pm,kind='contact',obs=False,player=pl,team='B' if Pm[1]>0 else 'R')); segs.append((len(nodes)-2,len(nodes)-1,None))
                    nodes.append(nb); segs.append((len(nodes)-2,len(nodes)-1,None))
            else:
                # last piece: extend to floor if it gets there soon
                Pe,Ve=g['P'][-1],g['V'][-1]; ts=np.arange(0,0.3 if Pe[2]<0.8 and Ve[2]<0 else 0.02,1/60.); Pz,_=sim(Pe,Ve,ts)
                hit=np.nonzero(Pz[:,2]<=BR)[0]
                if len(hit):
                    k=hit[0]; P=Pz[k].copy(); P[2]=BR
                    nodes.append(dict(f=float(g['f1']+ts[k]*30),P=P,kind='floor',obs=False,player=None,team='B' if P[1]>0 else 'R'))
                else:
                    P=g['P'][-1].copy(); nodes.append(dict(f=float(g['f1']),P=P,kind='lost',obs=True,player=None,team='B' if P[1]>0 else 'R'))
                segs.append((start,len(nodes)-1,g))
    # enforce strictly increasing node times
    for i in range(1,len(nodes)):
        if nodes[i]['f']<nodes[i-1]['f']+3: nodes[i]['f']=nodes[i-1]['f']+3
    # ---- refine: per observed flight, fit state at node A with endpoint priors; then average node positions
    from scipy.optimize import least_squares
    est={}
    for (i,j,g) in segs:
        if g is None: continue
        A,B=nodes[i],nodes[j]; T=(B['f']-A['f'])/30
        gp=g['p'][(g['p'][:,0]>=A['f'])&(g['p'][:,0]<=B['f'])]
        if len(gp)<4: continue
        tt=(gp[:,0]-A['f'])/30; uvs=gp[:,1:3]
        wA=0.8 if A['kind']=='serve' else (0.35 if A['player'] is not None else 1.2); wB=0.35 if B['player'] is not None else 1.2
        def res(x):
            P,_=sim(x[:3],x[3:],np.r_[tt,T]); return np.r_[((cam.proj(P[:-1])-uvs)/2.0).ravel(),(x[:3]-A['P'])/wA,(P[-1]-B['P'])/wB]
        x0=np.r_[A['P'],shoot(A['P'],B['P'],T)]
        r=least_squares(res,x0,x_scale=[1,1,1,3,3,3],max_nfev=25)
        Pend,_=sim(r.x[:3],r.x[3:],[T]); est.setdefault(i,[]).append(r.x[:3]); est.setdefault(j,[]).append(Pend[0])
    for i,L in est.items():
        if nodes[i]['kind'] in('floor',): continue
        P=np.mean(L,0); P[2]=float(np.clip(P[2],0.25,3.7)); nodes[i]['P']=P
        if nodes[i]['kind']=='serve': nodes[i]['P'][1]=srv_sign*max(abs(P[1]),9.2)
    # ---- flights between nodes
    flights=[]; ball=np.full((n,3),np.nan); bst=np.zeros(n,int)  # 0 none,1 observed,2 estimated,3 held
    for (i,j,g) in segs:
        A,B=nodes[i],nodes[j]; T=(B['f']-A['f'])/30; v=shoot(A['P'],B['P'],T)
        fr=np.arange(int(np.ceil(A['f']-fa)),int(np.floor(B['f']-fa))+1); fr=fr[(fr>=0)&(fr<n)]
        if len(fr):
            P,V=sim(A['P'],v,np.clip((fr+fa-A['f'])/30,0,None))
            if g is None and np.linalg.norm(v)>25: bst[fr]=0     # hidden stretch that would need an implausible speed: leave untracked
            else: ball[fr]=P; bst[fr]=2
            if g is not None: bst[fr[(fr+fa>=g['f0'])&(fr+fa<=g['f1'])]]=1
        Pz,_=sim(A['P'],v,np.linspace(0,T,24)); rms=None
        if g is not None:
            gp=g['p'][(g['p'][:,0]>=A['f'])&(g['p'][:,0]<=B['f'])]
            if len(gp):
                Pq,_=sim(A['P'],v,(gp[:,0]-A['f'])/30); rms=float(np.sqrt((np.hypot(*(cam.proj(Pq)-gp[:,1:3]).T)**2).mean()))
        _,Vend=sim(A['P'],v,[T])
        flights.append(dict(a=i,b=j,obs=g is not None,n=0 if g is None else len(g['p']),rms=rms,v0=float(np.linalg.norm(v)),v1=float(np.linalg.norm(Vend[0])),zmax=float(Pz[:,2].max()),vz0=float(v[2]),dir=float(np.sign(B['P'][1]-A['P'][1]))))
    if nodes:
        s=nodes[0]; f0=int(s['f']-fa); ball[:max(0,f0)+1]=s['P']-np.array([0,0,0.9]); bst[:max(0,f0)+1]=3
        if nodes[-1]['kind']=='floor':
            fl_=int(np.ceil(nodes[-1]['f']-fa)); 
            if fl_<n: ball[fl_:]=nodes[-1]['P']; bst[fl_:]=2
    # ---- classify contacts
    k=0; touch=0; lastteam=None
    for idx,nd in enumerate(nodes):
        if nd['kind']=='serve': nd['type']='battuta'; lastteam=nd['team']; touch=0; prevtype='battuta'; continue
        if nd['kind']=='floor': nd['type']='a terra'; continue
        if nd['kind']=='lost': nd['type']='palla persa di vista'; continue
        if nd['team']!=lastteam: touch=1; lastteam=nd['team']
        else: touch+=1
        fin=flights[idx-1] if idx-1<len(flights) else None; fout=flights[idx] if idx<len(flights) else None
        crosses=fout is not None and (nodes[fout['b']]['P'][1]*nd['P'][1]<0)
        z=nd['P'][2]
        if touch==1:
            if abs(nd['P'][1])<1.2 and z>2.0 and prevtype in('attacco','pallonetto/free ball'): ty='muro'
            else: ty='ricezione' if prevtype=='battuta' else 'difesa'
            if crosses and ty!='muro' and z>2.0 and abs(nd['P'][1])<3: ty='attacco'
        elif touch==2: ty='alzata' if not crosses else 'attacco di seconda'
        else: ty='attacco'
        if ty=='attacco' and fout is not None and not(z>1.9 and fout['v0']>9 and fout['vz0']<3.0): ty='pallonetto/free ball' if crosses else ('attacco' if touch>=3 else ty)
        if touch>3: ty='tocco'
        if not nd['obs']: ty='tocco (stimato)'
        nd['type']=ty; prevtype=ty
        if ty=='muro': touch=0
    # ---- outcome reason
    reason='Azione finale non tracciata: vincitore letto dal tabellone.'
    if nodes:
        e=nodes[-1]
        if e['kind']=='floor':
            x,y=e['P'][0],e['P'][1]; side='B' if y>0 else 'R'; inside=abs(x)<=4.6 and abs(y)<=9.1
            lastc=[nd for nd in nodes if nd['kind'] in('contact','serve')][-1]['team']
            nm={'R':'rosso','B':'blu'}
            if inside and side!=winner: reason=f"Palla a terra nel campo {nm[side]} (punto di caduta stimato). Coerente col tabellone."
            elif (not inside) and lastc!=winner: reason=f"Palla a terra fuori dal campo dopo l'ultimo tocco {nm[lastc]} (punto di caduta stimato). Coerente col tabellone."
            else: reason="Il finale ricostruito non spiega il punto: vincitore letto dal tabellone."
    return dict(t0=t0,n=n,players=players,nodes=nodes,flights=flights,ball=ball,bst=bst,server=server,winner=winner,score=score,reason=reason,toss=len(toss))
