# VEGA System Architecture

```mermaid
flowchart LR
    subgraph Edge["Edge Client (Next.js + WebWorker + Rust/WASM)"]
        Q["User Query + Telemetry JSON"] --> S1["Stage 1: Candidate Graph G0<br/>(low_battery, stuck_overheat)"]
        S1 --> S2["Stage 2: Query-Conditioned Pruning<br/>(weight > 2.5 => G*)"]
        S2 --> OOD{"G* empty or<br/>OOD keyword?"}
        OOD -- "Yes (fallback: true)" --> CLOUD["Route to General / Cloud LLM"]
        OOD -- "No (fallback: false)" --> S3["Stage 3: Anchor-Scaffolded Unmasking<br/>(<0.08 ms p99)"]
    end

    subgraph CloudOrEdgeLLM["Unified Multimodal Grounded Generation (Colab T4 / Ollama)"]
        H["Qwen2-VL-2B-Instruct<br/>(4-bit NF4: 1.58 GB VRAM / Q8_0: 1.53 GB GGUF)"] --> GP["LatentGraphPlanningHead<br/>(16 nodes + Adjacency)"]
        GP --> LP["GraphConstrainedLogitsProcessor<br/>(P = 0 for forbidden tokens)"]
        S3 --> LP
        LP --> OUT["Grounded Response"]
    end
```
