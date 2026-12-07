import init, { process_graph } from '../core/core.js';

let wasmInitialized = false;

interface WorkerRequest {
  telemetry: string | Record<string, unknown>;
  query: string;
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  try {
    if (!wasmInitialized) {
      await init();
      wasmInitialized = true;
    }

    const rawTelemetry = event.data?.telemetry;
    const telemetry =
      typeof rawTelemetry === 'string' ? JSON.parse(rawTelemetry) : rawTelemetry ?? {};
    const query = String(event.data?.query ?? '');

    const payload = JSON.stringify({
      telemetry: {
        battery_pct: Number(telemetry.battery_pct ?? 0),
        velocity: Number(telemetry.velocity ?? 0),
        motor_temp: Number(telemetry.motor_temp ?? 0),
      },
      query,
    });

    const start = performance.now();
    const rawResult = process_graph(payload);
    const latency_ms = Number((performance.now() - start).toFixed(4));

    const parsed = JSON.parse(rawResult) as {
      answer_template?: string;
      anchors?: string[];
      fallback?: boolean;
    };

    const anchors = Array.isArray(parsed.anchors) ? parsed.anchors : [];
    const fallback = Boolean(parsed.fallback);
    const response =
      parsed.answer_template || 'Insufficient data. No verified anchors matched.';

    self.postMessage({
      latency_ms,
      anchors,
      fallback,
      response,
    });
  } catch {
    self.postMessage({
      latency_ms: 0,
      anchors: [],
      fallback: false,
      response: 'Insufficient data. No verified anchors matched.',
    });
  }
};
