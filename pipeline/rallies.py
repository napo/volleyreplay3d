"""Rally list, from rallies.csv (manual step).
Columns: start,end,winner,score,note
  start,end  start of the first tracked ball flight and end of the last one (s, match time)
  winner     R or B (R = team with y<0, on the left of the image; B = y>0, on the right)
  score      score after the rally, "R-B"
A row without start/end marks a rally that exists but is not reconstructed."""
import csv
import cfg
PRE, POST = cfg.PRE, cfg.POST
R = []; MISSING = []
with open(cfg.RALLIES, encoding='utf-8') as f:
    for row in csv.DictReader(f):
        if not (row.get('start') or '').strip():
            MISSING.append(dict(after=len(R) - 1, score=row['score'], note=(row.get('note') or '').strip()))
        else:
            R.append((float(row['start']), float(row['end']), row['winner'].strip(), row['score'].strip()))
def windows():
    return [(max(cfg.T0, a - PRE), min(cfg.T1, b + POST)) for a, b, _, _ in R]
