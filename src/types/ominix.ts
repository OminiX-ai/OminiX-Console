/**
 * OminiX-API v2 Control Plane, Topology, Model Catalog, KDN, Telemetry, OASP & AIOps Types.
 * Mirrors Rust serde schemas in OminiX-API (`src/cluster/registry.rs`, `src/cluster/node_agent.rs`,
 * `src/backend/catalog.rs`, `src/backend/kdn_router.rs`, `src/backend/kdn_prefill.rs`,
 * `src/ops/telemetry.rs`, `src/ops/mod.rs`, `src/ops/tools.rs`, `src/ops/ops_loop.rs`).
 */

export type ConsoleMode = 'demo' | 'live';

export type ConsoleTab = 'topology' | 'models' | 'kdn' | 'telemetry' | 'aiops';

export type StreamConnectionState =
  | 'simulated'
  | 'connected_sse'
  | 'connected_ws'
  | 'polling'
  | 'connecting'
  | 'offline';

export type NodeLifecycleState =
  | 'joining'
  | 'ready'
  | 'cordoned'
  | 'draining'
  | 'offline'
  | 'left';

export type ArchKind = 'ascend' | 'mlx' | 'cuda' | 'cpu' | string;

export type ModelModality =
  | 'llm'
  | 'vlm'
  | 'ocr'
  | 'asr'
  | 'tts'
  | 'realtime_h3'
  | 'image_gen'
  | 'embed';

export type LatencyClass = 'realtime' | 'interactive' | 'batch';

export type BackendRole = 'origin_prefill' | 'edge_decode' | 'colocated';

export type ModelLifecycleState =
  | 'cold'
  | 'warming'
  | 'ready'
  | 'draining'
  | 'unloaded';

export interface HardwareFingerprint {
  arch: ArchKind;
  chip: string;
  device_count: number;
  total_mem_gb: number;
  hbm_per_device_gb: number;
  nvme_free_gb: number;
  roce_fabric_id?: string | null;
  link_bandwidth_gbps?: number | null;
  supported_engines: string[];
}

export interface MemoryTelemetry {
  total_gb: number;
  wired_gb: number;
  active_gb: number;
  inactive_gb: number;
  free_gb: number;
  speculative_gb: number;
  free_reclaimable_gb: number;
  compressor_gb: number;
  page_size_bytes: number;
}

export interface DiskModelRecord {
  model_id: string;
  path: string;
  size_bytes: number;
  format: string;
  context_window?: number | null;
  has_vision: boolean;
}

export interface WorkerInfo {
  worker_id: string;
  model_id: string;
  port: number;
  pid?: number | null;
  state: string;
  rss_gb: number;
  est_wired_gb: number;
  active_slots: number;
  started_at_ms: number;
  last_used_ms: number;
  pinned_ctxs: number;
  health_url: string;
  base_url: string;
}

export interface RegisteredNode {
  node_id: string;
  agent_url: string;
  worker_host: string;
  state: NodeLifecycleState;
  roles: string[];
  dedicated_elastic: boolean;
  preference_penalty_gb: number;
  port_range_start: number;
  port_range_end: number;
  soft_wired_gb?: number | null;
  hard_wired_gb?: number | null;
  hardware: HardwareFingerprint;
  memory: MemoryTelemetry;
  gpu_util_pct: number;
  disk_models: DiskModelRecord[];
  workers: WorkerInfo[];
  joined_at_ms: number;
  last_heartbeat_ms: number;
  heartbeat_ttl_ms: number;
  dynamic: boolean;
}

export interface ClusterPod {
  pod_id: string;
  fabric_id: string;
  arch: string;
  member_nodes: string[];
  ready_nodes: number;
  total_devices: number;
  total_mem_gb: number;
  state: 'ready' | 'degraded' | 'offline' | string;
}

export interface InterNodeLink {
  from_node: string;
  to_node: string;
  rtt_ms: number;
  bandwidth_gbps: number;
  packet_loss_pct: number;
  measured_at_ms: number;
  /** Optional physical/logical transport type from live OminiX-API v2 (e.g. "roce", "tb5_rdma", "kdn", "wan") */
  transport?: string;
  /** Optional display hint (e.g. "200 GbE RoCE", "80 Gbps TB5 RDMA", "10 GbE KDN Origin→Edge") */
  label?: string;
}

