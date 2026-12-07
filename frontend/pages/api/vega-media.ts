import type { NextApiRequest, NextApiResponse } from "next";

const OLLAMA_URL = "http://127.0.0.1:11434/api/generate";
const OLLAMA_MODEL = "yakkshit/vega-unified-0.5b";

const OLLAMA_JSON_SCHEMA = {
  type: "object",
  properties: {
    action: { type: "string", enum: ["audio", "image", "text"] },
    freq_hz: { type: "number" },
    duration_s: { type: "number" },
    prompt: { type: "string" },
    response: { type: "string" },
  },
  required: ["action"],
};

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const promptText = String(req.body?.prompt ?? "").trim();
  if (!promptText) {
    return res.status(400).json({ error: "Prompt is required" });
  }

  const strictPrompt =
    'SYSTEM: You are VEGA. Output ONLY valid JSON matching the schema. ' +
    'If the user asks for an audio alert, output {"action": "audio", "freq_hz": <number>, "duration_s": <number>}. ' +
    'If image, output {"action": "image", "prompt": "<description>"}. ' +
    'Otherwise output {"action": "text", "response": "<answer>"}. ' +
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
        format: OLLAMA_JSON_SCHEMA,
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

    let parsed: Record<string, unknown> = { action: "text", response: raw };
    try {
      const candidate = JSON.parse(raw) as Record<string, unknown>;
      const action = candidate?.action;
      if (action === "audio" || action === "image" || action === "text") {
        parsed = candidate;
      } else {
        parsed = { ...candidate, action: "text", response: String(candidate?.response ?? raw) };
      }
    } catch {
      const match = raw.match(/\{[\s\S]*\}/);
      if (match) {
        try {
          const candidate = JSON.parse(match[0]) as Record<string, unknown>;
          const action = candidate?.action;
          parsed =
            action === "audio" || action === "image" || action === "text"
              ? candidate
              : { ...candidate, action: "text", response: String(candidate?.response ?? raw) };
        } catch {
          parsed = { action: "text", response: raw };
        }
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
