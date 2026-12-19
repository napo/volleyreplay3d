"""Step 4: rally candidates, to fill in rallies.csv by hand.
Groups ball flights that are close in time and writes:
  work/candidati.csv       one row per group: copy the good rows into rallies.csv and add winner and score
  work/candidati_NN.jpg    4 frames per group (before, start with the ball circled, middle, after)
Flight codes: T serve toss from the right, X long flight that crosses the net, x short pass over the net,
b flight in the right court (y>0), r flight in the left court (y<0)."""
import pickle,numpy as np,subprocess,csv,cv2,os
import cfg
fl=pickle.load(open(cfg.w('flights.pkl'),'rb'))
def tag(f):
    P=f['P']; dy=P[-1,1]-P[0,1]
    if P[0,1]>9.3 and abs(dy)<3 and P[-1,2]>P[0,2]+0.6 and P[0,0]>0: return 'T'
    if P[0,1]*P[-1,1]<0 and abs(dy)>5: return 'X'
    if P[0,1]*P[-1,1]<0: return 'x'
    return 'b' if P[:,1].mean()>0 else 'r'
g=[f for f in fl if len(f['p'])>=9 and np.linalg.norm(f['v0'])<27 and f['P'][:,2].max()<8 and np.abs(f['P'][:,0]).max()<8 and np.abs(f['P'][:,1]).max()<13]
for f in g: f['tag']=tag(f)
groups=[];cur=[g[0]]
for f in g[1:]:
    if f['f0']-cur[-1]['f1']>105 or (f['tag']=='T' and f['f0']-cur[-1]['f1']>45): groups.append(cur);cur=[f]
    else: cur.append(f)
groups.append(cur)
cands=[gr for gr in groups if any(f['tag'] in 'TX' for f in gr) or len(gr)>=3]
T=lambda f: cfg.T0+f/30
with open(cfg.w('candidati.csv'),'w',newline='',encoding='utf-8') as f:
    w=csv.writer(f); w.writerow(['n','start','end','winner','score','note','voli'])
    for i,gr in enumerate(cands): w.writerow([i,round(T(gr[0]['f0']),1),round(T(gr[-1]['f1']),1),'','','',''.join(x['tag'] for x in gr)])
rows=[]
for i,gr in enumerate(cands):
    t0=T(gr[0]['f0']); t1=T(gr[-1]['f1']); ims=[]
    for k,t in enumerate((t0-1.5,t0+0.15,(t0+t1)/2,t1+1.0)):
        raw=subprocess.run(['ffmpeg','-v','error','-ss',cfg.ss(max(cfg.T0,t)),'-i',cfg.VIDEO,'-frames:v','1','-f','image2pipe','-vcodec','png','-'],stdout=subprocess.PIPE).stdout
        im=cv2.imdecode(np.frombuffer(raw,np.uint8),1)
        if k==1:
            f=gr[0]; j=np.argmin(abs(f['p'][:,0]-(f['f0']+4))); cv2.circle(im,(int(f['p'][j,1]),int(f['p'][j,2])),12,(0,0,255),2)
        ims.append(cv2.resize(im,None,fx=.375,fy=.375,interpolation=cv2.INTER_AREA))
    row=np.hstack(ims); cv2.putText(row,f"{i}  {t0:.0f}-{t1:.0f} s  "+''.join(x['tag'] for x in gr),(4,16),0,.55,(0,255,255),2); rows.append(row)
for s in range(0,len(rows),8): cv2.imwrite(cfg.w(f'candidati_{s//8:02d}.jpg'),np.vstack(rows[s:s+8]),[cv2.IMWRITE_JPEG_QUALITY,88])
print(len(cands),'candidates ->',cfg.w('candidati.csv'),'and',cfg.w('candidati_NN.jpg'))
