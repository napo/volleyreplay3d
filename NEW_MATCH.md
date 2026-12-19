# Checklist: new match

Follow this when a new video arrives. The whole system is reused; every
match must be reprocessed. Times measured on the demo (26-minute set,
41 rallies, 2 cores, no GPU): about half an hour of compute plus the two
manual click steps.

## 0. The video

- [ ] **Fixed** camera for the whole set, whole court framed, net and
      scoreboard visible if possible. If the camera moves, stop: the
      calibration is valid for one position only.
- [ ] Position: the high diagonal corner, as in the demo, is the best
      compromise. A pure side view at mid-court holds geometrically in
      theory (the calibration is general) but in practice ball depth,
      player occlusions and serve-toss recognition from the left all get
      worse: never tried, test before trusting it.
- [ ] Resolution **1280×720**. If it is different but 16:9, rescale first:
      `ffmpeg -i partita.mp4 -vf scale=1280:720 partita720.mp4`
      (if it is not 16:9 that command distorts the image: crop or add
      bars first, do not squash).
- [ ] No audio needed: contacts are dated from trajectory changes.
- [ ] Note down: the second the set starts in the file, who serves first,
      jersey colours, net height if different from 2.24 m.

## 1. Match folder

```bash
cp -r partite/demo partite/NAME
cd partite/NAME
rm rallies.csv   # it is the demo's: it must be redone at step 4
```

- [ ] In `config.json` update: `title`, `video` (file path),
      `video_offset` (seconds to subtract: file time = match time −
      offset; 0 if the file starts at the beginning), `start`/`end`
      (interval to analyse, in match seconds), `first_server` (`R` or
      `B`), `teams` (names and colours; `R` is the team on the left in
      the image, `B` the one on the right), `source_note`.
- [ ] `out`: in the demo it is `../../docs`, i.e. the published page.
      For a new match change it (for example `../../docs-NAME`),
      otherwise steps 6–7 overwrite the demo's `data.json` and videos.
      `video_parts`/`video_kbps` can stay as in the demo.
- [ ] `exclude_zones`: floor zones where coach/referees stand, to
      exclude from player detection. The demo's are valid only for that
      gym: review them on the new frame.
- [ ] `detector_tiles`: if the camera is in a similar position, keep
      them; otherwise remove the key and let `det.py` compute them.
- [ ] Dependencies: `ffmpeg`, Python 3.10+,
      `pip install -r ../../requirements.txt`, YOLOX model in
      `../../modelli/` (see `../../modelli/README.md`).

## 2. Calibration (step 0)

- [ ] If gym and camera position are **identical** to the demo, reuse
      `calib.json` and skip to step 3.
- [ ] Otherwise open `tools/calibra.html` (from the repo root), load a
      frame with the lines clear, click at least 4 floor points and 6 in
      total (points on the net fix the focal length; 8+ also estimate
      lens distortion).
- [ ] Net height different from 2.24 m: set it as `net_height` in
      `calib.json`, not in `config.json`.
- [ ] Check: the court redrawn over the image must match the real lines.
      Save `calib.json` in the match folder.
- [ ] Basketball lines can be used only if the basketball court is FIBA
      and shares its centre with the volleyball court, as in the demo.

## 3. Automatic pipeline, first half

From the match folder (`P=../../pipeline`):

```bash
python $P/01_sfondo.py      # background without players -> work/bgmed.png
python $P/02_palla.py       # ball candidates, ~11 min on the demo
python $P/03_voli.py        # physics-consistent flights -> work/flights.pkl
python $P/04_candidati.py   # rally proposals -> work/candidati.csv + jpg strips
```

- [ ] Quick check: `work/bgmed.png` must be the empty gym; the number of
      flights and candidates must be of the order of the expected
      rallies (demo: 41 rallies, a few dozen candidates). If candidates
      are almost zero or in the hundreds, the ball thresholds in
      `02_palla.py`, tuned on the demo gym, need adjusting for the new
      background.

## 4. Rallies by clicking (step 4b, manual)

- [ ] Open `tools/scambi.html` (from the repo root), load the video and
      the new match's `config.json`.
- [ ] Load `work/candidati.csv`: for each candidate, watch the preview,
      fix start/end if needed, pick who won the point, accept or discard
      (groups with neither T nor X are often balls returned to the
      server).
- [ ] Add by hand the rallies the candidates missed; use
      "Scambio non ricostruibile" (non-reconstructible rally) for those
      that exist but cannot be tracked.
- [ ] Check: no overlap or score-jump warnings; final score equal to the
      scoreboard's; whoever wins the point serves the next rally.
- [ ] Download `rallies.csv` into the match folder.

## 5. Automatic pipeline, second half

```bash
python $P/05_giocatrici.py  # player detection, ~18 min on the demo
python $P/06_esporta.py     # contacts and reconstruction -> out/data.json, ~3 min
python $P/07_video.py       # rally videos -> out/rallies*.mp4
```

- [ ] Mind the colour rule: a player's team near the net is decided by
      "red vs non-red" (`pipeline/ptrack.py`). If neither team wears red,
      adjust it before step 5.
- [ ] Quality check in `data.json`: ball observed/estimated/lost per
      rally. Demo: 54% / 28% / 18% on average. Much worse = thresholds
      or calibration to review, not data to publish as-is.

## 6. 3D page and verification

- [ ] Copy `docs/index.html` and `docs/app.js` into the `out` folder,
      next to `data.json` and the `rallies*.mp4` files.
- [ ] Serve locally: `python -m http.server` in the `out` folder.
- [ ] Verify by eye, not only by the numbers: a few rallies in free view
      and "real camera", side by side with the original video; players
      on the right feet, ball following the touches, score and winners
      right.
- [ ] Spot check, from the match folder:
      `python ../../pipeline/controlla.py 4 4.0,9.0` draws rally 4 over
      the real frames and saves `work/controllo_4.jpg`.
- [ ] Remember: the "real gym" view is modelled on the demo gym. In
      another gym the 3D still shows that one, until it is remodelled.

## 7. Publishing (only if needed)

- [ ] Videos in `docs/` as plain files, **never Git LFS**: GitHub Pages
      serves the LFS pointer instead of the video.
- [ ] The people in the video are recognisable: publish only with the
      consent of whoever holds the rights.
- [ ] Repository licence still to choose before publishing.
