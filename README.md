# 3D volleyball replay from one fixed camera

Takes a match video filmed by a single fixed camera and rebuilds every rally as a 3D scene. You can play it, slow it down, look at it from any side, and compare it with the original footage side by side.

**Demo:** open https://napo.github.io/volleyreplay3d/

It shows the first set of one match, 41 rallies. The page interface is in Italian.

A link can open one moment directly: `?rally=4&t=6.2&cam=tv` (rally number as in the list, seconds inside the rally, camera one of `free`, `tv`, `top`, `side`, `orig`, `follow`, `fp`).

The idea comes from Blake Harkness, who rebuilt a single rally in 3D: https://www.harknessai.nz/volleyball. 

This repository extends the idea to a whole set and provides the code and tools to repeat it.

## What you get, and what you do not

Every value on the page is marked as **observed** (detected in the frames) or **estimated** (reconstructed). 

In the demo:

| Item | Result in the demo |
|---|---|
| Rallies reconstructed | 41 of 44 |
| Ball observed, average per rally | 54% |
| Ball estimated | 28% |
| Ball not tracked | 18% |
| Players detected, average over time | 73% |
| Serves observed | 25 of 41 |

Limits to know before you start:

- **One camera only.** Ball depth comes from the curve of the flight and from where the players stand. Heights and speeds are estimates.
- **Fast spikes and blocks** among the players are almost always missed. The reason for a point often remains the one read from the scoreboard.
- **Generic poses.** The figures are mannequins animated by touch type. The real body pose is not taken from the video.
- **No real jersey numbers.** The labels R1–R6 and B1–B6 are valid only inside one rally; the digit printed on a shirt is that label, not a number read from the footage.
- **Touch type is inferred** from the order of touches and can be wrong.
- **No audio.** Contacts are timed from changes in the ball's path.

## Requirements

- Video from a **fixed** camera, **1280×720**, showing the whole court. Resize other resolutions: `ffmpeg -i match.mp4 -vf scale=1280:720 match720.mp4`. A higher bitrate helps only a little: in the demo, going from 0.4 to 5 Mbps raised the observed ball from 51% to 54%.
- `ffmpeg`, Python 3.10 or later, and `pip install -r requirements.txt`.
- The person-detection model: see `modelli/README.md`.
- No graphics card needed.

## Steps

Each match has a folder in `partite/` with three files: `config.json`, `calib.json`, `rallies.csv`. Copy `partite/demo` as a template. Run the scripts **from the match folder**. For a new match, follow the step-by-step checklist in [`NEW_MATCH.md`](NEW_MATCH.md).

```
cd partite/my_match
P=../../pipeline
```

| # | Command | What it does | Manual? |
|---|---|---|---|
| 0 | open `tools/calibra.html` in a browser | calibrates the camera, saves `calib.json` | yes |
| 1 | `python $P/01_sfondo.py` | background image without players | |
| 2 | `python $P/02_palla.py` | ball candidates in every frame | |
| 3 | `python $P/03_voli.py` | ball flights that agree with physics | |
| 4 | `python $P/04_candidati.py` | proposes rallies: `work/candidati.csv` and strips of frames | |
| 4b | open `tools/scambi.html` in a browser | mark the rallies by clicking, saves `rallies.csv` | yes |
| 5 | `python $P/05_giocatrici.py` | detects players inside each rally | |
| 6 | `python $P/06_esporta.py` | reconstructs contacts, writes `data.json` | |
| 7 | `python $P/07_video.py` | cuts the rally video for the side-by-side view | |
| | `python $P/controlla.py 4 4.0,9.0` | draws rally 4 over the real frames | check |

Then copy `docs/index.html` and `docs/app.js` into the match's `out` folder, next to `data.json` and the videos, and serve it with any web server (`python -m http.server`).

Script and folder names are in Italian: sfondo = background, palla = ball, voli = flights, candidati = candidates, giocatrici = players, esporta = export, controlla = check, partite = matches, modelli = models.

### Step 0: calibration

`tools/calibra.html` works when opened from disk. Load a frame or the video, pick a point from the list, and click where it is in the image. You need at least 4 points on the floor and 6 in total; points on the net fix the focal length. With 8 or more points it also estimates lens distortion. The court is drawn over the image: if it matches, download `calib.json`.

- If the volleyball lines are hard to see, tick the basketball court points. This is valid only if the basketball court has FIBA sizes and shares its centre with the volleyball court, as in the demo.
- Axis convention, the same in all scripts: **x** crosses the court and grows away from the camera, **y** runs along the court and grows to the right in the image, **z** points up, the net is at y = 0.
- Tested on a demo frame with simulated clicks (1 px noise): it finds the same camera with about 1 px error. Not yet tested in another gym.

