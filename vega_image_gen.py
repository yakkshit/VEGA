#!/usr/bin/env python3
# /// script
# requires-python = ">=3.11"
# dependencies = [
#   "torch",
#   "diffusers",
#   "transformers",
#   "accelerate",
#   "pillow",
# ]
# ///
"""Local offline SD-Turbo image generator for VEGA (Apple Silicon MPS / CUDA / CPU)."""

import argparse
import base64
import io
import torch
from diffusers import AutoPipelineForText2Image


def main() -> None:
    parser = argparse.ArgumentParser(description="VEGA Local SD-Turbo Image Generator")
    parser.add_argument("--prompt", required=True, help="Image prompt")
    parser.add_argument("--steps", type=int, default=2, help="Inference steps (1-4)")
    args = parser.parse_args()

    if torch.cuda.is_available():
        device, dtype = "cuda", torch.float16
    elif torch.backends.mps.is_available():
        device, dtype = "mps", torch.float16
    else:
        device, dtype = "cpu", torch.float32

    pipe = AutoPipelineForText2Image.from_pretrained(
        "stabilityai/sd-turbo",
        torch_dtype=dtype,
        variant="fp16" if dtype == torch.float16 else None,
    )
    pipe = pipe.to(device)
    image = pipe(
        prompt=args.prompt,
        num_inference_steps=args.steps,
        guidance_scale=0.0,
        width=512,
        height=512,
    ).images[0]

    buf = io.BytesIO()
    image.save(buf, format="PNG")
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    print(f"data:image/png;base64,{b64}")


if __name__ == "__main__":
    main()
