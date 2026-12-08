import type { NextApiRequest, NextApiResponse } from "next";

const OLLAMA_URL = "http://127.0.0.1:11434/api/generate";
const OLLAMA_MODEL = "yakkshit/vega-unified-0.5b";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const query = String(req.body?.query ?? "").trim();
  const anchors = Array.isArray(req.body?.anchors) ? req.body.anchors : [];
  const answerTemplate = String(req.body?.answer_template ?? "");

  if (!query) {
    return res.status(400).json({ error: "Query is required" });
  }

  const verifiedFacts =
    anchors.length > 0
      ? `${anchors.join(", ")} (${answerTemplate})`
      : answerTemplate || "No verified anomalies";

  const strictPrompt =
    `CONTEXT: The ONLY verified facts are: [${verifiedFacts}]. ` +
    `TASK: Answer the user's question concisely using ONLY these facts. ` +
    `If the answer is not in the facts, say 'Insufficient data'. ` +
    `USER: ${query}`;

  const start = performance.now();
  try {
    const upstream = await fetch(OLLAMA_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: OLLAMA_MODEL,
        prompt: strictPrompt,
        stream: false,
        options: {
          temperature: 0.0,
          top_p: 0.1,
        },
      }),
    });

    if (!upstream.ok) {
      const text = await upstream.text();
      return res.status(502).json({ error: `Ollama error (${upstream.status}): ${text}` });
    }

    const data = (await upstream.json()) as { response?: string };
    const latencyMs = Number((performance.now() - start).toFixed(1));

    return res.status(200).json({
      text: (data.response ?? "").trim(),
      latency_ms: latencyMs,
      model: OLLAMA_MODEL,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Could not connect to local Ollama at 127.0.0.1:11434";
    return res.status(502).json({ error: message });
  }
}
