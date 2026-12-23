import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { OminiXApiClient } from '../api/client';
import { ConsoleShell } from '../App';
import {
  ConsoleProvider,
  EMPTY_LIVE_DATA_PLANE,
  EMPTY_LIVE_MANIFEST,
  EMPTY_LIVE_ROUTER_METRICS,
  EMPTY_LIVE_TELEMETRY,
  EMPTY_LIVE_TOPOLOGY,
  appendSeriesFromTelemetry,
  deriveLiveL3Shield,
} from './ConsoleContext';
import type { TelemetrySnapshot } from '../types/ominix';

describe('appendSeriesFromTelemetry (Live Mode honesty)', () => {
  it('emits honest zeros with zero lookups, zero contexts, zero wire bytes, and no reported latency', () => {
    const snap: TelemetrySnapshot = {
      ...EMPTY_LIVE_TELEMETRY,
      ts_ms: 1_766_500_000_000,
      cluster_epoch: 3,
      l2_inference: {
        ...EMPTY_LIVE_TELEMETRY.l2_inference,
        kdn_replicas: [
          {
            replica_id: 'upstream-0',
            node_id: '127.0.0.1',
            models: ['DeepSeek-V4.1-Flash-1214'],
            engine: 'openai-compatible',
            arch: 'mlx',
            role: 'colocated',
            healthy: true,
            draining: false,
            vision: true,
            oasp_native: false,
            active_slots: 0,
            max_slots: 8,
            waiting_count: 0,
            latency_ms: 18, // health-check RTT must NEVER fabricate TTFT/ITL/E2E!
            last_health_ms: 1_766_500_000_000,
            consecutive_failures: 0,
            prefix_hits: 0,
            topology: { dp_size: 1, tp_size: 1, ep_size: 1, nnodes: 1, local_world_size: 1 },
            kv_entries: 0,
            kv_ram_entries: 0,
            kv_disk_entries: 0,
            kv_l3_entries: 0,
            kv_epoch: 1,
          },
        ],
      },
    };

    const series = appendSeriesFromTelemetry([], snap, null);
    expect(series).toHaveLength(1);
    const pt = series[0];

    expect(pt.apc_prefix_hit_pct).toBe(0);
    expect(pt.pin_occupancy_pct).toBe(0);
    expect(pt.kdn_transfer_mbps).toBe(0);
    expect(pt.dspark_tok_per_step).toBe(0);
    expect(pt.ttft_p50_ms).toBe(0);
    expect(pt.ttft_p95_ms).toBe(0);
    expect(pt.ttft_p99_ms).toBe(0);
    expect(pt.itl_p50_ms).toBe(0);
    expect(pt.itl_p95_ms).toBe(0);
    expect(pt.itl_p99_ms).toBe(0);
    expect(pt.e2e_p50_s).toBe(0);
    expect(pt.e2e_p95_s).toBe(0);
    expect(pt.e2e_p99_s).toBe(0);
    expect(pt.swa_recompute_ms).toBe(0);
  });

  it('computes real instantaneous kdn_transfer_mbps from consecutive wire byte deltas and drops to 0 when idle', () => {
    const t0 = 1_766_500_000_000;
    const snap1: TelemetrySnapshot = {
      ...EMPTY_LIVE_TELEMETRY,
      ts_ms: t0,
      l3_kdn: {
        ...EMPTY_LIVE_TELEMETRY.l3_kdn,
        data_plane: {
          ...EMPTY_LIVE_DATA_PLANE,
          kdn_wire_bytes_transferred_total: 10_000_000,
          l1_hits_total: 75,
          kv_misses_total: 25,
        },
      },
      l4_agent: {
        ...EMPTY_LIVE_TELEMETRY.l4_agent,
        oasp: {
          ...EMPTY_LIVE_TELEMETRY.l4_agent.oasp,
          contexts_total: 20,
          pinned_contexts: 5,
        },
      },
      l2_inference: {
        ...EMPTY_LIVE_TELEMETRY.l2_inference,
        ttft_p50_ms: 120.5,
        dspark_tok_per_step: 2.85,
      },
    };

    const s1 = appendSeriesFromTelemetry([], snap1, null);
    expect(s1[0].kdn_transfer_mbps).toBe(0); // first tick has no prior sample
    expect(s1[0].apc_prefix_hit_pct).toBe(75);
    expect(s1[0].pin_occupancy_pct).toBe(25);
    expect(s1[0].ttft_p50_ms).toBe(120.5);
    expect(s1[0].dspark_tok_per_step).toBe(2.85);

    // 2 seconds later, +12.5 MB transferred => (12_500_000 * 8) / 2 / 1e6 = 50 Mbps
    const snap2: TelemetrySnapshot = {
      ...snap1,
      ts_ms: t0 + 2000,
      l3_kdn: {
        ...snap1.l3_kdn,
        data_plane: {
          ...snap1.l3_kdn.data_plane,
          kdn_wire_bytes_transferred_total: 22_500_000,
        },
      },
    };
    const s2 = appendSeriesFromTelemetry(s1, snap2, { ts_ms: t0, wire_bytes: 10_000_000 });
    expect(s2[1].kdn_transfer_mbps).toBe(50);

    // 2 seconds later, 0 new bytes moved => 0 Mbps (idle)
    const snap3: TelemetrySnapshot = {
      ...snap2,
      ts_ms: t0 + 4000,
    };
    const s3 = appendSeriesFromTelemetry(s2, snap3, { ts_ms: t0 + 2000, wire_bytes: 22_500_000 });
    expect(s3[2].kdn_transfer_mbps).toBe(0);
  });
});