export interface TopologySnapshot {
  api_version: string;
  cluster_epoch: number;
  ts_ms: number;
  nodes: RegisteredNode[];
  pods: ClusterPod[];
  links: InterNodeLink[];
}

export interface ParallelTopology {
  dp_size: number;
  tp_size: number;
  ep_size: number;
  nnodes: number;
  local_world_size: number;
  mode_name?: string | null;
  roce_fabric_id?: string | null;
}

export interface ModelCatalogEntry {
  model_id: string;
  display_name: string;
  aliases: string[];
  owned_by: string;
  modality: ModelModality;
  latency_class: LatencyClass;
  vision: boolean;
  input_modalities: string[];
  output_modalities: string[];
  context_window?: number | null;
  max_output_tokens?: number | null;
  kdn_profile_id?: string | null;
  memory_footprint_gb: number;
  supported_arch: ArchKind[];
  min_devices: number;
  qos_reserved: boolean;
  endpoints: string[];
  state: ModelLifecycleState;
  replicas: number;
  max_replicas: number;
  pinned: boolean;
  local_in_process: boolean;
  disk_nodes: string[];
  topology?: ParallelTopology | null;
}

export interface KdnReplicaSnapshot {
  replica_id: string;
  node_id: string;
  base_url?: string | null;
  models: string[];
  engine: string;
  arch: ArchKind;
  role: BackendRole;
  healthy: boolean;
  draining: boolean;
  vision: boolean;
  oasp_native: boolean;
  active_slots: number;
  max_slots: number;
  waiting_count: number;
  latency_ms: number;
  last_health_ms: number;
  consecutive_failures: number;
  prefix_hits: number;
  context_window?: number | null;
  max_output_tokens?: number | null;
  topology: ParallelTopology;
  kdn_tcp_addr?: string | null;
  kv_entries: number;
  kv_ram_entries: number;
  kv_disk_entries: number;
  kv_l3_entries: number;
  kv_epoch: number;
}

export interface KdnRouterMetrics {
  total_routed: number;
  total_kv_directory_hits: number;
  total_hrw_affinity_hits: number;
  total_unhealthy_exclusions: number;
  total_origin_prefill_offloads: number;
}

export interface TieredStoreMetrics {
  hits_l15: number;
  hits_l2: number;
  hits_l3: number;
  misses: number;
  evictions_l15?: number;
  evictions_l2?: number;
}

export interface KdnDataPlaneMetrics {
  prefill_offload_decisions_total: number;
  prefill_local_edge_decisions_total: number;
  prefill_offloads_succeeded_total: number;
  prefill_fallbacks_colocated_total: number;
  policy_full_lossless_total: number;
  policy_elide_swa_tail_total: number;
  policy_asymmetric_wan_total: number;
  swa_recompute_hints_total: number;
  swa_recompute_tokens_total: number;
  kdn_chunks_transferred_total: number;
  kdn_chunks_deduplicated_total: number;
  kdn_wire_bytes_transferred_total: number;
  kdn_raw_bytes_before_compression_total: number;
  kdn_compression_bytes_saved_total: number;
  l1_hits_total: number;
  l15_hits_total: number;
  l2_hits_total: number;
  l3_hits_total: number;
  kv_misses_total: number;
  swa_recompute_ms?: number | null;
  local_tiered_store?: TieredStoreMetrics | null;
}

export interface KdnSnapshotPayload {
  replicas: KdnReplicaSnapshot[];
  metrics: KdnRouterMetrics;
  data_plane: KdnDataPlaneMetrics;
}

export interface OpsModelsResponse {
  api_version: string;
  models: ModelCatalogEntry[];
  kdn: KdnSnapshotPayload;
}

export interface NodeHardwareTelemetry {
  node_id: string;
  state: NodeLifecycleState;
  arch: string;
  chip: string;
  device_count: number;
  total_mem_gb: number;
  wired_gb: number;
  free_reclaimable_gb: number;
  gpu_util_pct: number;
  workers_count: number;
  disk_models_count: number;
}

export interface L1HardwareLayer {
  nodes: NodeHardwareTelemetry[];
  pods: ClusterPod[];
  links: InterNodeLink[];
}

