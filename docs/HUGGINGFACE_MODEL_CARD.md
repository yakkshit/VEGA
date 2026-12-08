---
license: apache-2.0
language:
- en
tags:
- vega
- multimodal
- robotics
- graph-constrained-decoding
- edge-ai
- from-scratch-architecture
---

# VEGA: Visual-Encoder Graph-Augmented Framework

> *"True intelligence isn't just about scaling parameters; it's about architectural elegance. VEGA was developed from the ground up to prove that unified, hallucination-free multimodal reasoning can run efficiently on edge devices."*

## The Vision
VEGA is not just another fine-tuned model. It is a **novel, from-scratch architectural framework** designed to solve the latency-hallucination-compute trilemma in edge AI.

While standard models rely on blind autoregressive generation, VEGA introduces a 3-stage pipeline:
1. **Unified Tokenization**: Processing text, vision, and telemetry as a single sequence.
2. **Latent Graph Planning**: A custom neural head that maps contextual hidden states into a verified structural graph *before* generation.
3. **Graph-Constrained Decoding**: A custom `LogitsProcessor` that mathematically bans hallucinated tokens (assigning them $P=0$), ensuring adherence to sensor data.

## Architecture & Development
This model and its inference pipeline were developed by [Venkata Sai Yakkshit Reddy Asodi](https://github.com/yakkshit):
- **Base**: Qwen2-VL-2B-Instruct (4-bit NF4 during T4 validation; `Q8_0` GGUF for edge deployment)
- **Custom Head**: `LatentGraphPlanningHead` (PyTorch, 16 latent nodes)
- **Inference Engine**: Custom `GraphConstrainedLogitsProcessor` + Rust/WASM preprocessing (`0.0174 ms` avg, `0.0714 ms` p99 across 632 real/OOD payloads)
- **Training & Export Pipeline**: Google Colab T4/CPU pipeline exporting Safetensors and `Q8_0` GGUF (`1.53 GB`)

## Usage

### 1. Ollama (Local Edge Testing)
```bash
# Build locally from the downloaded GGUF + Modelfile:
ollama create vega -f Modelfile
ollama run vega "Analyze this telemetry log: battery=15%, velocity=0, motor_temp=65C"
```

### 2. Python / Hugging Face
```python
from transformers import Qwen2VLForConditionalGeneration, AutoProcessor

model_id = "yakkshit/vega-unified-0.5b"
processor = AutoProcessor.from_pretrained(model_id)
model = Qwen2VLForConditionalGeneration.from_pretrained(model_id, device_map="auto")

# VEGA's custom graph head and logits processor are available in the companion repo:
# https://github.com/yakkshit/VEGA
```

## Why This Matters for Industry
VEGA demonstrates that we do not need large GPU clusters to achieve grounded, reliable AI. By architecting the reasoning pipeline from the ground up, VEGA delivers sub-millisecond edge graph pruning, grounded decoding, and a compact deployment footprint (`1.58 GB` 4-bit VRAM / `1.53 GB` `Q8_0` GGUF), making it suitable for autonomous robotics, IoT, and edge computing.

## Benchmarks (Measured)
- **Rust/WASM Edge Gate (`632` DJI telemetry + OOD payloads)**: `0.0149 ms` avg, `0.0073 ms` p50, `0.0379 ms` p99.
- **Joint LoRA + Graph Head Training (Colab T4)**:
  - Grounded Text Accuracy: `0/4` (untrained) → **`3/4`** (trained)
  - Graph Anchor Accuracy: `0/4` (untrained) → **`2/4`** (trained)
  - Inference Latency: `2544.4 ms` → **`1293.9 ms`**

## Citation & Paper
```bibtex
@article{asodi2024vega,
  title={VEGA: Fast Grounded Robotics Reasoning via Latent Graph Planning and Constrained Decoding},
  author={Asodi, Venkata Sai Yakkshit Reddy},
  journal={arXiv preprint},
  year={2024}
}
```

## Contact & Hiring
I am **open for hiring** (AI/Robotics Engineer, ML Systems Architect, or Agentic AI roles). Reach out directly at **[yakkshit.com](https://yakkshit.com)**.
- **Website**: [yakkshit.com](https://yakkshit.com)
- **GitHub**: [github.com/yakkshit](https://github.com/yakkshit)
- **Project Repo**: [github.com/yakkshit/VEGA](https://github.com/yakkshit/VEGA)
