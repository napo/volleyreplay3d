# Prompt 1: 3D replay of a match with this repository

Adapted version, written for this project. The original idea and prompt are by Blake Harkness: https://www.harknessai.nz/volleyball

Give it to an assistant that can run code (tested with Claude Fable 5.2), together with the video and this repository.

```
I have a volleyball video filmed by a fixed camera and the "3D replay" repository.
I want the 3D reconstruction of the rallies between minute [START] and minute [END].

Work like this:
1. Check the video: resolution, frames per second, audio. If it is not 1280x720, resize it.
2. Create a folder in partite/ with a config.json modelled on partite/demo.
3. For calibration, tell me which court points are clearly visible and let me use tools/calibra.html;
   if you prefer to calibrate yourself, show me the court drawn over a frame before going on.
4. Run steps 1-4 of the pipeline and propose the rally list (rallies.csv) with winner and score.
   Say where each value comes from (scoreboard, serving order) and which rows are uncertain.
5. After my go-ahead, run steps 5-7 and check the result by drawing it over some frames (controlla.py).

Rules:
- Always separate what is observed in the video from what is estimated.
- Do not invent jersey numbers, contacts or measurements the video does not support.
- If the ball is not tracked, leave it untracked: do not fill the gaps.
- At the end tell me how many rallies are reconstructed, how much of the ball is observed, and what did not work.
```
