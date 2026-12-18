"""Step 5: players. Detects people 6 times per second inside the window of each rally."""
import sys,subprocess,numpy as np,pickle,time,cv2
import cfg
from det import detect, TILES; from rallies import windows
from geom import W,H
STEP=5; print('riquadri del rilevatore:',TILES,flush=True)
out={};t0=time.time()
for ri,(a,b) in enumerate(windows()):
    p=subprocess.Popen(['ffmpeg','-v','error','-ss',cfg.ss(a),'-t',f'{b-a:.3f}','-i',cfg.VIDEO,'-vf','fps=30','-f','rawvideo','-pix_fmt','bgr24','-'],stdout=subprocess.PIPE,bufsize=W*H*3*2)
    fr=[];n=0
    while True:
        buf=p.stdout.read(W*H*3)
        if len(buf)<W*H*3: break
        if n%STEP==0:
            f=np.frombuffer(buf,np.uint8).reshape(H,W,3); bx=detect(f,0.2); cols=[]
            for x,y,X,Y,s in bx:
                x0,x1=int(max(0,x+(X-x)*.3)),int(min(W,X-(X-x)*.3)); y0,y1=int(max(0,y+(Y-y)*.18)),int(min(H,y+(Y-y)*.45))
                c=f[y0:max(y0+1,y1),x0:max(x0+1,x1)].reshape(-1,3); cols.append(np.median(c,0) if len(c) else [0,0,0])
            fr.append((n,bx.astype(np.float32),np.array(cols,np.float32).reshape(-1,3)))
        n+=1
    out[ri]=dict(t0=a,frames=fr,n=n)
    print(ri,len(fr),round(time.time()-t0),flush=True)
    pickle.dump(out,open(cfg.w('yolo.pkl'),'wb'))
print('done')
