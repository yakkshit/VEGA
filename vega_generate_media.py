#!/usr/bin/env python3
"""VEGA Media Generation: Ollama JSON action -> WAV audio or image prompt output."""

import json
import re
import urllib.request
from pathlib import Path

import numpy as np
from scipy.io import wavfile

REPO_ROOT = Path(__file__).resolve().parent
OLLAMA_URL = "http://127.0.0.1:11434/api/generate"
OLLAMA_MODEL = "yakkshit/vega-unified-0.5b"

PROMPT = (
    'SYSTEM: You are VEGA. If the user asks for an audio alert, output ONLY a JSON object: '
    '{"action": "audio", "freq_hz": <number>, "duration_s": <number>}. '
    'If image, output {"action": "image", "prompt": "<description>"}. '
    'USER: Generate a warning audio beep for a drone low battery.'
)


def query_ollama(prompt: str) -> str:
    body = json.dumps(
        {
            "model": OLLAMA_MODEL,
            "prompt": prompt,
            "stream": False,
            "format": "json",
            "options": {"temperature": 0.1},
        }
    ).encode("utf-8")
    req = urllib.request.Request(
        OLLAMA_URL,
        data=body,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=120) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    return data.get("response", "").strip()


def extract_json(raw_text: str) -> dict:
    try:
        return json.loads(raw_text)
    except json.JSONDecodeError:
        match = re.search(r"\{.*\}", raw_text, re.DOTALL)
        if not match:
            raise ValueError(f"Could not parse JSON from model response: {raw_text!r}")
        return json.loads(match.group(0))


def generate_sine_wav(out_path: Path, freq_hz: float, duration_s: float, sample_rate: int = 44100) -> None:
    t = np.linspace(0.0, duration_s, int(sample_rate * duration_s), endpoint=False)
    wave = 0.5 * np.sin(2.0 * np.pi * freq_hz * t)
    pcm_int16 = np.int16(wave * 32767)
    wavfile.write(str(out_path), sample_rate, pcm_int16)


def main() -> None:
    raw_response = query_ollama(PROMPT)
    print("Model JSON response:", raw_response)

    action_obj = extract_json(raw_response)
    action = action_obj.get("action")

    if action == "audio":
        freq_hz = float(action_obj.get("freq_hz", 880.0))
        duration_s = float(action_obj.get("duration_s", 1.0))
        out_wav = REPO_ROOT / "vega_output_audio.wav"
        generate_sine_wav(out_wav, freq_hz=freq_hz, duration_s=duration_s)
        print(f"✅ Generated audio alert WAV: {out_wav} ({freq_hz} Hz, {duration_s} s)")
    elif action == "image":
        out_txt = REPO_ROOT / "vega_output_image_prompt.txt"
        out_txt.write_text(str(action_obj.get("prompt", "")), encoding="utf-8")
        print(f"✅ Saved image prompt: {out_txt}")
    else:
        raise ValueError(f"Unsupported action in response: {action_obj}")


if __name__ == "__main__":
    main()