export interface L2InferenceLayer {
  kdn_replicas: KdnReplicaSnapshot[];
  cluster_total_loads: number;
  cluster_total_evictions: number;
  cluster_total_scale_outs: number;
  cluster_contention_deferrals: number;
  cluster_wired_cap_rejections: number;
  ttft_p50_ms?: number | null;
  ttft_p95_ms?: number | null;
  ttft_p99_ms?: number | null;
  itl_p50_ms?: number | null;
  itl_p95_ms?: number | null;
  itl_p99_ms?: number | null;
  e2e_p50_s?: number | null;
  e2e_p95_s?: number | null;
  e2e_p99_s?: number | null;
  dspark_tok_per_step?: number | null;
  apc_prefix_hit_pct?: number | null;
}

export interface L3KdnLayer {
  total_kv_entries: number;
  total_ram_entries: number;
  total_disk_entries: number;
  total_l3_entries: number;
  router_metrics: KdnRouterMetrics;
  data_plane: KdnDataPlaneMetrics;
  cluster_prefix_affinity_hits: number;
  cluster_requests_routed: number;
}

export interface OaspRuntimeStats {
  engine_epoch_id?: string;
  contexts_total: number;
  pinned_contexts?: number;
  contexts_pinned?: number;
  tasks_total: number;
  tasks_active: number;
  tasks_completed?: number;
  tasks_failed?: number;
  tasks_cancelled?: number;
  groups_total: number;
  groups_open?: number;
  replay_events_stored?: number;
}

export interface L4AgentLayer {
  active_responses: number;
  stored_responses: number;
  oasp: OaspRuntimeStats;
  traces?: OaspSessionTrace[];
}

export interface L3ShieldInfo {
  configured: boolean;
  endpoint: string;
  bucket: string;
  stored_objects: number;
  stored_gb: number;
  wan_throughput_mbps: number;
  rtt_ms: number;
  dedup_ratio: number;
  status: 'ready' | 'degraded' | 'unconfigured';
}

export interface TelemetrySnapshot {
  api_version: string;
  ts_ms: number;
  cluster_epoch: number;
  l1_hardware: L1HardwareLayer;
  l2_inference: L2InferenceLayer;
  l3_kdn: L3KdnLayer;
  l4_agent: L4AgentLayer;
}

export type IncidentSeverity = 'info' | 'warning' | 'critical';
export type IncidentStatus = 'open' | 'mitigating' | 'resolved';

export interface IncidentTimelineEntry {
  ts_ms: number;
  phase: string;
  summary: string;
}

export interface OpsIncident {
  incident_id: string;
  kind: string;
  severity: IncidentSeverity;
  status: IncidentStatus;
  target: string;
  summary: string;
  diagnosis?: string | null;
  model_used?: string | null;
  created_at_ms: number;
  updated_at_ms: number;
  timeline: IncidentTimelineEntry[];
}

export type OpsToolTier =
  | 'tier0_read_only'
  | 'tier1_self_heal'
  | 'tier2_approval_required';

export interface OpsToolDescriptor {
  name: string;
  tier: OpsToolTier;
  description: string;
  parameters_schema: Record<string, unknown>;
}

export interface OpsToolCallRequest {
  tool: string;
  args: Record<string, unknown>;
  dry_run?: boolean;
  actor?: string;
}

export interface OpsToolCallResult {
  ok: boolean;
  tool: string;
  tier: OpsToolTier;
  dry_run: boolean;
  status: 'executed' | 'dry_run' | 'approval_required' | 'error' | string;
  approval_id?: string | null;
  result: unknown;
  audit_id: string;
}

export type ApprovalStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'executed'
  | 'failed';

export interface OpsApproval {
  approval_id: string;
  tool: string;
  tier: OpsToolTier;
  args: Record<string, unknown>;
  requested_by: string;
  impact_summary: string;
  rollback_plan: string;
  status: ApprovalStatus;
  created_at_ms: number;
  decided_at_ms?: number | null;
  decided_by?: string | null;
  execution_result?: unknown;
}

export interface AuditEntry {
  audit_id: string;
  ts_ms: number;
  actor: string;
  tool: string;
  tier: OpsToolTier;
  dry_run: boolean;
  args: Record<string, unknown>;
  outcome: string;
  detail: unknown;
}

