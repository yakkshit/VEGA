import init, { process_graph } from '../core/core.js';

let initialized = false;

async function ensureWasmInitialized(): Promise<void> {
  if (!initialized) {
    await init();
    initialized = true;
  }
}

self.onmessage = async (event: MessageEvent<string>) => {
  await ensureWasmInitialized();
  const payload = typeof event.data === 'string' ? event.data : JSON.stringify(event.data);
  const result = process_graph(payload);
  self.postMessage(result);
};
