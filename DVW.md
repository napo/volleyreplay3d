# Automatic statistics: video + DVW for OpenVolleyScout — design

Status: DVW1+DVW2 implemented locally 2026-12-20 (app/src/core/dvw.ts,
Publish screen export), awaiting napo's push approval. Clean write
from the documented layout below — no OpenVolleyScout code copied;
the AGPL/copy decision is still napo's. Verified: strict layout
checker in tests (sections, CRLF, 26-field scout rows, code shape,
score sequence, videoTime monotonic per video file); DVW generated
from the published demo data.json = 369 scout rows, 282 touches,
41 points, final 25-19, 83 generic contacts omitted rather than
invented, placeholder numbers declared. Not yet verified: import
into OpenVolleyScout itself (DVW4 roundtrip) and lineup confirmation
(DVW3) — lineups currently start from the first rally's tracked
players, rotate on side-outs, setter = most frequent setter, no
substitutions/libero invented, all declared in [3COMMENTS] and on
the Publish screen before download. Written 2026-12-20.
Goal, in napo's words: automatic statistics by creating a `.dvw` file,
reusing the OpenVolleyScout code — video + DVW is enough to bring
everything into OpenVolleyScout (OVS), which already imports DataVolley
files, synchronises actions with the match video and produces the
reports. VolleyReplay3D does not need its own statistics screens: it
needs to emit a scout OVS can read.

## What OVS already provides (checked in napo/openvolleyscout)

- DVW import (`src/features/import/parser/datavolley-parser.ts`) and
  export (`src/features/export/datavolley/serializer/`, 316 lines,
  AGPL-3.0-or-later like the rest of OVS).
- Scout row layout, semicolon-separated, CRLF: action code, pointPhase,
  attackPhase, reserved, start/mid/end coordinates (DataVolley zones),
  time `HH.MM.SS`, set number, home/away setter positions,
  **videoFileNumber, videoTime (seconds)**, reserved, home lineup (6),
  away lineup (6).
- Sections: `3DATAVOLLEYSCOUT`, `3MATCH`, `3TEAMS`, `3MORE`,
  `3COMMENTS`, `3SET`, `3PLAYERS-H/V`, `3ATTACKCOMBINATION`,
  `3SETTERCALL`, `3WINNINGSYMBOLS`, `3RESERVE`, `3VIDEO` (currently
  written empty), `3SCOUT`.
- Roundtrip tests (`dvw-roundtrip.test.ts`) — the acceptance test for
  our generator is: OVS imports our file and its own exporter writes
  back an equivalent scout.

Licence note: copying/adapting the OVS serializer means this project
inherits AGPL-3.0-or-later for that code. That interacts with the
still-open project licence decision; generating the format from its
documented layout (this file) without copying code is the alternative.

## What VolleyReplay3D already knows per rally

From `data.json` + `rallies.csv` + `numeri.json`: rally start/end and
winner, score before/after, server team, every inferred touch with
type (serve, reception, set, attack, block, dig, free ball, second-ball
attack, ground, lost), touch time, ball position/speed, player tracks
with court positions, confirmed jersey numbers when the coach confirmed
them, observed vs estimated quality per rally. That is most of a scout;
what a scout additionally needs is judgement.

## Mapping touches to DataVolley codes

Action code shape: team marker (`*` home / `a` away), jersey number,
skill letter, type/combination, evaluation (`# + ! - / =`), zones.

| VolleyReplay3D event | Skill | Evaluation from |
|---|---|---|
| battuta (serve) | S | ace/error from rally outcome; else reception quality inverted |
| ricezione (reception) | R | where the set starts: setter at net = #/+, forced = !/- |
| alzata (set) | E | usually unrated or by attack outcome; combination from attack origin |
| attacco (attack) | A | point = #, error/blocked = =, dug = -/!, free ball forced = / |
| muro (block) | B | point = #, touch continuing = + |
| difesa (dig) | D | set quality that follows |
| pallonetto / free ball | F | — |
| a terra / point | point row | winner from rallies.csv (ground truth, coach-marked) |

Zones: start/end coordinates from the 3D ball/player positions mapped
to the DataVolley zone grid — this is where the reconstruction pays
off: zones are measured, not guessed by a scout's eye. Serve/reception
and attack direction charts come for free in OVS.

Video sync: `videoTime` per scout row = touch time in the video file
(match time − video_offset), `videoFileNumber` 1, and the video file
name in `3VIDEO`/match metadata so OVS can offer the same file. This
is the piece that makes video + DVW a complete package.

## Honest gaps (judgement the reconstruction does not have)

- **Evaluation quality** is inferred from outcomes and geometry, not
  observed technique. A reception graded # because the setter arrived
  is a proxy. Codes must stay conservative: when unsure, the neutral
  evaluation, never an invented #.
- **Rotations and lineups**: scout rows carry both lineups and setter
  positions. We know who is on court (tracks + confirmed numbers) but
  not the official starting lineup, substitutions or libero swaps
  unless the coach enters them. First version: lineups from the first
  rally's confirmed numbers, rotations advanced by side-outs, setter
  identified as the player who sets most; substitutions only if
  entered in the app. Wrong lineups poison rotation statistics, so
  the app must show them for confirmation before export.
- **Attack combinations / setter calls**: derived from attack origin
  zone and tempo; approximate. OVS code tables need entries for every
  combination used, or the import must tolerate unknown codes.
- **Missing/estimated touches**: rallies with low observed percentage
  produce incomplete scouts. Export them anyway with the point row
  correct (score always matches rallies.csv), and mark quality in a
  comment section; OVS statistics then carry a known bias the coach
  can see, instead of silent invention.
- **Block detection** is the weakest event today (1 in the demo set);
  block statistics will undercount until detection improves.

## Phases

- **DVW1 — skeleton scout.** Implemented locally (see Status).
  Acceptance still open: OVS imports the demo file, score and video
  sync correct (that import check is DVW4).
- **DVW2 — touches.** Implemented locally: skill codes S/R/E/A/B/D/F,
  position zones from 3D positions, conservative evaluations capped
  below # unless the outcome proves it, generic contacts omitted and
  counted. Acceptance still open: OVS report on the demo set.
- **DVW3 — lineups and rotations.** Confirmation screen in the app
  (starting lineups, setter, substitutions), rotation advancement,
  setter positions per row. Acceptance: rotation statistics in OVS
  match the coach's sheet for one set.
- **DVW4 — roundtrip in CI.** OVS parser (or its test fixtures) reads
  our generated file in a test; format drift breaks the build, not
  the coach's evening.

## Decisions for napo

- Copy/adapt the OVS serializer (AGPL follows) vs write from the
  documented layout.
- Home/away assignment: left team (R) as home by default?
- How much lineup entry is acceptable before export (DVW3 scope).
- Export lives in the app Publish screen, the pipeline (step 8), or
  both.
