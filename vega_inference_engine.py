#!/usr/bin/env python3
"""VEGA Inference Engine: Rust/WASM Graph Gate + Strictly Constrained Ollama Generation."""

import argparse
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


def run_rust_gate(telemetry: dict, query: str) -> tuple[float, dict]:
    payload = json.dumps({"telemetry": telemetry, "query": query})
    proc = subprocess.run(
        ["node", "-e", NODE_WASM_RUNNER, str(CORE_DIR), payload],
        capture_output=True,
        text=True,
        check=True,
    )
    data = json.loads(proc.stdout.strip())
    return float(data["gate_ms"]), data["result"]


def call_ollama_constrained(prompt: str) -> tuple[float, str]:
    body = json.dumps(
        {
            "model": OLLAMA_MODEL,
            "prompt": prompt,
            "stream": False,
            "options": {
                "temperature": 0.0,
                "top_p": 0.1,
            },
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


def infer(query: str, telemetry: dict) -> dict:
    gate_ms, gate_out = run_rust_gate(telemetry, query)

    if gate_out.get("fallback", True):
        return {
            "response": "Out of domain. Routing to general LLM.",
            "fallback": True,
            "anchors": [],
            "gate_ms": gate_ms,
            "ollama_ms": 0.0,
            "total_ms": gate_ms,
        }

    anchors = gate_out.get("anchors", [])
    strict_prompt = (
        f"CONTEXT: The ONLY verified facts are: {anchors}. "
        f"TASK: Answer the user's question using ONLY these facts. "
        f"If the answer is not in the facts, say 'Insufficient data'. "
        f"USER: {query}"
    )
    ollama_ms, response = call_ollama_constrained(strict_prompt)
    return {
        "response": response,
        "fallback": False,
        "anchors": anchors,
        "answer_template": gate_out.get("answer_template"),
        "gate_ms": gate_ms,
        "ollama_ms": ollama_ms,
        "total_ms": gate_ms + ollama_ms,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="VEGA Inference Engine")
    parser.add_argument("--query", type=str, help="User query string")
    parser.add_argument("--telemetry", type=str, help="Telemetry JSON string")
    args = parser.parse_args()

    if args.query and args.telemetry:
        result = infer(args.query, json.loads(args.telemetry))
        print(json.dumps(result, indent=2))
        return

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
        print(f"Case:  {case['name']}")
        print(f"Query: {case['query']}")
        res = infer(case["query"], case["telemetry"])
        if res["fallback"]:
            print(f"[VEGA Gate: {res['gate_ms']:.3f}ms] {res['response']}")
        else:
            print(f"[VEGA Gate: {res['gate_ms']:.3f}ms] Anchors: {res['anchors']}")
            print(f"Response: {res['response']}")
            print(
                f"Latency:  {res['total_ms']:.2f} ms "
                f"(Gate: {res['gate_ms']:.3f} ms + Ollama: {res['ollama_ms']:.2f} ms)"
            )


if __name__ == "__main__":
    main()
