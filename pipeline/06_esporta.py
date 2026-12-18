"""Step 6: reconstruction and export. For each rally it joins players and ball flights,
estimates the contacts, and writes data.json for the 3D page. The notes shown on the page are in Italian."""
import numpy as np,pickle,sys,json,time,os
import cfg
import build as B
from rallies import R,PRE,POST,MISSING,windows
from geom import load,H,_c
cam=load()
Y=pickle.load(open(cfg.w('yolo.pkl'),'rb'))
LIM=int(sys.argv[1]) if len(sys.argv)>1 else 999; fl=pickle.load(open(cfg.w('flights.pkl'),'rb'))
NP=int(cfg.C.get('video_parts',1))
WD=[b-a for a,b in windows()]; CUM=np.r_[0,np.cumsum(WD)]
out=[];vt=0.0;vf_prev=0;t0=time.time()
for ri in range(len(R)):
    if ri not in Y or ri>=LIM: break
    server=cfg.C.get('first_server','R') if ri==0 else R[ri-1][2]
    try: d=B.build(ri,fl,Y,server)
    except Exception as e:
        import traceback; traceback.print_exc(); print('FAILED',ri); continue
    n=d['n']; dur=n/30
    vf=min(NP-1,int(CUM[ri]/(sum(WD)/NP)))
    if vf!=vf_prev: vt=0.0; vf_prev=vf
    cnt={'R':0,'B':0}; pl=[]
    for p in d['players']:
        cnt[p['team']]+=1
        pl.append(dict(team=p['team'],id=f"{p['team']}{cnt[p['team']]}",col=[int(p['col'][2]),int(p['col'][1]),int(p['col'][0])],x=[round(float(v),2) for v in p['x']],y=[round(float(v),2) for v in p['y']],o=''.join('1' if v else '0' for v in p['o'])))
    fa=(d['t0']-cfg.T0)*30
    ev=[]
    for k,nd in enumerate(d['nodes']):
        if nd['type']=='tocco (stimato)' and k>0 and d['nodes'][k-1]['kind']=='serve': nd['type']='ricezione (stimata)'
        fo=d['flights'][k] if k<len(d['flights']) else None
        ev.append(dict(t=round((nd['f']-fa)/30,3),type=nd['type'],kind=nd['kind'],team=nd['team'],pl=-1 if nd['player'] is None else int(nd['player']),x=round(float(nd['P'][0]),2),y=round(float(nd['P'][1]),2),z=round(float(nd['P'][2]),2),obs=bool(nd['obs']),v=None if fo is None or nd['kind'] in('floor','lost') or fo['v0']>30 else round(fo['v0'],1)))
    bp=[None if np.isnan(p[0]) else [round(float(v),2) for v in p] for p in d['ball']]
    bs=d['bst']; s=''.join(str(int(v)) for v in bs)
    # quality over the in-play span (serve .. last frame)
    f0=int(ev[0]['t']*30) if ev else 0; span=bs[f0:]
    q=dict(obs=int(round(100*(span==1).mean())) if len(span) else 0,est=int(round(100*(span==2).mean())) if len(span) else 0)
    q['lost']=100-q['obs']-q['est']; q['pl']=int(round(100*np.mean([np.mean([c=='1' for c in p['o']]) for p in pl]))) if pl else 0
    sc=[int(v) for v in d['score'].split('-')]; be=[sc[0]-(d['winner']=='R'),sc[1]-(d['winner']=='B')]
    out.append(dict(t0=round(d['t0'],2),dur=round(dur,3),vt=round(vt,3),vf=vf,server=d['server'],winner=d['winner'],score=sc,before=be,reason=d['reason'],pl=pl,ball=dict(p=bp,s=s),ev=ev,q=q,rms=[None if f['rms'] is None else round(f['rms'],1) for f in d['flights']]))
    vt+=dur
    print(ri,round(time.time()-t0),len(pl),len(ev),q,flush=True)
C=cam.C; tgt=C-10*cam.R[2]   # con la convenzione degli assi usata, la scena sta a profondita' negativa
net=float(_c.get('net_height',2.24)); tn=cfg.TEAMS
fin=out[-1]['score'] if out else [0,0]; tot=len(R)+len(MISSING)
notes=[
 f"<b>Fonte.</b> {cfg.SOURCE_NOTE} I contatti sono datati dai cambi di traiettoria della palla, non dal suono.",
 "<b>Osservato.</b> La palla è stata rilevata nei fotogrammi e una traiettoria con gravità e resistenza dell'aria la segue. <b>Stimato.</b> Tratto ricostruito tra due punti osservati, o prolungato oltre l'ultimo rilevamento.",
 "<b>Profondità.</b> Con una camera sola la distanza della palla viene dalla curvatura della parabola e dalla posizione delle giocatrici. L'errore non è misurato: aspettati mezzo metro nei tratti lunghi e di più in quelli brevi e veloci.",
 "<b>Altezze e velocità</b> sono stime (≈), non misure. Il coefficiente di resistenza dell'aria è assunto, non misurato.",
 "<b>Giocatrici.</b> La posizione dei piedi sul campo viene da un rilevamento automatico a 6 Hz. Corpi e gesti (bagher, palleggio, schiacciata, muro) sono animazioni generiche scelte in base al tipo di tocco, non la posa reale. Una figura trasparente indica una posizione interpolata o mantenuta.",
 "<b>Numeri di maglia.</b> Non letti. Le sigle R1…R6 e B1…B6 sono identificativi di tracciamento validi solo dentro lo scambio e possono scambiarsi tra giocatrici vicine. Il libero non è identificato come ruolo. La maglia ha il colore di squadra; se il colore misurato nel video è nettamente diverso da quello delle compagne (per esempio il libero), la figura usa il colore misurato e l'elenco dei tocchi scrive «maglia diversa».",
 "<b>Tipo di tocco.</b> Ricezione, alzata, attacco e muro sono dedotti dall'ordine dei tocchi e dalla geometria e possono essere sbagliati. Schiacciate e muri veloci spesso non sono tracciati: in quel caso la palla scompare e lo stato dice «non tracciata».",
 f"<b>Punteggio e vincitore</b> vengono dall'elenco scambi compilato a mano guardando il video ({fin[0]}-{fin[1]} a fine tratto). {len(out)} scambi su {tot} sono ricostruiti.",
 f"<b>Campo.</b> 18×9 m, rete a {str(net).replace('.',',')} m. Calibrazione su punti noti del campo, errore medio {str(_c.get('rms_px','n.d.')).replace('.',',')} px. «Camera reale» mostra la scena dal punto di ripresa calcolato."]
missing=[dict(after=m['after'],text=f"Qui manca 1 scambio ({m['score']})"+(f": {m['note']}." if m['note'] else '.')) for m in MISSING]
videos=[f'rallies{k+1}.mp4' for k in range(NP)]
meta=dict(title=cfg.C.get('title','Replay 3D'),fps=30,phz=10,net=net,videos=videos,teams=tn,cam=dict(pos=[round(float(v),3) for v in C],tgt=[round(float(v),3) for v in tgt],fov=round(float(2*np.degrees(np.arctan(H/2/cam.f))),2)),notes=notes,missing=missing)
os.makedirs(cfg.OUT,exist_ok=True)
json.dump(dict(meta=meta,rallies=out),open(os.path.join(cfg.OUT,'data.json'),'w',encoding='utf-8'),separators=(',',':'),ensure_ascii=False)
print('scambi',len(out),'-> ',os.path.join(cfg.OUT,'data.json'))
