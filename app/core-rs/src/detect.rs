//! YOLOX person-detection pre/post-processing, ported from
//! `pipeline/det.py`. Pure Rust, no dependencies: tile planning from the
//! calibration, raw-output decoding and NMS. Inference itself lives
//! behind a runtime (desktop `ort`, web onnxruntime-web) — see
//! DETECTION.md phase D1.

use crate::geometry::Calibration;

/// Model input size (square tiles), as in det.py.
pub const TILE: i32 = 640;
/// Grey padding value YOLOX expects outside the frame.
pub const PAD: u8 = 114;
/// Values per anchor row: cx, cy, w, h, objectness, 80 class scores.
pub const ROW: usize = 85;
const STRIDES: [i32; 3] = [8, 16, 32];

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Detection {
    pub x0: f64,
    pub y0: f64,
    pub x1: f64,
    pub y1: f64,
    pub score: f64,
}

/// Tile origins covering the court, port of `auto_tiles()` in det.py.
/// Explicit `detector_tiles` in config.json still override this upstream.
pub fn auto_tiles(calib: &Calibration) -> Vec<(i32, i32)> {
    let (w, h) = (calib.width, calib.height);
    let mut us = Vec::new();
    let mut vs = Vec::new();
    for x in [-5.5, 5.5] {
        for y in [-12.0, -6.0, 0.0, 6.0, 12.0] {
            for z in [0.0, 2.2] {
                if let Some((u, v)) = calib.project([x, y, z]) {
                    if u > -200.0 && u < w + 200.0 {
                        us.push(u);
                        vs.push(v);
                    }
                }
            }
        }
    }
    if us.is_empty() {
        return vec![(0, 0)];
    }
    let x0 = (us.iter().cloned().fold(f64::INFINITY, f64::min) - 20.0).max(0.0);
    let x1 = (us.iter().cloned().fold(f64::NEG_INFINITY, f64::max) + 20.0).min(w);
    let y_min = vs.iter().cloned().fold(f64::INFINITY, f64::min) - 20.0;
    let y0 = y_min.clamp(0.0, (h - TILE as f64).max(0.0)) as i32;
    let span = x1 - x0 - 80.0;
    let n = ((span / (TILE as f64 - 80.0)).ceil() as i32).max(1);
    let xs: Vec<f64> = if n == 1 {
        vec![x0]
    } else {
        (0..n)
            .map(|i| x0 + (x0.max(x1 - TILE as f64) - x0) * i as f64 / (n - 1) as f64)
            .collect()
    };
    xs.iter()
        .map(|&x| {
            (
                (x.round() as i32).clamp(0, (w as i32 - TILE).max(0)),
                y0,
            )
        })
        .collect()
}

/// Decode one tile's raw YOLOX output into person boxes in frame
/// coordinates. `output` is the flattened [8400, 85] tensor for a
/// 640x640 input (grids 80/40/20 at strides 8/16/32, row-major y then x,
/// as det.py builds them with meshgrid). Score = objectness * person
/// class, kept above `conf`, exactly as det.py.
pub fn decode_tile(output: &[f32], tile: (i32, i32), conf: f64) -> Vec<Detection> {
    let mut boxes = Vec::new();
    let mut row = 0usize;
    for &stride in &STRIDES {
        let grid = TILE / stride;
        for gy in 0..grid {
            for gx in 0..grid {
                let base = row * ROW;
                row += 1;
                if base + ROW > output.len() {
                    return boxes;
                }
                let o = &output[base..base + ROW];
                let score = o[4] as f64 * o[5] as f64; // class 0 = person
                if score <= conf {
                    continue;
                }
                let cx = (o[0] as f64 + gx as f64) * stride as f64;
                let cy = (o[1] as f64 + gy as f64) * stride as f64;
                let bw = (o[2] as f64).exp() * stride as f64;
                let bh = (o[3] as f64).exp() * stride as f64;
                boxes.push(Detection {
                    x0: cx - bw / 2.0 + tile.0 as f64,
                    y0: cy - bh / 2.0 + tile.1 as f64,
                    x1: cx + bw / 2.0 + tile.0 as f64,
                    y1: cy + bh / 2.0 + tile.1 as f64,
                    score,
                });
            }
        }
    }
    boxes
}

