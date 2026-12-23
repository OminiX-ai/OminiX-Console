import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { OminiXApiClient, type StreamHandle } from '../api/client';
import { useI18n } from '../i18n';
import {
  createInitialSimulatedState,
  renderSimulatedPrometheus,
  simChatOps,
  simCordonNode,
  simDecideApproval,
  simDrainNode,
  simExecuteTool,
  simLeaveNode,
  simLoadModel,
  simResolveIncident,
  simRunOpsCycle,
  simUnloadModel,
  tickSimulatedState,
  type SimulatedState,
} from '../simulation/fleetSimulator';
import type {
  AuditEntry,
  ConsoleMode,
  KdnDataPlaneMetrics,
  KdnReplicaSnapshot,
  KdnRouterMetrics,
  L3ShieldInfo,
  ModelCatalogEntry,
  OaspSessionTrace,
  OpsAgentRequest,
  OpsAgentResponse,
  OpsApproval,
  OpsEvent,
  OpsIncident,
  OpsLoopCycleReport,
  OpsToolCallRequest,
  OpsToolCallResult,
  OpsToolDescriptor,
  OpsVersionManifest,
  StreamConnectionState,
  TelemetrySnapshot,
  TelemetryTimeSeriesPoint,
  ToastNotification,
  TopologySnapshot,
} from '../types/ominix';

export const EMPTY_LIVE_MANIFEST: OpsVersionManifest = {
  api_version: 'v1',
  service: 'ominix-api',
  version: '—',
  cluster_epoch: 0,
  ops_loop: {
    runtime: 'octos',
    octos_bin: null,
    octos_api_type: 'openai',
    enabled: false,
    primary_model: '—',
    escalation_model: '—',
    auto_heal_tier1: false,
    oasp_socket: null,
  },
  streams: [],
  endpoints: [],
};

export const EMPTY_LIVE_TOPOLOGY: TopologySnapshot = {
  api_version: 'v1',
  cluster_epoch: 0,
  ts_ms: 0,
  nodes: [],
  pods: [],
  links: [],
};

export const EMPTY_LIVE_ROUTER_METRICS: KdnRouterMetrics = {
  total_routed: 0,
  total_kv_directory_hits: 0,
  total_hrw_affinity_hits: 0,
  total_unhealthy_exclusions: 0,
  total_origin_prefill_offloads: 0,
};

export const EMPTY_LIVE_DATA_PLANE: KdnDataPlaneMetrics = {
  prefill_offload_decisions_total: 0,
  prefill_local_edge_decisions_total: 0,
  prefill_offloads_succeeded_total: 0,
  prefill_fallbacks_colocated_total: 0,
  policy_full_lossless_total: 0,
  policy_elide_swa_tail_total: 0,
  policy_asymmetric_wan_total: 0,
  swa_recompute_hints_total: 0,
  swa_recompute_tokens_total: 0,
  kdn_chunks_transferred_total: 0,
  kdn_chunks_deduplicated_total: 0,
  kdn_wire_bytes_transferred_total: 0,
  kdn_raw_bytes_before_compression_total: 0,
  kdn_compression_bytes_saved_total: 0,
  l1_hits_total: 0,
  l15_hits_total: 0,
  l2_hits_total: 0,
  l3_hits_total: 0,
  kv_misses_total: 0,
};

export const EMPTY_LIVE_TELEMETRY: TelemetrySnapshot = {
  api_version: 'v1',
  ts_ms: 0,
  cluster_epoch: 0,
  l1_hardware: { nodes: [], pods: [], links: [] },
  l2_inference: {
    kdn_replicas: [],
    cluster_total_loads: 0,
    cluster_total_evictions: 0,
    cluster_total_scale_outs: 0,
    cluster_contention_deferrals: 0,
    cluster_wired_cap_rejections: 0,
  },
  l3_kdn: {
    total_kv_entries: 0,
    total_ram_entries: 0,
    total_disk_entries: 0,
    total_l3_entries: 0,
    router_metrics: EMPTY_LIVE_ROUTER_METRICS,
    data_plane: EMPTY_LIVE_DATA_PLANE,
    cluster_prefix_affinity_hits: 0,
    cluster_requests_routed: 0,
  },
  l4_agent: {
    active_responses: 0,
    stored_responses: 0,
    oasp: {
      engine_epoch_id: '—',
      contexts_total: 0,
      pinned_contexts: 0,
      tasks_total: 0,
      tasks_active: 0,
      tasks_completed: 0,
      tasks_failed: 0,
      tasks_cancelled: 0,
      groups_total: 0,
      groups_open: 0,
    },
    traces: [],
  },
};

