import React, { useEffect, useState } from "react";
import {
  Activity,
  AudioWaveform,
  CheckCircle2,
  Cpu,
  Download,
  Image as ImageIcon,
  Loader2,
  Send,
  ShieldAlert,
  Sparkles,
  Terminal,
  Zap,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface GateResponse {
  latency_ms: number;
  answer_template: string;
  anchors: string[];
  fallback: boolean;
}

interface GateLogEntry extends GateResponse {
  id: string;
  query: string;
  timestamp: string;
}

interface MediaResponse {
  raw: string;
  parsed: {
    action?: string;
    freq_hz?: number;
    duration_s?: number;
    prompt?: string;
    [key: string]: unknown;
  } | null;
  latency_ms: number;
  model: string;
}

const PRESETS = [
  {
    label: "Stuck Overheat",
    telemetry: '{"battery_pct": 52, "velocity": 0, "motor_temp": 65}',
    query: "Why is the drone hovering and stuck while motor temp rises?",
  },
  {
    label: "Low Battery",
    telemetry: '{"battery_pct": 12, "velocity": 2.1, "motor_temp": 38}',
    query: "What is the drone battery power status?",
  },
  {
    label: "OOD ('bees')",
    telemetry: '{"battery_pct": 52, "velocity": 0, "motor_temp": 65}',
    query: "Write a short poem about bees.",
  },
  {
    label: "Nominal",
    telemetry: '{"battery_pct": 78, "velocity": 4.2, "motor_temp": 34}',
    query: "Is the drone velocity normal?",
  },
];

function buildSineWavBlob(freqHz: number, durationS: number, sampleRate = 44100): Blob {
  const safeFreq = Math.max(50, Math.min(freqHz || 880, 12000));
  const safeDur = Math.max(0.1, Math.min(durationS || 1, 10));
  const numSamples = Math.floor(sampleRate * safeDur);
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, numSamples * 2, true);

  for (let i = 0; i < numSamples; i++) {
    const sample = 0.5 * Math.sin((2 * Math.PI * safeFreq * i) / sampleRate);
    view.setInt16(44 + i * 2, Math.floor(sample * 32767), true);
  }

  return new Blob([buffer], { type: "audio/wav" });
}