/// Extract one tile as the model's input tensor: float32 NCHW
/// [1, 3, 640, 640], BGR channel order and no normalisation, grey 114
/// outside the frame — exactly det.py's preprocessing.
pub fn tile_tensor(frame: &[u8], width: usize, height: usize, tile: (i32, i32)) -> Vec<f32> {
    let size = TILE as usize;
    let mut out = vec![PAD as f32; 3 * size * size];
    for y in 0..size {
        let fy = tile.1 + y as i32;
        if fy < 0 || fy as usize >= height {
            continue;
        }
        for x in 0..size {
            let fx = tile.0 + x as i32;
            if fx < 0 || fx as usize >= width {
                continue;
            }
            let src = (fy as usize * width + fx as usize) * 3;
            if src + 2 >= frame.len() {
                continue;
            }
            for c in 0..3 {
                out[c * size * size + y * size + x] = frame[src + c] as f32;
            }
        }
    }
    out
}

fn iou(a: &Detection, b: &Detection) -> f64 {
    let ix0 = a.x0.max(b.x0);
    let iy0 = a.y0.max(b.y0);
    let ix1 = a.x1.min(b.x1);
    let iy1 = a.y1.min(b.y1);
    let inter = (ix1 - ix0).max(0.0) * (iy1 - iy0).max(0.0);
    let area = |d: &Detection| (d.x1 - d.x0).max(0.0) * (d.y1 - d.y0).max(0.0);
    let union = area(a) + area(b) - inter;
    if union <= 0.0 { 0.0 } else { inter / union }
}

/// Non-maximum suppression as det.py calls it: OpenCV NMSBoxes with the
/// confidence threshold already applied in decode and IoU 0.5. Greedy by
/// descending score; ties keep input order.
pub fn nms(mut boxes: Vec<Detection>, iou_threshold: f64) -> Vec<Detection> {
    boxes.sort_by(|a, b| b.score.partial_cmp(&a.score).unwrap_or(std::cmp::Ordering::Equal));
    let mut kept: Vec<Detection> = Vec::new();
    for candidate in boxes {
        if kept.iter().all(|k| iou(k, &candidate) <= iou_threshold) {
            kept.push(candidate);
        }
    }
    kept
}

