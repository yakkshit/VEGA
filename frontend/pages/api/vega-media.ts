import type { NextApiRequest, NextApiResponse } from "next";

const OLLAMA_URL = "http://127.0.0.1:11434/api/generate";
const OLLAMA_MODEL = "yakkshit/vega-unified-0.5b";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const promptText = String(req.body?.prompt ?? "").trim();
  if (!promptText) {
    return res.status(400).json({ error: "Prompt is required" });
  }

  const strictPrompt =
    'SYSTEM: You are VEGA. If the user asks for an audio alert, output ONLY a JSON object: ' +
    '{"action": "audio", "freq_hz": <number>, "duration_s": <number>}. ' +
    'If image, output {"action": "image", "prompt": "<description>"}. ' +
    `USER: ${promptText}`;

  const start = performance.now();
  try {
    const upstream = await fetch(OLLAMA_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: OLLAMA_MODEL,
        prompt: strictPrompt,
        stream: false,
        format: "json",
        options: { temperature: 0.1 },
      }),
    });

    if (!upstream.ok) {
      const text = await upstream.text();
      return res.status(502).json({ error: `Ollama error (${upstream.status}): ${text}` });
    }

    const data = (await upstream.json()) as { response?: string };
    const raw = (data.response ?? "").trim();
    const latencyMs = Number((performance.now() - start).toFixed(1));

    let parsed: Record<string, unknown> | null = null;
    try {
      parsed = JSON.parse(raw);
    } catch {
      const match = raw.match(/\{[\s\S]*\}/);
      if (match) {
        parsed = JSON.parse(match[0]);
      }
    }

    return res.status(200).json({
      raw,
      parsed,
      latency_ms: latencyMs,
      model: OLLAMA_MODEL,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Could not connect to local Ollama at 127.0.0.1:11434";
    return res.status(502).json({ error: message });
  }
}
