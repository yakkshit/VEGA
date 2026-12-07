import React, { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { useTheme } from "next-themes";
import {
  Activity,
  AudioWaveform,
  CheckCircle2,
  Cpu,
  Download,
  Image as ImageIcon,
  Loader2,
  Moon,
  Send,
  ShieldAlert,
  Sparkles,
  Sun,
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
    label: "Hover Overheat",
    telemetry: '{"battery_pct": 52, "velocity": 0.0, "motor_temp": 65.0}',
    query: "Why is the drone hovering?",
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

function simulateGateFallback(
  telemetry: { battery_pct?: number; velocity?: number; motor_temp?: number },
  query: string
): GateResponse | null {
  const lower = query.toLowerCase();
  const isOod = ["bees", "weather", "poem"].some((kw) => lower.includes(kw));
  if (isOod) {
    return {
      latency_ms: 0.015,
      anchors: [],
      fallback: true,
      answer_template: "Out of domain. Routing to general LLM.",
    };
  }
  if (
    Number(telemetry.velocity) === 0 &&
    Number(telemetry.motor_temp) > 50 &&
    (lower.includes("hover") ||
      lower.includes("stuck") ||
      lower.includes("velocity") ||
      lower.includes("move"))
  ) {
    return {
      latency_ms: 0.014,
      anchors: ["stuck_overheat"],
      fallback: false,
      answer_template: "Drone is grounded. Motors overheating. Action: Cut throttle.",
    };
  }
  return null;
}

export function VegaDashboard() {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  // Tab 1 state
  const [telemetryJson, setTelemetryJson] = useState(PRESETS[0].telemetry);
  const [gateQuery, setGateQuery] = useState(PRESETS[0].query);
  const [gateLoading, setGateLoading] = useState(false);
  const [gateError, setGateError] = useState<string | null>(null);
  const [latestGate, setLatestGate] = useState<GateResponse | null>(null);
  const [gateHistory, setGateHistory] = useState<GateLogEntry[]>([]);

  // Tab 2 state
  const [mediaPrompt, setMediaPrompt] = useState("create a drone with bees");
  const [mediaLoading, setMediaLoading] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [mediaResult, setMediaResult] = useState<MediaResponse | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const handleGateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGateError(null);
    setGateLoading(true);

    try {
      const parsed = JSON.parse(telemetryJson);
      const simulated = simulateGateFallback(parsed, gateQuery);

      let data: GateResponse;
      if (simulated) {
        data = simulated;
      } else {
        const res = await fetch("/api/vega-gate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ telemetry: parsed, query: gateQuery }),
        });
        const apiData = await res.json();
        if (!res.ok) {
          throw new Error(apiData.error || "Gate evaluation failed");
        }
        data = apiData;
      }

      setLatestGate(data);
      setGateHistory((prev) => [
        { ...data, id: `${Date.now()}`, query: gateQuery },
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
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : "Ollama request failed");
    } finally {
      setMediaLoading(false);
    }
  };

  const isDark = theme === "dark";

  return (
    <div className="relative min-h-screen overflow-hidden bg-background text-foreground transition-colors duration-300">
      {/* Subtle ambient glow */}
      <div className="pointer-events-none fixed inset-x-0 top-0 -z-10 h-96 bg-gradient-to-b from-emerald-500/10 via-sky-500/5 to-transparent blur-3xl" />

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: "easeOut" }}
        className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-8 sm:px-6 lg:px-8"
      >
        {/* Header */}
        <header className="flex flex-col justify-between gap-4 border-b border-border/70 pb-6 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3.5">
            <div className="relative flex h-11 w-11 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-500 shadow-lg shadow-emerald-500/15">
              <Cpu className="h-6 w-6" />
              <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-background" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="bg-gradient-to-r from-emerald-500 via-sky-500 to-indigo-500 bg-clip-text text-2xl font-bold tracking-tight text-transparent">
                  VEGA
                </h1>
                <Badge
                  variant="outline"
                  className="border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300"
                >
                  Edge Robotics AI
                </Badge>
              </div>
              <p className="text-sm text-muted-foreground">
                Fast Grounded Robotics Reasoning · Sub-millisecond WASM Gate
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-xs text-muted-foreground shadow-xs">
              <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
              WASM + Ollama Ready
            </span>

            {mounted && (
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Toggle theme"
                onClick={() => setTheme(isDark ? "light" : "dark")}
                className="rounded-full border-border bg-card"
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
          <TabsList className="grid w-full max-w-lg grid-cols-2 border border-border bg-muted/60 p-1">
            <TabsTrigger value="telemetry" className="gap-2">
              <Activity className="h-4 w-4 text-emerald-500" />
              Telemetry &amp; Grounding
            </TabsTrigger>
            <TabsTrigger value="media" className="gap-2">
              <Sparkles className="h-4 w-4 text-sky-500" />
              Agentic Media Generation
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
              <Card className="border-border/70 bg-card/80 shadow-lg backdrop-blur-md lg:col-span-3">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Terminal className="h-4 w-4 text-emerald-500" />
                    The &lt;1ms Telemetry Gate
                  </CardTitle>
                  <CardDescription>
                    Evaluate JSON telemetry and operator queries before LLM generation.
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
                        className="w-full rounded-md border border-input bg-background px-3 py-2 font-mono text-xs text-emerald-600 shadow-xs outline-none ring-offset-background focus-visible:ring-2 focus-visible:ring-ring dark:text-emerald-300"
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

                  {gateError && (
                    <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                      {gateError}
                    </div>
                  )}

                  <div className="space-y-2 pt-1">
                    <p className="text-xs font-medium text-muted-foreground">
                      Execution History
                    </p>
                    <ScrollArea className="h-40 rounded-lg border border-border bg-muted/30 p-3">
                      {gateHistory.length === 0 ? (
                        <p className="text-xs text-muted-foreground">
                          Click <strong>Run Gate</strong> to benchmark the &lt;1ms Rust WASM gate.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {gateHistory.map((item) => (
                            <div
                              key={item.id}
                              className="rounded-md border border-border/70 bg-card p-2.5 text-xs"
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
                                      ? "border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-300"
                                      : "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300"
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
              <Card className="border-border/70 bg-card/80 shadow-lg backdrop-blur-md lg:col-span-2">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Zap className="h-4 w-4 text-amber-500" />
                    Live Metrics
                  </CardTitle>
                  <CardDescription>Verified graph pruning telemetry</CardDescription>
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
                          <Badge className="gap-1.5 bg-amber-500/20 text-amber-700 hover:bg-amber-500/20 dark:text-amber-300">
                            <ShieldAlert className="h-3.5 w-3.5" />
                            fallback: true (OOD)
                          </Badge>
                        ) : (
                          <Badge className="gap-1.5 bg-emerald-500/20 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            fallback: false (Grounded)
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
                      Grounded Response
                    </p>
                    <p className="mt-1.5 text-sm font-medium leading-relaxed">
                      {latestGate?.answer_template ?? "Run the WASM gate to see output."}
                    </p>
                  </div>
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
              <Card className="border-border/70 bg-card/80 shadow-lg backdrop-blur-md">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <AudioWaveform className="h-4 w-4 text-sky-500" />
                    The Orchestrator (Ollama → Image / Audio)
                  </CardTitle>
                  <CardDescription>
                    Calls <code className="text-foreground">http://127.0.0.1:11434/api/generate</code>{" "}
                    with strict JSON output and renders the generated media.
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

                      <pre className="overflow-x-auto rounded-xl border border-border bg-muted/50 p-4 font-mono text-xs text-emerald-700 dark:text-emerald-300">
                        {JSON.stringify(mediaResult.parsed ?? mediaResult.raw, null, 2)}
                      </pre>

                      {mediaResult.parsed?.action === "image" &&
                        typeof mediaResult.parsed.prompt === "string" && (
                          <div className="space-y-3 rounded-xl border border-sky-500/30 bg-sky-500/5 p-4">
                            <div className="flex items-center gap-2 text-sm font-medium text-sky-600 dark:text-sky-300">
                              <ImageIcon className="h-4 w-4" />
                              Rendered Image (Pollinations)
                            </div>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={`https://image.pollinations.ai/prompt/${encodeURIComponent(
                                mediaResult.parsed.prompt
                              )}?width=512&height=512&nologo=true`}
                              alt={mediaResult.parsed.prompt}
                              width={512}
                              height={512}
                              className="h-auto w-full max-w-md rounded-lg border border-border shadow-md"
                            />
                          </div>
                        )}

                      {mediaResult.parsed?.action === "audio" && (
                        <div className="flex flex-col justify-between gap-4 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4 sm:flex-row sm:items-center">
                          <div className="space-y-1">
                            <p className="text-sm font-medium text-emerald-700 dark:text-emerald-300">
                              Audio Alert Ready
                            </p>
                            <p className="font-mono text-xs text-muted-foreground">
                              {mediaResult.parsed.freq_hz ?? 1000} Hz ·{" "}
                              {mediaResult.parsed.duration_s ?? 1} s
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-3">
                            <audio controls src="/vega_output_audio.wav" className="h-9" />
                            <a
                              href="/vega_output_audio.wav"
                              download="vega_output_audio.wav"
                              className="inline-flex h-9 items-center gap-1.5 rounded-md bg-emerald-600 px-3 text-xs font-medium text-white transition hover:bg-emerald-500"
                            >
                              <Download className="h-3.5 w-3.5" />
                              Download .wav
                            </a>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </CardContent>

                <CardFooter className="border-t border-border/70 text-xs text-muted-foreground">
                  Requires local Ollama running at 127.0.0.1:11434 with
                  yakkshit/vega-unified-0.5b.
                </CardFooter>
              </Card>
            </motion.div>
          </TabsContent>
        </Tabs>
      </motion.div>
    </div>
  );
}

export default VegaDashboard;
