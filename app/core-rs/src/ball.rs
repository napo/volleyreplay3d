//! Ball candidates by classical background subtraction, ported from
//! `pipeline/02_palla.py` (DETECTION.md phase D4). No model: a generic
//! detector does not see the small fast ball at this resolution, while
//! median-background differencing plus flight physics does.
//!
//! Frames are BGR24 byte slices, as the ffmpeg raw pipe delivers them.
//! Pure Rust, no dependencies; WebAssembly-ready.

/// One ball candidate, same record as 02_palla.py:
/// (centroid x, y, area, w, h, mean difference, mean B, G, R).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct BallCandidate {
    pub cx: f64,
    pub cy: f64,
    pub area: f64,
    pub w: f64,
    pub h: f64,
    pub mean_diff: f64,
    pub mean_bgr: [f64; 3],
}

/// A large moving blob (a person), saved to mask people out later.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Blob {
    pub x: i32,
    pub y: i32,
    pub w: i32,
    pub h: i32,
    pub area: i32,
}

/// Per-pixel threshold map from the median background: raised where the
/// background has strong edges (dilate minus erode over 3x3), so net
/// cords and line markings do not fire. Port of the `thr` computation.
pub fn threshold_map(bg: &[u8], width: usize, height: usize) -> Vec<f32> {
    let mut thr = vec![0.0f32; width * height];
    for y in 0..height {
        for x in 0..width {
            let mut edge = 0u32;
            for c in 0..3 {
                let mut hi = 0u8;
                let mut lo = 255u8;
                for dy in -1i32..=1 {
                    for dx in -1i32..=1 {
                        let nx = (x as i32 + dx).clamp(0, width as i32 - 1) as usize;
                        let ny = (y as i32 + dy).clamp(0, height as i32 - 1) as usize;
                        let v = bg[(ny * width + nx) * 3 + c];
                        hi = hi.max(v);
                        lo = lo.min(v);
                    }
                }
                edge += (hi - lo) as u32;
            }
            thr[y * width + x] = (45.0 + 1.2 * edge as f32).clamp(0.0, 765.0);
        }
    }
    thr
}

