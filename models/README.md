# 本地 OCR 模型

由 `ocr.js` 按需加载，使用 ppu-paddle-ocr 的 PP-OCRv6 small ONNX Runtime 模型。模型随桌面包分发，识别时直接读取本目录。来源为 [ppu-paddle-ocr-models](https://huggingface.co/snowfluke/ppu-paddle-ocr-models/tree/main)。

| 源文件 | SHA-256 |
| --- | --- |
| detection/ort/PP-OCRv6_small_det.ort | c21be8d8268f0f45e2693b1d52432a290a56d008f6c1ff28b4baa7c35bab250e |
| recognition/ort/PP-OCRv6_small_rec.ort | 40bccd9fa3ae2d14d724bf9d020c8f0edfc801489477b92f7449162a538366df |
| recognition/ppocrv6_dict.txt | 41557512862dfe31970cf22407742b629725461dd84c0d8771bde9c87c2202c8 |
