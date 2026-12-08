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
"""Persistent warm SD-Turbo HTTP server for sub-second/fast offline VEGA image generation."""

import base64
import io
import json
import logging
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import torch
from diffusers import AutoPipelineForText2Image

REPO_ROOT = Path(__file__).resolve().parent
LOG_PATH = REPO_ROOT / "logs" / "sd_turbo_server.log"
LOG_PATH.parent.mkdir(parents=True, exist_ok=True)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    handlers=[
        logging.FileHandler(LOG_PATH, encoding="utf-8"),
        logging.StreamHandler(),
    ],
)
log = logging.getLogger("vega-sd-turbo")

if torch.cuda.is_available():
    DEVICE, DTYPE = "cuda", torch.float16
elif torch.backends.mps.is_available():
    DEVICE, DTYPE = "mps", torch.float16
else:
    DEVICE, DTYPE = "cpu", torch.float32

log.info(f"Loading stabilityai/sd-turbo on {DEVICE} ({DTYPE})...")
t0 = time.perf_counter()
PIPE = AutoPipelineForText2Image.from_pretrained(
    "stabilityai/sd-turbo",
    torch_dtype=DTYPE,
    variant="fp16" if DTYPE == torch.float16 else None,
    local_files_only=True,
).to(DEVICE)
log.info(f"SD-Turbo loaded and warm in {(time.perf_counter() - t0):.2f}s")


class Handler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        return

    def do_GET(self):
        if self.path == "/health":
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(json.dumps({"status": "ready", "device": DEVICE}).encode("utf-8"))
            return
        self.send_response(404)
        self.end_headers()

    def do_POST(self):
        if self.path != "/generate":
            self.send_response(404)
            self.end_headers()
            return

        length = int(self.headers.get("Content-Length", "0"))
        body = json.loads(self.rfile.read(length).decode("utf-8") or "{}")
        prompt = str(body.get("prompt", "")).strip()
        steps = int(body.get("steps", 1))
        if not prompt:
            self.send_response(400)
            self.end_headers()
            return

        start = time.perf_counter()
        log.info(f"Generating image ({steps} step(s)) for prompt: {prompt!r}")
        with torch.inference_mode():
            image = PIPE(
                prompt=prompt,
                num_inference_steps=steps,
                guidance_scale=0.0,
                width=512,
                height=512,
            ).images[0]

        buf = io.BytesIO()
        image.save(buf, format="PNG")
        b64 = base64.b64encode(buf.getvalue()).decode("ascii")
        elapsed_ms = round((time.perf_counter() - start) * 1000.0, 1)
        log.info(f"Generated 512x512 PNG in {elapsed_ms} ms")

        resp = json.dumps({
            "image_data_url": f"data:image/png;base64,{b64}",
            "latency_ms": elapsed_ms,
        }).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(resp)))
        self.end_headers()
        self.wfile.write(resp)


if __name__ == "__main__":
    server = ThreadingHTTPServer(("127.0.0.1", 8188), Handler)
    log.info("Listening on http://127.0.0.1:8188")
    server.serve_forever()