/// Candidates for one frame. `prev2` is the frame two steps back (the
/// motion gate); without it, as in Python, no candidates are produced.
pub fn ball_candidates(
    frame: &[u8],
    bg: &[u8],
    thr: &[f32],
    prev2: Option<&[u8]>,
    width: usize,
    height: usize,
) -> (Vec<BallCandidate>, Vec<Blob>) {
    let Some(prev2) = prev2 else {
        return (Vec::new(), Vec::new());
    };
    let n = width * height;
    // Difference sum over channels, thresholded.
    let mut diff = vec![0.0f32; n];
    let mut mask = vec![false; n];
    for i in 0..n {
        let d: f32 = (0..3)
            .map(|c| (frame[i * 3 + c] as i32 - bg[i * 3 + c] as i32).abs() as f32)
            .sum();
        diff[i] = d;
        mask[i] = d > thr[i];
    }
    // Motion gate: max channel difference vs prev2 > 18, dilated 5x5.
    let mut motion = vec![false; n];
    for i in 0..n {
        motion[i] = (0..3).any(|c| {
            (frame[i * 3 + c] as i32 - prev2[i * 3 + c] as i32).abs() > 18
        });
    }
    let mut motion_dilated = vec![false; n];
    for y in 0..height {
        for x in 0..width {
            if !motion[y * width + x] {
                continue;
            }
            for dy in -2i32..=2 {
                for dx in -2i32..=2 {
                    let nx = x as i32 + dx;
                    let ny = y as i32 + dy;
                    if nx >= 0 && ny >= 0 && (nx as usize) < width && (ny as usize) < height {
                        motion_dilated[ny as usize * width + nx as usize] = true;
                    }
                }
            }
        }
    }
    // Connected components, 8-connectivity, iterative flood fill.
    let mut label = vec![0u32; n];
    let mut balls = Vec::new();
    let mut blobs = Vec::new();
    let mut stack: Vec<usize> = Vec::new();
    for start in 0..n {
        if !mask[start] || label[start] != 0 {
            continue;
        }
        label[start] = 1;
        stack.clear();
        stack.push(start);
        let mut pixels: Vec<usize> = Vec::new();
        while let Some(i) = stack.pop() {
            pixels.push(i);
            let (x, y) = (i % width, i / width);
            for dy in -1i32..=1 {
                for dx in -1i32..=1 {
                    let nx = x as i32 + dx;
                    let ny = y as i32 + dy;
                    if nx < 0 || ny < 0 || nx as usize >= width || ny as usize >= height {
                        continue;
                    }
                    let j = ny as usize * width + nx as usize;
                    if mask[j] && label[j] == 0 {
                        label[j] = 1;
                        stack.push(j);
                    }
                }
            }
        }
        let area = pixels.len() as i32;
        if area < 5 {
            continue;
        }
        let (mut x0, mut y0) = (width as i32, height as i32);
        let (mut x1, mut y1) = (0i32, 0i32);
        for &i in &pixels {
            x0 = x0.min((i % width) as i32);
            x1 = x1.max((i % width) as i32);
            y0 = y0.min((i / width) as i32);
            y1 = y1.max((i / width) as i32);
        }
        let (bw, bh) = (x1 - x0 + 1, y1 - y0 + 1);
        if area <= 220 && bw <= 24 && bh <= 24 {
            let fill = area as f64 / (bw * bh) as f64;
            let aspect = bw.max(bh) as f64 / bw.min(bh).max(1) as f64;
            if fill < 0.4 || aspect > 2.6 {
                continue;
            }
            let moving = pixels.iter().filter(|&&i| motion_dilated[i]).count();
            if (moving as f64) / (pixels.len() as f64) < 0.5 {
                continue;
            }
            let mean = |f: &dyn Fn(usize) -> f64| {
                pixels.iter().map(|&i| f(i)).sum::<f64>() / pixels.len() as f64
            };
            balls.push(BallCandidate {
                cx: mean(&|i| (i % width) as f64),
                cy: mean(&|i| (i / width) as f64),
                area: area as f64,
                w: bw as f64,
                h: bh as f64,
                mean_diff: mean(&|i| diff[i] as f64),
                mean_bgr: [
                    mean(&|i| frame[i * 3] as f64),
                    mean(&|i| frame[i * 3 + 1] as f64),
                    mean(&|i| frame[i * 3 + 2] as f64),
                ],
            });
        } else if area >= 120 {
            blobs.push(Blob { x: x0, y: y0, w: bw, h: bh, area });
        }
    }
    (balls, blobs)
}

/// Sample times for the median background, port of 01_sfondo.py:
/// 60 frames spread over the match, 5 s in from both ends.
pub fn background_sample_times(t0: f64, t1: f64) -> Vec<f64> {
    (0..60)
        .map(|i| t0 + 5.0 + i as f64 * (t1 - t0 - 10.0) / 59.0)
        .collect()
}

/// Per-byte median of BGR24 frames, matching numpy: for an even count
/// the mean of the two middle values, truncated to u8 like
/// `.astype(np.uint8)`. Players move, the hall does not, so the median
/// is the empty hall. Frames of the wrong size are skipped, as Python
/// skips undecodable ones; empty input gives an empty background.
pub fn median_background(frames: &[&[u8]], width: usize, height: usize) -> Vec<u8> {
    let size = width * height * 3;
    let frames: Vec<&&[u8]> = frames.iter().filter(|f| f.len() == size).collect();
    if frames.is_empty() {
        return Vec::new();
    }
    let mut bg = vec![0u8; size];
    let mut column: Vec<u8> = Vec::with_capacity(frames.len());
    for i in 0..size {
        column.clear();
        column.extend(frames.iter().map(|f| f[i]));
        column.sort_unstable();
        let mid = column.len() / 2;
        bg[i] = if column.len() % 2 == 1 {
            column[mid]
        } else {
            ((column[mid - 1] as u16 + column[mid] as u16) / 2) as u8
        };
    }
    bg
}

#[cfg(test)]
mod tests {
    use super::*;

    const W: usize = 128;
    const H: usize = 96;

    fn frame_with(rects: &[(usize, usize, usize, usize, [u8; 3])]) -> Vec<u8> {
        let mut f = vec![100u8; W * H * 3]; // uniform background colour
        for &(x, y, w, h, col) in rects {
            for yy in y..y + h {
                for xx in x..x + w {
                    for c in 0..3 {
                        f[(yy * W + xx) * 3 + c] = col[c];
                    }
                }
            }
        }
        f
    }