export function VegaDashboard() {
  // Tab 1 state
  const [telemetryJson, setTelemetryJson] = useState(PRESETS[0].telemetry);
  const [gateQuery, setGateQuery] = useState(PRESETS[0].query);
  const [gateLoading, setGateLoading] = useState(false);
  const [gateError, setGateError] = useState<string | null>(null);
  const [latestGate, setLatestGate] = useState<GateResponse | null>(null);
  const [gateHistory, setGateHistory] = useState<GateLogEntry[]>([]);

  // Tab 2 state
  const [mediaPrompt, setMediaPrompt] = useState(
    "Generate a warning audio beep for a drone low battery."
  );
  const [mediaLoading, setMediaLoading] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [mediaResult, setMediaResult] = useState<MediaResponse | null>(null);
  const [wavUrl, setWavUrl] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (wavUrl) URL.revokeObjectURL(wavUrl);
    };
  }, [wavUrl]);

  const handleGateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGateError(null);
    setGateLoading(true);

    try {
      const parsed = JSON.parse(telemetryJson);
      const res = await fetch("/api/vega-gate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ telemetry: parsed, query: gateQuery }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Gate evaluation failed");
      }

      setLatestGate(data);
      setGateHistory((prev) => [
        {
          ...data,
          id: `${Date.now()}`,
          query: gateQuery,
          timestamp: new Date().toLocaleTimeString(),
        },
        ...prev.slice(0, 19),
      ]);
    } catch (err) {
      setGateError(err instanceof Error ? err.message : "Invalid telemetry JSON");
    } finally {
      setGateLoading(false);
    }
  };

  const handleMediaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mediaPrompt.trim()) return;

    setMediaError(null);
    setMediaLoading(true);
    if (wavUrl) {
      URL.revokeObjectURL(wavUrl);
      setWavUrl(null);
    }

    try {
      const res = await fetch("/api/vega-media", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: mediaPrompt }),
      });
      const data = (await res.json()) as MediaResponse & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Media generation failed");
      }

      setMediaResult(data);
      if (data.parsed?.action === "audio") {
        const blob = buildSineWavBlob(
          Number(data.parsed.freq_hz ?? 1000),
          Number(data.parsed.duration_s ?? 1)
        );
        setWavUrl(URL.createObjectURL(blob));
      }
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : "Ollama request failed");
    } finally {
      setMediaLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-zinc-900 via-zinc-950 to-black text-zinc-100">
      <div className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-8 sm:px-6 lg:px-8">
        {/* Header */}
        <header className="flex flex-col justify-between gap-4 border-b border-zinc-800/80 pb-6 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-400 shadow-lg shadow-emerald-500/10">
              <Cpu className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-xl font-semibold tracking-tight text-white sm:text-2xl">
                  VEGA Control Plane
                </h1>
                <Badge
                  variant="outline"
                  className="border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                >
                  Rust WASM + Ollama
                </Badge>
              </div>
              <p className="text-sm text-zinc-400">
                Fast Grounded Robotics Reasoning &amp; Graph-Constrained Media Synthesis
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-zinc-400">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-800 bg-zinc-900/90 px-3 py-1.5">
              <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
              Edge Gate Active
            </span>
          </div>
        </header>

        {/* Main Tabs */}
        <Tabs defaultValue="telemetry" className="w-full">
          <TabsList className="grid w-full max-w-md grid-cols-2 border border-zinc-800 bg-zinc-900/80 p-1">
            <TabsTrigger
              value="telemetry"
              className="gap-2 data-[state=active]:bg-zinc-800 data-[state=active]:text-white"
            >
              <Activity className="h-4 w-4 text-emerald-400" />
              Telemetry &amp; Grounding
            </TabsTrigger>
            <TabsTrigger
              value="media"
              className="gap-2 data-[state=active]:bg-zinc-800 data-[state=active]:text-white"
            >
              <Sparkles className="h-4 w-4 text-sky-400" />
              Agentic Media Generation
            </TabsTrigger>
          </TabsList>

          {/* TAB 1: Telemetry & Grounding */}
          <TabsContent value="telemetry" className="mt-5 grid gap-5 lg:grid-cols-5">
            <Card className="border-zinc-800 bg-zinc-900/60 backdrop-blur-md lg:col-span-3">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base text-white">
                  <Terminal className="h-4 w-4 text-emerald-400" />
                  WASM Gate Inspector
                </CardTitle>
                <CardDescription className="text-zinc-400">
                  Evaluates telemetry JSON &amp; query against compiled Rust WASM (
                  <code className="text-zinc-300">/api/vega-gate</code>).
                </CardDescription>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  {PRESETS.map((preset) => (
                    <Button
                      key={preset.label}
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setTelemetryJson(preset.telemetry);
                        setGateQuery(preset.query);
                      }}
                      className="h-7 border-zinc-700 bg-zinc-950/60 text-xs text-zinc-300 hover:bg-zinc-800 hover:text-white"
                    >
                      {preset.label}
                    </Button>
                  ))}
                </div>

                <form onSubmit={handleGateSubmit} className="space-y-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-zinc-400">
                      Telemetry JSON
                    </label>
                    <Input
                      value={telemetryJson}
                      onChange={(e) => setTelemetryJson(e.target.value)}
                      className="border-zinc-800 bg-zinc-950 font-mono text-xs text-emerald-300"
                      placeholder='{"battery_pct": 52, "velocity": 0, "motor_temp": 65}'
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-zinc-400">
                      Operator Query
                    </label>
                    <div className="flex gap-2">
                      <Input
                        value={gateQuery}
                        onChange={(e) => setGateQuery(e.target.value)}
                        className="border-zinc-800 bg-zinc-950 text-sm text-zinc-100"
                        placeholder="Ask about drone telemetry..."
                      />
                      <Button
                        type="submit"
                        disabled={gateLoading}
                        className="gap-1.5 bg-emerald-600 text-white hover:bg-emerald-500"
                      >
                        {gateLoading ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Send className="h-4 w-4" />
                        )}
                        Run Gate
                      </Button>
                    </div>
                  </div>
                </form>

                {gateError && (
                  <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-300">
                    {gateError}
                  </div>
                )}

                <div className="space-y-2 pt-2">
                  <p className="text-xs font-medium text-zinc-400">Execution Log</p>
                  <ScrollArea className="h-44 rounded-lg border border-zinc-800 bg-zinc-950/70 p-3">
                    {gateHistory.length === 0 ? (
                      <p className="text-xs text-zinc-500">
                        Submit a telemetry payload to inspect Rust WASM gate timings.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {gateHistory.map((item) => (
                          <div
                            key={item.id}
                            className="rounded-md border border-zinc-800/80 bg-zinc-900/60 p-2.5 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate font-medium text-zinc-200">
                                {item.query}
                              </span>
                              <span className="shrink-0 font-mono text-[11px] text-emerald-400">
                                {item.latency_ms} ms
                              </span>
                            </div>
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                              <Badge
                                variant="outline"
                                className={
                                  item.fallback
                                    ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
                                    : "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                                }
                              >
                                fallback: {String(item.fallback)}
                              </Badge>
                              {item.anchors.map((a) => (
                                <Badge
                                  key={a}
                                  variant="secondary"
                                  className="bg-zinc-800 font-mono text-zinc-200"
                                >
                                  {a}
                                </Badge>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </ScrollArea>
                </div>
              </CardContent>
            </Card>

            {/* Live Metrics Panel */}
            <Card className="border-zinc-800 bg-zinc-900/60 backdrop-blur-md lg:col-span-2">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base text-white">
                  <Zap className="h-4 w-4 text-amber-400" />
                  Live Metrics
                </CardTitle>
                <CardDescription className="text-zinc-400">
                  Real-time WASM graph pruning telemetry
                </CardDescription>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="rounded-xl border border-zinc-800 bg-zinc-950/80 p-4">
                  <p className="text-[11px] uppercase tracking-wider text-zinc-500">
                    Gate Latency
                  </p>
                  <p className="mt-1 font-mono text-3xl font-bold text-emerald-400">
                    {latestGate ? `${latestGate.latency_ms} ms` : "—"}
                  </p>
                  <p className="mt-1 text-xs text-zinc-500">Target budget: &lt;10.0 ms</p>
                </div>

                <div className="rounded-xl border border-zinc-800 bg-zinc-950/80 p-4">
                  <p className="text-[11px] uppercase tracking-wider text-zinc-500">
                    Fallback Status
                  </p>
                  <div className="mt-2 flex items-center gap-2">
                    {latestGate ? (
                      latestGate.fallback ? (
                        <Badge className="gap-1.5 bg-amber-500/20 text-amber-300 hover:bg-amber-500/20">
                          <ShieldAlert className="h-3.5 w-3.5" />
                          fallback: true (OOD / Empty)
                        </Badge>
                      ) : (
                        <Badge className="gap-1.5 bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/20">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          fallback: false (Grounded)
                        </Badge>
                      )
                    ) : (
                      <span className="text-sm text-zinc-500">Awaiting query</span>
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-zinc-800 bg-zinc-950/80 p-4">
                  <p className="text-[11px] uppercase tracking-wider text-zinc-500">
                    Verified Anchors (G*)
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {latestGate && latestGate.anchors.length > 0 ? (
                      latestGate.anchors.map((anchor) => (
                        <Badge
                          key={anchor}
                          variant="outline"
                          className="border-sky-500/40 bg-sky-500/10 font-mono text-sky-300"
                        >
                          {anchor}
                        </Badge>
                      ))
                    ) : (
                      <span className="font-mono text-xs text-zinc-500">[]</span>
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-zinc-800 bg-zinc-950/80 p-4">
                  <p className="text-[11px] uppercase tracking-wider text-zinc-500">
                    Answer Template
                  </p>
                  <p className="mt-1.5 text-sm leading-relaxed text-zinc-200">
                    {latestGate?.answer_template ?? "Run the WASM gate to view output."}
                  </p>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 2: Agentic Media Generation */}
          <TabsContent value="media" className="mt-5">
            <Card className="border-zinc-800 bg-zinc-900/60 backdrop-blur-md">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base text-white">
                  <AudioWaveform className="h-4 w-4 text-sky-400" />
                  Agentic Media Generation (Ollama Local)
                </CardTitle>
                <CardDescription className="text-zinc-400">
                  Sends a strict JSON-schema prompt to{" "}
                  <code className="text-zinc-300">http://127.0.0.1:11434/api/generate</code>{" "}
                  and synthesizes downloadable <code className="text-zinc-300">.wav</code>{" "}
                  alerts.
                </CardDescription>
              </CardHeader>

              <CardContent className="space-y-5">
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setMediaPrompt("Generate a warning audio beep for a drone low battery.")
                    }
                    className="h-7 border-zinc-700 bg-zinc-950/60 text-xs text-zinc-300 hover:bg-zinc-800"
                  >
                    Audio: Low Battery Beep
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setMediaPrompt("create a drone with bees")}
                    className="h-7 border-zinc-700 bg-zinc-950/60 text-xs text-zinc-300 hover:bg-zinc-800"
                  >
                    Image: Drone with Bees
                  </Button>
                </div>

                <form onSubmit={handleMediaSubmit} className="flex gap-2">
                  <Input
                    value={mediaPrompt}
                    onChange={(e) => setMediaPrompt(e.target.value)}
                    placeholder="e.g. Generate a warning audio beep for a drone low battery."
                    className="border-zinc-800 bg-zinc-950 text-sm text-zinc-100"
                  />
                  <Button
                    type="submit"
                    disabled={mediaLoading}
                    className="gap-1.5 bg-sky-600 text-white hover:bg-sky-500"
                  >
                    {mediaLoading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Sparkles className="h-4 w-4" />
                    )}
                    Generate
                  </Button>
                </form>

                {mediaError && (
                  <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-300">
                    {mediaError}
                  </div>
                )}

                {mediaResult && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between text-xs text-zinc-400">
                      <span>
                        Model: <code className="text-zinc-200">{mediaResult.model}</code>
                      </span>
                      <span className="font-mono text-sky-400">
                        {mediaResult.latency_ms} ms
                      </span>
                    </div>

                    <pre className="overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-950 p-4 font-mono text-xs text-emerald-300">
                      {JSON.stringify(mediaResult.parsed ?? mediaResult.raw, null, 2)}
                    </pre>

                    {mediaResult.parsed?.action === "audio" && wavUrl && (
                      <div className="flex flex-col justify-between gap-4 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4 sm:flex-row sm:items-center">
                        <div className="space-y-1">
                          <p className="text-sm font-medium text-emerald-300">
                            Audio Alert Synthesized
                          </p>
                          <p className="font-mono text-xs text-zinc-400">
                            {mediaResult.parsed.freq_hz ?? 1000} Hz ·{" "}
                            {mediaResult.parsed.duration_s ?? 1} s · 44.1 kHz PCM WAV
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-3">
                          <audio controls src={wavUrl} className="h-9" />
                          <a
                            href={wavUrl}
                            download="vega_output_audio.wav"
                            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-emerald-600 px-3 text-xs font-medium text-white transition hover:bg-emerald-500"
                          >
                            <Download className="h-3.5 w-3.5" />
                            Download .wav
                          </a>
                        </div>
                      </div>
                    )}

                    {mediaResult.parsed?.action === "image" && (
                      <div className="flex items-start gap-3 rounded-xl border border-sky-500/30 bg-sky-500/5 p-4">
                        <ImageIcon className="mt-0.5 h-5 w-5 shrink-0 text-sky-400" />
                        <div>
                          <p className="text-sm font-medium text-sky-300">
                            Image Generation Prompt
                          </p>
                          <p className="mt-1 text-xs text-zinc-300">
                            {String(mediaResult.parsed.prompt ?? "")}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </CardContent>

              <CardFooter className="border-t border-zinc-800/80 text-xs text-zinc-500">
                Requires local Ollama server running at 127.0.0.1:11434 with
                yakkshit/vega-unified-0.5b.
              </CardFooter>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}

export default VegaDashboard;
