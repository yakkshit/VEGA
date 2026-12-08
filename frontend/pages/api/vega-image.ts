import type { NextApiRequest, NextApiResponse } from "next";
import { execFile } from "child_process";
import path from "path";
import { promisify } from "util";

const execFileAsync = promisify(execFile);

export const config = {
  api: {
    responseLimit: "16mb",
  },
};

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const prompt = String(req.body?.prompt ?? "").trim();
  if (!prompt) {
    return res.status(400).json({ error: "Prompt is required" });
  }

  const scriptPath = path.resolve(process.cwd(), "..", "vega_image_gen.py");
  const start = performance.now();

  try {
    const uvBin = path.join(process.env.HOME || "", ".local", "bin", "uv");
    const { stdout } = await execFileAsync(
      uvBin,
      ["run", scriptPath, "--prompt", prompt, "--steps", "2"],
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
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Local SD-Turbo generation failed";
    return res.status(500).json({ error: message });
  }
}
