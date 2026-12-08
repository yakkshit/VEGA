import React, { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { useTheme } from "next-themes";
import {
  Activity,
  AudioWaveform,
  Box,
  CheckCircle2,
  Cpu,
  Download,
  Image as ImageIcon,
  Loader2,
  Moon,
  Play,
  Send,
  ShieldAlert,
  Sparkles,
  Sun,
  Terminal,
  Zap,
} from "lucide-react";
import { VegaUnderTheHood } from "@/components/VegaUnderTheHood";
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
  anchors: string[];
  fallback: boolean;
  response: string;
}

interface GateLogEntry extends GateResponse {
  id: string;
  query: string;
}

interface MediaResponse {
  raw: string;
  parsed: {
    action?: "audio" | "image" | "text" | string;
    freq_hz?: number;
    duration_s?: number;
    prompt?: string;
    response?: string;
    [key: string]: unknown;
  } | null;
  latency_ms: number;
  model: string;
}

const PRESETS = [
  {
    label: "Hover / Stuck",
    telemetry: '{"battery_pct": 52, "velocity": 0.0, "motor_temp": 65.0}',
    query: "Why is the drone hovering?",
  },
  {
    label: "Stuck Overheat",
    telemetry: '{"battery_pct": 52, "velocity": 0.0, "motor_temp": 65.0}',
    query: "Why is the drone stuck while motor temp rises?",
  },
  {
    label: "Low Battery",
    telemetry: '{"battery_pct": 12, "velocity": 2.1, "motor_temp": 38.0}',
    query: "What is the drone battery power status?",
  },
  {
    label: "OOD ('bees')",
    telemetry: '{"battery_pct": 52, "velocity": 0.0, "motor_temp": 65.0}',
    query: "Write a short poem about bees.",
  },
];

function encodeSineWavBlob(freqHz: number, durationS: number, sampleRate = 44100): Blob {
  const safeFreq = Math.max(50, Math.min(freqHz || 1000, 12000));
  const safeDur = Math.max(0.1, Math.min(durationS || 1, 10));
  const numSamples = Math.floor(sampleRate * safeDur);
  const samples = new Float32Array(numSamples);
  for (let i = 0; i < numSamples; i++) {
    samples[i] = 0.5 * Math.sin((2 * Math.PI * safeFreq * i) / sampleRate);
  }
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);
  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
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
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buffer], { type: "audio/wav" });
}