describe('deriveLiveL3Shield', () => {
  it('returns unconfigured when live telemetry reports 0 L3 hits and 0 L3 entries', () => {
    const shield = deriveLiveL3Shield(EMPTY_LIVE_TELEMETRY, EMPTY_LIVE_DATA_PLANE, EMPTY_LIVE_TOPOLOGY, []);
    expect(shield.configured).toBe(false);
    expect(shield.stored_objects).toBe(0);
    expect(shield.status).toBe('unconfigured');
  });

  it('marks shield configured when live L3 hits or entries are positive', () => {
    const tel: TelemetrySnapshot = {
      ...EMPTY_LIVE_TELEMETRY,
      l3_kdn: {
        ...EMPTY_LIVE_TELEMETRY.l3_kdn,
        total_l3_entries: 42,
        data_plane: {
          ...EMPTY_LIVE_DATA_PLANE,
          l3_hits_total: 9,
          kdn_wire_bytes_transferred_total: 100_000_000,
          kdn_raw_bytes_before_compression_total: 350_000_000,
        },
      },
    };
    const shield = deriveLiveL3Shield(tel, tel.l3_kdn.data_plane, EMPTY_LIVE_TOPOLOGY, []);
    expect(shield.configured).toBe(true);
    expect(shield.stored_objects).toBe(42);
    expect(shield.dedup_ratio).toBe(3.5);
    expect(shield.status).toBe('ready');
  });
});

