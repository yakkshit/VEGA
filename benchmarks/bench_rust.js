const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { performance } = require('perf_hooks');

function percentile(sorted, p) {
  const index = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.max(0, Math.min(index, sorted.length - 1))];
}

function loadRealTelemetryPayloads(jsonPath) {
  const raw = fs.readFileSync(jsonPath, 'utf8');
  const records = JSON.parse(raw);
  return records.map((record) => JSON.stringify(record.telemetry));
}

async function main() {
  const coreDir = path.resolve(__dirname, '../frontend/public/core');
  const wasmPath = path.join(coreDir, 'core_bg.wasm');
  const jsPath = path.join(coreDir, 'core.js');
  const dataPath = path.resolve(__dirname, '../colab/data_prep/real_data.json');

  const wasmBytes = fs.readFileSync(wasmPath);
  const { initSync, process_graph } = await import(pathToFileURL(jsPath).href);
  initSync({ module: wasmBytes });

  const payloads = loadRealTelemetryPayloads(dataPath);
  const iterations = payloads.length;
  const timingsMs = new Array(iterations);
  const outputs = new Array(iterations);

  for (let i = 0; i < iterations; i++) {
    const start = performance.now();
    const out = process_graph(payloads[i]);
    const end = performance.now();
    timingsMs[i] = end - start;
    outputs[i] = out;
  }

  for (let i = 0; i < iterations; i++) {
    const parsed = JSON.parse(outputs[i]);
    if (!parsed || !Array.isArray(parsed.nodes)) {
      throw new Error(`Invalid output at index ${i}: missing nodes array`);
    }
  }
  console.log(`Verified all ${iterations} outputs contain a valid nodes array.`);

  const totalMs = timingsMs.reduce((acc, t) => acc + t, 0);
  const avgMs = totalMs / iterations;
  const sorted = [...timingsMs].sort((a, b) => a - b);

  const p50Ms = percentile(sorted, 50);
  const p95Ms = percentile(sorted, 95);
  const p99Ms = percentile(sorted, 99);

  console.log(`Benchmark results (${iterations} real records):`);
  console.log(`1) Average time: ${avgMs.toFixed(6)} ms`);
  console.log(`2) p50 time:     ${p50Ms.toFixed(6)} ms`);
  console.log(`3) p95 time:     ${p95Ms.toFixed(6)} ms`);
  console.log(`4) p99 time:     ${p99Ms.toFixed(6)} ms`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
