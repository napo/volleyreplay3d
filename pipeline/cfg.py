"""Shared configuration. Run every script from the match folder,
the one that holds config.json, calib.json and rallies.csv:

    cd partite/demo && python ../../pipeline/01_sfondo.py

Times: all times (config, rallies.csv, exported data) are seconds on the match timeline.
If the video file is a cut that starts later, "video_offset" says by how many seconds:
time in the file = match time - offset.
"""
import json, os
HERE = os.getcwd()
_p = os.environ.get('VOLLEY_CONFIG', os.path.join(HERE, 'config.json'))
if not os.path.exists(_p):
    raise SystemExit(f"config.json not found in {HERE}: run the script from the match folder.")
C = json.load(open(_p, encoding='utf-8'))
def _abs(p): return p if os.path.isabs(p) else os.path.normpath(os.path.join(os.path.dirname(_p), p))
VIDEO = _abs(C['video'])
OFFSET = float(C.get('video_offset', 0))
T0 = float(C['start'])              # start of the part to analyse (s, match time)
T1 = float(C['end'])                # end of the part
FPS = 30                            # the pipeline works at 30 frames/s
WORK = _abs(C.get('work', 'work'))  # intermediate files
OUT = _abs(C.get('out', 'out'))     # 3D page: data.json and rally videos
CALIB = _abs(C.get('calib', 'calib.json'))
RALLIES = _abs(C.get('rallies', 'rallies.csv'))
MODEL = _abs(C.get('detector_model', 'yolox_s.onnx'))
TEAMS = C.get('teams', {'R': {'name': 'Rosso'}, 'B': {'name': 'Blu'}})
EXCLUDE = C.get('exclude_zones', [])  # floor zones where non-players stand (coach, referee)
SOURCE_NOTE = C.get('source_note', 'Una sola camera fissa.')
PRE = float(C.get('pre', 3.5)); POST = float(C.get('post', 2.5))
os.makedirs(WORK, exist_ok=True)
def w(name): return os.path.join(WORK, name)
def ss(t): return f'{t - OFFSET:.3f}'   # match time -> time in the video file
