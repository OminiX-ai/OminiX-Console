import type {
  AuditEntry,
  ModelLoadResponse,
  NodeActionResponse,
  OpsAgentRequest,
  OpsAgentResponse,
  OpsApproval,
  OpsIncident,
  OpsLoopCycleReport,
  OpsModelsResponse,
  OpsToolCallRequest,
  OpsToolCallResult,
  OpsToolDescriptor,
  OpsVersionManifest,
  StreamConnectionState,
  TelemetrySnapshot,
  TopologySnapshot,
} from '../types/ominix';
import { consumeSseStream, parseSseJson } from './sse';

export interface OminiXClientConfig {
  /** Base URL (empty string uses Vite dev proxy `/v1` & `/metrics`) */
  baseUrl: string;
  /** Optional Bearer token for authenticated remote OminiX-API deployments */
  apiKey?: string;
  fetchImpl?: typeof fetch;
}

export class OminiXApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'OminiXApiError';
    this.status = status;
    this.code = code;
  }
}

export interface StreamHandle {
  close: () => void;
}

export interface StreamCallbacks<T> {
  onMessage: (payload: T, eventName: string) => void;
  onStateChange?: (state: StreamConnectionState) => void;
  onError?: (err: Error) => void;
}

function normalizeBaseUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '/') {
    return '';
  }
  return trimmed.replace(/\/+$/, '');
}

