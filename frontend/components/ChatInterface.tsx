import React, { useState } from 'react';
import {
  Activity,
  BatteryCharging,
  Cloud,
  Cpu,
  Gauge,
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
  anchors?: string[];
  fallback: boolean;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  fallback?: boolean;
  anchors?: string[];
  latencyMs?: number;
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

export function ChatInterface() {
  const [query, setQuery] = useState('');
  const [telemetry] = useState<TelemetrySnapshot>(MOCK_TELEMETRY);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content:
        'VEGA Edge Telemetry Engine ready. Submit a flight diagnostic query to evaluate against the local WASM graph.',
      fallback: false,
    },
  ]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: trimmed,
    };

    const start = performance.now();
    const response = simulateProcessGraph(trimmed, telemetry);
    const latencyMs = Number((performance.now() - start).toFixed(3));

    const assistantMsg: ChatMessage = {
      id: `assistant-${Date.now() + 1}`,
      role: 'assistant',
      content: response.answer_template,
      fallback: response.fallback,
      anchors: response.anchors,
      latencyMs,
    };

    setMessages((prev) => [...prev, userMsg, assistantMsg]);
    setQuery('');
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
                  Rust WASM Graph Unmasking &amp; Hybrid Cloud Fallback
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
                          <span className="inline-flex items-center gap-1 rounded-full border border-border/60 bg-background px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                            <Sparkles className="h-3 w-3 text-primary" />
                            Edge WASM
                          </span>
                        )}

                        {msg.latencyMs !== undefined && (
                          <span className="font-mono text-[10px] text-muted-foreground">
                            {msg.latencyMs} ms
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </ScrollArea>
        </CardContent>

        <CardFooter className="border-t border-border/50 bg-muted/20 p-3 sm:p-4">
          <form onSubmit={handleSubmit} className="flex w-full items-center gap-2">
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ask about drone telemetry (or try 'bees' for fallback)..."
              className="flex-1 bg-background"
            />
            <Button type="submit" size="default" className="gap-1.5">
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