    #[test]
    fn moving_ball_and_person_blob() {
        let bg = frame_with(&[]);
        let thr = threshold_map(&bg, W, H);
        // Ball 8x8 white at (40,30), person 30x60 dark at (80,20).
        let frame = frame_with(&[
            (40, 30, 8, 8, [240, 240, 240]),
            (80, 20, 30, 60, [20, 20, 20]),
        ]);
        // Two frames back: ball elsewhere, person shifted.
        let prev2 = frame_with(&[
            (30, 30, 8, 8, [240, 240, 240]),
            (78, 20, 30, 60, [20, 20, 20]),
        ]);
        let (balls, blobs) = ball_candidates(&frame, &bg, &thr, Some(&prev2), W, H);
        assert_eq!(balls.len(), 1, "balls: {balls:?}");
        assert!((balls[0].cx - 43.5).abs() < 0.01);
        assert!((balls[0].cy - 33.5).abs() < 0.01);
        assert_eq!(balls[0].area, 64.0);
        assert_eq!(blobs.len(), 1);
        assert_eq!(blobs[0].area, 30 * 60);
    }

    #[test]
    fn static_object_is_gated_out() {
        let bg = frame_with(&[]);
        let thr = threshold_map(&bg, W, H);
        let frame = frame_with(&[(40, 30, 8, 8, [240, 240, 240])]);
        // Identical two frames back: no motion, no candidate.
        let (balls, _) = ball_candidates(&frame, &bg, &thr, Some(&frame.clone()), W, H);
        assert!(balls.is_empty());
    }

    #[test]
    fn no_prev_frame_no_candidates() {
        let bg = frame_with(&[]);
        let thr = threshold_map(&bg, W, H);
        let frame = frame_with(&[(40, 30, 8, 8, [240, 240, 240])]);
        let (balls, blobs) = ball_candidates(&frame, &bg, &thr, None, W, H);
        assert!(balls.is_empty() && blobs.is_empty());
    }

    #[test]
    fn background_edges_raise_threshold() {
        // Background with a hard vertical edge at x=64.
        let mut bg = frame_with(&[]);
        for y in 0..H {
            for x in 64..W {
                for c in 0..3 {
                    bg[(y * W + x) * 3 + c] = 200;
                }
            }
        }
        let thr = threshold_map(&bg, W, H);
        assert!((thr[10 * W + 10] - 45.0).abs() < 0.01); // flat area
        assert!(thr[10 * W + 64] > 300.0); // on the edge: 45 + 1.2*300
    }

    #[test]
    fn median_removes_moving_player() {
        // Player block at a different place in each of 5 frames.
        let frames: Vec<Vec<u8>> = (0..5)
            .map(|i| frame_with(&[(10 + i * 20, 30, 8, 8, [20, 20, 20])]))
            .collect();
        let refs: Vec<&[u8]> = frames.iter().map(|f| f.as_slice()).collect();
        let bg = median_background(&refs, W, H);
        assert!(bg.iter().all(|&v| v == 100), "hall colour everywhere");
    }

    #[test]
    fn median_even_count_matches_numpy() {
        // Two frames 100 and 101: numpy median 100.5 -> uint8 100.
        let a = vec![100u8; 3];
        let b = vec![101u8; 3];
        assert_eq!(median_background(&[&a, &b], 1, 1), vec![100, 100, 100]);
        // Wrong-size frames skipped; none left -> empty.
        assert!(median_background(&[&a], 2, 2).is_empty());
    }

    #[test]
    fn sample_times_span_the_match() {
        let times = background_sample_times(129.0, 1694.5);
        assert_eq!(times.len(), 60);
        assert!((times[0] - 134.0).abs() < 1e-9);
        assert!((times[59] - 1689.5).abs() < 1e-9);
    }

    #[test]
    fn thin_line_is_rejected_by_shape() {
        let bg = frame_with(&[]);
        let thr = threshold_map(&bg, W, H);
        // 24x2 moving streak: aspect 12 > 2.6.
        let frame = frame_with(&[(40, 30, 24, 2, [240, 240, 240])]);
        let prev2 = frame_with(&[(40, 40, 24, 2, [240, 240, 240])]);
        let (balls, _) = ball_candidates(&frame, &bg, &thr, Some(&prev2), W, H);
        assert!(balls.is_empty());
    }
}
