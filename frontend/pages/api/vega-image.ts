import type { NextApiRequest, NextApiResponse } from "next";
import { execFile } from "child_process";
import fs from "fs";
import path from "path";
import { promisify } from "util";

const execFileAsync = promisify(execFile);
const DAEMON_URL = "http://127.0.0.1:8188";

export const config = {
  api: {
    responseLimit: "16mb",
  },
};

function readRecentLogs(limit = 12): string[] {
  const logPath = path.resolve(process.cwd(), "..", "logs", "sd_turbo_server.log");
  if (!fs.existsSync(logPath)) return [];
  const lines = fs.readFileSync(logPath, "utf8").trim().split("\n");
  return lines.slice(-limit);
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method === "GET") {
    let warm = false;
    try {
      const health = await fetch(`${DAEMON_URL}/health`, { signal: AbortSignal.timeout(1000) });
      warm = health.ok;
    } catch {
      warm = false;
    }
    return res.status(200).json({ warm, logs: readRecentLogs() });
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const prompt = String(req.body?.prompt ?? "").trim();
  if (!prompt) {
    return res.status(400).json({ error: "Prompt is required" });
  }

  // 1. Try warm persistent SD-Turbo daemon (~1s on Apple Silicon MPS)
  try {
    const warmRes = await fetch(`${DAEMON_URL}/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt, steps: 1 }),
      signal: AbortSignal.timeout(60_000),
    });
    if (warmRes.ok) {
      const data = (await warmRes.json()) as { image_data_url: string; latency_ms: number };
      return res.status(200).json({
        ...data,
        mode: "warm-daemon",
        logs: readRecentLogs(),
      });
    }
  } catch {
    // Fallback to cold subprocess if daemon is not running
  }

  // 2. Fallback to cold uv run script
  const scriptPath = path.resolve(process.cwd(), "..", "vega_image_gen.py");
  const start = performance.now();

  try {
    const uvBin = path.join(process.env.HOME || "", ".local", "bin", "uv");
    const { stdout } = await execFileAsync(
      uvBin,
      ["run", scriptPath, "--prompt", prompt, "--steps", "1"],
      {
        timeout: 300_000,
        maxBuffer: 25 * 1024 * 1024,
        env: {
          ...process.env,
          PATH: `/opt/homebrew/bin:${path.join(process.env.HOME || "", ".local", "bin")}:${process.env.PATH || ""}`,
        },
      }
    );

    const lines = stdout.trim().split("\n");
    const dataUrl = lines[lines.length - 1]?.trim() ?? "";
    if (!dataUrl.startsWith("data:image/png;base64,")) {
      return res.status(500).json({ error: "Local image generator did not return a PNG data URL" });
    }

    return res.status(200).json({
      image_data_url: dataUrl,
      latency_ms: Number((performance.now() - start).toFixed(1)),
      mode: "cold-uv",
      logs: readRecentLogs(),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Local SD-Turbo generation failed";
    return res.status(500).json({ error: message, logs: readRecentLogs() });
  }
}