export const EMPTY_LIVE_L3_SHIELD: L3ShieldInfo = {
  configured: false,
  endpoint: '',
  bucket: 'Not configured',
  stored_objects: 0,
  stored_gb: 0,
  wan_throughput_mbps: 0,
  rtt_ms: 0,
  dedup_ratio: 0,
  status: 'unconfigured',
};

export interface PreviousWireSample {
  ts_ms: number;
  wire_bytes: number;
}

export interface ConsoleContextValue {
  mode: ConsoleMode;
  setMode: (mode: ConsoleMode) => void;
  apiBaseUrl: string;
  setApiBaseUrl: (url: string) => void;
  apiKey: string;
  setApiKey: (key: string) => void;
  connectionState: StreamConnectionState;
  lastSyncMs: number | null;
  liveError: string | null;

  // Core state
  manifest: OpsVersionManifest;
  topology: TopologySnapshot;
  models: ModelCatalogEntry[];
  replicas: KdnReplicaSnapshot[];
  routerMetrics: KdnRouterMetrics;
  dataPlane: KdnDataPlaneMetrics;
  telemetry: TelemetrySnapshot;
  series: TelemetryTimeSeriesPoint[];
  traces: OaspSessionTrace[];
  incidents: OpsIncident[];
  approvals: OpsApproval[];
  audit: AuditEntry[];
  tools: OpsToolDescriptor[];
  lastCycleReport: OpsLoopCycleReport | null;
  l3Shield: L3ShieldInfo;

  // Actions
  refreshAll: () => Promise<void>;
  fetchPrometheusMetrics: () => Promise<string>;
  cordonNode: (nodeId: string, cordoned: boolean) => Promise<void>;
  drainNode: (nodeId: string, force?: boolean) => Promise<void>;
  leaveNode: (nodeId: string, reason?: string) => Promise<void>;
  loadModel: (params: { model: string; node_id?: string; model_type?: string }) => Promise<void>;
  unloadModel: (params: {
    model: string;
    node_id?: string;
    model_type?: string;
    force?: boolean;
  }) => Promise<void>;
  resolveIncident: (incidentId: string, note?: string) => Promise<void>;
  decideApproval: (approvalId: string, approve: boolean, decidedBy?: string) => Promise<void>;
  executeTool: (req: OpsToolCallRequest) => Promise<OpsToolCallResult>;
  runOpsCycle: () => Promise<OpsLoopCycleReport>;
  chatOps: (req: OpsAgentRequest) => Promise<OpsAgentResponse>;

  // Notifications
  toasts: ToastNotification[];
  dismissToast: (id: string) => void;
}

const ConsoleContext = createContext<ConsoleContextValue | null>(null);

export interface ConsoleProviderProps {
  children: React.ReactNode;
  initialMode?: ConsoleMode;
  initialBaseUrl?: string;
  apiClient?: OminiXApiClient;
  disableTick?: boolean;
}

