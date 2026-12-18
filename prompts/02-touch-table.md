# Prompt 2: touch table for a coach to verify

Adapted version, written for this project. The original idea and prompt ("Check the match stats") are by Blake Harkness: https://www.harknessai.nz/volleyball

Not yet tested in this project.

```
Review rally [NUMBER] as a second pair of eyes for a coach.
Use the video and, if present, docs/data.json produced by the pipeline; use nothing else.

1. Table of visible touches, one row per touch: time, team, jersey number only if readable,
   action, outcome, and what you base it on (what is visible in the frame, or "from trajectory").
2. Mark every doubtful call "to review". Leave the player empty for touches you cannot attribute.
   A clue without visual confirmation (a sound, a change of path outside the frame) stays a clue.
3. Summary of confirmed touches only, by team and action; separately, the uncertain calls with their time.
4. If the video starts mid-rally, ignore what happened before. Do not derive match statistics from one rally.
5. Three moments to review at half speed: for each, what to look at and what would change your call.
6. Export the table as CSV.
```
