"""Step 1: background image without players (median of 60 frames spread over the match)."""
import cv2, numpy as np, subprocess
import cfg
fr = []
for i in range(60):
    t = cfg.T0 + 5 + i * (cfg.T1 - cfg.T0 - 10) / 59
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-ss', cfg.ss(t), '-i', cfg.VIDEO, '-frames:v', '1', '-f', 'image2pipe', '-vcodec', 'png', '-'], stdout=subprocess.PIPE).stdout
    im = cv2.imdecode(np.frombuffer(raw, np.uint8), 1)
    if im is not None: fr.append(im)
cv2.imwrite(cfg.w('bgmed.png'), np.median(np.stack(fr), 0).astype(np.uint8)); print('background from', len(fr), 'frames ->', cfg.w('bgmed.png'))