export function appendSeriesFromTelemetry(
  prev: TelemetryTimeSeriesPoint[],
  snap: TelemetrySnapshot,
  prevSample?: PreviousWireSample | null,
): TelemetryTimeSeriesPoint[] {
  const dp = snap.l3_kdn.data_plane;
  const totalHits = dp.l1_hits_total + dp.l15_hits_total + dp.l2_hits_total + dp.l3_hits_total;
  const totalLookups = totalHits + dp.kv_misses_total;
  const hitPct = totalLookups > 0 ? (totalHits / totalLookups) * 100 : 0;

  const pinnedContexts =
    snap.l4_agent.oasp.pinned_contexts ?? snap.l4_agent.oasp.contexts_pinned ?? 0;
  const pinPct =
    snap.l4_agent.oasp.contexts_total > 0
      ? (pinnedContexts / snap.l4_agent.oasp.contexts_total) * 100
      : 0;

  const tsMs = snap.ts_ms || Date.now();
  let kdnTransferMbps = 0;
  if (prevSample && tsMs > prevSample.ts_ms) {
    const deltaBytes = Math.max(0, dp.kdn_wire_bytes_transferred_total - prevSample.wire_bytes);
    const dtSec = (tsMs - prevSample.ts_ms) / 1000;
    if (dtSec > 0 && deltaBytes > 0) {
      kdnTransferMbps = (deltaBytes * 8) / dtSec / 1e6;
    }
  }

  const l2 = snap.l2_inference;
  const point: TelemetryTimeSeriesPoint = {
    ts_ms: tsMs,
    ttft_p50_ms: Number((l2.ttft_p50_ms ?? 0).toFixed(1)),
    ttft_p95_ms: Number((l2.ttft_p95_ms ?? 0).toFixed(1)),
    ttft_p99_ms: Number((l2.ttft_p99_ms ?? 0).toFixed(1)),
    itl_p50_ms: Number((l2.itl_p50_ms ?? 0).toFixed(1)),
    itl_p95_ms: Number((l2.itl_p95_ms ?? 0).toFixed(1)),
    itl_p99_ms: Number((l2.itl_p99_ms ?? 0).toFixed(1)),
    e2e_p50_s: Number((l2.e2e_p50_s ?? 0).toFixed(2)),
    e2e_p95_s: Number((l2.e2e_p95_s ?? 0).toFixed(2)),
    e2e_p99_s: Number((l2.e2e_p99_s ?? 0).toFixed(2)),
    dspark_tok_per_step: Number((l2.dspark_tok_per_step ?? 0).toFixed(2)),
    apc_prefix_hit_pct: Number((l2.apc_prefix_hit_pct ?? hitPct).toFixed(1)),
    kdn_transfer_mbps: Number(Math.max(0, kdnTransferMbps).toFixed(2)),
    swa_recompute_ms: Number((dp.swa_recompute_ms ?? 0).toFixed(1)),
    pin_occupancy_pct: Number(Math.max(0, Math.min(100, pinPct)).toFixed(1)),
  };
  return [...prev.slice(-39), point];
}

export function deriveLiveL3Shield(
  telemetry: TelemetrySnapshot | null,
  dataPlane: KdnDataPlaneMetrics | null,
  topology: TopologySnapshot | null,
  series: TelemetryTimeSeriesPoint[],
): L3ShieldInfo {
  const dp = dataPlane ?? telemetry?.l3_kdn.data_plane ?? null;
  const totalL3Entries = telemetry?.l3_kdn.total_l3_entries ?? 0;
  const l3Hits = dp?.l3_hits_total ?? 0;
  if (!dp || (l3Hits === 0 && totalL3Entries === 0)) {
    return EMPTY_LIVE_L3_SHIELD;
  }

  const dedupRatio =
    dp.kdn_wire_bytes_transferred_total > 0
      ? Number(
          (
            dp.kdn_raw_bytes_before_compression_total / dp.kdn_wire_bytes_transferred_total
          ).toFixed(2),
        )
      : 0;
  const shieldLink = topology?.links.find(
    (l) => l.to_node.includes('l3') || l.from_node.includes('l3'),
  );
  const latestRate = series[series.length - 1]?.kdn_transfer_mbps ?? 0;

  return {
    configured: true,
    endpoint: 'live-l3-origin-shield',
    bucket: 'l3-origin-shield',
    stored_objects: totalL3Entries,
    stored_gb: Number((dp.kdn_wire_bytes_transferred_total / 1024 ** 3).toFixed(2)),
    wan_throughput_mbps: latestRate,
    rtt_ms: shieldLink?.rtt_ms ?? 0,
    dedup_ratio: dedupRatio,
    status: 'ready',
  };
}

