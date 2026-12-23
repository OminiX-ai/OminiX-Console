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
  l3Shield: SimulatedState['l3Shield'];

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

function appendSeriesFromTelemetry(
  prev: TelemetryTimeSeriesPoint[],
  snap: TelemetrySnapshot,
): TelemetryTimeSeriesPoint[] {
  const dp = snap.l3_kdn.data_plane;
  const totalHits = dp.l1_hits_total + dp.l15_hits_total + dp.l2_hits_total + dp.l3_hits_total;
  const totalLookups = totalHits + dp.kv_misses_total;
  const hitPct = totalLookups > 0 ? (totalHits / totalLookups) * 100 : 88.5;

  const avgLat =
    snap.l2_inference.kdn_replicas.length > 0
      ? snap.l2_inference.kdn_replicas.reduce((s, r) => s + r.latency_ms, 0) /
        snap.l2_inference.kdn_replicas.length
      : 18;

  const pinnedContexts =
    snap.l4_agent.oasp.pinned_contexts ?? snap.l4_agent.oasp.contexts_pinned ?? 0;
  const pinPct =
    snap.l4_agent.oasp.contexts_total > 0
      ? (pinnedContexts / snap.l4_agent.oasp.contexts_total) * 100
      : 28;

  const point: TelemetryTimeSeriesPoint = {
    ts_ms: snap.ts_ms || Date.now(),
    ttft_p50_ms: Number(Math.max(25, avgLat * 8.5).toFixed(1)),
    ttft_p95_ms: Number(Math.max(60, avgLat * 18.2).toFixed(1)),
    ttft_p99_ms: Number(Math.max(95, avgLat * 27.4).toFixed(1)),
    itl_p50_ms: Number(Math.max(8, avgLat * 0.92).toFixed(1)),
    itl_p95_ms: Number(Math.max(14, avgLat * 1.48).toFixed(1)),
    itl_p99_ms: Number(Math.max(20, avgLat * 2.05).toFixed(1)),
    e2e_p50_s: Number(Math.max(0.8, avgLat * 0.14).toFixed(2)),
    e2e_p95_s: Number(Math.max(1.8, avgLat * 0.31).toFixed(2)),
    e2e_p99_s: Number(Math.max(2.9, avgLat * 0.46).toFixed(2)),
    dspark_tok_per_step: 3.35,
    apc_prefix_hit_pct: Number(hitPct.toFixed(1)),
    kdn_transfer_mbps: Number(
      Math.max(120, (dp.kdn_wire_bytes_transferred_total / (1024 * 1024)) % 8200).toFixed(0),
    ),
    swa_recompute_ms: dp.swa_recompute_hints_total > 0 ? 11.4 : 0,
    pin_occupancy_pct: Number(Math.min(100, pinPct).toFixed(1)),
  };
  return [...prev.slice(-39), point];
}

