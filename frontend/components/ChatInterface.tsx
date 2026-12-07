import React, { useState } from 'react';
import {
  Activity,
  BatteryCharging,
  Cloud,
  Cpu,
  Gauge,
  Loader2,
  Send,
  Sparkles,
  Thermometer,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';

interface TelemetrySnapshot {
  battery_pct: number;
  velocity: number;
  motor_temp: number;
}

interface GraphResponse {
  answer_template: string;
  anchors: string[];
  fallback: boolean;
}

interface QwenGenerationResult {
  text: string;
  prompt: string;
  generationMs: number;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  fallback?: boolean;
  anchors?: string[];
  vegaLatencyMs?: number;
  qwenLatencyMs?: number;
  qwenGrounded?: boolean;
}

const MOCK_TELEMETRY: TelemetrySnapshot = {
  battery_pct: 52.0,
  velocity: 0.0,
  motor_temp: 21.8,
};

function simulateProcessGraph(query: string, telemetry: TelemetrySnapshot): GraphResponse {
  const lower = query.toLowerCase();
  const outOfDomain = ['bees', 'weather', 'poem'].some((kw) => lower.includes(kw));

  if (outOfDomain) {
    return {
      answer_template: 'Out of domain. Routing to general LLM.',
      anchors: [],
      fallback: true,
    };
  }

  if (telemetry.velocity === 0 && telemetry.motor_temp > 50) {
    return {
      answer_template: 'Drone is grounded. Motors overheating. Action: Cut throttle.',
      anchors: ['stuck_overheat'],
      fallback: false,
    };
  }

  if (telemetry.battery_pct < 20) {
    return {
      answer_template: 'Critical power failure. Action: Return to home.',
      anchors: ['low_battery'],
      fallback: false,
    };
  }

  return {
    answer_template: 'Telemetry nominal.',
    anchors: [],
    fallback: false,
  };
}

async function generateWithQwen(
  query: string,
  anchors: string[],
  fallback = false
): Promise<QwenGenerationResult> {
  let prompt: string;
  if (anchors.length > 0) {
    prompt = `Based ONLY on these verified facts: [${anchors.join(', ')}], answer the user: ${query}`;
  } else if (fallback) {
    prompt = `Answer this general question: ${query}`;
  } else {
    prompt = `Based ONLY on these verified facts: [telemetry_nominal], answer the user: ${query}`;
  }

  const start = performance.now();
  await new Promise((resolve) => setTimeout(resolve, 500));
  const generationMs = Math.round(performance.now() - start);

  let text: string;
  if (anchors.includes('stuck_overheat')) {
    text =
      'Verified telemetry indicates the drone is stationary while motor temperature is elevated (stuck_overheat). Cut throttle immediately and inspect motor cooling.';
  } else if (anchors.includes('low_battery')) {
    text =
      'Verified telemetry indicates a critical battery level (low_battery). Initiate an immediate Return-to-Home (RTH) maneuver.';
  } else if (fallback) {
    text = `General response (Cloud LLM fallback) for "${query}": Telemetry graph pruning yielded no in-domain anchors, so this query was routed to the general model.`;
  } else {
    text =
      'All monitored flight parameters are within nominal operating bounds. No thermal or power anomalies were detected by the VEGA graph.';
  }

  return { text, prompt, generationMs };
}

export function ChatInterface() {
  const [query, setQuery] = useState('');
  const [telemetry] = useState<TelemetrySnapshot>(MOCK_TELEMETRY);
  const [isGenerating, setIsGenerating] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content:
        'VEGA Edge Telemetry Engine ready. Submit a flight diagnostic query to run instant WASM graph pruning (<1ms) followed by Qwen generation.',
      fallback: false,
    },
  ]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed || isGenerating) return;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: trimmed,
    };

    setMessages((prev) => [...prev, userMsg]);
    setQuery('');
    setIsGenerating(true);

    const vegaStart = performance.now();
    const graphResult = simulateProcessGraph(trimmed, telemetry);
    const vegaLatencyMs = Number((performance.now() - vegaStart).toFixed(3));

    const qwenResult = await generateWithQwen(
      trimmed,
      graphResult.anchors,
      graphResult.fallback
    );

    const assistantMsg: ChatMessage = {
      id: `assistant-${Date.now() + 1}`,
      role: 'assistant',
      content: qwenResult.text,
      fallback: graphResult.fallback,
      anchors: graphResult.anchors,
      vegaLatencyMs,
      qwenLatencyMs: qwenResult.generationMs,
      qwenGrounded: !graphResult.fallback,
    };

    setMessages((prev) => [...prev, assistantMsg]);
    setIsGenerating(false);
  };

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-4 sm:p-6">
      <Card className="border-border/60 bg-card/95 shadow-xl backdrop-blur-sm">
        <CardHeader className="border-b border-border/50 pb-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary ring-1 ring-primary/20">
                <Cpu className="h-5 w-5" />
              </div>
              <div>
                <CardTitle className="text-lg font-semibold tracking-tight">
                  VEGA Telemetry Swarm
                </CardTitle>
                <CardDescription className="text-xs">
                  Rust WASM Graph Unmasking (&lt;1ms) + Qwen Grounded Generation
                </CardDescription>
              </div>
            </div>

            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
              <Activity className="h-3.5 w-3.5" />
              WASM Ready
            </span>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-2 rounded-lg border border-border/50 bg-muted/40 p-2.5 text-xs">
            <div className="flex items-center gap-2">
              <BatteryCharging className="h-4 w-4 text-emerald-500" />
              <div>
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  Battery
                </p>
                <p className="font-mono font-medium">{telemetry.battery_pct}%</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Gauge className="h-4 w-4 text-sky-500" />
              <div>
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  Velocity
                </p>
                <p className="font-mono font-medium">{telemetry.velocity} m/s</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Thermometer className="h-4 w-4 text-amber-500" />
              <div>
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  Motor Temp
                </p>
                <p className="font-mono font-medium">{telemetry.motor_temp} °C</p>
              </div>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <ScrollArea className="h-[380px] px-4 py-4 sm:px-6">
            <div className="flex flex-col gap-3">
              {messages.map((msg) => {
                const isUser = msg.role === 'user';
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col gap-1.5 ${
                      isUser ? 'items-end' : 'items-start'
                    }`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm shadow-xs ${
                        isUser
                          ? 'bg-primary text-primary-foreground rounded-br-sm'
                          : 'border border-border/60 bg-muted/60 text-foreground rounded-bl-sm'
                      }`}
                    >
                      <p className="leading-relaxed">{msg.content}</p>
                    </div>

                    {!isUser && (
                      <div className="flex flex-wrap items-center gap-2 px-1">
                        {msg.fallback ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                            <Cloud className="h-3 w-3" />
                            Routing to Cloud LLM...
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                            <Sparkles className="h-3 w-3" />
                            Generated by Qwen (VEGA Grounded)
                          </span>
                        )}

                        {msg.vegaLatencyMs !== undefined && (
                          <span className="font-mono text-[10px] text-muted-foreground">
                            VEGA: {msg.vegaLatencyMs} ms
                          </span>
                        )}

                        {msg.qwenLatencyMs !== undefined && (
                          <span className="font-mono text-[10px] text-muted-foreground">
                            Qwen: {msg.qwenLatencyMs} ms
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {isGenerating && (
                <div className="flex items-center gap-2 px-1 text-xs text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                  <span>Generating response with Qwen...</span>
                </div>
              )}
            </div>
          </ScrollArea>
        </CardContent>

        <CardFooter className="border-t border-border/50 bg-muted/20 p-3 sm:p-4">
          <form onSubmit={handleSubmit} className="flex w-full items-center gap-2">
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              disabled={isGenerating}
              placeholder="Ask about drone telemetry (or try 'bees' for fallback)..."
              className="flex-1 bg-background"
            />
            <Button type="submit" size="default" disabled={isGenerating} className="gap-1.5">
              <Send className="h-4 w-4" />
              <span>Send</span>
            </Button>
          </form>
        </CardFooter>
      </Card>
    </div>
  );
}

export default ChatInterface;