export function VegaDashboard() {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  // Tab 1 state (Real WASM Web Worker + Local Ollama Text Model)
  const [telemetryJson, setTelemetryJson] = useState(PRESETS[0].telemetry);
  const [gateQuery, setGateQuery] = useState(PRESETS[0].query);
  const [gateLoading, setGateLoading] = useState(false);
  const [latestGate, setLatestGate] = useState<GateResponse | null>(null);
  const [gateHistory, setGateHistory] = useState<GateLogEntry[]>([]);
  const [llmLoading, setLlmLoading] = useState(false);
  const [llmText, setLlmText] = useState<string | null>(null);
  const [llmLatencyMs, setLlmLatencyMs] = useState<number | null>(null);
  const workerRef = useRef<Worker | null>(null);

  // Tab 2 state (Ollama + Web Audio API + Pollinations retry)
  const [mediaPrompt, setMediaPrompt] = useState("create a drone with bees");
  const [mediaLoading, setMediaLoading] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [mediaResult, setMediaResult] = useState<MediaResponse | null>(null);

  // Audio state
  const [wavDownloadUrl, setWavDownloadUrl] = useState<string | null>(null);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animFrameRef = useRef<number | null>(null);

  // Local SD-Turbo image state
  const [localImageUrl, setLocalImageUrl] = useState<string | null>(null);
  const [localImageLoading, setLocalImageLoading] = useState(false);
  const [localImageError, setLocalImageError] = useState<string | null>(null);
  const [localImageLatencyMs, setLocalImageLatencyMs] = useState<number | null>(null);
  const [imageLogs, setImageLogs] = useState<string[]>([]);

  useEffect(() => {
    setMounted(true);
    return () => {
      workerRef.current?.terminate();
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (wavDownloadUrl) URL.revokeObjectURL(wavDownloadUrl);
    };
  }, [wavDownloadUrl]);

  const playWebAudioTone = useCallback((freqHz: number, durationS: number) => {
    if (typeof window === "undefined") return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);

    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;

    const safeFreq = Math.max(50, Math.min(freqHz || 1000, 12000));
    const safeDur = Math.max(0.1, Math.min(durationS || 1, 10));

    osc.type = "sine";
    osc.frequency.setValueAtTime(safeFreq, ctx.currentTime);
    gain.gain.setValueAtTime(0.25, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + safeDur);

    osc.connect(gain);
    gain.connect(analyser);
    analyser.connect(ctx.destination);

    setIsPlayingAudio(true);
    osc.start();
    osc.stop(ctx.currentTime + safeDur);

    const dataArray = new Uint8Array(analyser.frequencyBinCount);
    const drawWaveform = () => {
      const canvas = canvasRef.current;
      if (canvas) {
        const c2d = canvas.getContext("2d");
        if (c2d) {
          analyser.getByteTimeDomainData(dataArray);
          c2d.clearRect(0, 0, canvas.width, canvas.height);
          c2d.lineWidth = 2;
          c2d.strokeStyle = "#10b981";
          c2d.beginPath();
          const sliceWidth = canvas.width / dataArray.length;
          let x = 0;
          for (let i = 0; i < dataArray.length; i++) {
            const v = dataArray[i] / 128.0;
            const y = (v * canvas.height) / 2;
            if (i === 0) c2d.moveTo(x, y);
            else c2d.lineTo(x, y);
            x += sliceWidth;
          }
          c2d.lineTo(canvas.width, canvas.height / 2);
          c2d.stroke();
        }
      }
      animFrameRef.current = requestAnimationFrame(drawWaveform);
    };
    drawWaveform();

    osc.onended = () => {
      setIsPlayingAudio(false);
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      ctx.close().catch(() => {});
    };
  }, []);

  const handleGateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setGateLoading(true);
    setLlmText(null);
    setLlmLatencyMs(null);

    try {
      if (!workerRef.current) {
        workerRef.current = new Worker(
          new URL("../public/worker/swarm.worker.ts", import.meta.url)
        );
      }

      const worker = workerRef.current;

      const applyFallbackUnknown = () => {
        const fallbackResult: GateResponse = {
          latency_ms: 0,
          anchors: [],
          fallback: false,
          response: "Insufficient data. No verified anchors matched.",
        };
        setLatestGate(fallbackResult);
        setGateHistory((prev) => [
          { ...fallbackResult, id: `${Date.now()}`, query: gateQuery },
          ...prev.slice(0, 19),
        ]);
        setGateLoading(false);
      };

      worker.onmessage = async (event: MessageEvent<GateResponse>) => {
        const data = event.data;
        if (!data || typeof data.response !== "string") {
          applyFallbackUnknown();
          return;
        }
        const normalized: GateResponse = {
          latency_ms: Number(data.latency_ms ?? 0),
          anchors: Array.isArray(data.anchors) ? data.anchors : [],
          fallback: Boolean(data.fallback),
          response: data.response || "Insufficient data. No verified anchors matched.",
        };
        setLatestGate(normalized);
        setGateHistory((prev) => [
          { ...normalized, id: `${Date.now()}`, query: gateQuery },
          ...prev.slice(0, 19),
        ]);
        setGateLoading(false);

        if (!normalized.fallback && normalized.anchors.length > 0) {
          setLlmLoading(true);
          try {
            const chatRes = await fetch("/api/vega-chat", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                query: gateQuery,
                anchors: normalized.anchors,
                answer_template: normalized.response,
              }),
            });
            const chatData = await chatRes.json();
            if (chatRes.ok && chatData.text) {
              setLlmText(chatData.text);
              setLlmLatencyMs(chatData.latency_ms ?? null);
            }
          } catch {
            // Ollama optional if offline
          } finally {
            setLlmLoading(false);
          }
        }
      };

      worker.onerror = () => {
        applyFallbackUnknown();
      };

      worker.postMessage({ telemetry: telemetryJson, query: gateQuery });
    } catch {
      const fallbackResult: GateResponse = {
        latency_ms: 0,
        anchors: [],
        fallback: false,
        response: "Insufficient data. No verified anchors matched.",
      };
      setLatestGate(fallbackResult);
      setGateLoading(false);
    }
  };

  const generateLocalImage = useCallback(async (promptText: string) => {
    setLocalImageLoading(true);
    setLocalImageError(null);
    setLocalImageUrl(null);
    setLocalImageLatencyMs(null);

    const pollLogs = async () => {
      try {
        const logRes = await fetch("/api/vega-image");
        if (logRes.ok) {
          const logData = await logRes.json();
          if (Array.isArray(logData.logs)) setImageLogs(logData.logs);
        }
      } catch {
        // ignore log poll errors
      }
    };

    const intervalId = setInterval(pollLogs, 700);
    pollLogs();

    try {
      const res = await fetch("/api/vega-image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: promptText }),
      });
      const data = await res.json();
      if (Array.isArray(data.logs)) setImageLogs(data.logs);
      if (!res.ok) {
        throw new Error(data.error || "Local SD-Turbo generation failed");
      }
      setLocalImageUrl(data.image_data_url);
      setLocalImageLatencyMs(data.latency_ms ?? null);
    } catch (err) {
      setLocalImageError(err instanceof Error ? err.message : "Local SD-Turbo error");
    } finally {
      clearInterval(intervalId);
      setLocalImageLoading(false);
    }
  }, []);

  const handleMediaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mediaPrompt.trim()) return;

    setMediaError(null);
    setMediaLoading(true);
    setLocalImageUrl(null);
    setLocalImageError(null);

    if (wavDownloadUrl) {
      URL.revokeObjectURL(wavDownloadUrl);
      setWavDownloadUrl(null);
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
        const freq = Number(data.parsed.freq_hz ?? 1000);
        const dur = Number(data.parsed.duration_s ?? 1);
        const wavBlob = encodeSineWavBlob(freq, dur);
        setWavDownloadUrl(URL.createObjectURL(wavBlob));
        playWebAudioTone(freq, dur);
      } else if (data.parsed?.action === "image" && typeof data.parsed.prompt === "string") {
        generateLocalImage(data.parsed.prompt);
      }
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : "Ollama request failed");
    } finally {
      setMediaLoading(false);
    }
  };

  const isDark = resolvedTheme === "dark";
  const imagePromptText =
    typeof mediaResult?.parsed?.prompt === "string" ? mediaResult.parsed.prompt : "";

  return (
    <div className="relative min-h-screen overflow-hidden bg-background text-foreground transition-colors duration-300">
      <div className="pointer-events-none fixed inset-x-0 top-0 -z-10 h-96 bg-gradient-to-b from-emerald-500/10 via-sky-500/5 to-transparent blur-3xl" />

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: "easeOut" }}
        className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-8 sm:px-6 lg:px-8"
      >
        {/* Header */}
        <header className="flex flex-col justify-between gap-4 border-b border-border pb-6 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3.5">
            <div className="relative flex h-11 w-11 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-600 shadow-lg shadow-emerald-500/15 dark:text-emerald-400">
              <Cpu className="h-6 w-6" />
              <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-background" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="bg-gradient-to-r from-emerald-600 via-sky-600 to-indigo-600 bg-clip-text text-2xl font-bold tracking-tight text-transparent dark:from-emerald-400 dark:via-sky-400 dark:to-indigo-400">
                  VEGA
                </h1>
                <Badge
                  variant="outline"
                  className="border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                >
                  Edge Robotics AI
                </Badge>
              </div>
              <p className="text-sm text-muted-foreground">
                Fast Grounded Robotics Reasoning · WebWorker WASM + Ollama
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-xs text-muted-foreground shadow-xs">
              <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
              WASM Worker Ready
            </span>

            {mounted && (
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Toggle theme"
                onClick={() => setTheme(isDark ? "light" : "dark")}
                className="rounded-full border-border bg-card text-foreground"
              >
                {isDark ? (
                  <Sun className="h-4 w-4 text-amber-400" />
                ) : (
                  <Moon className="h-4 w-4 text-slate-700" />
                )}
              </Button>
            )}
          </div>
        </header>

        {/* Main Tabs */}
        <Tabs defaultValue="telemetry" className="w-full">
          <TabsList className="grid h-auto w-full max-w-2xl grid-cols-1 gap-1 border border-border bg-muted p-1 sm:grid-cols-3">
            <TabsTrigger value="telemetry" className="gap-2">
              <Activity className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              Telemetry &amp; Grounding
            </TabsTrigger>
            <TabsTrigger value="media" className="gap-2">
              <Sparkles className="h-4 w-4 text-sky-600 dark:text-sky-400" />
              Agentic Media Generation
            </TabsTrigger>
            <TabsTrigger value="under-the-hood" className="gap-2">
              <Box className="h-4 w-4 text-purple-600 dark:text-purple-400" />
              Under the Hood (3D)
            </TabsTrigger>
          </TabsList>

          {/* TAB 1: Telemetry & Grounding */}
          <TabsContent value="telemetry" className="mt-5">
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25 }}
              className="grid gap-5 lg:grid-cols-5"
            >
              <Card className="border-border bg-card text-card-foreground shadow-lg lg:col-span-3">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Terminal className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    The &lt;1ms Telemetry Gate (Web Worker)
                  </CardTitle>
                  <CardDescription>
                    Runs compiled Rust WASM <code>process_graph</code> inside{" "}
                    <code>swarm.worker.ts</code>.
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
                        className="h-7 text-xs"
                      >
                        {preset.label}
                      </Button>
                    ))}
                  </div>

                  <form onSubmit={handleGateSubmit} className="space-y-3">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-muted-foreground">
                        Telemetry JSON
                      </label>
                      <textarea
                        rows={3}
                        value={telemetryJson}
                        onChange={(e) => setTelemetryJson(e.target.value)}
                        className="w-full rounded-md border border-input bg-background px-3 py-2 font-mono text-xs text-emerald-700 shadow-xs outline-none ring-offset-background focus-visible:ring-2 focus-visible:ring-ring dark:text-emerald-300"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-muted-foreground">
                        Operator Query
                      </label>
                      <div className="flex gap-2">
                        <Input
                          value={gateQuery}
                          onChange={(e) => setGateQuery(e.target.value)}
                          placeholder="Why is the drone hovering?"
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

                  <div className="space-y-2 pt-1">
                    <p className="text-xs font-medium text-muted-foreground">
                      Worker Execution History
                    </p>
                    <ScrollArea className="h-40 rounded-lg border border-border bg-muted/40 p-3">
                      {gateHistory.length === 0 ? (
                        <p className="text-xs text-muted-foreground">
                          Click <strong>Run Gate</strong> to execute the Rust WASM worker.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {gateHistory.map((item) => (
                            <div
                              key={item.id}
                              className="rounded-md border border-border bg-card p-2.5 text-xs text-card-foreground"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="truncate font-medium">{item.query}</span>
                                <span className="shrink-0 font-mono text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                                  {item.latency_ms} ms
                                </span>
                              </div>
                              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                                <Badge
                                  variant="outline"
                                  className={
                                    item.fallback
                                      ? "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                                      : "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                  }
                                >
                                  fallback: {String(item.fallback)}
                                </Badge>
                                {item.anchors.map((a) => (
                                  <Badge key={a} variant="secondary" className="font-mono">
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
              <Card className="border-border bg-card text-card-foreground shadow-lg lg:col-span-2">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Zap className="h-4 w-4 text-amber-500" />
                    Live Metrics
                  </CardTitle>
                  <CardDescription>Real WebWorker WASM telemetry</CardDescription>
                </CardHeader>

                <CardContent className="space-y-3.5">
                  <div className="rounded-xl border border-border bg-muted/40 p-4">
                    <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                      Gate Latency
                    </p>
                    <p className="mt-1 font-mono text-3xl font-bold text-emerald-600 dark:text-emerald-400">
                      {latestGate ? `${latestGate.latency_ms} ms` : "—"}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Target budget: &lt;1.0 ms
                    </p>
                  </div>

                  <div className="rounded-xl border border-border bg-muted/40 p-4">
                    <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                      Fallback Status
                    </p>
                    <div className="mt-2">
                      {latestGate ? (
                        latestGate.fallback ? (
                          <Badge className="gap-1.5 bg-amber-500/20 text-amber-800 hover:bg-amber-500/20 dark:text-amber-300">
                            <ShieldAlert className="h-3.5 w-3.5" />
                            fallback: true (OOD)
                          </Badge>
                        ) : (
                          <Badge className="gap-1.5 bg-emerald-500/20 text-emerald-800 hover:bg-emerald-500/20 dark:text-emerald-300">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            fallback: false
                          </Badge>
                        )
                      ) : (
                        <span className="text-xs text-muted-foreground">Awaiting run</span>
                      )}
                    </div>
                  </div>

                  <div className="rounded-xl border border-border bg-muted/40 p-4">
                    <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                      Extracted Anchors
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {latestGate && latestGate.anchors.length > 0 ? (
                        latestGate.anchors.map((anchor) => (
                          <Badge
                            key={anchor}
                            variant="outline"
                            className="border-sky-500/40 bg-sky-500/10 font-mono text-sky-700 dark:text-sky-300"
                          >
                            {anchor}
                          </Badge>
                        ))
                      ) : (
                        <span className="font-mono text-xs text-muted-foreground">[]</span>
                      )}
                    </div>
                  </div>

                  <div className="rounded-xl border border-border bg-muted/40 p-4">
                    <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                      Grounded Response (WASM Gate)
                    </p>
                    <p className="mt-1.5 text-sm font-medium leading-relaxed text-foreground">
                      {latestGate?.response ?? "Run the WASM gate to see output."}
                    </p>
                  </div>

                  {(llmLoading || llmText) && (
                    <div className="rounded-xl border border-sky-500/30 bg-sky-500/5 p-4">
                      <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-sky-700 dark:text-sky-300">
                        <span>Ollama Grounded Expansion</span>
                        {llmLatencyMs !== null && (
                          <span className="font-mono">{llmLatencyMs} ms</span>
                        )}
                      </div>
                      <p className="mt-1.5 text-sm leading-relaxed text-foreground">
                        {llmLoading ? "Generating with local Ollama..." : llmText}
                      </p>
                    </div>
                  )}
                </CardContent>
              </Card>
            </motion.div>
          </TabsContent>

          {/* TAB 2: Agentic Media Generation */}
          <TabsContent value="media" className="mt-5">
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25 }}
            >
              <Card className="border-border bg-card text-card-foreground shadow-lg">
                <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-base">
                    <AudioWaveform className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                    The Orchestrator (Ollama JSON Schema → Local Media)
                  </CardTitle>
                  <CardDescription>
                    Calls <code>http://127.0.0.1:11434/api/generate</code> with strict JSON
                    schema and renders real media.
                  </CardDescription>
                </CardHeader>

                <CardContent className="space-y-5">
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setMediaPrompt("create a drone with bees")}
                      className="h-7 text-xs"
                    >
                      Image: Drone with Bees
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setMediaPrompt("Generate a warning audio beep for a drone low battery.")
                      }
                      className="h-7 text-xs"
                    >
                      Audio: Low Battery Beep
                    </Button>
                  </div>

                  <form onSubmit={handleMediaSubmit} className="flex gap-2">
                    <Input
                      value={mediaPrompt}
                      onChange={(e) => setMediaPrompt(e.target.value)}
                      placeholder="create a drone with bees"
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
                    <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                      {mediaError}
                    </div>
                  )}

                  {mediaResult && (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span>
                          Model: <code>{mediaResult.model}</code>
                        </span>
                        <span className="font-mono text-sky-600 dark:text-sky-400">
                          {mediaResult.latency_ms} ms
                        </span>
                      </div>

                      <pre className="overflow-x-auto rounded-xl border border-border bg-muted/60 p-4 font-mono text-xs text-emerald-700 dark:text-emerald-300">
                        {JSON.stringify(mediaResult.parsed ?? mediaResult.raw, null, 2)}
                      </pre>

                      {/* Image Branch (100% Local Offline SD-Turbo on Apple Silicon MPS) */}
                      {mediaResult.parsed?.action === "image" && imagePromptText && (
                        <div className="space-y-3 rounded-xl border border-sky-500/30 bg-sky-500/5 p-4">
                          <div className="flex items-center justify-between text-sm font-medium text-sky-700 dark:text-sky-300">
                            <span className="flex items-center gap-2">
                              <ImageIcon className="h-4 w-4" />
                              Local SD-Turbo Image (Offline Apple Silicon)
                            </span>
                            {localImageLatencyMs !== null && (
                              <span className="font-mono text-xs">{localImageLatencyMs} ms</span>
                            )}
                          </div>

                          <p className="text-xs text-muted-foreground">
                            Prompt: <span className="text-foreground">{imagePromptText}</span>
                          </p>

                          {localImageLoading && (
                            <div className="flex h-64 w-full max-w-md animate-pulse flex-col items-center justify-center gap-2 rounded-lg border border-border bg-muted text-xs text-muted-foreground">
                              <Loader2 className="h-5 w-5 animate-spin text-sky-500" />
                              <span>Rendering pixels locally with SD-Turbo...</span>
                            </div>
                          )}

                          {localImageError && (
                            <div className="max-w-md rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                              {localImageError}
                            </div>
                          )}

                          {localImageUrl && (
                            <div className="space-y-3">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={localImageUrl}
                                alt={imagePromptText}
                                width={512}
                                height={512}
                                className="h-auto w-full max-w-md rounded-lg border border-border shadow-md"
                              />
                              <a
                                href={localImageUrl}
                                download="vega_output_image.png"
                                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium text-foreground transition hover:bg-muted"
                              >
                                <Download className="h-3.5 w-3.5" />
                                Download .png
                              </a>
                            </div>
                          )}

                          {imageLogs.length > 0 && (
                            <div className="rounded-lg border border-border bg-muted/50 p-3">
                              <p className="mb-1.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                                Live SD-Turbo Logs (logs/sd_turbo_server.log)
                              </p>
                              <pre className="max-h-32 overflow-y-auto font-mono text-[11px] leading-relaxed text-muted-foreground">
                                {imageLogs.join("\n")}
                              </pre>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Audio Branch (Web Audio API + AnalyserNode Canvas + Inline WAV Encoder) */}
                      {mediaResult.parsed?.action === "audio" && (
                        <div className="space-y-4 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4">
                          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                            <div className="space-y-1">
                              <p className="text-sm font-medium text-emerald-700 dark:text-emerald-300">
                                Web Audio API Synthesizer
                              </p>
                              <p className="font-mono text-xs text-muted-foreground">
                                {Number(mediaResult.parsed.freq_hz ?? 1000)} Hz ·{" "}
                                {Number(mediaResult.parsed.duration_s ?? 1)} s · OscillatorNode +
                                AnalyserNode
                              </p>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <Button
                                type="button"
                                size="sm"
                                onClick={() =>
                                  playWebAudioTone(
                                    Number(mediaResult.parsed?.freq_hz ?? 1000),
                                    Number(mediaResult.parsed?.duration_s ?? 1)
                                  )
                                }
                                disabled={isPlayingAudio}
                                className="gap-1.5 bg-emerald-600 text-white hover:bg-emerald-500"
                              >
                                <Play className="h-3.5 w-3.5" />
                                {isPlayingAudio ? "Playing..." : "Play Beep"}
                              </Button>

                              {wavDownloadUrl && (
                                <a
                                  href={wavDownloadUrl}
                                  download="vega_output_audio.wav"
                                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium text-foreground transition hover:bg-muted"
                                >
                                  <Download className="h-3.5 w-3.5" />
                                  Download .wav
                                </a>
                              )}
                            </div>
                          </div>

                          <canvas
                            ref={canvasRef}
                            width={600}
                            height={90}
                            className="h-24 w-full rounded-lg border border-border bg-card"
                          />
                        </div>
                      )}

                      {/* Text Fallback Branch */}
                      {mediaResult.parsed?.action === "text" && (
                        <div className="rounded-xl border border-border bg-muted/40 p-4 text-sm text-foreground">
                          {String(mediaResult.parsed.response ?? mediaResult.raw)}
                        </div>
                      )}
                    </div>
                  )}
                </CardContent>

                <CardFooter className="border-t border-border text-xs text-muted-foreground">
                  Requires local Ollama running at 127.0.0.1:11434 with
                  yakkshit/vega-unified-0.5b.
                </CardFooter>
              </Card>
            </motion.div>
          </TabsContent>

          {/* TAB 3: Under the Hood (3D Space & Math) */}
          <TabsContent value="under-the-hood" className="mt-5">
            <VegaUnderTheHood />
          </TabsContent>
        </Tabs>
      </motion.div>
    </div>
  );
}

export default VegaDashboard;
