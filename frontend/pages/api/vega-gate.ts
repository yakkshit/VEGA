import type { NextApiRequest, NextApiResponse } from "next";
import fs from "fs";
import path from "path";
import { pathToFileURL } from "url";

type WasmModule = {
  initSync: (arg: { module: Buffer }) => void;
  process_graph: (jsonInput: string) => string;
};

let wasmReady: ((jsonInput: string) => string) | null = null;

async function getProcessGraph(): Promise<(jsonInput: string) => string> {
  if (wasmReady) return wasmReady;

  const coreDir = path.join(process.cwd(), "public", "core");
  const wasmBytes = fs.readFileSync(path.join(coreDir, "core_bg.wasm"));
  const jsUrl = pathToFileURL(path.join(coreDir, "core.js")).href;

  const mod = (await import(jsUrl)) as WasmModule;
  mod.initSync({ module: wasmBytes });
  wasmReady = mod.process_graph;
  return wasmReady;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const { telemetry, query } = req.body ?? {};
    const parsedTelemetry =
      typeof telemetry === "string" ? JSON.parse(telemetry) : telemetry;

    if (!parsedTelemetry || typeof parsedTelemetry !== "object") {
      return res.status(400).json({ error: "Invalid telemetry JSON object" });
    }

    const processGraph = await getProcessGraph();
    const payload = JSON.stringify({
      telemetry: {
        battery_pct: Number(parsedTelemetry.battery_pct ?? 0),
        velocity: Number(parsedTelemetry.velocity ?? 0),
        motor_temp: Number(parsedTelemetry.motor_temp ?? 0),
      },
      query: String(query ?? ""),
    });

    const startNs = process.hrtime.bigint();
    const rawOut = processGraph(payload);
    const endNs = process.hrtime.bigint();
    const latencyMs = Number(endNs - startNs) / 1_000_000;

    const result = JSON.parse(rawOut);
    return res.status(200).json({
      latency_ms: Number(latencyMs.toFixed(4)),
      answer_template: result.answer_template,
      anchors: result.anchors ?? [],
      fallback: Boolean(result.fallback),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to evaluate VEGA gate";
    return res.status(400).json({ error: message });
  }
}