export interface PlannedOpsAction {
  tool: string;
  args: Record<string, unknown>;
  reason: string;
}

export interface OpsDiagnosisCard {
  incident_id: string;
  severity: IncidentSeverity;
  target: string;
  model_used: string;
  runtime: string;
  root_cause: string;
  planned_actions: PlannedOpsAction[];
  executed_actions: OpsToolCallResult[];
  verified_cleared: boolean;
  postmortem: string;
}

export interface OpsLoopCycleReport {
  ts_ms: number;
  cluster_epoch: number;
  anomalies_detected: number;
  diagnoses: OpsDiagnosisCard[];
}

export interface OpsAgentRequest {
  prompt: string;
  escalate?: boolean;
  dry_run?: boolean;
  execute_plan?: boolean;
}

export interface OpsAgentResponse {
  ok: boolean;
  runtime: string;
  model_used: string;
  reply: string;
  planned_actions: PlannedOpsAction[];
  tool_results: OpsToolCallResult[];
}

export interface OpsVersionManifest {
  api_version: string;
  service: string;
  version: string;
  cluster_epoch: number;
  ops_loop: {
    runtime: string;
    octos_bin?: string | null;
    octos_api_type: string;
    enabled: boolean;
    primary_model: string;
    escalation_model: string;
    auto_heal_tier1: boolean;
    oasp_socket?: string | null;
  };
  streams: string[];
  endpoints: string[];
}

export type OpsEvent =
  | { event_type: 'incident_opened'; incident: OpsIncident }
  | { event_type: 'incident_updated'; incident: OpsIncident }
  | { event_type: 'approval_requested'; approval: OpsApproval }
  | { event_type: 'approval_decided'; approval: OpsApproval }
  | { event_type: 'audit_recorded'; entry: AuditEntry }
  | { event_type: 'ops_cycle_completed'; report: OpsLoopCycleReport };

/** High-resolution rolling telemetry series point for charts & sparklines */
export interface TelemetryTimeSeriesPoint {
  ts_ms: number;
  ttft_p50_ms: number;
  ttft_p95_ms: number;
  ttft_p99_ms: number;
  itl_p50_ms: number;
  itl_p95_ms: number;
  itl_p99_ms: number;
  e2e_p50_s: number;
  e2e_p95_s: number;
  e2e_p99_s: number;
  dspark_tok_per_step: number;
  apc_prefix_hit_pct: number;
  kdn_transfer_mbps: number;
  swa_recompute_ms: number;
  pin_occupancy_pct: number;
}

export interface OaspTraceTurn {
  turn: number;
  role: 'prefill' | 'decode' | 'tool_wait' | 'fork';
  ttft_ms: number;
  itl_ms: number;
  prompt_tokens: number;
  cached_tokens: number;
  output_tokens: number;
  kdn_tier: 'L1' | 'L1.5' | 'L2' | 'L3' | 'MISS';
  origin_node?: string;
  decode_node: string;
  dspark_accept: number;
  tool_wait_ms: number;
  status: 'ok' | 'preempted' | 'shed' | 'deadline_missed';
}

export interface OaspSessionTrace {
  session_id: string;
  ctx_id: string;
  group_id?: string | null;
  group_policy?: 'all' | 'quorum' | 'race' | null;
  principal: string;
  model: string;
  priority: number;
  pinned: boolean;
  state: 'running' | 'completed' | 'tool_wait' | 'preempted' | 'cancelled';
  apc_hit_pct: number;
  dspark_tok_per_step: number;
  total_ttft_ms: number;
  avg_itl_ms: number;
  e2e_ms: number;
  error_reason?: string | null;
  updated_at_ms: number;
  turns: OaspTraceTurn[];
}

export interface NodeActionResponse {
  ok: boolean;
  node_id: string;
  state?: NodeLifecycleState;
  cluster_epoch?: number;
  evicted_replicas?: string[];
  remaining_nodes?: number;
}

export interface ModelLoadResponse {
  ok?: boolean;
  status?: string;
  state?: string;
  model?: string;
  model_id?: string;
  node_id?: string;
  coalesced?: boolean;
  message?: string;
}

export interface ToastNotification {
  id: string;
  kind: 'info' | 'success' | 'warning' | 'error';
  title: string;
  detail?: string;
  ts_ms: number;
}
