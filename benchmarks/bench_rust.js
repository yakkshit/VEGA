const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { performance } = require('perf_hooks');

function percentile(sorted, p) {
  const index = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.max(0, Math.min(index, sorted.length - 1))];
}

function generateTelemetryPayloads(count) {
  const payloads = new Array(count);
  for (let i = 0; i < count; i++) {
    payloads[i] = JSON.stringify({
      battery_pct: Number((20 + Math.random() * 80).toFixed(2)),
      velocity: Number((Math.random() * 15).toFixed(2)),
      motor_temp: Number((35 + Math.random() * 45).toFixed(2)),
    });
  }
  return payloads;
}

async function main() {
  const coreDir = path.resolve(__dirname, '../frontend/public/core');
  const wasmPath = path.join(coreDir, 'core_bg.wasm');
  const jsPath = path.join(coreDir, 'core.js');

  const wasmBytes = fs.readFileSync(wasmPath);
  const { initSync, process_graph } = await import(pathToFileURL(jsPath).href);
  initSync({ module: wasmBytes });

  const iterations = 1000;
  const payloads = generateTelemetryPayloads(iterations);
  const timingsMs = new Array(iterations);

  for (let i = 0; i < iterations; i++) {
    const start = performance.now();
    process_graph(payloads[i]);
    const end = performance.now();
    timingsMs[i] = end - start;
  }

  const totalMs = timingsMs.reduce((acc, t) => acc + t, 0);
  const avgMs = totalMs / iterations;
  const sorted = [...timingsMs].sort((a, b) => a - b);

  const p50Ms = percentile(sorted, 50);
  const p95Ms = percentile(sorted, 95);
  const p99Ms = percentile(sorted, 99);

  console.log(`Benchmark results (${iterations} iterations):`);
  console.log(`1) Average time: ${avgMs.toFixed(6)} ms`);
  console.log(`2) p50 time:     ${p50Ms.toFixed(6)} ms`);
  console.log(`3) p95 time:     ${p95Ms.toFixed(6)} ms`);
  console.log(`4) p99 time:     ${p99Ms.toFixed(6)} ms`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
