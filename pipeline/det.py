"""Person detection with YOLOX-s (ONNX, CPU). The model works on 640x640 tiles:
the image is covered with one or more tiles over the court area."""
import onnxruntime as ort, numpy as np, cv2
import cfg
from geom import load, W, H
so = ort.SessionOptions(); so.intra_op_num_threads = 2
sess = ort.InferenceSession(cfg.MODEL, so, providers=['CPUExecutionProvider'])
INP = sess.get_inputs()[0]; S = 640
def _grid():
    g = []; s = []
    for st in (8, 16, 32):
        n = S // st; xv, yv = np.meshgrid(np.arange(n), np.arange(n)); g.append(np.stack((xv, yv), 2).reshape(-1, 2)); s.append(np.full((n * n, 1), st))
    return np.concatenate(g), np.concatenate(s)
G, ST = _grid()
def auto_tiles():
    cam = load(); P = [(x, y, z) for x in (-5.5, 5.5) for y in (-12, -6, 0, 6, 12) for z in (0, 2.2)]
    uv = cam.proj(P); uv = uv[(uv[:, 0] > -200) & (uv[:, 0] < W + 200)]
    x0, x1 = max(0, uv[:, 0].min() - 20), min(W, uv[:, 0].max() + 20); y0 = int(np.clip(uv[:, 1].min() - 20, 0, max(0, H - S)))
    n = max(1, int(np.ceil((x1 - x0 - 80) / (S - 80))))
    xs = [int(x0)] if n == 1 else [int(round(v)) for v in np.linspace(x0, max(x0, x1 - S), n)]
    return [(int(np.clip(x, 0, max(0, W - S))), y0) for x in xs]
TILES = [tuple(t) for t in cfg.C['detector_tiles']] if cfg.C.get('detector_tiles') else auto_tiles()
def detect(frame, conf=0.25):
    boxes = []
    for x0, y0 in TILES:
        t = np.full((S, S, 3), 114, np.uint8); c = frame[y0:y0 + S, x0:x0 + S]; t[:c.shape[0], :c.shape[1]] = c
        o = sess.run(None, {INP.name: t.transpose(2, 0, 1)[None].astype(np.float32)})[0][0]
        xy = (o[:, :2] + G) * ST; wh = np.exp(o[:, 2:4]) * ST; sc = o[:, 4] * o[:, 5]  # classe 0 = persona
        k = sc > conf
        boxes.append(np.c_[xy[k, 0] - wh[k, 0] / 2 + x0, xy[k, 1] - wh[k, 1] / 2 + y0, xy[k, 0] + wh[k, 0] / 2 + x0, xy[k, 1] + wh[k, 1] / 2 + y0, sc[k]])
    b = np.concatenate(boxes)
    if not len(b): return b
    idx = cv2.dnn.NMSBoxes([[x, y, X - x, Y - y] for x, y, X, Y, _ in b], b[:, 4].tolist(), conf, 0.5)
    return b[np.array(idx).ravel()]
