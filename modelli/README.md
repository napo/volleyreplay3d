# Person-detection model

The pipeline uses YOLOX-s in ONNX format (Apache-2.0 licence, Megvii YOLOX project). The file is not in the repository: download it into this folder.

```
curl -L -o modelli/yolox_s.onnx https://github.com/Megvii-BaseDetection/YOLOX/releases/download/0.1.1rc0/yolox_s.onnx
```

It is about 36 MB. It runs on CPU, without a graphics card.