function toWebSocketUrl(baseUrl: string, path: string): string {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  if (baseUrl) {
    const wsBase = baseUrl.replace(/^http:\/\//i, 'ws://').replace(/^https:\/\//i, 'wss://');
    return `${wsBase}${cleanPath}`;
  }
  if (typeof window !== 'undefined' && window.location) {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}${cleanPath}`;
  }
  return `ws://127.0.0.1:8088${cleanPath}`;
}

export class OminiXApiClient {
  private baseUrl: string;
  private apiKey?: string;
  private fetchImpl: typeof fetch;
  private manifestEndpoints: Set<string> = new Set();

  constructor(config: OminiXClientConfig) {
    this.baseUrl = normalizeBaseUrl(config.baseUrl);
    this.apiKey = config.apiKey?.trim() || undefined;
    this.fetchImpl = config.fetchImpl ?? globalThis.fetch.bind(globalThis);
  }

  getBaseUrl(): string {
    return this.baseUrl;
  }

  private headers(extra?: Record<string, string>): Record<string, string> {
    const h: Record<string, string> = {
      Accept: 'application/json',
      ...extra,
    };
    if (this.apiKey) {
      h.Authorization = `Bearer ${this.apiKey}`;
    }
    return h;
  }

  private url(path: string): string {
    const cleanPath = path.startsWith('/') ? path : `/${path}`;
    return `${this.baseUrl}${cleanPath}`;
  }

  private async requestJson<T>(
    path: string,
    init?: RequestInit,
  ): Promise<T> {
    const hasBody = init?.body !== undefined;
    const resp = await this.fetchImpl(this.url(path), {
      ...init,
      headers: this.headers({
        ...(hasBody ? { 'Content-Type': 'application/json' } : {}),
        ...(init?.headers as Record<string, string> | undefined),
      }),
    });

    const text = await resp.text();
    let parsed: unknown = null;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = text;
      }
    }

    if (!resp.ok) {
      const errObj = parsed as { error?: { message?: string; type?: string; code?: string }; message?: string } | null;
      const msg =
        errObj?.error?.message ||
        errObj?.message ||
        `HTTP ${resp.status} ${resp.statusText || ''} (${path})`.trim();
      const code = errObj?.error?.code || errObj?.error?.type;
      throw new OminiXApiError(msg, resp.status, code);
    }

    return parsed as T;
  }

  /**
   * Call primary path; if 404/405, transparently retry fallback path.
   * Ensures compatibility with both `/v1/ops/agent/chat` and `/v1/ops/chat`,
   * as well as `/v1/ops/agent/diagnose` and `/v1/ops/cycle`.
   */
  private async requestJsonWithFallback<T>(
    primaryPath: string,
    fallbackPath: string,
    init?: RequestInit,
  ): Promise<T> {
    const preferFallback =
      this.manifestEndpoints.has(fallbackPath) && !this.manifestEndpoints.has(primaryPath);
    const [first, second] = preferFallback
      ? [fallbackPath, primaryPath]
      : [primaryPath, fallbackPath];

    try {
      return await this.requestJson<T>(first, init);
    } catch (err) {
      if (err instanceof OminiXApiError && (err.status === 404 || err.status === 405)) {
        return await this.requestJson<T>(second, init);
      }
      throw err;
    }
  }

  // ── Core Health, Version & Metrics ─────────────────────────────────────────

  async getHealth(): Promise<Record<string, unknown>> {
    return this.requestJson<Record<string, unknown>>('/health');
  }

  async getMetricsText(): Promise<string> {
    const resp = await this.fetchImpl(this.url('/metrics'), {
      method: 'GET',
      headers: this.headers({ Accept: 'text/plain' }),
    });
    if (!resp.ok) {
      throw new OminiXApiError(`Metrics fetch failed (HTTP ${resp.status})`, resp.status);
    }
    return resp.text();
  }

  async getOpsVersion(): Promise<OpsVersionManifest> {
    const manifest = await this.requestJson<OpsVersionManifest>('/v1/ops/version');
    if (Array.isArray(manifest.endpoints)) {
      this.manifestEndpoints = new Set(manifest.endpoints);
    }
    return manifest;
  }

  // ── Topology & Cluster Node Controls ───────────────────────────────────────

  async getTopology(): Promise<TopologySnapshot> {
    return this.requestJson<TopologySnapshot>('/v1/ops/topology');
  }

  async cordonNode(nodeId: string, cordoned: boolean): Promise<NodeActionResponse> {
    return this.requestJson<NodeActionResponse>(
      `/v1/cluster/nodes/${encodeURIComponent(nodeId)}/cordon`,
      {
        method: 'POST',
        body: JSON.stringify({ cordoned }),
      },
    );
  }

  async drainNode(nodeId: string, force = false): Promise<NodeActionResponse> {
    return this.requestJson<NodeActionResponse>(
      `/v1/cluster/nodes/${encodeURIComponent(nodeId)}/drain`,
      {
        method: 'POST',
        body: JSON.stringify({ force }),
      },
    );
  }

  async leaveNode(
    nodeId: string,
    reason = 'operator_console_leave',
    force = false,
  ): Promise<NodeActionResponse> {
    return this.requestJson<NodeActionResponse>(
      `/v1/cluster/nodes/${encodeURIComponent(nodeId)}/leave`,
      {
        method: 'POST',
        body: JSON.stringify({ reason, force }),
      },
    );
  }

  // ── Multi-Model Residency & On-Demand Load / Unload ────────────────────────

  async getOpsModels(): Promise<OpsModelsResponse> {
    return this.requestJson<OpsModelsResponse>('/v1/ops/models');
  }

  async loadModel(params: {
    model: string;
    node_id?: string;
    model_type?: string;
  }): Promise<ModelLoadResponse> {
    return this.requestJson<ModelLoadResponse>('/v1/models/load', {
      method: 'POST',
      body: JSON.stringify({
        model: params.model,
        model_type: params.model_type ?? 'llm',
        ...(params.node_id ? { node_id: params.node_id } : {}),
      }),
    });
  }

  async unloadModel(params: {
    model: string;
    node_id?: string;
    model_type?: string;
    force?: boolean;
  }): Promise<ModelLoadResponse> {
    return this.requestJson<ModelLoadResponse>('/v1/models/unload', {
      method: 'POST',
      body: JSON.stringify({
        model: params.model,
        model_type: params.model_type ?? 'llm',
        force: Boolean(params.force),
        ...(params.node_id ? { node_id: params.node_id } : {}),
      }),
    });
  }

  // ── 4-Layer Telemetry & OASP State ─────────────────────────────────────────

  async getTelemetry(): Promise<TelemetrySnapshot> {
    return this.requestJson<TelemetrySnapshot>('/v1/ops/telemetry');
  }

  async getOaspState(): Promise<Record<string, unknown>> {
    return this.requestJson<Record<string, unknown>>('/v1/oasp/state');
  }

  // ── AIOps Command Center (octos Autonomous OpsLoop) ────────────────────────

  async getIncidents(): Promise<OpsIncident[]> {
    const res = await this.requestJson<{ incidents?: OpsIncident[] }>('/v1/ops/incidents');
    return res.incidents ?? [];
  }

  async resolveIncident(incidentId: string, note?: string): Promise<OpsIncident | null> {
    const res = await this.requestJson<{ ok: boolean; incident?: OpsIncident }>(
      `/v1/ops/incidents/${encodeURIComponent(incidentId)}/resolve`,
      {
        method: 'POST',
        body: JSON.stringify(note ? { note } : {}),
      },
    );
    return res.incident ?? null;
  }

  async getApprovals(): Promise<OpsApproval[]> {
    const res = await this.requestJson<{ approvals?: OpsApproval[] }>('/v1/ops/approvals');
    return res.approvals ?? [];
  }

  async approveTicket(
    approvalId: string,
    decidedBy = 'console-operator',
  ): Promise<{ ok: boolean; approval?: OpsApproval; execution?: OpsToolCallResult }> {
    return this.requestJson(
      `/v1/ops/approvals/${encodeURIComponent(approvalId)}/approve`,
      {
        method: 'POST',
        body: JSON.stringify({ decided_by: decidedBy }),
      },
    );
  }

  async rejectTicket(
    approvalId: string,
    decidedBy = 'console-operator',
  ): Promise<{ ok: boolean; approval?: OpsApproval }> {
    return this.requestJson(
      `/v1/ops/approvals/${encodeURIComponent(approvalId)}/reject`,
      {
        method: 'POST',
        body: JSON.stringify({ decided_by: decidedBy }),
      },
    );
  }

  async getAudit(limit = 100): Promise<AuditEntry[]> {
    const res = await this.requestJson<{ entries?: AuditEntry[] }>(
      `/v1/ops/audit?limit=${encodeURIComponent(String(limit))}`,
    );
    return res.entries ?? [];
  }

  async getTools(): Promise<OpsToolDescriptor[]> {
    const res = await this.requestJson<{ tools?: OpsToolDescriptor[] }>('/v1/ops/tools');
    return res.tools ?? [];
  }

  async executeTool(req: OpsToolCallRequest): Promise<OpsToolCallResult> {
    return this.requestJson<OpsToolCallResult>('/v1/ops/tools/execute', {
      method: 'POST',
      body: JSON.stringify({
        tool: req.tool,
        args: req.args,
        dry_run: Boolean(req.dry_run),
        actor: req.actor ?? 'ominix-console',
      }),
    });
  }

  async runOpsCycle(): Promise<OpsLoopCycleReport> {
    const res = await this.requestJsonWithFallback<
      { report?: OpsLoopCycleReport } & Partial<OpsLoopCycleReport>
    >('/v1/ops/agent/diagnose', '/v1/ops/cycle', {
      method: 'POST',
      body: JSON.stringify({}),
    });
    if (res.report) {
      return res.report;
    }
    return {
      ts_ms: res.ts_ms ?? Date.now(),
      cluster_epoch: res.cluster_epoch ?? 0,
      anomalies_detected: res.anomalies_detected ?? 0,
      diagnoses: res.diagnoses ?? [],
    };
  }

  async chatOps(req: OpsAgentRequest): Promise<OpsAgentResponse> {
    return this.requestJsonWithFallback<OpsAgentResponse>(
      '/v1/ops/agent/chat',
      '/v1/ops/chat',
      {
        method: 'POST',
        body: JSON.stringify({
          prompt: req.prompt,
          escalate: Boolean(req.escalate),
          dry_run: req.dry_run ?? true,
          execute_plan: Boolean(req.execute_plan),
        }),
      },
    );
  }

  // ── Real-Time Dual SSE / WebSocket Streaming ───────────────────────────────

  /**
   * Subscribe to a live stream endpoint (`/v1/ops/topology/stream`, `/v1/ops/telemetry/stream`, etc.).
   * Prefers standard SSE (`text/event-stream`); if the server requires a WebSocket upgrade
   * (HTTP 400/426 or non-SSE content-type), transparently negotiates a WebSocket stream.
   */
  subscribeStream<T>(path: string, callbacks: StreamCallbacks<T>): StreamHandle {
    let closed = false;
    let activeAbort: AbortController | null = null;
    let activeWs: WebSocket | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;

    const scheduleReconnect = (delayMs?: number) => {
      if (closed) return;
      attempt += 1;
      const wait = delayMs ?? Math.min(10_000, 1_000 * Math.pow(1.6, Math.min(attempt, 5)));
      callbacks.onStateChange?.('connecting');
      retryTimer = setTimeout(() => {
        void connectSse();
      }, wait);
    };

    const connectWebSocket = () => {
      if (closed || typeof WebSocket === 'undefined') {
        callbacks.onStateChange?.('polling');
        return;
      }
      try {
        const ws = new WebSocket(toWebSocketUrl(this.baseUrl, path));
        activeWs = ws;
        ws.onopen = () => {
          attempt = 0;
          callbacks.onStateChange?.('connected_ws');
        };
        ws.onmessage = (msg) => {
          try {
            const parsed = JSON.parse(String(msg.data)) as T;
            callbacks.onMessage(parsed, 'message');
          } catch {
            // ignore non-JSON frames
          }
        };
        ws.onerror = () => {
          callbacks.onError?.(new Error(`WebSocket error on ${path}`));
        };
        ws.onclose = () => {
          activeWs = null;
          if (!closed) {
            scheduleReconnect(2500);
          }
        };
      } catch (err) {
        callbacks.onError?.(err instanceof Error ? err : new Error(String(err)));
        callbacks.onStateChange?.('polling');
      }
    };

    const connectSse = async () => {
      if (closed) return;
      callbacks.onStateChange?.('connecting');
      activeAbort = new AbortController();

      try {
        const res = await consumeSseStream(this.url(path), {
          headers: this.apiKey ? { Authorization: `Bearer ${this.apiKey}` } : undefined,
          fetchImpl: this.fetchImpl,
          signal: activeAbort.signal,
          onOpen: () => {
            attempt = 0;
            callbacks.onStateChange?.('connected_sse');
          },
          onEvent: (evt) => {
            const parsed = parseSseJson<T>(evt);
            if (parsed !== null) {
              callbacks.onMessage(parsed, evt.event);
            }
          },
        });

        if (closed) return;

        // Server expects WebSocket upgrade (Salvo returns 400 or 426 when upgrade header absent)
        if (
          res.status === 400 ||
          res.status === 426 ||
          (res.status >= 200 &&
            res.status < 300 &&
            !res.contentType.toLowerCase().includes('text/event-stream'))
        ) {
          connectWebSocket();
          return;
        }

        if (res.status >= 400) {
          callbacks.onStateChange?.('polling');
          scheduleReconnect(5000);
          return;
        }

        // Stream closed cleanly; reconnect shortly
        scheduleReconnect(1500);
      } catch (err) {
        if (closed) return;
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        callbacks.onError?.(err instanceof Error ? err : new Error(String(err)));
        callbacks.onStateChange?.('offline');
        scheduleReconnect(3000);
      }
    };

    void connectSse();

    return {
      close: () => {
        closed = true;
        if (retryTimer) {
          clearTimeout(retryTimer);
          retryTimer = null;
        }
        if (activeAbort) {
          activeAbort.abort();
          activeAbort = null;
        }
        if (activeWs) {
          activeWs.close();
          activeWs = null;
        }
      },
    };
  }
}