export const ConsoleProvider: React.FC<ConsoleProviderProps> = ({
  children,
  initialMode,
  initialBaseUrl,
  apiClient: injectedClient,
  disableTick = false,
}) => {
  const { t } = useI18n();
  const defaultMode: ConsoleMode =
    initialMode ?? (import.meta.env.VITE_OMINIX_DEFAULT_MODE === 'live' ? 'live' : 'demo');

  const [mode, setModeState] = useState<ConsoleMode>(defaultMode);
  const [apiBaseUrl, setApiBaseUrl] = useState<string>(() => {
    if (initialBaseUrl !== undefined) return initialBaseUrl;
    const envUrl = (import.meta.env.VITE_OMINIX_API_URL ?? '').trim();
    if (!envUrl) return '';
    if (typeof window !== 'undefined' && window.location) {
      const pageHost = window.location.hostname;
      const pageIsLoopback =
        pageHost === 'localhost' || pageHost === '127.0.0.1' || pageHost === '[::1]';
      const envIsLoopback = /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?(\/|$)/i.test(
        envUrl,
      );
      if (!pageIsLoopback && envIsLoopback) {
        return '';
      }
    }
    return envUrl;
  });
  const [apiKey, setApiKey] = useState<string>(import.meta.env.VITE_OMINIX_API_KEY ?? '');
  const [connectionState, setConnectionState] = useState<StreamConnectionState>(
    defaultMode === 'demo' ? 'simulated' : 'connecting',
  );
  const [lastSyncMs, setLastSyncMs] = useState<number | null>(Date.now());
  const [liveError, setLiveError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastNotification[]>([]);

  const [simState, setSimStateRaw] = useState<SimulatedState>(() => createInitialSimulatedState());
  const simStateRef = useRef<SimulatedState>(simState);

  const updateSimState = useCallback(
    (updater: SimulatedState | ((prev: SimulatedState) => SimulatedState)) => {
      const next =
        typeof updater === 'function'
          ? (updater as (prev: SimulatedState) => SimulatedState)(simStateRef.current)
          : updater;
      simStateRef.current = next;
      setSimStateRaw(next);
      return next;
    },
    [],
  );

  // Live mode snapshots — strictly isolated from simState (zero demo fallback!)
  const [liveManifest, setLiveManifest] = useState<OpsVersionManifest | null>(null);
  const [liveTopology, setLiveTopology] = useState<TopologySnapshot | null>(null);
  const [liveModels, setLiveModels] = useState<ModelCatalogEntry[] | null>(null);
  const [liveReplicas, setLiveReplicas] = useState<KdnReplicaSnapshot[] | null>(null);
  const [liveRouterMetrics, setLiveRouterMetrics] = useState<KdnRouterMetrics | null>(null);
  const [liveDataPlane, setLiveDataPlane] = useState<KdnDataPlaneMetrics | null>(null);
  const [liveTelemetry, setLiveTelemetry] = useState<TelemetrySnapshot | null>(null);
  const [liveSeries, setLiveSeries] = useState<TelemetryTimeSeriesPoint[]>([]);
  const [liveIncidents, setLiveIncidents] = useState<OpsIncident[] | null>(null);
  const [liveApprovals, setLiveApprovals] = useState<OpsApproval[] | null>(null);
  const [liveAudit, setLiveAudit] = useState<AuditEntry[] | null>(null);
  const [liveTools, setLiveTools] = useState<OpsToolDescriptor[] | null>(null);
  const [liveLastCycle, setLiveLastCycle] = useState<OpsLoopCycleReport | null>(null);
  const prevLiveWireRef = useRef<PreviousWireSample | null>(null);

  const recordLiveTelemetrySample = useCallback((snap: TelemetrySnapshot) => {
    const prevSample = prevLiveWireRef.current;
    const tsMs = snap.ts_ms || Date.now();
    const wireBytes = snap.l3_kdn.data_plane.kdn_wire_bytes_transferred_total;
    prevLiveWireRef.current = { ts_ms: tsMs, wire_bytes: wireBytes };
    setLiveSeries((prev) => appendSeriesFromTelemetry(prev, snap, prevSample));
  }, []);

  const client = useMemo(
    () =>
      injectedClient ??
      new OminiXApiClient({
        baseUrl: apiBaseUrl,
        apiKey: apiKey || undefined,
      }),
    [injectedClient, apiBaseUrl, apiKey],
  );

  const toastSeqRef = useRef(0);
  const pushToast = useCallback(
    (kind: ToastNotification['kind'], title: string, detail?: string) => {
      toastSeqRef.current += 1;
      const id = `toast_${toastSeqRef.current}`;
      const toast: ToastNotification = { id, kind, title, detail, ts_ms: Date.now() };
      setToasts((prev) => [toast, ...prev].slice(0, 5));
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 5500);
    },
    [],
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const refreshLive = useCallback(async () => {
    try {
      setLiveError(null);
      const [manifest, topo, modelsRes, tel, incs, aprs, aud, tls] = await Promise.all([
        client.getOpsVersion().catch(() => null),
        client.getTopology(),
        client.getOpsModels().catch(() => null),
        client.getTelemetry(),
        client.getIncidents().catch(() => []),
        client.getApprovals().catch(() => []),
        client.getAudit(100).catch(() => []),
        client.getTools().catch(() => []),
      ]);
      if (manifest) setLiveManifest(manifest);
      setLiveTopology(topo);
      if (modelsRes) {
        setLiveModels(modelsRes.models);
        setLiveReplicas(modelsRes.kdn?.replicas ?? tel.l2_inference.kdn_replicas);
        setLiveRouterMetrics(modelsRes.kdn?.metrics ?? tel.l3_kdn.router_metrics);
        setLiveDataPlane(modelsRes.kdn?.data_plane ?? tel.l3_kdn.data_plane);
      } else {
        setLiveReplicas(tel.l2_inference.kdn_replicas);
        setLiveRouterMetrics(tel.l3_kdn.router_metrics);
        setLiveDataPlane(tel.l3_kdn.data_plane);
      }
      setLiveTelemetry(tel);
      recordLiveTelemetrySample(tel);
      setLiveIncidents(incs);
      setLiveApprovals(aprs);
      setLiveAudit(aud);
      setLiveTools(tls);
      setLastSyncMs(Date.now());
      setConnectionState((prev) =>
        prev === 'connected_sse' || prev === 'connected_ws' ? prev : 'polling',
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setLiveError(msg);
      setConnectionState('offline');
    }
  }, [client, recordLiveTelemetrySample]);

  const setMode = useCallback(
    (next: ConsoleMode) => {
      setModeState(next);
      if (next === 'demo') {
        setConnectionState('simulated');
        setLiveError(null);
      } else {
        prevLiveWireRef.current = null;
        setLiveSeries([]);
        setConnectionState('connecting');
      }
    },
    [],
  );

  // Simulation heartbeat tick
  useEffect(() => {
    if (mode !== 'demo' || disableTick) return;
    const timer = setInterval(() => {
      updateSimState((prev) => tickSimulatedState(prev));
      setLastSyncMs(Date.now());
    }, 2200);
    return () => clearInterval(timer);
  }, [mode, disableTick, updateSimState]);

  // Live REST hydration + dual SSE/WS stream subscriptions
  useEffect(() => {
    if (mode !== 'live') return;
    void refreshLive();

    const handles: StreamHandle[] = [];

    handles.push(
      client.subscribeStream<TopologySnapshot>('/v1/ops/topology/stream', {
        onStateChange: (st) => setConnectionState(st),
        onMessage: (snap) => {
          if (snap && Array.isArray(snap.nodes)) {
            setLiveTopology(snap);
            setLastSyncMs(Date.now());
            setLiveError(null);
          }
        },
      }),
    );

    const applyOpsEvent = (ev: OpsEvent) => {
      if (ev.event_type === 'incident_opened' || ev.event_type === 'incident_updated') {
        setLiveIncidents((prev) => {
          const base = prev ?? [];
          const idx = base.findIndex((i) => i.incident_id === ev.incident.incident_id);
          if (idx === -1) return [ev.incident, ...base];
          const copy = [...base];
          copy[idx] = ev.incident;
          return copy;
        });
      } else if (
        ev.event_type === 'approval_requested' ||
        ev.event_type === 'approval_decided'
      ) {
        setLiveApprovals((prev) => {
          const base = prev ?? [];
          const idx = base.findIndex((a) => a.approval_id === ev.approval.approval_id);
          if (idx === -1) return [ev.approval, ...base];
          const copy = [...base];
          copy[idx] = ev.approval;
          return copy;
        });
      } else if (ev.event_type === 'audit_recorded') {
        setLiveAudit((prev) => [ev.entry, ...(prev ?? [])].slice(0, 200));
      } else if (ev.event_type === 'ops_cycle_completed') {
        setLiveLastCycle(ev.report);
      }
    };

    handles.push(
      client.subscribeStream<
        { kind?: string; payload?: unknown; event_type?: string } & Partial<TelemetrySnapshot>
      >('/v1/ops/telemetry/stream', {
        onMessage: (frame, eventName) => {
          if (frame.kind === 'telemetry' && frame.payload) {
            const snap = frame.payload as TelemetrySnapshot;
            setLiveTelemetry(snap);
            setLiveReplicas(snap.l2_inference.kdn_replicas);
            setLiveRouterMetrics(snap.l3_kdn.router_metrics);
            setLiveDataPlane(snap.l3_kdn.data_plane);
            recordLiveTelemetrySample(snap);
            setLastSyncMs(Date.now());
          } else if (frame.kind === 'ops_event' && frame.payload) {
            applyOpsEvent(frame.payload as OpsEvent);
          } else if (eventName === 'ops_event' && frame.event_type) {
            applyOpsEvent(frame as unknown as OpsEvent);
          } else if (frame.l1_hardware && frame.l2_inference && frame.l3_kdn) {
            const snap = frame as TelemetrySnapshot;
            setLiveTelemetry(snap);
            setLiveReplicas(snap.l2_inference.kdn_replicas);
            setLiveRouterMetrics(snap.l3_kdn.router_metrics);
            setLiveDataPlane(snap.l3_kdn.data_plane);
            recordLiveTelemetrySample(snap);
            setLastSyncMs(Date.now());
          }
        },
      }),
    );

    handles.push(
      client.subscribeStream<
        { incidents?: OpsIncident[]; kind?: string; payload?: unknown; event_type?: string } | OpsIncident[]
      >('/v1/ops/incidents/stream', {
        onMessage: (frame, eventName) => {
          if (Array.isArray(frame)) {
            setLiveIncidents(frame);
            return;
          }
          if (eventName === 'incidents_snapshot' && Array.isArray(frame.incidents)) {
            setLiveIncidents(frame.incidents);
          } else if (frame.kind === 'incidents_snapshot' && frame.payload) {
            const p = frame.payload as { incidents?: OpsIncident[] } | OpsIncident[];
            setLiveIncidents(Array.isArray(p) ? p : p.incidents ?? []);
          } else if (frame.kind === 'ops_event' && frame.payload) {
            applyOpsEvent(frame.payload as OpsEvent);
          } else if (frame.event_type) {
            applyOpsEvent(frame as unknown as OpsEvent);
          }
        },
      }),
    );

    const pollTimer = setInterval(() => {
      void refreshLive();
    }, 10_000);

    return () => {
      clearInterval(pollTimer);
      for (const h of handles) {
        h.close();
      }
    };
  }, [mode, client, refreshLive, recordLiveTelemetrySample]);

  const refreshAll = useCallback(async () => {
    if (mode === 'demo') {
      updateSimState((prev) => tickSimulatedState(prev));
      setLastSyncMs(Date.now());
      return;
    }
    await refreshLive();
  }, [mode, refreshLive, updateSimState]);

  const fetchPrometheusMetrics = useCallback(async () => {
    if (mode === 'demo') {
      return renderSimulatedPrometheus(simStateRef.current);
    }
    return client.getMetricsText();
  }, [mode, client]);

  const cordonNode = useCallback(
    async (nodeId: string, cordoned: boolean) => {
      if (mode === 'demo') {
        const res = simCordonNode(simStateRef.current, nodeId, cordoned);
        updateSimState(res.state);
        pushToast(
          'success',
          cordoned ? t('toast.cordoned', { node: nodeId }) : t('toast.uncordoned', { node: nodeId }),
          cordoned ? t('toast.cordoned_detail') : t('toast.uncordoned_detail'),
        );
        return;
      }
      await client.cordonNode(nodeId, cordoned);
      pushToast(
        'success',
        cordoned ? t('toast.cordoned', { node: nodeId }) : t('toast.uncordoned', { node: nodeId }),
      );
      await refreshLive();
    },
    [mode, client, refreshLive, pushToast, updateSimState, t],
  );

  const drainNode = useCallback(
    async (nodeId: string, force = false) => {
      if (mode === 'demo') {
        const res = simDrainNode(simStateRef.current, nodeId, force);
        updateSimState(res.state);
        pushToast(
          'warning',
          t('toast.draining', { node: nodeId }),
          t('toast.draining_detail', { count: res.response.evicted_replicas?.length ?? 0 }),
        );
        return;
      }
      const res = await client.drainNode(nodeId, force);
      pushToast(
        'warning',
        t('toast.draining', { node: nodeId }),
        t('toast.draining_detail', { count: res.evicted_replicas?.length ?? 0 }),
      );
      await refreshLive();
    },
    [mode, client, refreshLive, pushToast, updateSimState, t],
  );

  const leaveNode = useCallback(
    async (nodeId: string, reason?: string) => {
      if (mode === 'demo') {
        const res = simLeaveNode(simStateRef.current, nodeId, reason);
        updateSimState(res.state);
        pushToast('warning', t('toast.left', { node: nodeId }), t('toast.left_detail'));
        return;
      }
      await client.leaveNode(nodeId, reason);
      pushToast('warning', t('toast.left', { node: nodeId }));
      await refreshLive();
    },
    [mode, client, refreshLive, pushToast, updateSimState, t],
  );

  const loadModel = useCallback(
    async (params: { model: string; node_id?: string; model_type?: string }) => {
      if (mode === 'demo') {
        const res = simLoadModel(simStateRef.current, params.model, params.node_id);
        updateSimState(res.state);
        pushToast(
          'success',
          t('toast.loaded', { model: params.model }),
          t('toast.loaded_detail', { node: res.response.node_id ?? 'auto' }),
        );
        return;
      }
      const res = await client.loadModel(params);
      pushToast(
        'success',
        t('toast.loaded', { model: params.model }),
        `${res.state ?? res.status ?? 'ok'}`,
      );
      await refreshLive();
    },
    [mode, client, refreshLive, pushToast, updateSimState, t],
  );

  const unloadModel = useCallback(
    async (params: { model: string; node_id?: string; model_type?: string; force?: boolean }) => {
      if (mode === 'demo') {
        const res = simUnloadModel(simStateRef.current, params.model, params.node_id, params.force);
        updateSimState(res.state);
        pushToast('info', t('toast.unloaded', { model: params.model }), t('toast.unloaded_detail'));
        return;
      }
      await client.unloadModel(params);
      pushToast('info', t('toast.unloaded', { model: params.model }));
      await refreshLive();
    },
    [mode, client, refreshLive, pushToast, updateSimState, t],
  );

  const resolveIncident = useCallback(
    async (incidentId: string, note?: string) => {
      if (mode === 'demo') {
        updateSimState(simResolveIncident(simStateRef.current, incidentId, note));
        pushToast('success', t('toast.incident_resolved', { id: incidentId }));
        return;
      }
      await client.resolveIncident(incidentId, note);
      pushToast('success', t('toast.incident_resolved', { id: incidentId }));
      await refreshLive();
    },
    [mode, client, refreshLive, pushToast, updateSimState, t],
  );

  const decideApproval = useCallback(
    async (approvalId: string, approve: boolean, decidedBy = 'console-operator') => {
      if (mode === 'demo') {
        const res = simDecideApproval(simStateRef.current, approvalId, approve, decidedBy);
        updateSimState(res.state);
        pushToast(
          approve ? 'success' : 'info',
          approve ? t('toast.approved', { id: approvalId }) : t('toast.rejected', { id: approvalId }),
          approve ? t('toast.approved_detail') : t('toast.rejected_detail'),
        );
        return;
      }
      if (approve) {
        await client.approveTicket(approvalId, decidedBy);
        pushToast('success', t('toast.approved', { id: approvalId }));
      } else {
        await client.rejectTicket(approvalId, decidedBy);
        pushToast('info', t('toast.rejected', { id: approvalId }));
      }
      await refreshLive();
    },
    [mode, client, refreshLive, pushToast, updateSimState, t],
  );

  const executeTool = useCallback(
    async (req: OpsToolCallRequest): Promise<OpsToolCallResult> => {
      if (mode === 'demo') {
        const r = simExecuteTool(simStateRef.current, req);
        updateSimState(r.state);
        pushToast(
          r.result.status === 'approval_required' ? 'warning' : 'success',
          `${req.dry_run ? t('aiops.dry_run_tag') : 'Tool'}: ${req.tool}`,
          `${r.result.status} (${r.result.audit_id})`,
        );
        return r.result;
      }
      const res = await client.executeTool(req);
      pushToast(
        res.status === 'approval_required' ? 'warning' : 'success',
        `${req.dry_run ? t('aiops.dry_run_tag') : 'Tool'}: ${req.tool}`,
        res.status,
      );
      await refreshLive();
      return res;
    },
    [mode, client, refreshLive, pushToast, updateSimState, t],
  );

  const runOpsCycle = useCallback(async (): Promise<OpsLoopCycleReport> => {
    if (mode === 'demo') {
      const r = simRunOpsCycle(simStateRef.current);
      updateSimState(r.state);
      pushToast(
        'info',
        t('toast.cycle_done'),
        t('toast.cycle_detail', { count: r.report.anomalies_detected }),
      );
      return r.report;
    }
    const report = await client.runOpsCycle();
    setLiveLastCycle(report);
    pushToast(
      'info',
      t('toast.cycle_done'),
      t('toast.cycle_detail', { count: report.anomalies_detected }),
    );
    await refreshLive();
    return report;
  }, [mode, client, refreshLive, pushToast, updateSimState, t]);

  const chatOps = useCallback(
    async (req: OpsAgentRequest): Promise<OpsAgentResponse> => {
      if (mode === 'demo') {
        const r = simChatOps(simStateRef.current, req);
        updateSimState(r.state);
        return r.response;
      }
      const resp = await client.chatOps(req);
      await refreshLive();
      return resp;
    },
    [mode, client, refreshLive, updateSimState],
  );

  const isLive = mode === 'live';

  const liveL3Shield = useMemo(
    () => deriveLiveL3Shield(liveTelemetry, liveDataPlane, liveTopology, liveSeries),
    [liveTelemetry, liveDataPlane, liveTopology, liveSeries],
  );

  const value: ConsoleContextValue = {
    mode,
    setMode,
    apiBaseUrl,
    setApiBaseUrl,
    apiKey,
    setApiKey,
    connectionState,
    lastSyncMs,
    liveError,
    manifest: isLive ? (liveManifest ?? EMPTY_LIVE_MANIFEST) : simState.manifest,
    topology: isLive ? (liveTopology ?? EMPTY_LIVE_TOPOLOGY) : simState.topology,
    models: isLive ? (liveModels ?? []) : simState.models,
    replicas: isLive ? (liveReplicas ?? []) : simState.replicas,
    routerMetrics: isLive ? (liveRouterMetrics ?? EMPTY_LIVE_ROUTER_METRICS) : simState.routerMetrics,
    dataPlane: isLive ? (liveDataPlane ?? EMPTY_LIVE_DATA_PLANE) : simState.dataPlane,
    telemetry: isLive ? (liveTelemetry ?? EMPTY_LIVE_TELEMETRY) : simState.telemetry,
    series: isLive ? liveSeries : simState.series,
    traces: isLive ? (liveTelemetry?.l4_agent?.traces ?? []) : simState.traces,
    incidents: isLive ? (liveIncidents ?? []) : simState.incidents,
    approvals: isLive ? (liveApprovals ?? []) : simState.approvals,
    audit: isLive ? (liveAudit ?? []) : simState.audit,
    tools: isLive ? (liveTools ?? []) : simState.tools,
    lastCycleReport: isLive ? liveLastCycle : simState.lastCycleReport,
    l3Shield: isLive ? liveL3Shield : simState.l3Shield,
    refreshAll,
    fetchPrometheusMetrics,
    cordonNode,
    drainNode,
    leaveNode,
    loadModel,
    unloadModel,
    resolveIncident,
    decideApproval,
    executeTool,
    runOpsCycle,
    chatOps,
    toasts,
    dismissToast,
  };

  return <ConsoleContext.Provider value={value}>{children}</ConsoleContext.Provider>;
};

export function useConsole(): ConsoleContextValue {
  const ctx = useContext(ConsoleContext);
  if (!ctx) {
    throw new Error('useConsole must be used inside ConsoleProvider');
  }
  return ctx;
}
