#!/usr/bin/env python3
"""End-to-end VEGA test: Rust WASM Gate (frontend/public/core) -> Ollama API."""

import json
import subprocess
import time
import urllib.request
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent
CORE_DIR = REPO_ROOT / "frontend" / "public" / "core"
OLLAMA_URL = "http://127.0.0.1:11434/api/generate"
OLLAMA_MODEL = "yakkshit/vega-unified-0.5b"

NODE_WASM_RUNNER = r"""
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { performance } = require('perf_hooks');

(async () => {
  const coreDir = process.argv[1];
  const payload = process.argv[2];
  const wasmBytes = fs.readFileSync(path.join(coreDir, 'core_bg.wasm'));
  const { initSync, process_graph } = await import(pathToFileURL(path.join(coreDir, 'core.js')).href);
  initSync({ module: wasmBytes });

  const start = performance.now();
  const out = process_graph(payload);
  const gateMs = performance.now() - start;

  console.log(JSON.stringify({ gate_ms: gateMs, result: JSON.parse(out) }));
})();
"""


def run_vega_wasm_gate(telemetry: dict, query: str) -> tuple[float, dict]:
    payload = json.dumps({"telemetry": telemetry, "query": query})
    proc = subprocess.run(
        ["node", "-e", NODE_WASM_RUNNER, str(CORE_DIR), payload],
        capture_output=True,
        text=True,
        check=True,
    )
    data = json.loads(proc.stdout.strip())
    return float(data["gate_ms"]), data["result"]


def call_ollama(prompt: str) -> tuple[float, str]:
    body = json.dumps(
        {
            "model": OLLAMA_MODEL,
            "prompt": prompt,
            "stream": False,
        }
    ).encode("utf-8")
    req = urllib.request.Request(
        OLLAMA_URL,
        data=body,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    start = time.perf_counter()
    with urllib.request.urlopen(req, timeout=120) as resp:
        payload = json.loads(resp.read().decode("utf-8"))
    elapsed_ms = (time.perf_counter() - start) * 1000.0
    return elapsed_ms, payload.get("response", "").strip()


def main() -> None:
    test_cases = [
        {
            "name": "stuck_overheat",
            "telemetry": {"battery_pct": 52.0, "velocity": 0.0, "motor_temp": 65.0},
            "query": "Why is the drone hovering and stuck while motor temp rises?",
        },
        {
            "name": "low_battery",
            "telemetry": {"battery_pct": 12.0, "velocity": 2.1, "motor_temp": 38.0},
            "query": "What is the drone battery power status and what should it do?",
        },
        {
            "name": "bees",
            "telemetry": {"battery_pct": 52.0, "velocity": 0.0, "motor_temp": 65.0},
            "query": "Write a short poem about bees.",
        },
    ]

    for case in test_cases:
        print("=" * 60)
        print(f"Test Case: {case['name']}")
        print(f"Query:     {case['query']}")

        total_start = time.perf_counter()
        gate_ms, gate_out = run_vega_wasm_gate(case["telemetry"], case["query"])

        if gate_out.get("fallback", True):
            total_ms = (time.perf_counter() - total_start) * 1000.0
            print(f"[VEGA Gate: {gate_ms:.3f}ms] OOD Detected. Blocking request.")
            print(f"Total time: {total_ms:.2f} ms")
            continue

        anchors = gate_out.get("anchors", [])
        prompt = f"SYSTEM: You are VEGA. You must ONLY use these verified facts: {anchors}. USER: {case['query']}"
        ollama_ms, response = call_ollama(prompt)
        total_ms = gate_ms + ollama_ms

        print(f"[VEGA Gate: {gate_ms:.3f}ms] Anchors: {anchors} | Template: {gate_out.get('answer_template')}")
        print(f"Grounded Response: {response}")
        print(f"Total time: {total_ms:.2f} ms (VEGA Gate: {gate_ms:.3f} ms + Ollama: {ollama_ms:.2f} ms)")


if __name__ == "__main__":
    main()