describe('Live Mode zero-simState-leakage across all 5 views', () => {
  it('renders clean empty/zero states across all 5 views with zero simulated data leakage', async () => {
    const user = userEvent.setup();

    const emptyLiveClient = {
      getBaseUrl: () => 'http://127.0.0.1:8000',
      getOpsVersion: vi.fn(async () => EMPTY_LIVE_MANIFEST),
      getTopology: vi.fn(async () => EMPTY_LIVE_TOPOLOGY),
      getOpsModels: vi.fn(async () => ({
        api_version: 'v1',
        models: [],
        kdn: {
          replicas: [],
          metrics: EMPTY_LIVE_ROUTER_METRICS,
          data_plane: EMPTY_LIVE_DATA_PLANE,
        },
      })),
      getTelemetry: vi.fn(async () => ({ ...EMPTY_LIVE_TELEMETRY, ts_ms: Date.now() })),
      getIncidents: vi.fn(async () => []),
      getApprovals: vi.fn(async () => []),
      getAudit: vi.fn(async () => []),
      getTools: vi.fn(async () => []),
      subscribeStream: vi.fn((_path: string, cbs: { onStateChange?: (s: string) => void }) => {
        cbs.onStateChange?.('connected_sse');
        return { close: vi.fn() };
      }),
    } as unknown as OminiXApiClient;

    render(
      <ConsoleProvider initialMode="live" apiClient={emptyLiveClient} disableTick>
        <ConsoleShell initialTab="topology" />
      </ConsoleProvider>,
    );

    // View 1: Overview Topology — zero simulated nodes/pods/L3 bucket
    expect(await screen.findByText(/LIVE SSE STREAM/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Not configured/i).length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText(/No cluster nodes registered yet/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/No inter-node links measured/i)).toBeInTheDocument();
    expect(screen.queryByText(/bms-910b2-01/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/ominix-lmkdn001-prod/i)).not.toBeInTheDocument();

    // View 2: Model Residency — empty honest state, no simulated models
    await user.click(screen.getByRole('button', { name: /Model Residency/i }));
    expect(screen.getAllByText(/No models reported by control plane yet/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(/Mistral 5 Flash 422B/i)).not.toBeInTheDocument();

    // View 3: KDN & Prefill — 0 Mbps (idle), 0 hits / 0 lookups, no fake 4.26x / 120 Mbps / 6480
    await user.click(screen.getByRole('button', { name: /KDN & Prefill/i }));
    expect(screen.getByText(/0 Mbps \(idle\)/i)).toBeInTheDocument();
    expect(screen.getByText(/0 hits \/ 0 lookups/i)).toBeInTheDocument();
    expect(screen.getByText(/L3 ObjectShield: Not configured/i)).toBeInTheDocument();
    expect(screen.getByText(/No KV directory replicas reported yet/i)).toBeInTheDocument();
    expect(screen.queryByText(/4\.26×/)).not.toBeInTheDocument();
    expect(screen.queryByText(/6480/)).not.toBeInTheDocument();
    expect(screen.queryByText(/120 Mbps/)).not.toBeInTheDocument();

    // View 4: Telemetry & OASP — 0.00 tok/step, 0.0% APC, empty traces (zero fake 3.35 / 88.5% / sim traces)
    await user.click(screen.getByRole('button', { name: /Telemetry & OASP/i }));
    expect(screen.getByText(/No live OASP traces yet/i)).toBeInTheDocument();
    expect(screen.getAllByText(/0\.00/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/0\.0%/).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(/3\.35/)).not.toBeInTheDocument();
    expect(screen.queryByText(/88\.5%/)).not.toBeInTheDocument();
    expect(screen.queryByText(/sess_octos_09f2a1/i)).not.toBeInTheDocument();

    // View 5: AIOps Center — empty incidents, approvals, audit, tools (zero sim inc_41 / apr_91)
    await user.click(screen.getByRole('button', { name: /AIOps Center/i }));
    expect(screen.getByText(/No live or historical incidents recorded/i)).toBeInTheDocument();
    expect(screen.getByText(/No approval tickets recorded/i)).toBeInTheDocument();
    expect(screen.getByText(/No audit log entries recorded yet/i)).toBeInTheDocument();
    expect(screen.queryByText(/inc_41/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/apr_91/i)).not.toBeInTheDocument();
  });

  it('never flashes simulated demo cluster nodes or incidents while Live Mode is still loading', () => {
    const never = new Promise<never>(() => {});
    const pendingClient = {
      getBaseUrl: () => 'http://127.0.0.1:8000',
      getOpsVersion: vi.fn(() => never),
      getTopology: vi.fn(() => never),
      getOpsModels: vi.fn(() => never),
      getTelemetry: vi.fn(() => never),
      getIncidents: vi.fn(() => never),
      getApprovals: vi.fn(() => never),
      getAudit: vi.fn(() => never),
      getTools: vi.fn(() => never),
      subscribeStream: vi.fn(() => ({ close: vi.fn() })),
    } as unknown as OminiXApiClient;

    render(
      <ConsoleProvider initialMode="live" apiClient={pendingClient} disableTick>
        <ConsoleShell initialTab="topology" />
      </ConsoleProvider>,
    );

    expect(screen.queryByText(/bms-910b1-01/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/bms-910b2-01/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/ms001/i)).not.toBeInTheDocument();
    expect(screen.getAllByText(/Not configured/i).length).toBeGreaterThanOrEqual(2);
  });
});