/// Full post-processing for one frame: decode every tile, merge, NMS.
pub fn detect_from_tiles(
    outputs: &[&[f32]],
    tiles: &[(i32, i32)],
    conf: f64,
) -> Vec<Detection> {
    let mut all = Vec::new();
    for (output, &tile) in outputs.iter().zip(tiles.iter()) {
        all.extend(decode_tile(output, tile, conf));
    }
    nms(all, 0.5)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn demo() -> Calibration {
        Calibration {
            width: 1280.0,
            height: 720.0,
            f: 865.0896,
            k1: -0.330887,
            k2: 0.135009,
            rvec: [-0.518218, 1.78447, 1.91722],
            tvec: [-0.01652, -0.73777, -17.35364],
        }
    }

    /// Build a synthetic [8400, 85] output with one person anchored at
    /// grid cell (gx, gy) of the stride-8 grid.
    fn synthetic(gx: usize, gy: usize, cx_off: f32, cy_off: f32,
                 log_w: f32, log_h: f32, obj: f32, person: f32) -> Vec<f32> {
        let mut out = vec![0.0f32; 8400 * ROW];
        let base = (gy * 80 + gx) * ROW;
        out[base] = cx_off;
        out[base + 1] = cy_off;
        out[base + 2] = log_w;
        out[base + 3] = log_h;
        out[base + 4] = obj;
        out[base + 5] = person;
        out
    }

    #[test]
    fn decodes_known_box_with_tile_offset() {
        // Centre ((10.5)*8, (20.25)*8) = (84, 162) in tile, size
        // exp(ln 5)*8=40 by exp(ln 12.5)*8=100; tile at (250, 180).
        let out = synthetic(10, 20, 0.5, 0.25, 5.0f32.ln(), 12.5f32.ln(), 0.9, 0.8);
        let boxes = decode_tile(&out, (250, 180), 0.25);
        assert_eq!(boxes.len(), 1);
        let b = boxes[0];
        assert!((b.x0 - (250.0 + 84.0 - 20.0)).abs() < 1e-3, "x0 {}", b.x0);
        assert!((b.y0 - (180.0 + 162.0 - 50.0)).abs() < 1e-3, "y0 {}", b.y0);
        assert!((b.x1 - (250.0 + 84.0 + 20.0)).abs() < 1e-3);
        assert!((b.y1 - (180.0 + 162.0 + 50.0)).abs() < 1e-3);
        assert!((b.score - 0.72).abs() < 1e-6);
    }

    #[test]
    fn below_confidence_is_dropped() {
        let out = synthetic(10, 20, 0.5, 0.25, 1.0, 2.0, 0.5, 0.4); // 0.20
        assert!(decode_tile(&out, (0, 0), 0.25).is_empty());
    }

    #[test]
    fn nms_suppresses_overlap_keeps_distinct() {
        let a = Detection { x0: 0.0, y0: 0.0, x1: 40.0, y1: 100.0, score: 0.9 };
        let dup = Detection { x0: 2.0, y0: 1.0, x1: 42.0, y1: 101.0, score: 0.8 };
        let far = Detection { x0: 200.0, y0: 0.0, x1: 240.0, y1: 100.0, score: 0.7 };
        let kept = nms(vec![dup, far, a], 0.5);
        assert_eq!(kept.len(), 2);
        assert_eq!(kept[0].score, 0.9); // highest first, duplicate gone
        assert_eq!(kept[1].score, 0.7);
    }

    #[test]
    fn same_person_in_two_tiles_merges() {
        // Same frame box seen from tiles (0,0) and (16,0): grid x shifts by 2.
        let out_a = synthetic(30, 20, 0.5, 0.25, 5.0f32.ln(), 12.5f32.ln(), 0.9, 0.9);
        let out_b = synthetic(28, 20, 0.5, 0.25, 5.0f32.ln(), 12.5f32.ln(), 0.85, 0.9);
        let boxes = detect_from_tiles(&[&out_a, &out_b], &[(0, 0), (16, 0)], 0.25);
        assert_eq!(boxes.len(), 1);
    }

    #[test]
    fn tile_tensor_pads_and_keeps_bgr() {
        // 4x2 frame, tile at (2, 0): right half is padding.
        let mut frame = vec![0u8; 4 * 2 * 3];
        frame[0..3].copy_from_slice(&[10, 20, 30]); // pixel (0,0) BGR
        let t = tile_tensor(&frame, 4, 2, (2, 0));
        let size = TILE as usize;
        // Pixel (2,0) of frame is black (0), at tensor (0,0).
        assert_eq!(t[0], 0.0);
        // Beyond frame width: grey pad in every channel.
        assert_eq!(t[10], PAD as f32);
        assert_eq!(t[size * size + 10], PAD as f32);
        // Below frame height: pad.
        assert_eq!(t[5 * size], PAD as f32);
        // Tile at origin: BGR order preserved, unnormalised.
        let t0 = tile_tensor(&frame, 4, 2, (0, 0));
        assert_eq!(t0[0], 10.0);
        assert_eq!(t0[size * size], 20.0);
        assert_eq!(t0[2 * size * size], 30.0);
    }

    #[test]
    fn auto_tiles_stay_in_frame_and_cover_court() {
        let tiles = auto_tiles(&demo());
        assert!(!tiles.is_empty());
        for &(x, y) in &tiles {
            assert!((0..=1280 - TILE).contains(&x), "tile x {x}");
            assert!((0..=720 - TILE).contains(&y), "tile y {y}");
        }
        // Court centre projects inside some tile.
        let (u, v) = demo().project([0.0, 0.0, 1.0]).expect("centre");
        assert!(tiles.iter().any(|&(x, y)| {
            u >= x as f64 && u < (x + TILE) as f64 && v >= y as f64 && v < (y + TILE) as f64
        }));
    }
}
