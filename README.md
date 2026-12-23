# OminiX-Console

Standalone **React + TypeScript + Vite** dark-mode mission-control operations console for **OminiX-API v2** (Requirement #7 of `OMINIX_API_V2_PRD.md`).

Built to decouple browser observability and AIOps workflows from the Rust `OminiX-API` control plane while maintaining 100% contract parity with `docs/OPS_API_CONTRACT.md`.

---

## Features

### Dual Data Source (`Live OminiX-API v2` + `Simulation Mode`)
- **Live Mode**: Connects directly to `OminiX-API v2` via REST (`/v1/ops/*`, `/v1/cluster/nodes/*`, `/v1/models/*`, `/metrics`), dual **SSE (`text/event-stream`) + WebSocket** real-time streams (`/v1/ops/topology/stream`, `/v1/ops/telemetry/stream`, `/v1/ops/incidents/stream`), and optional `Authorization: Bearer <key>` support.
- **Simulation Mode**: Built-in interactive fleet simulator populated with a realistic heterogeneous topology (2× Ascend 910B RoCE EP16 Pods `910B1` & `910B2`, 4× Mac Studio MLX Edge Pool `ms001..ms004`, NVIDIA H100 CUDA Pool, and L3 S3/R2 Origin Shield) so every view, modal, approval ticket, and AIOps cycle can be explored immediately without a live backend.

### Five Mission-Control Views
1. **Overview / Global Fleet Topology Map**:
   - Interactive SVG fleet topology diagram showing RoCE Pods (`16× 910B1`, `16× 910B2`), Mac Studio MLX Edge nodes, CUDA nodes, and L3 S3/R2 Origin Shield with live RTT/bandwidth link badges (`184.6 GB/s RoCE`, `10GbE LAN`, `TB5`, `WAN`).
   - Node Detail Drawer with hardware fingerprint, wired HBM/RAM vs safety floor meter, GPU/NPU utilization, active workers, local disk-cached models, and one-click **Cordon / Uncordon / Drain / Leave** controls (`/v1/cluster/nodes/{id}/*`).
2. **Multi-Model Residency & On-Demand Control Matrix**:
   - Live Model × Node residency heatmap and catalog table across `DeepSeek-V4.1-Flash-1214 + Vision`, `Mistral 5 Flash 422B`, `Qwen4-35B-A3B`, `OminiX-H3 Realtime`, `Qwen3-ASR`, `Qwen3-TTS`, and `OminiX-OCR` with `Ready / Warming / Cold / Draining` states and QoS isolation (`realtime` vs `interactive` vs `batch`).
   - One-click **Load on Node** and **Unload** modals calling `POST /v1/models/load` and `POST /v1/models/unload`.
3. **KDN Cache & Prefill-as-a-Service Flow**:
   - Visual `Origin (910B) → LMKDN-TCP-V1 Wire Pipeline → Edge (Mac Studio)` flow + L3 S3/R2 Origin Shield.
   - `L1 (HBM/VRAM) → L1.5 (Host RAM) → L2 (NVMe) → L3 (S3/R2)` tiered hit breakdown, OASP Pin occupancy bar, compression ratio (`NVFP4/MXFP4 + Bitplane`), chunk deduplication savings, SWA-128 tail recompute latency, and live KV Directory table.
4. **Telemetry & OASP Session / Request Tracer**:
   - Real-time P50 / P95 / P99 SVG charts for **TTFT**, **ITL**, and **E2E** latency, **DSpark** speculative acceptance (`tok/step`), and **APC** prefix hit %.
   - Searchable OASP `session_id` / `ctx_id` / `group_id` trace inspector with turn-by-turn breakdown (KDN tier, origin→decode handoff, tool-wait pauses, group fan-out policy, and preemption details).
5. **AIOps Command Center (`octos` Autonomous OpsLoop)**:
   - Live Incident Timeline (`/v1/ops/incidents`) with 6-phase lifecycle rail (`Detect → Diagnose → Plan → Act/Propose → Verify → Postmortem`).
   - **Tier 2 Human-Approval Queue** (`/v1/ops/approvals`) with impact assessment, rollback plan, and **Approve / Reject** actions.
   - **Natural-Language Ops Chatbox** (`/v1/ops/agent/chat` with `/v1/ops/chat` fallback) with dry-run plan preview and DeepSeek escalation toggle.
   - Manual **Run Ops Cycle** trigger (`/v1/ops/agent/diagnose` with `/v1/ops/cycle` fallback), **Typed Tier 0/1/2 Tool Catalog** (`/v1/ops/tools`, `/v1/ops/tools/execute`), and **Audit Log Viewer** (`/v1/ops/audit`).

---

## Development & Proxy Configuration

### Prerequisites
- Node.js `>= 20` and npm `>= 10`

### Install Dependencies
```bash
npm install
```

### Run Development Server
By default, Vite proxies `/v1`, `/metrics`, `/health`, and `/readyz` (including HTTP, SSE, and WebSocket upgrades) to `http://127.0.0.1:8088`:

```bash
npm run dev
```

To point the dev proxy or direct browser client at a different `OminiX-API v2` backend:

```bash
VITE_OMINIX_API_URL=http://127.0.0.1:8088 VITE_OMINIX_DEFAULT_MODE=live npm run dev
```

You can also switch between **Simulation Mode** and **Live OminiX-API v2**, or update the base URL and optional Bearer token directly at runtime via the **Endpoint** button in the top bar.

### Environment Variables
| Variable | Default | Description |
|---|---|---|
| `VITE_OMINIX_API_URL` | `""` (Vite proxy → `http://127.0.0.1:8088`) | Base URL for `OminiX-API v2` (also used as Vite dev proxy target). |
| `VITE_OMINIX_DEFAULT_MODE` | `demo` | Initial data source mode (`demo` or `live`). |
| `VITE_OMINIX_API_KEY` | `""` | Optional Bearer token for non-loopback authenticated `OminiX-API` endpoints. |

---

## Testing & Production Build

```bash
# Run full Vitest + React Testing Library test suite
npm test

# Typecheck + build production bundle into dist/
npm run build

# Preview production bundle locally
npm run preview
```

---

## Repository Structure

```text
src/
├── api/
│   ├── client.ts          # Typed OminiX-API v2 REST + dual SSE/WS client
│   ├── client.test.ts     # API client & fallback unit tests
│   ├── sse.ts             # Incremental SSE stream parser & fetch ReadableStream consumer
│   └── sse.test.ts        # SSE chunk/comment/multiline parser tests
├── components/
│   ├── MetricsDrawer.tsx  # Live Prometheus GET /metrics viewer modal
│   ├── SparklineChart.tsx # Multi-series SVG charts & sparklines
│   └── StatusBadge.tsx    # Semantic status & Tier 0/1/2 guardrail badges
├── context/
│   └── ConsoleContext.tsx # Dual Live/Simulation state & action provider
├── simulation/
│   └── fleetSimulator.ts  # Interactive heterogeneous 910B + MLX + CUDA + L3 simulator
├── styles/
│   └── theme.css          # Dark-mode mission-control telemetry design system
├── types/
│   └── ominix.ts          # Strict TypeScript mirrors of OminiX-API v2 schemas
├── utils/
│   └── format.ts          # Byte, token, bandwidth & timestamp formatters
└── views/
    ├── OverviewTopologyView.tsx
    ├── ModelsResidencyView.tsx
    ├── KdnPrefillView.tsx
    ├── TelemetryOaspView.tsx
    ├── AiopsCommandView.tsx
    └── ConsoleViews.test.tsx
```