### Step 4b: rally list

This step needs the most care. `04_candidati.py` groups ball flights and produces one row and four frames per group. Some groups are balls returned to the server, not rallies: discard them.

`tools/scambi.html` works when opened from disk, like the calibration tool. Load the video and `config.json` (for `video_offset` and team names), then either mark each rally while watching — `I` for the start, `O` for the end, pick who won the point, the score updates itself, `Enter` adds the row — or load `work/candidati.csv` and accept, correct or discard each candidate. It warns about overlapping rallies and score jumps, can load an existing `rallies.csv` to edit it, autosaves in the browser, and downloads the finished `rallies.csv`. Times are match times, as everywhere else.

### Jersey numbers (optional)

Automatic jersey-number recognition is not reliable at this resolution (a number is 12-18 px tall in the original, often covered by a ponytail), so `tools/numeri.html` confirms numbers by clicking instead. Load `data.json`, `calib.json` and the rally videos, pick a rally, and it shows the three best crops per label (observed, almost still, isolated, as large as possible). Type the number once and an identity is born; in later rallies it suggests the most similar identity by hair, jersey and leg colours, one suggestion per identity, for you to check against the crops and confirm. It autosaves in the browser and downloads `numeri.json` (identities plus label assignments per rally). The viewer does not read `numeri.json` yet: showing confirmed numbers in the 3D is the next step.

Writing the file by hand also works. In `rallies.csv`:

```
start,end,winner,score,note
133.1,137.7,R,1-0,
,,R,16-10,ball not tracked
```

- `winner` is `R` (team on the left of the image, y < 0) or `B` (on the right, y > 0); `score` is the score after the rally.
- A row without times marks a rally that exists but cannot be reconstructed.
- In the demo, winner and score come from the scoreboard in the frame, checked with the rule "the team that wins the point serves next".

## What is general and what is tied to the demo

| Part | Status |
|---|---|
| Ball tracking, flight model with air drag, contact reconstruction | general |
| Person detection, tracking on the court | general, for 1280×720 video |
| 3D viewer | general; team names and colours in `config.json` |
| Calibration | redo for every camera position |
| Rally list | redo for every match |
| Team of a player close to the net | colour rule written for a red team against a non-red team (`ptrack.py`) |
| People who are not playing (coach, referees) | zones to exclude in `config.json`, `exclude_zones` |
| Ball detection thresholds | tuned on this gym; very different backgrounds may need changes (`02_palla.py`) |

The full pipeline has been run on one video only. On a short part of the same video it was run again from zero with the scripts in this repository.

## Measured times

On 2 CPU cores without a graphics card, for 26 minutes of play (41 rallies, 650 seconds of rally windows):

| Step | Time |
|---|---|
| 2 ball candidates | 11 min |
| 3 flights | 5 s |
| 5 players | 18 min |
| 6 export | 3 min |
| 1, 4, 7 | a few minutes in total (not timed) |

The time a person needs for the two manual steps (calibration, rally list) has not been measured.

## AI assistants

The code was written in one session with Claude Fable 5.2, starting from Blake Harkness's prompt and correcting it step by step on the video. `prompts/` holds two prompts adapted to this repository.

- **Tested:** Claude Fable 5.2.
- **Not tested:** other assistants. The original author writes that he used OpenAI Codex with a model he calls GPT-6.3 Astra.
- **Cost:** not measured. Running the scripts again does not need an assistant.
- The same prompt given twice to an assistant produces different code. To repeat the result, use the scripts, not the prompt.

## Publishing the demo on GitHub Pages

Commit the two `.mp4` files in `docs/` as normal files (about 30 MB each). Do not track them with Git LFS: GitHub Pages serves the small LFS pointer file instead of the video, and the browser reports an unsupported format.

## Roadmap

1. One React interface: calibrate, mark, review in 3D.
2. A Tauri shell that runs the analysis on the user's computer.
3. Computation core in Rust, also as WebAssembly for the browser.

The design for the unified Tauri + web app is in [`APP.md`](APP.md): one React interface, web for the click steps and the replay, desktop for the full pipeline, Rust/WASM core last.

## Credits and licences

- Original idea and prompts: Blake Harkness, https://www.harknessai.nz/volleyball
- Person detection: YOLOX (Megvii), Apache-2.0, downloaded separately.
- 3D graphics: three.js, MIT, loaded from a CDN.
- Licence of this repository: **to be chosen** before publishing.
- The demo video shows recognisable people: publish it only with the consent of those entitled to give it.