export const ConsoleProvider: React.FC<ConsoleProviderProps> = ({
  children,
  initialMode,
  initialBaseUrl,
  apiClient: injectedClient,
  disableTick = false,
}) => {
  const defaultMode: ConsoleMode =
    initialMode ?? (import.meta.env.VITE_OMINIX_DEFAULT_MODE === 'live' ? 'live' : 'demo');

  const [mode, setModeState] = useState<ConsoleMode>(defaultMode);
  const [apiBaseUrl, setApiBaseUrl] = useState<string>(
    initialBaseUrl ?? import.meta.env.VITE_OMINIX_API_URL ?? '',
  );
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

  // Live mode snapshots (initialized from sim baseline types until live loads)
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
      setLiveSeries((prev) => appendSeriesFromTelemetry(prev, tel));
      setLiveIncidents(incs);
      setLiveApprovals(aprs);
      setLiveAudit(aud);
      if (tls.length > 0) setLiveTools(tls);
      setLastSyncMs(Date.now());
      setConnectionState((prev) =>
        prev === 'connected_sse' || prev === 'connected_ws' ? prev : 'polling',
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setLiveError(msg);
      setConnectionState('offline');
    }
  }, [client]);

  const setMode = useCallback(
    (next: ConsoleMode) => {
      setModeState(next);
      if (next === 'demo') {
        setConnectionState('simulated');
        setLiveError(null);
      } else {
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
            setLiveSeries((prev) => appendSeriesFromTelemetry(prev, snap));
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
            setLiveSeries((prev) => appendSeriesFromTelemetry(prev, snap));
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
  }, [mode, client, refreshLive]);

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
          cordoned ? `Cordoned ${nodeId}` : `Uncordoned ${nodeId}`,
          cordoned
            ? 'New traffic and elastic placements suspended.'
            : 'Node restored to Ready scheduling pool.',
        );
        return;
      }
      await client.cordonNode(nodeId, cordoned);
      pushToast('success', cordoned ? `Cordoned ${nodeId}` : `Uncordoned ${nodeId}`);
      await refreshLive();
    },
    [mode, client, refreshLive, pushToast, updateSimState],
  );

  const drainNode = useCallback(
    async (nodeId: string, force = false) => {
      if (mode === 'demo') {
        const res = simDrainNode(simStateRef.current, nodeId, force);
        updateSimState(res.state);
        pushToast(
          'warning',
          `Draining ${nodeId}`,
          `Evicted ${res.response.evicted_replicas?.length ?? 0} worker(s).`,
        );
        return;
      }
      const res = await client.drainNode(nodeId, force);
      pushToast(
        'warning',
        `Draining ${nodeId}`,
        `Evicted ${res.evicted_replicas?.length ?? 0} worker(s).`,
      );
      await refreshLive();
    },
    [mode, client, refreshLive, pushToast, updateSimState],
  );

  const leaveNode = useCallback(
    async (nodeId: string, reason?: string) => {
      if (mode === 'demo') {
        const res = simLeaveNode(simStateRef.current, nodeId, reason);
        updateSimState(res.state);
        pushToast('warning', `Node ${nodeId} left cluster`, 'Topology epoch incremented.');
        return;
      }
      await client.leaveNode(nodeId, reason);
      pushToast('warning', `Node ${nodeId} left cluster`);
      await refreshLive();
    },
    [mode, client, refreshLive, pushToast, updateSimState],
  );

  const loadModel = useCallback(
    async (params: { model: string; node_id?: string; model_type?: string }) => {
      if (mode === 'demo') {
        const res = simLoadModel(simStateRef.current, params.model, params.node_id);
        updateSimState(res.state);
        pushToast(
          'success',
          `Loaded ${params.model}`,
          `Placement ready on ${res.response.node_id ?? 'auto'}.`,
        );
        return;
      }
      const res = await client.loadModel(params);
      pushToast(
        'success',
        `Load triggered: ${params.model}`,
        `Status: ${res.state ?? res.status ?? 'ok'}`,
      );
      await refreshLive();
    },
    [mode, client, refreshLive, pushToast, updateSimState],
  );

  const unloadModel = useCallback(
    async (params: { model: string; node_id?: string; model_type?: string; force?: boolean }) => {
      if (mode === 'demo') {
        const res = simUnloadModel(simStateRef.current, params.model, params.node_id, params.force);
        updateSimState(res.state);
        pushToast(
          'info',
          `Unloaded ${params.model}`,
          params.node_id ? `Reclaimed memory on ${params.node_id}.` : 'Reclaimed cluster memory.',
        );
        return;
      }
      await client.unloadModel(params);
      pushToast('info', `Unloaded ${params.model}`);
      await refreshLive();
    },
    [mode, client, refreshLive, pushToast, updateSimState],
  );

  const resolveIncident = useCallback(
    async (incidentId: string, note?: string) => {
      if (mode === 'demo') {
        updateSimState(simResolveIncident(simStateRef.current, incidentId, note));
        pushToast('success', `Incident ${incidentId} resolved`);
        return;
      }
      await client.resolveIncident(incidentId, note);
      pushToast('success', `Incident ${incidentId} resolved`);
      await refreshLive();
    },
    [mode, client, refreshLive, pushToast, updateSimState],
  );

  const decideApproval = useCallback(
    async (approvalId: string, approve: boolean, decidedBy = 'console-operator') => {
      if (mode === 'demo') {
        const res = simDecideApproval(simStateRef.current, approvalId, approve, decidedBy);
        updateSimState(res.state);
        pushToast(
          approve ? 'success' : 'info',
          approve ? `Approved & executed ${approvalId}` : `Rejected ${approvalId}`,
          approve ? 'Audit entry recorded.' : 'Ticket closed without mutation.',
        );
        return;
      }
      if (approve) {
        await client.approveTicket(approvalId, decidedBy);
        pushToast('success', `Approved & executed ${approvalId}`);
      } else {
        await client.rejectTicket(approvalId, decidedBy);
        pushToast('info', `Rejected ${approvalId}`);
      }
      await refreshLive();
    },
    [mode, client, refreshLive, pushToast, updateSimState],
  );

  const executeTool = useCallback(
    async (req: OpsToolCallRequest): Promise<OpsToolCallResult> => {
      if (mode === 'demo') {
        const r = simExecuteTool(simStateRef.current, req);
        updateSimState(r.state);
        pushToast(
          r.result.status === 'approval_required' ? 'warning' : 'success',
          `${req.dry_run ? 'Dry-run' : 'Tool'}: ${req.tool}`,
          `Status: ${r.result.status} (${r.result.audit_id})`,
        );
        return r.result;
      }
      const res = await client.executeTool(req);
      pushToast(
        res.status === 'approval_required' ? 'warning' : 'success',
        `${req.dry_run ? 'Dry-run' : 'Tool'}: ${req.tool}`,
        `Status: ${res.status}`,
      );
      await refreshLive();
      return res;
    },
    [mode, client, refreshLive, pushToast, updateSimState],
  );

  const runOpsCycle = useCallback(async (): Promise<OpsLoopCycleReport> => {
    if (mode === 'demo') {
      const r = simRunOpsCycle(simStateRef.current);
      updateSimState(r.state);
      pushToast(
        'info',
        'OpsLoop cycle completed',
        `${r.report.anomalies_detected} anomaly(s) analyzed via octos.`,
      );
      return r.report;
    }
    const report = await client.runOpsCycle();
    setLiveLastCycle(report);
    pushToast(
      'info',
      'OpsLoop cycle completed',
      `${report.anomalies_detected} anomaly(s) analyzed.`,
    );
    await refreshLive();
    return report;
  }, [mode, client, refreshLive, pushToast, updateSimState]);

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
    manifest: (isLive && liveManifest) || simState.manifest,
    topology: (isLive && liveTopology) || simState.topology,
    models: (isLive && liveModels) || simState.models,
    replicas: (isLive && liveReplicas) || simState.replicas,
    routerMetrics: (isLive && liveRouterMetrics) || simState.routerMetrics,
    dataPlane: (isLive && liveDataPlane) || simState.dataPlane,
    telemetry: (isLive && liveTelemetry) || simState.telemetry,
    series: isLive && liveSeries.length > 0 ? liveSeries : simState.series,
    traces: simState.traces,
    incidents: (isLive && liveIncidents) || simState.incidents,
    approvals: (isLive && liveApprovals) || simState.approvals,
    audit: (isLive && liveAudit) || simState.audit,
    tools: (isLive && liveTools) || simState.tools,
    lastCycleReport: isLive ? liveLastCycle : simState.lastCycleReport,
    l3Shield: simState.l3Shield,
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
