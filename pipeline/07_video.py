"""Step 7: rally video for the side-by-side view. Cuts each window, scales it to 854x480
and joins the cuts into one or more files (config: video_parts) so that each rally starts at time "vt" of data.json."""
import subprocess,os,numpy as np
import cfg
from rallies import windows
seg=cfg.w('seg'); os.makedirs(seg,exist_ok=True); os.makedirs(cfg.OUT,exist_ok=True)
W=windows(); WD=[b-a for a,b in W]; NP=int(cfg.C.get('video_parts',1)); CUM=np.r_[0,np.cumsum(WD)]
kb=str(cfg.C.get('video_kbps',700))
lists=[[] for _ in range(NP)]
for i,(a,b) in enumerate(W):
    o=os.path.join(seg,f's{i:02d}.mp4')
    subprocess.run(['ffmpeg','-v','error','-y','-ss',cfg.ss(a),'-t',f'{b-a:.3f}','-i',cfg.VIDEO,'-vf','fps=30,scale=854:480','-c:v','libx264','-preset','medium','-b:v',kb+'k','-maxrate',str(int(int(kb)*1.45))+'k','-bufsize',str(int(kb)*3)+'k','-g','30','-pix_fmt','yuv420p','-an',o],check=True)
    lists[min(NP-1,int(CUM[i]/(sum(WD)/NP)))].append(o)
for k,L in enumerate(lists):
    txt=os.path.join(seg,f'c{k}.txt'); open(txt,'w').write(''.join(f"file '{p}'\n" for p in L)); dst=os.path.join(cfg.OUT,f'rallies{k+1}.mp4')
    subprocess.run(['ffmpeg','-v','error','-y','-f','concat','-safe','0','-i',txt,'-c','copy','-movflags','+faststart',dst],check=True)
    print(dst,len(L),'rallies',round(os.path.getsize(dst)/1e6,1),'MB')
