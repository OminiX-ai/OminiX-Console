import type {
  AuditEntry,
  ClusterPod,
  InterNodeLink,
  KdnDataPlaneMetrics,
  KdnReplicaSnapshot,
  KdnRouterMetrics,
  ModelCatalogEntry,
  ModelLoadResponse,
  NodeActionResponse,
  OaspSessionTrace,
  OpsAgentRequest,
  OpsAgentResponse,
  OpsApproval,
  OpsIncident,
  OpsLoopCycleReport,
  OpsToolCallRequest,
  OpsToolCallResult,
  OpsToolDescriptor,
  OpsVersionManifest,
  PlannedOpsAction,
  RegisteredNode,
  TelemetrySnapshot,
  TelemetryTimeSeriesPoint,
  TopologySnapshot,
} from '../types/ominix';

export interface SimulatedState {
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
  l3Shield: {
    endpoint: string;
    bucket: string;
    stored_objects: number;
    stored_gb: number;
    wan_throughput_mbps: number;
    rtt_ms: number;
    dedup_ratio: number;
    status: 'ready' | 'degraded';
  };
}

let simSeq = 100;
function nextSimId(prefix: string): string {
  simSeq += 1;
  return `${prefix}_${simSeq}`;
}

export function getCanonicalOpsTools(): OpsToolDescriptor[] {
  return [
    {
      name: 'cluster.topology',
      tier: 'tier0_read_only',
      description: 'Inspect global cluster nodes, auto-assembled RoCE pods, links, and cluster_epoch.',
      parameters_schema: { type: 'object', properties: {} },
    },
    {
      name: 'metrics.query',
      tier: 'tier0_read_only',
      description: 'Query live 4-layer cluster telemetry (L1 hardware, L2 inference, L3 KDN, L4 OASP agent).',
      parameters_schema: { type: 'object', properties: {} },
    },
    {
      name: 'node.inspect_hardware',
      tier: 'tier0_read_only',
      description: 'Inspect hardware fingerprint, memory headroom, workers, and on-disk models for a node.',
      parameters_schema: {
        type: 'object',
        required: ['node_id'],
        properties: { node_id: { type: 'string' } },
      },
    },
    {
      name: 'kdn.directory',
      tier: 'tier0_read_only',
      description: 'Inspect KdnRouter replicas, health, vision capabilities, and KV directory coverage.',
      parameters_schema: { type: 'object', properties: {} },
    },
    {
      name: 'incidents.list',
      tier: 'tier0_read_only',
      description: 'List active and historical Ops incidents and diagnosis timelines.',
      parameters_schema: { type: 'object', properties: {} },
    },
    {
      name: 'audit.tail',
      tier: 'tier0_read_only',
      description: 'Read the most recent AIOps tool audit log entries.',
      parameters_schema: {
        type: 'object',
        properties: { limit: { type: 'integer' } },
      },
    },
    {
      name: 'model.load_on_node',
      tier: 'tier1_self_heal',
      description: 'Single-Flight on-demand load of a model onto the cluster (with optional preferred node_id).',
      parameters_schema: {
        type: 'object',
        required: ['model_id'],
        properties: { model_id: { type: 'string' }, node_id: { type: 'string' } },
      },
    },
    {
      name: 'model.unload',
      tier: 'tier1_self_heal',
      description: 'Gracefully unload an idle dynamic model replica to reclaim GPU/unified memory.',
      parameters_schema: {
        type: 'object',
        required: ['model_id'],
        properties: {
          model_id: { type: 'string' },
          node_id: { type: 'string' },
          force: { type: 'boolean' },
        },
      },
    },
    {
      name: 'node.cordon',
      tier: 'tier1_self_heal',
      description: 'Cordon a node so no new inference or model placements are routed to it.',
      parameters_schema: {
        type: 'object',
        required: ['node_id'],
        properties: { node_id: { type: 'string' } },
      },
    },
    {
      name: 'node.uncordon',
      tier: 'tier1_self_heal',
      description: 'Uncordon a cordoned node so it resumes serving new traffic and placements.',
      parameters_schema: {
        type: 'object',
        required: ['node_id'],
        properties: { node_id: { type: 'string' } },
      },
    },
    {
      name: 'cluster.rebalance',
      tier: 'tier1_self_heal',
      description: 'Trigger an idle-eviction or maintenance sweep to relieve memory pressure.',
      parameters_schema: {
        type: 'object',
        properties: { action: { type: 'string' }, force: { type: 'boolean' } },
      },
    },
    {
      name: 'node.drain_and_leave',
      tier: 'tier2_approval_required',
      description: 'High-risk: drain all workloads from a node and remove it from the cluster (requires human approval).',
      parameters_schema: {
        type: 'object',
        required: ['node_id'],
        properties: { node_id: { type: 'string' }, force: { type: 'boolean' } },
      },
    },
    {
      name: 'cluster.switch_mode',
      tier: 'tier2_approval_required',
      description: 'High-risk: switch cluster scheduling mode between mode_a and mode_b (requires human approval).',
      parameters_schema: {
        type: 'object',
        required: ['mode'],
        properties: { mode: { type: 'string' } },
      },
    },
  ];
}

function rebuildPodsFromNodes(nodes: RegisteredNode[]): ClusterPod[] {
  const groups = new Map<string, RegisteredNode[]>();
  for (const n of nodes) {
    const fid = n.hardware.roce_fabric_id;
    if (fid) {
      const list = groups.get(fid) ?? [];
      list.push(n);
      groups.set(fid, list);
    }
  }
  const pods: ClusterPod[] = [];
  for (const [fabric_id, members] of groups.entries()) {
    const ready_nodes = members.filter((m) => m.state === 'ready').length;
    const total_devices = members.reduce((s, m) => s + Math.max(1, m.hardware.device_count), 0);
    const total_mem_gb = members.reduce((s, m) => s + m.hardware.total_mem_gb, 0);
    const state =
      ready_nodes === members.length ? 'ready' : ready_nodes > 0 ? 'degraded' : 'offline';
    pods.push({
      pod_id: `pod-${fabric_id}`,
      fabric_id,
      arch: members[0]?.hardware.arch ?? 'ascend',
      member_nodes: members.map((m) => m.node_id),
      ready_nodes,
      total_devices,
      total_mem_gb,
      state,
    });
  }
  return pods;
}

function buildTelemetrySnapshot(
  topology: TopologySnapshot,
  replicas: KdnReplicaSnapshot[],
  routerMetrics: KdnRouterMetrics,
  dataPlane: KdnDataPlaneMetrics,
  traces: OaspSessionTrace[],
  prev?: TelemetrySnapshot,
): TelemetrySnapshot {
  const now = Date.now();
  const activeTraces = traces.filter((t) => t.state === 'running' || t.state === 'tool_wait');
  const pinnedCount = traces.filter((t) => t.pinned).length;
  const groups = new Set(traces.map((t) => t.group_id).filter(Boolean));

  return {
    api_version: 'v1',
    ts_ms: now,
    cluster_epoch: topology.cluster_epoch,
    l1_hardware: {
      nodes: topology.nodes.map((n) => ({
        node_id: n.node_id,
        state: n.state,
        arch: n.hardware.arch,
        chip: n.hardware.chip,
        device_count: n.hardware.device_count,
        total_mem_gb: n.memory.total_gb,
        wired_gb: n.memory.wired_gb,
        free_reclaimable_gb: n.memory.free_reclaimable_gb,
        gpu_util_pct: n.gpu_util_pct,
        workers_count: n.workers.length,
        disk_models_count: n.disk_models.length,
      })),
      pods: topology.pods,
      links: topology.links,
    },
    l2_inference: {
      kdn_replicas: replicas,
      cluster_total_loads: prev?.l2_inference.cluster_total_loads ?? 18,
      cluster_total_evictions: prev?.l2_inference.cluster_total_evictions ?? 5,
      cluster_total_scale_outs: prev?.l2_inference.cluster_total_scale_outs ?? 4,
      cluster_contention_deferrals: prev?.l2_inference.cluster_contention_deferrals ?? 2,
      cluster_wired_cap_rejections: prev?.l2_inference.cluster_wired_cap_rejections ?? 1,
    },
    l3_kdn: {
      total_kv_entries: replicas.reduce((s, r) => s + r.kv_entries, 0),
      total_ram_entries: replicas.reduce((s, r) => s + r.kv_ram_entries, 0),
      total_disk_entries: replicas.reduce((s, r) => s + r.kv_disk_entries, 0),
      total_l3_entries: replicas.reduce((s, r) => s + r.kv_l3_entries, 0),
      router_metrics: routerMetrics,
      data_plane: dataPlane,
      cluster_prefix_affinity_hits: routerMetrics.total_kv_directory_hits + routerMetrics.total_hrw_affinity_hits,
      cluster_requests_routed: routerMetrics.total_routed,
    },
    l4_agent: {
      active_responses: activeTraces.length + 3,
      stored_responses: 412,
      oasp: {
        engine_epoch_id: 'ep_1766454000_8088',
        contexts_total: 48,
        pinned_contexts: Math.max(14, pinnedCount * 3),
        tasks_total: 1_284,
        tasks_active: activeTraces.length + 5,
        tasks_completed: 1_251,
        tasks_failed: 9,
        tasks_cancelled: 15,
        groups_total: 64,
        groups_open: Math.max(2, groups.size),
      },
    },
  };
}

export function createInitialSimulatedState(): SimulatedState {
  const now = Date.now();

  const nodes: RegisteredNode[] = [
    // ── Ascend 910B1 RoCE Pod (EP16 = 2x8x910B1) ──
    {
      node_id: 'bms-910b1-01',
      agent_url: 'http://192.168.23.132:8090',
      worker_host: '192.168.23.132',
      state: 'ready',
      roles: ['origin_prefill', 'dsv41', 'vision'],
      dedicated_elastic: false,
      preference_penalty_gb: 0,
      port_range_start: 8014,
      port_range_end: 8080,
      soft_wired_gb: 440,
      hard_wired_gb: 480,
      hardware: {
        arch: 'ascend',
        chip: 'Ascend 910B1',
        device_count: 8,
        total_mem_gb: 512,
        hbm_per_device_gb: 64,
        nvme_free_gb: 3840,
        roce_fabric_id: 'roce-910b1-ep16',
        link_bandwidth_gbps: 1476.8, // 184.6 GB/s
        supported_engines: ['dsv41-ascend-serve', 'lmkdn-origin'],
      },
      memory: {
        total_gb: 512,
        wired_gb: 368.4,
        active_gb: 42.1,
        inactive_gb: 24.5,
        free_gb: 77.0,
        speculative_gb: 11.2,
        free_reclaimable_gb: 112.7,
        compressor_gb: 0,
        page_size_bytes: 65536,
      },
      gpu_util_pct: 78.4,
      disk_models: [
        {
          model_id: 'DeepSeek-V4.1-Flash-1214',
          path: '/data/models/DeepSeek-V4.1-Flash-1214',
          size_bytes: 386_547_056_640,
          format: 'safetensors',
          context_window: 262_144,
          has_vision: true,
        },
        {
          model_id: 'Mistral-5-Flash-422B',
          path: '/data/models/Mistral-5-Flash-422B',
          size_bytes: 258_771_779_584,
          format: 'safetensors',
          context_window: 262_144,
          has_vision: false,
        },
      ],
      workers: [
        {
          worker_id: 'wk-dsv41-910b1-r0',
          model_id: 'DeepSeek-V4.1-Flash-1214',
          port: 8013,
          pid: 41201,
          state: 'ready',
          rss_gb: 364.2,
          est_wired_gb: 368.4,
          active_slots: 11,
          started_at_ms: now - 86_400_000,
          last_used_ms: now - 120,
          pinned_ctxs: 6,
          health_url: 'http://192.168.23.132:8013/health',
          base_url: 'http://192.168.23.132:8013',
        },
      ],
      joined_at_ms: now - 86_400_000,
      last_heartbeat_ms: now - 800,
      heartbeat_ttl_ms: 15_000,
      dynamic: true,
    },
    {
      node_id: 'bms-910b1-02',
      agent_url: 'http://192.168.23.184:8090',
      worker_host: '192.168.23.184',
      state: 'ready',
      roles: ['origin_prefill', 'dsv41', 'vision'],
      dedicated_elastic: false,
      preference_penalty_gb: 0,
      port_range_start: 8014,
      port_range_end: 8080,
      soft_wired_gb: 440,
      hard_wired_gb: 480,
      hardware: {
        arch: 'ascend',
        chip: 'Ascend 910B1',
        device_count: 8,
        total_mem_gb: 512,
        hbm_per_device_gb: 64,
        nvme_free_gb: 3910,
        roce_fabric_id: 'roce-910b1-ep16',
        link_bandwidth_gbps: 1476.8,
        supported_engines: ['dsv41-ascend-serve', 'lmkdn-origin'],
      },
      memory: {
        total_gb: 512,
        wired_gb: 362.1,
        active_gb: 40.4,
        inactive_gb: 22.8,
        free_gb: 86.7,
        speculative_gb: 10.4,
        free_reclaimable_gb: 119.9,
        compressor_gb: 0,
        page_size_bytes: 65536,
      },
      gpu_util_pct: 74.9,
      disk_models: [
        {
          model_id: 'DeepSeek-V4.1-Flash-1214',
          path: '/data/models/DeepSeek-V4.1-Flash-1214',
          size_bytes: 386_547_056_640,
          format: 'safetensors',
          context_window: 262_144,
          has_vision: true,
        },
        {
          model_id: 'Mistral-5-Flash-422B',
          path: '/data/models/Mistral-5-Flash-422B',
          size_bytes: 258_771_779_584,
          format: 'safetensors',
          context_window: 262_144,
          has_vision: false,
        },
      ],
      workers: [
        {
          worker_id: 'wk-dsv41-910b1-r1',
          model_id: 'DeepSeek-V4.1-Flash-1214',
          port: 8013,
          pid: 41208,
          state: 'ready',
          rss_gb: 358.8,
          est_wired_gb: 362.1,
          active_slots: 9,
          started_at_ms: now - 86_400_000,
          last_used_ms: now - 160,
          pinned_ctxs: 5,
          health_url: 'http://192.168.23.184:8013/health',
          base_url: 'http://192.168.23.184:8013',
        },
      ],
      joined_at_ms: now - 86_400_000,
      last_heartbeat_ms: now - 950,
      heartbeat_ttl_ms: 15_000,
      dynamic: true,
    },
    // ── Ascend 910B2 RoCE Pod (EP16 = 2x8x910B2) ──
    {
      node_id: 'bms-910b2-01',
      agent_url: 'http://192.168.24.101:8090',
      worker_host: '192.168.24.101',
      state: 'ready',
      roles: ['origin_prefill', 'mistral5'],
      dedicated_elastic: false,
      preference_penalty_gb: 0,
      port_range_start: 8014,
      port_range_end: 8080,
      soft_wired_gb: 440,
      hard_wired_gb: 480,
      hardware: {
        arch: 'ascend',
        chip: 'Ascend 910B2',
        device_count: 8,
        total_mem_gb: 512,
        hbm_per_device_gb: 64,
        nvme_free_gb: 4120,
        roce_fabric_id: 'roce-910b2-ep16',
        link_bandwidth_gbps: 1476.8,
        supported_engines: ['dsv41-ascend-serve', 'mistral5-ascend', 'lmkdn-origin'],
      },
      memory: {
        total_gb: 512,
        wired_gb: 294.6,
        active_gb: 31.8,
        inactive_gb: 19.0,
        free_gb: 166.6,
        speculative_gb: 8.4,
        free_reclaimable_gb: 194.0,
        compressor_gb: 0,
        page_size_bytes: 65536,
      },
      gpu_util_pct: 61.2,
      disk_models: [
        {
          model_id: 'Mistral-5-Flash-422B',
          path: '/data/models/Mistral-5-Flash-422B',
          size_bytes: 258_771_779_584,
          format: 'safetensors',
          context_window: 262_144,
          has_vision: false,
        },
        {
          model_id: 'DeepSeek-V4.1-Flash-1214',
          path: '/data/models/DeepSeek-V4.1-Flash-1214',
          size_bytes: 386_547_056_640,
          format: 'safetensors',
          context_window: 262_144,
          has_vision: true,
        },
      ],
      workers: [
        {
          worker_id: 'wk-mistral5-910b2-r0',
          model_id: 'Mistral-5-Flash-422B',
          port: 8020,
          pid: 55102,
          state: 'ready',
          rss_gb: 290.1,
          est_wired_gb: 294.6,
          active_slots: 6,
          started_at_ms: now - 43_200_000,
          last_used_ms: now - 410,
          pinned_ctxs: 3,
          health_url: 'http://192.168.24.101:8020/health',
          base_url: 'http://192.168.24.101:8020',
        },
      ],
      joined_at_ms: now - 43_200_000,
      last_heartbeat_ms: now - 700,
      heartbeat_ttl_ms: 15_000,
      dynamic: true,
    },
    {
      node_id: 'bms-910b2-02',
      agent_url: 'http://192.168.24.102:8090',
      worker_host: '192.168.24.102',
      state: 'ready',
      roles: ['origin_prefill', 'mistral5'],
      dedicated_elastic: false,
      preference_penalty_gb: 0,
      port_range_start: 8014,
      port_range_end: 8080,
      soft_wired_gb: 440,
      hard_wired_gb: 480,
      hardware: {
        arch: 'ascend',
        chip: 'Ascend 910B2',
        device_count: 8,
        total_mem_gb: 512,
        hbm_per_device_gb: 64,
        nvme_free_gb: 4050,
        roce_fabric_id: 'roce-910b2-ep16',
        link_bandwidth_gbps: 1476.8,
        supported_engines: ['dsv41-ascend-serve', 'mistral5-ascend', 'lmkdn-origin'],
      },
      memory: {
        total_gb: 512,
        wired_gb: 289.2,
        active_gb: 30.5,
        inactive_gb: 20.1,
        free_gb: 172.2,
        speculative_gb: 7.9,
        free_reclaimable_gb: 200.2,
        compressor_gb: 0,
        page_size_bytes: 65536,
      },
      gpu_util_pct: 58.6,
      disk_models: [
        {
          model_id: 'Mistral-5-Flash-422B',
          path: '/data/models/Mistral-5-Flash-422B',
          size_bytes: 258_771_779_584,
          format: 'safetensors',
          context_window: 262_144,
          has_vision: false,
        },
      ],
      workers: [
        {
          worker_id: 'wk-mistral5-910b2-r1',
          model_id: 'Mistral-5-Flash-422B',
          port: 8020,
          pid: 55108,
          state: 'ready',
          rss_gb: 285.4,
          est_wired_gb: 289.2,
          active_slots: 5,
          started_at_ms: now - 43_200_000,
          last_used_ms: now - 520,
          pinned_ctxs: 2,
          health_url: 'http://192.168.24.102:8020/health',
          base_url: 'http://192.168.24.102:8020',
        },
      ],
      joined_at_ms: now - 43_200_000,
      last_heartbeat_ms: now - 820,
      heartbeat_ttl_ms: 15_000,
      dynamic: true,
    },
    // ── 4x Mac Studio MLX Edge Pool (ms001..ms004) ──
    {
      node_id: 'ms001',
      agent_url: 'http://10.0.10.1:8091',
      worker_host: '10.0.10.1',
      state: 'ready',
      roles: ['edge_decode', 'control_plane', 'dsv41_tp4', 'asr', 'tts'],
      dedicated_elastic: false,
      preference_penalty_gb: 12,
      port_range_start: 8014,
      port_range_end: 8060,
      soft_wired_gb: 185,
      hard_wired_gb: 200,
      hardware: {
        arch: 'mlx',
        chip: 'Apple M3 Ultra',
        device_count: 1,
        total_mem_gb: 256,
        hbm_per_device_gb: 256,
        nvme_free_gb: 1620,
        roce_fabric_id: null,
        link_bandwidth_gbps: 80,
        supported_engines: ['dsv41-serve', 'qwen3-asr', 'qwen3-tts', 'lmkdn-edge'],
      },
      memory: {
        total_gb: 256,
        wired_gb: 146.8,
        active_gb: 28.4,
        inactive_gb: 26.2,
        free_gb: 48.6,
        speculative_gb: 6.0,
        free_reclaimable_gb: 80.8,
        compressor_gb: 1.8,
        page_size_bytes: 16384,
      },
      gpu_util_pct: 64.5,
      disk_models: [
        {
          model_id: 'DeepSeek-V4.1-Flash-1214',
          path: '/Users/Shared/models/DeepSeek-V4.1-Flash-1214-oQ4e-ngram-mtp',
          size_bytes: 109_521_666_048,
          format: 'mlx',
          context_window: 262_144,
          has_vision: true,
        },
        {
          model_id: 'Qwen3-ASR-1.7B',
          path: '/Users/Shared/models/qwen3-asr-1.7b',
          size_bytes: 3_650_722_201,
          format: 'mlx',
          context_window: null,
          has_vision: false,
        },
        {
          model_id: 'Qwen3-TTS-CustomVoice',
          path: '/Users/Shared/models/qwen3-tts-customvoice',
          size_bytes: 4_187_593_113,
          format: 'mlx',
          context_window: null,
          has_vision: false,
        },
      ],
      workers: [
        {
          worker_id: 'wk-dsv41-ms001',
          model_id: 'DeepSeek-V4.1-Flash-1214',
          port: 8013,
          pid: 18422,
          state: 'ready',
          rss_gb: 134.0,
          est_wired_gb: 136.5,
          active_slots: 4,
          started_at_ms: now - 172_800_000,
          last_used_ms: now - 90,
          pinned_ctxs: 4,
          health_url: 'http://10.0.10.1:8013/health',
          base_url: 'http://10.0.10.1:8013',
        },
        {
          worker_id: 'wk-asr-ms001',
          model_id: 'Qwen3-ASR-1.7B',
          port: 8021,
          pid: 18910,
          state: 'ready',
          rss_gb: 4.8,
          est_wired_gb: 5.2,
          active_slots: 2,
          started_at_ms: now - 172_800_000,
          last_used_ms: now - 320,
          pinned_ctxs: 0,
          health_url: 'http://10.0.10.1:8021/health',
          base_url: 'http://10.0.10.1:8021',
        },
        {
          worker_id: 'wk-tts-ms001',
          model_id: 'Qwen3-TTS-CustomVoice',
          port: 8022,
          pid: 22901,
          state: 'starting',
          rss_gb: 5.1,
          est_wired_gb: 5.1,
          active_slots: 0,
          started_at_ms: now - 12_000,
          last_used_ms: now - 12_000,
          pinned_ctxs: 0,
          health_url: 'http://10.0.10.1:8022/health',
          base_url: 'http://10.0.10.1:8022',
        },
      ],
      joined_at_ms: now - 172_800_000,
      last_heartbeat_ms: now - 400,
      heartbeat_ttl_ms: 15_000,
      dynamic: false,
    },
    {
      node_id: 'ms002',
      agent_url: 'http://10.0.10.2:8091',
      worker_host: '10.0.10.2',
      state: 'ready',
      roles: ['edge_decode', 'dsv41_tp4', 'ocr'],
      dedicated_elastic: false,
      preference_penalty_gb: 0,
      port_range_start: 8014,
      port_range_end: 8060,
      soft_wired_gb: 185,
      hard_wired_gb: 200,
      hardware: {
        arch: 'mlx',
        chip: 'Apple M3 Ultra',
        device_count: 1,
        total_mem_gb: 256,
        hbm_per_device_gb: 256,
        nvme_free_gb: 1890,
        roce_fabric_id: null,
        link_bandwidth_gbps: 80,
        supported_engines: ['dsv41-serve', 'ominix-ocr', 'lmkdn-edge'],
      },
      memory: {
        total_gb: 256,
        wired_gb: 131.4,
        active_gb: 22.1,
        inactive_gb: 30.4,
        free_gb: 66.8,
        speculative_gb: 5.3,
        free_reclaimable_gb: 102.5,
        compressor_gb: 1.1,
        page_size_bytes: 16384,
      },
      gpu_util_pct: 52.8,
      disk_models: [
        {
          model_id: 'DeepSeek-V4.1-Flash-1214',
          path: '/Users/Shared/models/DeepSeek-V4.1-Flash-1214-oQ4e-ngram-mtp',
          size_bytes: 109_521_666_048,
          format: 'mlx',
          context_window: 262_144,
          has_vision: true,
        },
        {
          model_id: 'OminiX-OCR-v2',
          path: '/Users/Shared/models/OminiX-OCR-v2',
          size_bytes: 14_495_514_624,
          format: 'mlx',
          context_window: 32_768,
          has_vision: true,
        },
      ],
      workers: [
        {
          worker_id: 'wk-dsv41-ms002',
          model_id: 'DeepSeek-V4.1-Flash-1214',
          port: 8013,
          pid: 15044,
          state: 'ready',
          rss_gb: 129.2,
          est_wired_gb: 131.4,
          active_slots: 4,
          started_at_ms: now - 172_800_000,
          last_used_ms: now - 110,
          pinned_ctxs: 3,
          health_url: 'http://10.0.10.2:8013/health',
          base_url: 'http://10.0.10.2:8013',
        },
      ],
      joined_at_ms: now - 172_800_000,
      last_heartbeat_ms: now - 520,
      heartbeat_ttl_ms: 15_000,
      dynamic: false,
    },
    {
      node_id: 'ms003',
      agent_url: 'http://10.0.10.3:8091',
      worker_host: '10.0.10.3',
      state: 'ready',
      roles: ['edge_decode', 'dsv41_tp4', 'realtime_h3'],
      dedicated_elastic: false,
      preference_penalty_gb: 0,
      port_range_start: 8014,
      port_range_end: 8060,
      soft_wired_gb: 185,
      hard_wired_gb: 200,
      hardware: {
        arch: 'mlx',
        chip: 'Apple M3 Ultra',
        device_count: 1,
        total_mem_gb: 256,
        hbm_per_device_gb: 256,
        nvme_free_gb: 1740,
        roce_fabric_id: null,
        link_bandwidth_gbps: 80,
        supported_engines: ['dsv41-serve', 'ominix-h3', 'lmkdn-edge'],
      },
      memory: {
        total_gb: 256,
        wired_gb: 149.2,
        active_gb: 26.0,
        inactive_gb: 24.4,
        free_gb: 50.8,
        speculative_gb: 5.6,
        free_reclaimable_gb: 80.8,
        compressor_gb: 1.4,
        page_size_bytes: 16384,
      },
      gpu_util_pct: 69.1,
      disk_models: [
        {
          model_id: 'DeepSeek-V4.1-Flash-1214',
          path: '/Users/Shared/models/DeepSeek-V4.1-Flash-1214-oQ4e-ngram-mtp',
          size_bytes: 109_521_666_048,
          format: 'mlx',
          context_window: 262_144,
          has_vision: true,
        },
        {
          model_id: 'OminiX-H3-Realtime',
          path: '/Users/Shared/models/OminiX-H3-Realtime',
          size_bytes: 19_327_352_832,
          format: 'mlx',
          context_window: 65_536,
          has_vision: false,
        },
      ],
      workers: [
        {
          worker_id: 'wk-dsv41-ms003',
          model_id: 'DeepSeek-V4.1-Flash-1214',
          port: 8013,
          pid: 16002,
          state: 'ready',
          rss_gb: 129.8,
          est_wired_gb: 131.0,
          active_slots: 4,
          started_at_ms: now - 172_800_000,
          last_used_ms: now - 105,
          pinned_ctxs: 3,
          health_url: 'http://10.0.10.3:8013/health',
          base_url: 'http://10.0.10.3:8013',
        },
        {
          worker_id: 'wk-h3-ms003',
          model_id: 'OminiX-H3-Realtime',
          port: 8031,
          pid: 17120,
          state: 'ready',
          rss_gb: 17.6,
          est_wired_gb: 18.2,
          active_slots: 3,
          started_at_ms: now - 72_000_000,
          last_used_ms: now - 40,
          pinned_ctxs: 2,
          health_url: 'http://10.0.10.3:8031/health',
          base_url: 'http://10.0.10.3:8031',
        },
      ],
      joined_at_ms: now - 172_800_000,
      last_heartbeat_ms: now - 480,
      heartbeat_ttl_ms: 15_000,
      dynamic: false,
    },
    {
      node_id: 'ms004',
      agent_url: 'http://10.0.10.4:8091',
      worker_host: '10.0.10.4',
      state: 'ready',
      roles: ['edge_decode', 'dsv41_tp4', 'elastic', 'qwen4'],
      dedicated_elastic: true,
      preference_penalty_gb: 0,
      port_range_start: 8014,
      port_range_end: 8060,
      soft_wired_gb: 185,
      hard_wired_gb: 200,
      hardware: {
        arch: 'mlx',
        chip: 'Apple M3 Ultra',
        device_count: 1,
        total_mem_gb: 256,
        hbm_per_device_gb: 256,
        nvme_free_gb: 1410,
        roce_fabric_id: null,
        link_bandwidth_gbps: 80,
        supported_engines: ['dsv41-serve', 'qwen4-serve', 'lmkdn-edge'],
      },
      memory: {
        total_gb: 256,
        wired_gb: 179.6, // Near soft safety floor 185 GiB -> visible anomaly for AIOps!
        active_gb: 29.5,
        inactive_gb: 15.8,
        free_gb: 25.4,
        speculative_gb: 5.7,
        free_reclaimable_gb: 46.9,
        compressor_gb: 2.9,
        page_size_bytes: 16384,
      },
      gpu_util_pct: 83.2,
      disk_models: [
        {
          model_id: 'DeepSeek-V4.1-Flash-1214',
          path: '/Users/Shared/models/DeepSeek-V4.1-Flash-1214-oQ4e-ngram-mtp',
          size_bytes: 109_521_666_048,
          format: 'mlx',
          context_window: 262_144,
          has_vision: true,
        },
        {
          model_id: 'Qwen4-35B-A3B',
          path: '/Users/Shared/models/Qwen4-35B-A3B-oQ4e-mtp',
          size_bytes: 23_622_320_128,
          format: 'mlx',
          context_window: 262_144,
          has_vision: false,
        },
        {
          model_id: 'OminiX-OCR-v2',
          path: '/Users/Shared/models/OminiX-OCR-v2',
          size_bytes: 14_495_514_624,
          format: 'mlx',
          context_window: 32_768,
          has_vision: true,
        },
      ],
      workers: [
        {
          worker_id: 'wk-dsv41-ms004',
          model_id: 'DeepSeek-V4.1-Flash-1214',
          port: 8013,
          pid: 14111,
          state: 'ready',
          rss_gb: 132.1,
          est_wired_gb: 134.8,
          active_slots: 4,
          started_at_ms: now - 172_800_000,
          last_used_ms: now - 95,
          pinned_ctxs: 3,
          health_url: 'http://10.0.10.4:8013/health',
          base_url: 'http://10.0.10.4:8013',
        },
        {
          worker_id: 'wk-qwen4-ms004',
          model_id: 'Qwen4-35B-A3B',
          port: 8034,
          pid: 21409,
          state: 'ready',
          rss_gb: 42.6,
          est_wired_gb: 44.8,
          active_slots: 5,
          started_at_ms: now - 14_400_000,
          last_used_ms: now - 60,
          pinned_ctxs: 2,
          health_url: 'http://10.0.10.4:8034/health',
          base_url: 'http://10.0.10.4:8034',
        },
      ],
      joined_at_ms: now - 172_800_000,
      last_heartbeat_ms: now - 610,
      heartbeat_ttl_ms: 15_000,
      dynamic: false,
    },
    // ── NVIDIA CUDA Pool ──
    {
      node_id: 'cuda-h100-01',
      agent_url: 'http://10.20.4.18:8090',
      worker_host: '10.20.4.18',
      state: 'ready',
      roles: ['colocated', 'cuda', 'elastic'],
      dedicated_elastic: true,
      preference_penalty_gb: 0,
      port_range_start: 8100,
      port_range_end: 8200,
      soft_wired_gb: 560,
      hard_wired_gb: 610,
      hardware: {
        arch: 'cuda',
        chip: '8× NVIDIA H100 SXM5',
        device_count: 8,
        total_mem_gb: 640,
        hbm_per_device_gb: 80,
        nvme_free_gb: 7120,
        roce_fabric_id: null,
        link_bandwidth_gbps: 100,
        supported_engines: ['ominix-cuda', 'sglang', 'lmkdn-origin'],
      },
      memory: {
        total_gb: 640,
        wired_gb: 218.5,
        active_gb: 44.2,
        inactive_gb: 28.0,
        free_gb: 349.3,
        speculative_gb: 12.1,
        free_reclaimable_gb: 389.4,
        compressor_gb: 0,
        page_size_bytes: 4096,
      },
      gpu_util_pct: 47.3,
      disk_models: [
        {
          model_id: 'Qwen4-35B-A3B',
          path: '/nvme/models/Qwen4-35B-A3B',
          size_bytes: 23_622_320_128,
          format: 'safetensors',
          context_window: 262_144,
          has_vision: false,
        },
        {
          model_id: 'OminiX-OCR-v2',
          path: '/nvme/models/OminiX-OCR-v2',
          size_bytes: 14_495_514_624,
          format: 'safetensors',
          context_window: 32_768,
          has_vision: true,
        },
      ],
      workers: [
        {
          worker_id: 'wk-qwen4-cuda01',
          model_id: 'Qwen4-35B-A3B',
          port: 8101,
          pid: 9921,
          state: 'ready',
          rss_gb: 54.0,
          est_wired_gb: 56.2,
          active_slots: 3,
          started_at_ms: now - 36_000_000,
          last_used_ms: now - 280,
          pinned_ctxs: 1,
          health_url: 'http://10.20.4.18:8101/health',
          base_url: 'http://10.20.4.18:8101',
        },
      ],
      joined_at_ms: now - 36_000_000,
      last_heartbeat_ms: now - 540,
      heartbeat_ttl_ms: 15_000,
      dynamic: true,
    },
  ];

  const links: InterNodeLink[] = [
    {
      from_node: 'bms-910b1-01',
      to_node: 'bms-910b1-02',
      rtt_ms: 0.04,
      bandwidth_gbps: 1476.8,
      packet_loss_pct: 0.0,
      measured_at_ms: now - 1000,
      label: '184.6 GB/s RoCE',
    },
    {
      from_node: 'bms-910b2-01',
      to_node: 'bms-910b2-02',
      rtt_ms: 0.05,
      bandwidth_gbps: 1476.8,
      packet_loss_pct: 0.0,
      measured_at_ms: now - 1000,
      label: '184.6 GB/s RoCE',
    },
    {
      from_node: 'bms-910b1-01',
      to_node: 'ms001',
      rtt_ms: 0.82,
      bandwidth_gbps: 9.48,
      packet_loss_pct: 0.0,
      measured_at_ms: now - 1000,
      label: '10GbE LAN',
    },
    {
      from_node: 'bms-910b2-01',
      to_node: 'ms004',
      rtt_ms: 0.94,
      bandwidth_gbps: 9.36,
      packet_loss_pct: 0.01,
      measured_at_ms: now - 1000,
      label: '10GbE LAN',
    },
    {
      from_node: 'ms001',
      to_node: 'ms002',
      rtt_ms: 0.09,
      bandwidth_gbps: 76.4,
      packet_loss_pct: 0.0,
      measured_at_ms: now - 1000,
      label: 'TB5 Mesh',
    },
    {
      from_node: 'ms002',
      to_node: 'ms003',
      rtt_ms: 0.09,
      bandwidth_gbps: 77.1,
      packet_loss_pct: 0.0,
      measured_at_ms: now - 1000,
      label: 'TB5 Mesh',
    },
    {
      from_node: 'ms003',
      to_node: 'ms004',
      rtt_ms: 0.1,
      bandwidth_gbps: 75.8,
      packet_loss_pct: 0.0,
      measured_at_ms: now - 1000,
      label: 'TB5 Mesh',
    },
    {
      from_node: 'cuda-h100-01',
      to_node: 'ms001',
      rtt_ms: 14.2,
      bandwidth_gbps: 4.8,
      packet_loss_pct: 0.02,
      measured_at_ms: now - 1000,
      label: 'WAN Tunnel',
    },
    {
      from_node: 'bms-910b1-01',
      to_node: 'l3-r2-shield',
      rtt_ms: 18.6,
      bandwidth_gbps: 3.6,
      packet_loss_pct: 0.0,
      measured_at_ms: now - 1000,
      label: 'WAN · S3/R2',
    },
    {
      from_node: 'ms001',
      to_node: 'l3-r2-shield',
      rtt_ms: 21.4,
      bandwidth_gbps: 2.9,
      packet_loss_pct: 0.0,
      measured_at_ms: now - 1000,
      label: 'WAN · S3/R2',
    },
  ];

  const topology: TopologySnapshot = {
    api_version: 'v1',
    cluster_epoch: 42,
    ts_ms: now,
    nodes,
    pods: rebuildPodsFromNodes(nodes),
    links,
  };

  const models: ModelCatalogEntry[] = [
    {
      model_id: 'DeepSeek-V4.1-Flash-1214',
      display_name: 'DeepSeek-V4.1-Flash-1214 + Vision',
      aliases: ['deepseek-chat', 'dsv41-flash'],
      owned_by: 'ominix-cluster',
      modality: 'vlm',
      latency_class: 'interactive',
      vision: true,
      input_modalities: ['text', 'image'],
      output_modalities: ['text'],
      context_window: 262_144,
      max_output_tokens: 65_536,
      kdn_profile_id: 'dsv41-mla-swa128-fp4',
      memory_footprint_gb: 368.0,
      supported_arch: ['ascend', 'mlx'],
      min_devices: 4,
      qos_reserved: false,
      endpoints: ['/v1/chat/completions', '/v1/responses', '/v1/files', '/v1/oasp/ws'],
      state: 'ready',
      replicas: 2,
      max_replicas: 3,
      pinned: true,
      local_in_process: false,
      disk_nodes: ['bms-910b1-01', 'bms-910b1-02', 'bms-910b2-01', 'ms001', 'ms002', 'ms003', 'ms004'],
      topology: {
        dp_size: 2,
        tp_size: 4,
        ep_size: 16,
        nnodes: 2,
        local_world_size: 8,
        mode_name: 'EP16+TP4-Hybrid',
        roce_fabric_id: 'roce-910b1-ep16',
      },
    },
    {
      model_id: 'Mistral-5-Flash-422B',
      display_name: 'Mistral 5 Flash 422B',
      aliases: ['mistral-5-flash', 'nemochonk-422b'],
      owned_by: 'ominix-cluster',
      modality: 'llm',
      latency_class: 'interactive',
      vision: false,
      input_modalities: ['text'],
      output_modalities: ['text'],
      context_window: 262_144,
      max_output_tokens: 32_768,
      kdn_profile_id: 'mistral5-gqa-fp4',
      memory_footprint_gb: 292.0,
      supported_arch: ['ascend'],
      min_devices: 16,
      qos_reserved: false,
      endpoints: ['/v1/chat/completions', '/v1/responses', '/v1/oasp/ws'],
      state: 'ready',
      replicas: 1,
      max_replicas: 2,
      pinned: false,
      local_in_process: false,
      disk_nodes: ['bms-910b1-01', 'bms-910b1-02', 'bms-910b2-01', 'bms-910b2-02'],
      topology: {
        dp_size: 2,
        tp_size: 8,
        ep_size: 16,
        nnodes: 2,
        local_world_size: 8,
        mode_name: 'EP16-DP2',
        roce_fabric_id: 'roce-910b2-ep16',
      },
    },
    {
      model_id: 'Qwen4-35B-A3B',
      display_name: 'Qwen4-35B-A3B',
      aliases: ['qwen4-38b', 'Qwen4-35B-A3B-oQ4e-mtp'],
      owned_by: 'ominix-cluster',
      modality: 'llm',
      latency_class: 'interactive',
      vision: false,
      input_modalities: ['text'],
      output_modalities: ['text'],
      context_window: 262_144,
      max_output_tokens: 32_768,
      kdn_profile_id: 'qwen4-moe-mxfp4',
      memory_footprint_gb: 44.8,
      supported_arch: ['mlx', 'cuda'],
      min_devices: 1,
      qos_reserved: false,
      endpoints: ['/v1/chat/completions', '/v1/responses', '/v1/oasp/ws'],
      state: 'ready',
      replicas: 2,
      max_replicas: 4,
      pinned: false,
      local_in_process: false,
      disk_nodes: ['ms004', 'cuda-h100-01'],
      topology: { dp_size: 1, tp_size: 1, ep_size: 1, nnodes: 1, local_world_size: 1 },
    },
    {
      model_id: 'OminiX-H3-Realtime',
      display_name: 'OminiX-H3 Realtime Duplex',
      aliases: ['ominix-h3', 'h3-voice'],
      owned_by: 'ominix-cluster',
      modality: 'realtime_h3',
      latency_class: 'realtime',
      vision: false,
      input_modalities: ['audio', 'text'],
      output_modalities: ['audio', 'text'],
      context_window: 65_536,
      max_output_tokens: 8_192,
      kdn_profile_id: 'h3-duplex-l1-pin',
      memory_footprint_gb: 18.2,
      supported_arch: ['mlx', 'cuda'],
      min_devices: 1,
      qos_reserved: true,
      endpoints: ['/v1/realtime', '/v1/oasp/ws'],
      state: 'ready',
      replicas: 1,
      max_replicas: 2,
      pinned: true,
      local_in_process: false,
      disk_nodes: ['ms003'],
      topology: { dp_size: 1, tp_size: 1, ep_size: 1, nnodes: 1, local_world_size: 1 },
    },
    {
      model_id: 'Qwen3-ASR-1.7B',
      display_name: 'Qwen3-ASR 1.7B Streaming',
      aliases: ['qwen3-asr'],
      owned_by: 'local',
      modality: 'asr',
      latency_class: 'realtime',
      vision: false,
      input_modalities: ['audio'],
      output_modalities: ['text'],
      context_window: null,
      max_output_tokens: null,
      kdn_profile_id: null,
      memory_footprint_gb: 5.2,
      supported_arch: ['mlx', 'cpu'],
      min_devices: 1,
      qos_reserved: true,
      endpoints: ['/v1/audio/transcriptions', '/v1/audio/asr/qwen3', '/v1/oasp/ws'],
      state: 'ready',
      replicas: 1,
      max_replicas: 2,
      pinned: true,
      local_in_process: true,
      disk_nodes: ['ms001'],
      topology: { dp_size: 1, tp_size: 1, ep_size: 1, nnodes: 1, local_world_size: 1 },
    },
    {
      model_id: 'Qwen3-TTS-CustomVoice',
      display_name: 'Qwen3-TTS CustomVoice',
      aliases: ['qwen3-tts-customvoice', 'qwen3-tts-base'],
      owned_by: 'local',
      modality: 'tts',
      latency_class: 'realtime',
      vision: false,
      input_modalities: ['text'],
      output_modalities: ['audio'],
      context_window: null,
      max_output_tokens: null,
      kdn_profile_id: null,
      memory_footprint_gb: 5.1,
      supported_arch: ['mlx'],
      min_devices: 1,
      qos_reserved: true,
      endpoints: ['/v1/audio/speech', '/v1/audio/tts/qwen3', '/ws/v1/tts', '/v1/oasp/ws'],
      state: 'warming',
      replicas: 0,
      max_replicas: 2,
      pinned: false,
      local_in_process: true,
      disk_nodes: ['ms001'],
      topology: { dp_size: 1, tp_size: 1, ep_size: 1, nnodes: 1, local_world_size: 1 },
    },
    {
      model_id: 'OminiX-OCR-v2',
      display_name: 'OminiX-OCR Document Vision',
      aliases: ['ocr', 'doc-ocr'],
      owned_by: 'ominix-cluster',
      modality: 'ocr',
      latency_class: 'batch',
      vision: true,
      input_modalities: ['text', 'image'],
      output_modalities: ['text'],
      context_window: 32_768,
      max_output_tokens: 16_384,
      kdn_profile_id: 'ocr-vit-l2',
      memory_footprint_gb: 14.5,
      supported_arch: ['mlx', 'cuda'],
      min_devices: 1,
      qos_reserved: false,
      endpoints: ['/v1/chat/completions', '/v1/vlm/completions', '/v1/files'],
      state: 'cold',
      replicas: 0,
      max_replicas: 2,
      pinned: false,
      local_in_process: false,
      disk_nodes: ['ms002', 'ms004', 'cuda-h100-01'],
      topology: { dp_size: 1, tp_size: 1, ep_size: 1, nnodes: 1, local_world_size: 1 },
    },
  ];

  const replicas: KdnReplicaSnapshot[] = [
    {
      replica_id: 'rep-910b1-dsv41-ep16',
      node_id: 'bms-910b1-01',
      base_url: 'http://192.168.23.132:8013',
      models: ['DeepSeek-V4.1-Flash-1214'],
      engine: 'dsv41-ascend-serve',
      arch: 'ascend',
      role: 'origin_prefill',
      healthy: true,
      draining: false,
      vision: true,
      oasp_native: true,
      active_slots: 11,
      max_slots: 32,
      waiting_count: 1,
      latency_ms: 14,
      last_health_ms: now - 400,
      consecutive_failures: 0,
      prefix_hits: 14_820,
      context_window: 262_144,
      max_output_tokens: 65_536,
      topology: { dp_size: 2, tp_size: 8, ep_size: 16, nnodes: 2, local_world_size: 8, mode_name: 'EP16-Origin' },
      kdn_tcp_addr: '192.168.23.132:19001',
      kv_entries: 4_120,
      kv_ram_entries: 2_840,
      kv_disk_entries: 6_210,
      kv_l3_entries: 1_940,
      kv_epoch: 1208,
    },
    {
      replica_id: 'rep-910b2-mistral5-ep16',
      node_id: 'bms-910b2-01',
      base_url: 'http://192.168.24.101:8020',
      models: ['Mistral-5-Flash-422B'],
      engine: 'mistral5-ascend',
      arch: 'ascend',
      role: 'origin_prefill',
      healthy: true,
      draining: false,
      vision: false,
      oasp_native: true,
      active_slots: 6,
      max_slots: 24,
      waiting_count: 0,
      latency_ms: 18,
      last_health_ms: now - 450,
      consecutive_failures: 0,
      prefix_hits: 6_190,
      context_window: 262_144,
      max_output_tokens: 32_768,
      topology: { dp_size: 2, tp_size: 8, ep_size: 16, nnodes: 2, local_world_size: 8, mode_name: 'EP16-DP2' },
      kdn_tcp_addr: '192.168.24.101:19002',
      kv_entries: 2_680,
      kv_ram_entries: 1_910,
      kv_disk_entries: 3_420,
      kv_l3_entries: 1_120,
      kv_epoch: 874,
    },
    {
      replica_id: 'rep-mlx-dsv41-tp4',
      node_id: 'ms001',
      base_url: 'http://10.0.10.1:8013',
      models: ['DeepSeek-V4.1-Flash-1214'],
      engine: 'dsv41-serve-mlx',
      arch: 'mlx',
      role: 'edge_decode',
      healthy: true,
      draining: false,
      vision: true,
      oasp_native: true,
      active_slots: 4,
      max_slots: 12,
      waiting_count: 0,
      latency_ms: 6,
      last_health_ms: now - 300,
      consecutive_failures: 0,
      prefix_hits: 9_440,
      context_window: 262_144,
      max_output_tokens: 65_536,
      topology: { dp_size: 1, tp_size: 4, ep_size: 1, nnodes: 4, local_world_size: 1, mode_name: 'TP4-TB5-Edge' },
      kdn_tcp_addr: '10.0.10.1:19011',
      kv_entries: 3_190,
      kv_ram_entries: 1_840,
      kv_disk_entries: 4_110,
      kv_l3_entries: 1_940,
      kv_epoch: 1208,
    },
    {
      replica_id: 'rep-mlx-qwen4-ms004',
      node_id: 'ms004',
      base_url: 'http://10.0.10.4:8034',
      models: ['Qwen4-35B-A3B'],
      engine: 'qwen4-serve-mlx',
      arch: 'mlx',
      role: 'edge_decode',
      healthy: true,
      draining: false,
      vision: false,
      oasp_native: true,
      active_slots: 5,
      max_slots: 8,
      waiting_count: 1,
      latency_ms: 8,
      last_health_ms: now - 350,
      consecutive_failures: 0,
      prefix_hits: 5_320,
      context_window: 262_144,
      max_output_tokens: 32_768,
      topology: { dp_size: 1, tp_size: 1, ep_size: 1, nnodes: 1, local_world_size: 1 },
      kdn_tcp_addr: '10.0.10.4:19014',
      kv_entries: 1_640,
      kv_ram_entries: 980,
      kv_disk_entries: 2_190,
      kv_l3_entries: 680,
      kv_epoch: 512,
    },
    {
      replica_id: 'rep-cuda-qwen4-h100',
      node_id: 'cuda-h100-01',
      base_url: 'http://10.20.4.18:8101',
      models: ['Qwen4-35B-A3B'],
      engine: 'ominix-cuda-sglang',
      arch: 'cuda',
      role: 'colocated',
      healthy: true,
      draining: false,
      vision: false,
      oasp_native: true,
      active_slots: 3,
      max_slots: 16,
      waiting_count: 0,
      latency_ms: 19,
      last_health_ms: now - 480,
      consecutive_failures: 0,
      prefix_hits: 2_890,
      context_window: 262_144,
      max_output_tokens: 32_768,
      topology: { dp_size: 1, tp_size: 4, ep_size: 1, nnodes: 1, local_world_size: 4 },
      kdn_tcp_addr: '10.20.4.18:19020',
      kv_entries: 1_410,
      kv_ram_entries: 760,
      kv_disk_entries: 1_850,
      kv_l3_entries: 680,
      kv_epoch: 512,
    },
    {
      replica_id: 'rep-mlx-h3-ms003',
      node_id: 'ms003',
      base_url: 'http://10.0.10.3:8031',
      models: ['OminiX-H3-Realtime'],
      engine: 'ominix-h3-duplex',
      arch: 'mlx',
      role: 'edge_decode',
      healthy: true,
      draining: false,
      vision: false,
      oasp_native: true,
      active_slots: 3,
      max_slots: 8,
      waiting_count: 0,
      latency_ms: 4,
      last_health_ms: now - 250,
      consecutive_failures: 0,
      prefix_hits: 1_920,
      context_window: 65_536,
      max_output_tokens: 8_192,
      topology: { dp_size: 1, tp_size: 1, ep_size: 1, nnodes: 1, local_world_size: 1 },
      kdn_tcp_addr: null,
      kv_entries: 640,
      kv_ram_entries: 420,
      kv_disk_entries: 0,
      kv_l3_entries: 0,
      kv_epoch: 311,
    },
  ];

  const routerMetrics: KdnRouterMetrics = {
    total_routed: 48_920,
    total_kv_directory_hits: 37_610,
    total_hrw_affinity_hits: 7_480,
    total_unhealthy_exclusions: 14,
    total_origin_prefill_offloads: 4_185,
  };

  const dataPlane: KdnDataPlaneMetrics = {
    prefill_offload_decisions_total: 4_185,
    prefill_local_edge_decisions_total: 12_940,
    prefill_offloads_succeeded_total: 4_161,
    prefill_fallbacks_colocated_total: 24,
    policy_full_lossless_total: 612,
    policy_elide_swa_tail_total: 3_118,
    policy_asymmetric_wan_total: 455,
    swa_recompute_hints_total: 3_118,
    swa_recompute_tokens_total: 399_104,
    kdn_chunks_transferred_total: 68_420,
    kdn_chunks_deduplicated_total: 24_910,
    kdn_wire_bytes_transferred_total: 418_759_311_360, // ~390 GiB wire
    kdn_raw_bytes_before_compression_total: 1_784_022_040_576, // ~1.66 TiB raw (4.26x compression)
    kdn_compression_bytes_saved_total: 1_365_262_729_216,
    l1_hits_total: 29_420,
    l15_hits_total: 9_840,
    l2_hits_total: 4_910,
    l3_hits_total: 2_380,
    kv_misses_total: 2_370,
    local_tiered_store: {
      hits_l15: 9_840,
      hits_l2: 4_910,
      hits_l3: 2_380,
      misses: 2_370,
    },
  };

  const series: TelemetryTimeSeriesPoint[] = Array.from({ length: 30 }, (_, idx) => {
    const t = now - (29 - idx) * 2000;
    const wave = Math.sin(idx * 0.45);
    const wave2 = Math.cos(idx * 0.32);
    return {
      ts_ms: t,
      ttft_p50_ms: Number((142 + wave * 12).toFixed(1)),
      ttft_p95_ms: Number((318 + wave * 28 + Math.max(0, wave2) * 18).toFixed(1)),
      ttft_p99_ms: Number((486 + wave * 42 + (idx === 23 ? 65 : 0)).toFixed(1)),
      itl_p50_ms: Number((14.2 + wave2 * 1.1).toFixed(1)),
      itl_p95_ms: Number((22.4 + wave * 2.1).toFixed(1)),
      itl_p99_ms: Number((31.8 + wave2 * 3.4).toFixed(1)),
      e2e_p50_s: Number((2.4 + wave * 0.22).toFixed(2)),
      e2e_p95_s: Number((5.1 + wave2 * 0.45).toFixed(2)),
      e2e_p99_s: Number((7.8 + wave * 0.62).toFixed(2)),
      dspark_tok_per_step: Number((3.42 + wave * 0.19).toFixed(2)),
      apc_prefix_hit_pct: Number((86.4 + wave2 * 3.1).toFixed(1)),
      kdn_transfer_mbps: Number((6480 + wave * 640).toFixed(0)),
      swa_recompute_ms: Number((11.4 + wave2 * 1.6).toFixed(1)),
      pin_occupancy_pct: Number((34.2 + wave * 2.4).toFixed(1)),
    };
  });

  const traces: OaspSessionTrace[] = [
    {
      session_id: 'sess_octos_09f2a1',
      ctx_id: 'ctx_repo_arch_441',
      group_id: 'grp_fanout_88a',
      group_policy: 'quorum',
      principal: 'octos-coding-agent',
      model: 'DeepSeek-V4.1-Flash-1214',
      priority: 180,
      pinned: true,
      state: 'running',
      apc_hit_pct: 93.8,
      dspark_tok_per_step: 3.68,
      total_ttft_ms: 164,
      avg_itl_ms: 13.8,
      e2e_ms: 3_420,
      error_reason: null,
      updated_at_ms: now - 1_200,
      turns: [
        {
          turn: 1,
          role: 'prefill',
          ttft_ms: 292,
          itl_ms: 14.1,
          prompt_tokens: 48_120,
          cached_tokens: 44_980,
          output_tokens: 412,
          kdn_tier: 'L1.5',
          origin_node: 'bms-910b1-01',
          decode_node: 'ms001',
          dspark_accept: 3.54,
          tool_wait_ms: 0,
          status: 'ok',
        },
        {
          turn: 2,
          role: 'tool_wait',
          ttft_ms: 94,
          itl_ms: 13.4,
          prompt_tokens: 51_840,
          cached_tokens: 49_210,
          output_tokens: 684,
          kdn_tier: 'L1',
          origin_node: 'bms-910b1-01',
          decode_node: 'ms001',
          dspark_accept: 3.81,
          tool_wait_ms: 1_140,
          status: 'ok',
        },
        {
          turn: 3,
          role: 'fork',
          ttft_ms: 108,
          itl_ms: 13.9,
          prompt_tokens: 53_120,
          cached_tokens: 50_600,
          output_tokens: 390,
          kdn_tier: 'L1',
          origin_node: 'bms-910b1-01',
          decode_node: 'ms001',
          dspark_accept: 3.69,
          tool_wait_ms: 420,
          status: 'ok',
        },
      ],
    },
    {
      session_id: 'sess_voice_h3_7c1',
      ctx_id: 'ctx_duplex_live_12',
      group_id: null,
      group_policy: null,
      principal: 'realtime-voice-gw',
      model: 'OminiX-H3-Realtime',
      priority: 240,
      pinned: true,
      state: 'running',
      apc_hit_pct: 97.1,
      dspark_tok_per_step: 2.94,
      total_ttft_ms: 34,
      avg_itl_ms: 8.6,
      e2e_ms: 612,
      error_reason: null,
      updated_at_ms: now - 400,
      turns: [
        {
          turn: 1,
          role: 'decode',
          ttft_ms: 34,
          itl_ms: 8.6,
          prompt_tokens: 4_096,
          cached_tokens: 3_977,
          output_tokens: 128,
          kdn_tier: 'L1',
          decode_node: 'ms003',
          dspark_accept: 2.94,
          tool_wait_ms: 0,
          status: 'ok',
        },
      ],
    },
    {
      session_id: 'sess_eval_m5_b02',
      ctx_id: 'ctx_longdoc_182k',
      group_id: 'grp_race_verifier_11',
      group_policy: 'race',
      principal: 'research-pipeline',
      model: 'Mistral-5-Flash-422B',
      priority: 120,
      pinned: false,
      state: 'completed',
      apc_hit_pct: 79.4,
      dspark_tok_per_step: 3.21,
      total_ttft_ms: 448,
      avg_itl_ms: 19.2,
      e2e_ms: 6_840,
      error_reason: null,
      updated_at_ms: now - 8_400,
      turns: [
        {
          turn: 1,
          role: 'prefill',
          ttft_ms: 612,
          itl_ms: 19.8,
          prompt_tokens: 142_000,
          cached_tokens: 108_400,
          output_tokens: 820,
          kdn_tier: 'L3',
          origin_node: 'bms-910b2-01',
          decode_node: 'bms-910b2-01',
          dspark_accept: 3.12,
          tool_wait_ms: 0,
          status: 'ok',
        },
        {
          turn: 2,
          role: 'decode',
          ttft_ms: 284,
          itl_ms: 18.6,
          prompt_tokens: 143_200,
          cached_tokens: 121_000,
          output_tokens: 512,
          kdn_tier: 'L2',
          origin_node: 'bms-910b2-01',
          decode_node: 'bms-910b2-01',
          dspark_accept: 3.3,
          tool_wait_ms: 0,
          status: 'ok',
        },
      ],
    },
    {
      session_id: 'sess_ops_triage_409',
      ctx_id: 'ctx_opsloop_ms004',
      group_id: 'grp_all_diag_04',
      group_policy: 'all',
      principal: 'octos-opsloop',
      model: 'Qwen4-35B-A3B',
      priority: 190,
      pinned: true,
      state: 'tool_wait',
      apc_hit_pct: 89.2,
      dspark_tok_per_step: 3.45,
      total_ttft_ms: 118,
      avg_itl_ms: 11.4,
      e2e_ms: 1_940,
      error_reason: null,
      updated_at_ms: now - 3_200,
      turns: [
        {
          turn: 1,
          role: 'prefill',
          ttft_ms: 132,
          itl_ms: 11.6,
          prompt_tokens: 18_400,
          cached_tokens: 16_120,
          output_tokens: 248,
          kdn_tier: 'L1',
          decode_node: 'ms004',
          dspark_accept: 3.41,
          tool_wait_ms: 0,
          status: 'ok',
        },
        {
          turn: 2,
          role: 'tool_wait',
          ttft_ms: 104,
          itl_ms: 11.2,
          prompt_tokens: 19_800,
          cached_tokens: 17_950,
          output_tokens: 192,
          kdn_tier: 'L1',
          decode_node: 'ms004',
          dspark_accept: 3.49,
          tool_wait_ms: 860,
          status: 'ok',
        },
      ],
    },
    {
      session_id: 'sess_batch_vision_29',
      ctx_id: 'ctx_vlm_scan_902',
      group_id: 'grp_fanout_88a',
      group_policy: 'quorum',
      principal: 'doc-ingest-batch',
      model: 'DeepSeek-V4.1-Flash-1214',
      priority: 40,
      pinned: false,
      state: 'preempted',
      apc_hit_pct: 61.5,
      dspark_tok_per_step: 2.74,
      total_ttft_ms: 534,
      avg_itl_ms: 24.9,
      e2e_ms: 8_120,
      error_reason: 'preempted_unrecoverable: ms004 wired memory pressure (179.6 GiB / 185 GiB soft cap)',
      updated_at_ms: now - 24_000,
      turns: [
        {
          turn: 1,
          role: 'prefill',
          ttft_ms: 534,
          itl_ms: 24.9,
          prompt_tokens: 96_400,
          cached_tokens: 59_280,
          output_tokens: 140,
          kdn_tier: 'L2',
          origin_node: 'bms-910b1-01',
          decode_node: 'ms004',
          dspark_accept: 2.74,
          tool_wait_ms: 0,
          status: 'preempted',
        },
      ],
    },
  ];

  const incidents: OpsIncident[] = [
    {
      incident_id: 'inc_41',
      kind: 'wired_memory_pressure',
      severity: 'warning',
      status: 'mitigating',
      target: 'ms004',
      summary:
        "Node 'ms004' wired memory 179.6 GiB exceeds threshold 175.0 GiB (free reclaimable 46.9 GiB)",
      diagnosis:
        'Co-located DeepSeek-V4.1 TP4 shard (134.8 GiB) + Qwen4-35B-A3B elastic worker (44.8 GiB) pushed wired memory above 175 GiB warning guardrail. Recommend idle eviction sweep or operator-approved drain of ms004 elastic slot.',
      model_used: 'Qwen4-35B-A3B-oQ4e-mtp',
      created_at_ms: now - 240_000,
      updated_at_ms: now - 30_000,
      timeline: [
        {
          ts_ms: now - 240_000,
          phase: 'detect',
          summary: "Node 'ms004' wired memory 179.6 GiB crossed 175.0 GiB threshold",
        },
        {
          ts_ms: now - 228_000,
          phase: 'diagnose',
          summary:
            '[octos-cli/openai / Qwen4-35B-A3B-oQ4e-mtp] Co-located TP4 shard + Qwen4 elastic replica left 5.4 GiB below soft cap (185 GiB).',
        },
        {
          ts_ms: now - 222_000,
          phase: 'plan',
          summary: 'Planned 2 action(s): node.inspect_hardware, node.drain_and_leave',
        },
        {
          ts_ms: now - 218_000,
          phase: 'act',
          summary: "tool 'node.inspect_hardware' -> status=executed (reclaimable=46.9 GiB, 2 pinned ctxs)",
        },
        {
          ts_ms: now - 215_000,
          phase: 'propose',
          summary: "tool 'node.drain_and_leave' -> status=approval_required (queued apr_91)",
        },
        {
          ts_ms: now - 30_000,
          phase: 'verify',
          summary: "Verified: anomaly 'wired_memory_pressure' on 'ms004' still active (pending_approvals=true)",
        },
      ],
    },
    {
      incident_id: 'inc_38',
      kind: 'interconnect_packet_loss',
      severity: 'critical',
      status: 'resolved',
      target: 'bms-910b2-01->ms004',
      summary: 'Link bms-910b2-01 -> ms004 reported 1.42% packet loss spike during 142K KDN transfer',
      diagnosis:
        'Transient 10GbE ToR buffer microburst during concurrent LMKDN001 chunk push; shifted policy to ElideSwaTailLossless and verified loss dropped to 0.01%.',
      model_used: 'DeepSeek-V4.1-Flash-1214-oQ4e-ngram-mtp',
      created_at_ms: now - 3_900_000,
      updated_at_ms: now - 3_620_000,
      timeline: [
        { ts_ms: now - 3_900_000, phase: 'detect', summary: 'Packet loss 1.42% on bms-910b2-01->ms004' },
        {
          ts_ms: now - 3_860_000,
          phase: 'diagnose',
          summary: '[octos-cli/openai / DeepSeek-V4.1-Flash] Escalated critical link microburst during KDN push',
        },
        { ts_ms: now - 3_840_000, phase: 'plan', summary: 'Planned 1 action(s): kdn.directory' },
        { ts_ms: now - 3_820_000, phase: 'act', summary: "tool 'kdn.directory' -> status=executed" },
        { ts_ms: now - 3_680_000, phase: 'verify', summary: 'Verified: packet loss returned to 0.01%, RTT 0.94ms' },
        {
          ts_ms: now - 3_620_000,
          phase: 'postmortem',
          summary:
            'Incident inc_38 resolved via DeepSeek-V4.1-Flash escalation; KDN chunk pacing and ElideSwaTailLossless kept P99 within SLA.',
        },
      ],
    },
  ];

  const approvals: OpsApproval[] = [
    {
      approval_id: 'apr_91',
      tool: 'node.drain_and_leave',
      tier: 'tier2_approval_required',
      args: { node_id: 'ms004', force: false },
      requested_by: 'octos-cli/openai:Qwen4-35B-A3B-oQ4e-mtp',
      impact_summary:
        "Drains managed elastic workers (Qwen4-35B-A3B, 5 active slots) from 'ms004' and removes node from cluster routing to eliminate wired memory pressure (179.6 GiB).",
      rollback_plan:
        'Re-join ms004 via POST /v1/cluster/nodes/join or restart ominix-node daemon; Qwen4 traffic fails over cleanly to cuda-h100-01.',
      status: 'pending',
      created_at_ms: now - 215_000,
    },
    {
      approval_id: 'apr_92',
      tool: 'cluster.switch_mode',
      tier: 'tier2_approval_required',
      args: { mode: 'mode_b' },
      requested_by: 'octos-cli/openai:DeepSeek-V4.1-Flash-1214',
      impact_summary:
        "Switches cluster scheduling topology mode to 'mode_b' (reallocating elastic edge slots for sustained evening coding fan-out traffic).",
      rollback_plan: 'Invoke cluster.switch_mode with previous mode (mode_a).',
      status: 'pending',
      created_at_ms: now - 95_000,
    },
  ];

  const audit: AuditEntry[] = [
    {
      audit_id: 'aud_205',
      ts_ms: now - 95_000,
      actor: 'octos-cli/openai:DeepSeek-V4.1-Flash-1214',
      tool: 'cluster.switch_mode',
      tier: 'tier2_approval_required',
      dry_run: false,
      args: { mode: 'mode_b' },
      outcome: 'approval_required',
      detail: { approval_id: 'apr_92' },
    },
    {
      audit_id: 'aud_204',
      ts_ms: now - 215_000,
      actor: 'octos-cli/openai:Qwen4-35B-A3B-oQ4e-mtp',
      tool: 'node.drain_and_leave',
      tier: 'tier2_approval_required',
      dry_run: false,
      args: { node_id: 'ms004', force: false },
      outcome: 'approval_required',
      detail: { approval_id: 'apr_91' },
    },
    {
      audit_id: 'aud_203',
      ts_ms: now - 218_000,
      actor: 'octos-cli/openai:Qwen4-35B-A3B-oQ4e-mtp',
      tool: 'node.inspect_hardware',
      tier: 'tier0_read_only',
      dry_run: false,
      args: { node_id: 'ms004' },
      outcome: 'executed',
      detail: { wired_gb: 179.6, soft_wired_gb: 185, free_reclaimable_gb: 46.9 },
    },
    {
      audit_id: 'aud_202',
      ts_ms: now - 640_000,
      actor: 'dashboard',
      tool: 'model.load_on_node',
      tier: 'tier1_self_heal',
      dry_run: false,
      args: { model_id: 'Qwen3-TTS-CustomVoice', node_id: 'ms001' },
      outcome: 'executed',
      detail: { state: 'warming', coalesced: false },
    },
  ];

  const telemetry = buildTelemetrySnapshot(topology, replicas, routerMetrics, dataPlane, traces);

  const manifest: OpsVersionManifest = {
    api_version: 'v1',
    service: 'ominix-api',
    version: '2.0.0-sim',
    cluster_epoch: topology.cluster_epoch,
    ops_loop: {
      runtime: 'octos',
      octos_bin: '/Users/ms001/.local/bin/octos',
      octos_api_type: 'openai',
      enabled: true,
      primary_model: 'Qwen4-35B-A3B-oQ4e-mtp',
      escalation_model: 'DeepSeek-V4.1-Flash-1214-oQ4e-ngram-mtp',
      auto_heal_tier1: true,
      oasp_socket: 'unix://~/.ominix/oasp.sock',
    },
    streams: [
      '/v1/ops/topology/stream',
      '/v1/ops/telemetry/stream',
      '/v1/ops/incidents/stream',
    ],
    endpoints: [
      '/metrics',
      '/v1/ops/version',
      '/v1/ops/topology',
      '/v1/ops/telemetry',
      '/v1/ops/models',
      '/v1/models/load',
      '/v1/models/unload',
      '/v1/ops/incidents',
      '/v1/ops/approvals',
      '/v1/ops/audit',
      '/v1/ops/tools',
      '/v1/ops/tools/execute',
      '/v1/ops/mcp',
      '/v1/ops/agent/diagnose',
      '/v1/ops/agent/chat',
      '/v1/ops/cycle',
      '/v1/ops/chat',
    ],
  };

  return {
    manifest,
    topology,
    models,
    replicas,
    routerMetrics,
    dataPlane,
    telemetry,
    series,
    traces,
    incidents,
    approvals,
    audit,
    tools: getCanonicalOpsTools(),
    lastCycleReport: null,
    l3Shield: {
      endpoint: 's3://ominix-kdn-shield.r2.cloudflarestorage.com',
      bucket: 'ominix-lmkdn001-prod',
      stored_objects: 18_420,
      stored_gb: 642.8,
      wan_throughput_mbps: 2_890,
      rtt_ms: 19.8,
      dedup_ratio: 4.26,
      status: 'ready',
    },
  };
}

/** Advance simulation smoothly by one telemetry tick (~2s). */
export function tickSimulatedState(prev: SimulatedState): SimulatedState {
  const now = Date.now();
  const phase = (now / 2000) * 0.6;
  const jitter = Math.sin(phase);
  const jitter2 = Math.cos(phase * 0.7);

  const nodes = prev.topology.nodes.map((n, idx) => {
    const deltaUtil = Math.sin(phase + idx) * 2.4;
    const gpu_util_pct =
      n.state === 'ready'
        ? Number(Math.min(98, Math.max(8, n.gpu_util_pct + deltaUtil)).toFixed(1))
        : n.state === 'draining'
          ? Number(Math.max(5, n.gpu_util_pct * 0.85).toFixed(1))
          : 0;
    return {
      ...n,
      gpu_util_pct,
      last_heartbeat_ms: n.state === 'offline' ? n.last_heartbeat_ms : now - 350,
    };
  });

  const dataPlane: KdnDataPlaneMetrics = {
    ...prev.dataPlane,
    l1_hits_total: prev.dataPlane.l1_hits_total + Math.round(14 + Math.max(0, jitter * 6)),
    l15_hits_total: prev.dataPlane.l15_hits_total + Math.round(5 + Math.max(0, jitter2 * 3)),
    l2_hits_total: prev.dataPlane.l2_hits_total + Math.round(2 + Math.max(0, jitter * 2)),
    l3_hits_total: prev.dataPlane.l3_hits_total + 1,
    kv_misses_total: prev.dataPlane.kv_misses_total + (jitter > 0.3 ? 1 : 0),
    kdn_chunks_transferred_total: prev.dataPlane.kdn_chunks_transferred_total + 28,
    kdn_chunks_deduplicated_total: prev.dataPlane.kdn_chunks_deduplicated_total + 11,
    kdn_wire_bytes_transferred_total:
      prev.dataPlane.kdn_wire_bytes_transferred_total + 188_743_680,
    kdn_raw_bytes_before_compression_total:
      prev.dataPlane.kdn_raw_bytes_before_compression_total + 805_306_368,
    kdn_compression_bytes_saved_total:
      prev.dataPlane.kdn_compression_bytes_saved_total + 616_562_688,
    prefill_offload_decisions_total: prev.dataPlane.prefill_offload_decisions_total + 2,
    prefill_offloads_succeeded_total: prev.dataPlane.prefill_offloads_succeeded_total + 2,
    prefill_local_edge_decisions_total: prev.dataPlane.prefill_local_edge_decisions_total + 6,
    policy_elide_swa_tail_total: prev.dataPlane.policy_elide_swa_tail_total + 2,
    swa_recompute_hints_total: prev.dataPlane.swa_recompute_hints_total + 2,
    swa_recompute_tokens_total: prev.dataPlane.swa_recompute_tokens_total + 256,
  };

  const routerMetrics: KdnRouterMetrics = {
    ...prev.routerMetrics,
    total_routed: prev.routerMetrics.total_routed + 22,
    total_kv_directory_hits: prev.routerMetrics.total_kv_directory_hits + 17,
    total_hrw_affinity_hits: prev.routerMetrics.total_hrw_affinity_hits + 4,
    total_origin_prefill_offloads: prev.routerMetrics.total_origin_prefill_offloads + 2,
  };

  const nextPoint: TelemetryTimeSeriesPoint = {
    ts_ms: now,
    ttft_p50_ms: Number((141 + jitter * 14).toFixed(1)),
    ttft_p95_ms: Number((315 + jitter * 26 + Math.abs(jitter2) * 14).toFixed(1)),
    ttft_p99_ms: Number((478 + jitter * 39 + Math.max(0, jitter2) * 28).toFixed(1)),
    itl_p50_ms: Number((14.1 + jitter2 * 1.1).toFixed(1)),
    itl_p95_ms: Number((22.2 + jitter * 2.0).toFixed(1)),
    itl_p99_ms: Number((31.4 + jitter2 * 3.1).toFixed(1)),
    e2e_p50_s: Number((2.38 + jitter * 0.21).toFixed(2)),
    e2e_p95_s: Number((5.08 + jitter2 * 0.42).toFixed(2)),
    e2e_p99_s: Number((7.72 + jitter * 0.58).toFixed(2)),
    dspark_tok_per_step: Number((3.44 + jitter * 0.18).toFixed(2)),
    apc_prefix_hit_pct: Number((86.8 + jitter2 * 2.7).toFixed(1)),
    kdn_transfer_mbps: Number((6540 + jitter * 680).toFixed(0)),
    swa_recompute_ms: Number((11.2 + jitter2 * 1.4).toFixed(1)),
    pin_occupancy_pct: Number((34.6 + jitter * 2.1).toFixed(1)),
  };

  const topology: TopologySnapshot = {
    ...prev.topology,
    ts_ms: now,
    nodes,
    pods: rebuildPodsFromNodes(nodes),
  };

  const telemetry = buildTelemetrySnapshot(
    topology,
    prev.replicas,
    routerMetrics,
    dataPlane,
    prev.traces,
    prev.telemetry,
  );

  return {
    ...prev,
    topology,
    routerMetrics,
    dataPlane,
    telemetry,
    series: [...prev.series.slice(-39), nextPoint],
    l3Shield: {
      ...prev.l3Shield,
      wan_throughput_mbps: Number((2890 + jitter * 210).toFixed(0)),
      rtt_ms: Number((19.6 + jitter2 * 1.1).toFixed(1)),
    },
  };
}

// ── Interactive Simulated Control Plane Actions ──────────────────────────────

export function simCordonNode(
  state: SimulatedState,
  nodeId: string,
  cordoned: boolean,
): { state: SimulatedState; response: NodeActionResponse } {
  const now = Date.now();
  const nextEpoch = state.topology.cluster_epoch + 1;
  const nodes = state.topology.nodes.map((n) =>
    n.node_id === nodeId
      ? { ...n, state: (cordoned ? 'cordoned' : 'ready') as RegisteredNode['state'] }
      : n,
  );
  const replicas = state.replicas.map((r) =>
    r.node_id === nodeId ? { ...r, draining: cordoned } : r,
  );
  const topology: TopologySnapshot = {
    ...state.topology,
    cluster_epoch: nextEpoch,
    ts_ms: now,
    nodes,
    pods: rebuildPodsFromNodes(nodes),
  };
  const auditEntry: AuditEntry = {
    audit_id: nextSimId('aud'),
    ts_ms: now,
    actor: 'console-operator',
    tool: cordoned ? 'node.cordon' : 'node.uncordon',
    tier: 'tier1_self_heal',
    dry_run: false,
    args: { node_id: nodeId },
    outcome: 'executed',
    detail: { state: cordoned ? 'cordoned' : 'ready', cluster_epoch: nextEpoch },
  };
  const telemetry = buildTelemetrySnapshot(
    topology,
    replicas,
    state.routerMetrics,
    state.dataPlane,
    state.traces,
    state.telemetry,
  );
  return {
    state: {
      ...state,
      manifest: { ...state.manifest, cluster_epoch: nextEpoch },
      topology,
      replicas,
      telemetry,
      audit: [auditEntry, ...state.audit],
    },
    response: {
      ok: true,
      node_id: nodeId,
      state: cordoned ? 'cordoned' : 'ready',
      cluster_epoch: nextEpoch,
    },
  };
}

export function simDrainNode(
  state: SimulatedState,
  nodeId: string,
  force = false,
): { state: SimulatedState; response: NodeActionResponse } {
  const now = Date.now();
  const nextEpoch = state.topology.cluster_epoch + 1;
  const evicted: string[] = [];
  const nodes = state.topology.nodes.map((n) => {
    if (n.node_id !== nodeId) return n;
    for (const w of n.workers) {
      evicted.push(w.worker_id);
    }
    const reclaimed = n.workers.reduce((s, w) => s + w.est_wired_gb, 0);
    return {
      ...n,
      state: 'draining' as const,
      gpu_util_pct: 4.0,
      workers: [],
      memory: {
        ...n.memory,
        wired_gb: Number(Math.max(18, n.memory.wired_gb - reclaimed).toFixed(1)),
        free_reclaimable_gb: Number(
          Math.min(n.memory.total_gb - 18, n.memory.free_reclaimable_gb + reclaimed).toFixed(1),
        ),
      },
    };
  });
  const replicas = state.replicas.map((r) =>
    r.node_id === nodeId ? { ...r, draining: true, active_slots: 0 } : r,
  );
  const topology: TopologySnapshot = {
    ...state.topology,
    cluster_epoch: nextEpoch,
    ts_ms: now,
    nodes,
    pods: rebuildPodsFromNodes(nodes),
  };
  const auditEntry: AuditEntry = {
    audit_id: nextSimId('aud'),
    ts_ms: now,
    actor: 'console-operator',
    tool: 'node.drain',
    tier: 'tier1_self_heal',
    dry_run: false,
    args: { node_id: nodeId, force },
    outcome: 'executed',
    detail: { evicted_replicas: evicted, cluster_epoch: nextEpoch },
  };
  const telemetry = buildTelemetrySnapshot(
    topology,
    replicas,
    state.routerMetrics,
    state.dataPlane,
    state.traces,
    state.telemetry,
  );
  return {
    state: {
      ...state,
      manifest: { ...state.manifest, cluster_epoch: nextEpoch },
      topology,
      replicas,
      telemetry,
      audit: [auditEntry, ...state.audit],
    },
    response: {
      ok: true,
      node_id: nodeId,
      state: 'draining',
      cluster_epoch: nextEpoch,
      evicted_replicas: evicted,
    },
  };
}

export function simLeaveNode(
  state: SimulatedState,
  nodeId: string,
  reason = 'operator_console_leave',
): { state: SimulatedState; response: NodeActionResponse } {
  const now = Date.now();
  const nextEpoch = state.topology.cluster_epoch + 1;
  const target = state.topology.nodes.find((n) => n.node_id === nodeId);
  const evicted = target ? target.workers.map((w) => w.worker_id) : [];
  const nodes = state.topology.nodes.filter((n) => n.node_id !== nodeId);
  const links = state.topology.links.filter(
    (l) => l.from_node !== nodeId && l.to_node !== nodeId,
  );
  const replicas = state.replicas.filter((r) => r.node_id !== nodeId);
  const topology: TopologySnapshot = {
    ...state.topology,
    cluster_epoch: nextEpoch,
    ts_ms: now,
    nodes,
    pods: rebuildPodsFromNodes(nodes),
    links,
  };
  const auditEntry: AuditEntry = {
    audit_id: nextSimId('aud'),
    ts_ms: now,
    actor: 'console-operator',
    tool: 'node.drain_and_leave',
    tier: 'tier2_approval_required',
    dry_run: false,
    args: { node_id: nodeId, reason },
    outcome: 'executed',
    detail: { remaining_nodes: nodes.length, evicted_replicas: evicted },
  };
  const telemetry = buildTelemetrySnapshot(
    topology,
    replicas,
    state.routerMetrics,
    state.dataPlane,
    state.traces,
    state.telemetry,
  );
  return {
    state: {
      ...state,
      manifest: { ...state.manifest, cluster_epoch: nextEpoch },
      topology,
      replicas,
      telemetry,
      audit: [auditEntry, ...state.audit],
    },
    response: {
      ok: true,
      node_id: nodeId,
      cluster_epoch: nextEpoch,
      evicted_replicas: evicted,
      remaining_nodes: nodes.length,
    },
  };
}

export function simLoadModel(
  state: SimulatedState,
  modelId: string,
  preferredNodeId?: string,
): { state: SimulatedState; response: ModelLoadResponse } {
  const now = Date.now();
  const entry = state.models.find(
    (m) => m.model_id === modelId || m.aliases.includes(modelId),
  );
  if (!entry) {
    return {
      state,
      response: { ok: false, status: 'error', message: `Model '${modelId}' not found` },
    };
  }

  const targetNodeId =
    preferredNodeId ||
    entry.disk_nodes.find((nid) =>
      state.topology.nodes.some((n) => n.node_id === nid && n.state === 'ready'),
    ) ||
    state.topology.nodes.find((n) => n.state === 'ready')?.node_id ||
    'ms002';

  const models = state.models.map((m) =>
    m.model_id === entry.model_id
      ? {
          ...m,
          state: 'ready' as const,
          replicas: Math.min(m.max_replicas, Math.max(1, m.replicas + (m.state === 'ready' ? 1 : 1))),
        }
      : m,
  );

  const nodes = state.topology.nodes.map((n) => {
    if (n.node_id !== targetNodeId) return n;
    const alreadyRunning = n.workers.some((w) => w.model_id === entry.model_id);
    if (alreadyRunning) {
      return {
        ...n,
        workers: n.workers.map((w) =>
          w.model_id === entry.model_id ? { ...w, state: 'ready', last_used_ms: now } : w,
        ),
      };
    }
    const addedGb = Math.min(entry.memory_footprint_gb, 48);
    return {
      ...n,
      memory: {
        ...n.memory,
        wired_gb: Number(Math.min(n.memory.total_gb - 8, n.memory.wired_gb + addedGb).toFixed(1)),
        free_reclaimable_gb: Number(Math.max(8, n.memory.free_reclaimable_gb - addedGb).toFixed(1)),
      },
      workers: [
        ...n.workers,
        {
          worker_id: nextSimId(`wk-${entry.model_id.slice(0, 6).toLowerCase()}`),
          model_id: entry.model_id,
          port: n.port_range_start + n.workers.length + 4,
          pid: 31000 + simSeq,
          state: 'ready',
          rss_gb: addedGb,
          est_wired_gb: addedGb,
          active_slots: 0,
          started_at_ms: now,
          last_used_ms: now,
          pinned_ctxs: 0,
          health_url: `http://${n.worker_host}:${n.port_range_start + n.workers.length + 4}/health`,
          base_url: `http://${n.worker_host}:${n.port_range_start + n.workers.length + 4}`,
        },
      ],
    };
  });

  const nextEpoch = state.topology.cluster_epoch + 1;
  const topology: TopologySnapshot = {
    ...state.topology,
    cluster_epoch: nextEpoch,
    ts_ms: now,
    nodes,
    pods: rebuildPodsFromNodes(nodes),
  };

  const auditEntry: AuditEntry = {
    audit_id: nextSimId('aud'),
    ts_ms: now,
    actor: 'console-operator',
    tool: 'model.load_on_node',
    tier: 'tier1_self_heal',
    dry_run: false,
    args: { model_id: entry.model_id, node_id: targetNodeId },
    outcome: 'executed',
    detail: { state: 'ready', node_id: targetNodeId, coalesced: false },
  };

  const telemetry = buildTelemetrySnapshot(
    topology,
    state.replicas,
    state.routerMetrics,
    state.dataPlane,
    state.traces,
    {
      ...state.telemetry,
      l2_inference: {
        ...state.telemetry.l2_inference,
        cluster_total_loads: state.telemetry.l2_inference.cluster_total_loads + 1,
      },
    },
  );

  return {
    state: {
      ...state,
      manifest: { ...state.manifest, cluster_epoch: nextEpoch },
      topology,
      models,
      telemetry,
      audit: [auditEntry, ...state.audit],
    },
    response: {
      ok: true,
      status: 'ready',
      state: 'ready',
      model_id: entry.model_id,
      node_id: targetNodeId,
      coalesced: false,
    },
  };
}

export function simUnloadModel(
  state: SimulatedState,
  modelId: string,
  nodeId?: string,
  force = false,
): { state: SimulatedState; response: ModelLoadResponse } {
  const now = Date.now();
  const entry = state.models.find(
    (m) => m.model_id === modelId || m.aliases.includes(modelId),
  );
  if (!entry) {
    return {
      state,
      response: { ok: false, status: 'error', message: `Model '${modelId}' not found` },
    };
  }

  let freedWorkers = 0;
  const nodes = state.topology.nodes.map((n) => {
    if (nodeId && n.node_id !== nodeId) return n;
    const matching = n.workers.filter((w) => w.model_id === entry.model_id);
    if (matching.length === 0) return n;
    freedWorkers += matching.length;
    const reclaimed = matching.reduce((s, w) => s + w.est_wired_gb, 0);
    return {
      ...n,
      workers: n.workers.filter((w) => w.model_id !== entry.model_id),
      memory: {
        ...n.memory,
        wired_gb: Number(Math.max(16, n.memory.wired_gb - reclaimed).toFixed(1)),
        free_reclaimable_gb: Number(
          Math.min(n.memory.total_gb - 16, n.memory.free_reclaimable_gb + reclaimed).toFixed(1),
        ),
      },
    };
  });

  const remainingWorkers = nodes.reduce(
    (s, n) => s + n.workers.filter((w) => w.model_id === entry.model_id).length,
    0,
  );
  const models = state.models.map((m) =>
    m.model_id === entry.model_id
      ? {
          ...m,
          replicas: remainingWorkers,
          state: remainingWorkers > 0 ? ('ready' as const) : ('cold' as const),
        }
      : m,
  );

  const nextEpoch = state.topology.cluster_epoch + 1;
  const topology: TopologySnapshot = {
    ...state.topology,
    cluster_epoch: nextEpoch,
    ts_ms: now,
    nodes,
    pods: rebuildPodsFromNodes(nodes),
  };

  const auditEntry: AuditEntry = {
    audit_id: nextSimId('aud'),
    ts_ms: now,
    actor: 'console-operator',
    tool: 'model.unload',
    tier: 'tier1_self_heal',
    dry_run: false,
    args: { model_id: entry.model_id, node_id: nodeId ?? null, force },
    outcome: 'executed',
    detail: { unloaded_workers: freedWorkers, remaining_replicas: remainingWorkers },
  };

  const telemetry = buildTelemetrySnapshot(
    topology,
    state.replicas,
    state.routerMetrics,
    state.dataPlane,
    state.traces,
    {
      ...state.telemetry,
      l2_inference: {
        ...state.telemetry.l2_inference,
        cluster_total_evictions: state.telemetry.l2_inference.cluster_total_evictions + Math.max(1, freedWorkers),
      },
    },
  );

  return {
    state: {
      ...state,
      manifest: { ...state.manifest, cluster_epoch: nextEpoch },
      topology,
      models,
      telemetry,
      audit: [auditEntry, ...state.audit],
    },
    response: {
      ok: true,
      status: 'unloaded',
      state: remainingWorkers > 0 ? 'ready' : 'cold',
      model_id: entry.model_id,
      node_id: nodeId,
    },
  };
}

export function simExecuteTool(
  state: SimulatedState,
  req: OpsToolCallRequest,
  approvedBypass = false,
): { state: SimulatedState; result: OpsToolCallResult } {
  const now = Date.now();
  const desc = state.tools.find((t) => t.name === req.tool);
  const actor = req.actor || 'console-operator';

  if (!desc) {
    const aud: AuditEntry = {
      audit_id: nextSimId('aud'),
      ts_ms: now,
      actor,
      tool: req.tool,
      tier: 'tier0_read_only',
      dry_run: Boolean(req.dry_run),
      args: req.args,
      outcome: 'error',
      detail: { error: `Unknown tool '${req.tool}'` },
    };
    return {
      state: { ...state, audit: [aud, ...state.audit] },
      result: {
        ok: false,
        tool: req.tool,
        tier: 'tier0_read_only',
        dry_run: Boolean(req.dry_run),
        status: 'error',
        result: { error: `Unknown tool '${req.tool}'` },
        audit_id: aud.audit_id,
      },
    };
  }

  if (req.dry_run) {
    const preview = {
      would_execute: desc.name,
      tier: desc.tier,
      requires_human_approval: desc.tier === 'tier2_approval_required',
      args: req.args,
    };
    const aud: AuditEntry = {
      audit_id: nextSimId('aud'),
      ts_ms: now,
      actor,
      tool: desc.name,
      tier: desc.tier,
      dry_run: true,
      args: req.args,
      outcome: 'dry_run',
      detail: preview,
    };
    return {
      state: { ...state, audit: [aud, ...state.audit] },
      result: {
        ok: true,
        tool: desc.name,
        tier: desc.tier,
        dry_run: true,
        status: 'dry_run',
        result: preview,
        audit_id: aud.audit_id,
      },
    };
  }

  if (desc.tier === 'tier2_approval_required' && !approvedBypass) {
    const approval: OpsApproval = {
      approval_id: nextSimId('apr'),
      tool: desc.name,
      tier: desc.tier,
      args: req.args,
      requested_by: actor,
      impact_summary:
        desc.name === 'node.drain_and_leave'
          ? `Drains managed workers and removes node '${String(req.args.node_id ?? 'unknown')}' from cluster routing.`
          : `Switches cluster scheduling topology mode to '${String(req.args.mode ?? 'mode_b')}'.`,
      rollback_plan:
        desc.name === 'node.drain_and_leave'
          ? 'Re-join node via POST /v1/cluster/nodes/join or restart ominix-node.'
          : 'Invoke cluster.switch_mode with previous mode (mode_a / mode_b).',
      status: 'pending',
      created_at_ms: now,
    };
    const aud: AuditEntry = {
      audit_id: nextSimId('aud'),
      ts_ms: now,
      actor,
      tool: desc.name,
      tier: desc.tier,
      dry_run: false,
      args: req.args,
      outcome: 'approval_required',
      detail: { approval_id: approval.approval_id },
    };
    return {
      state: {
        ...state,
        approvals: [approval, ...state.approvals],
        audit: [aud, ...state.audit],
      },
      result: {
        ok: true,
        tool: desc.name,
        tier: desc.tier,
        dry_run: false,
        status: 'approval_required',
        approval_id: approval.approval_id,
        result: { message: 'Tier 2 action queued for human approval', approval },
        audit_id: aud.audit_id,
      },
    };
  }

  // Execute Tier 0 / Tier 1 / approved Tier 2 action
  let nextState = state;
  let payload: unknown = { ok: true };

  switch (desc.name) {
    case 'cluster.topology':
      payload = {
        cluster_epoch: state.topology.cluster_epoch,
        nodes: state.topology.nodes.length,
        pods: state.topology.pods.length,
      };
      break;
    case 'metrics.query':
      payload = {
        cluster_epoch: state.telemetry.cluster_epoch,
        total_kv_entries: state.telemetry.l3_kdn.total_kv_entries,
        oasp_active_tasks: state.telemetry.l4_agent.oasp.tasks_active,
      };
      break;
    case 'node.inspect_hardware': {
      const nid = String(req.args.node_id ?? '');
      const node = state.topology.nodes.find((n) => n.node_id === nid);
      payload = node
        ? {
            node_id: node.node_id,
            chip: node.hardware.chip,
            wired_gb: node.memory.wired_gb,
            free_reclaimable_gb: node.memory.free_reclaimable_gb,
            workers: node.workers.length,
          }
        : { error: `node '${nid}' not found` };
      break;
    }
    case 'kdn.directory':
      payload = { replicas: state.replicas.length, metrics: state.routerMetrics };
      break;
    case 'incidents.list':
      payload = { count: state.incidents.length };
      break;
    case 'audit.tail':
      payload = { count: state.audit.length };
      break;
    case 'node.cordon': {
      const r = simCordonNode(state, String(req.args.node_id ?? ''), true);
      nextState = r.state;
      payload = r.response;
      break;
    }
    case 'node.uncordon': {
      const r = simCordonNode(state, String(req.args.node_id ?? ''), false);
      nextState = r.state;
      payload = r.response;
      break;
    }
    case 'model.load_on_node': {
      const r = simLoadModel(
        state,
        String(req.args.model_id ?? ''),
        req.args.node_id ? String(req.args.node_id) : undefined,
      );
      nextState = r.state;
      payload = r.response;
      break;
    }
    case 'model.unload': {
      const r = simUnloadModel(
        state,
        String(req.args.model_id ?? ''),
        req.args.node_id ? String(req.args.node_id) : undefined,
        Boolean(req.args.force),
      );
      nextState = r.state;
      payload = r.response;
      break;
    }
    case 'cluster.rebalance': {
      const nodes = state.topology.nodes.map((n) =>
        n.memory.wired_gb > 175
          ? {
              ...n,
              memory: {
                ...n.memory,
                wired_gb: Number((n.memory.wired_gb - 12.4).toFixed(1)),
                free_reclaimable_gb: Number((n.memory.free_reclaimable_gb + 12.4).toFixed(1)),
              },
            }
          : n,
      );
      const topology = { ...state.topology, nodes, cluster_epoch: state.topology.cluster_epoch + 1 };
      nextState = {
        ...state,
        topology,
        telemetry: buildTelemetrySnapshot(
          topology,
          state.replicas,
          state.routerMetrics,
          state.dataPlane,
          state.traces,
          state.telemetry,
        ),
      };
      payload = { rebalanced: true, reclaimed_gb: 12.4 };
      break;
    }
    case 'node.drain_and_leave': {
      const r = simLeaveNode(state, String(req.args.node_id ?? ''), 'approved_tier2');
      nextState = r.state;
      payload = r.response;
      break;
    }
    case 'cluster.switch_mode': {
      payload = { mode: String(req.args.mode ?? 'mode_b'), switched: true };
      break;
    }
    default:
      payload = { ok: true };
  }

  const aud: AuditEntry = {
    audit_id: nextSimId('aud'),
    ts_ms: now,
    actor,
    tool: desc.name,
    tier: desc.tier,
    dry_run: false,
    args: req.args,
    outcome: 'executed',
    detail: payload,
  };

  return {
    state: {
      ...nextState,
      audit: [aud, ...nextState.audit],
    },
    result: {
      ok: true,
      tool: desc.name,
      tier: desc.tier,
      dry_run: false,
      status: 'executed',
      result: payload,
      audit_id: aud.audit_id,
    },
  };
}

export function simDecideApproval(
  state: SimulatedState,
  approvalId: string,
  approve: boolean,
  decidedBy = 'console-operator',
): { state: SimulatedState; approval?: OpsApproval } {
  const now = Date.now();
  const ticket = state.approvals.find((a) => a.approval_id === approvalId);
  if (!ticket || ticket.status !== 'pending') {
    return { state, approval: ticket };
  }

  if (!approve) {
    const updated: OpsApproval = {
      ...ticket,
      status: 'rejected',
      decided_at_ms: now,
      decided_by: decidedBy,
    };
    const aud: AuditEntry = {
      audit_id: nextSimId('aud'),
      ts_ms: now,
      actor: `rejected-by:${decidedBy}`,
      tool: ticket.tool,
      tier: ticket.tier,
      dry_run: false,
      args: ticket.args,
      outcome: 'rejected',
      detail: { approval_id: approvalId },
    };
    return {
      state: {
        ...state,
        approvals: state.approvals.map((a) => (a.approval_id === approvalId ? updated : a)),
        audit: [aud, ...state.audit],
      },
      approval: updated,
    };
  }

  const execRes = simExecuteTool(
    state,
    {
      tool: ticket.tool,
      args: ticket.args,
      dry_run: false,
      actor: `approved-by:${decidedBy}`,
    },
    true,
  );

  const updated: OpsApproval = {
    ...ticket,
    status: execRes.result.ok ? 'executed' : 'failed',
    decided_at_ms: now,
    decided_by: decidedBy,
    execution_result: execRes.result,
  };

  return {
    state: {
      ...execRes.state,
      approvals: execRes.state.approvals.map((a) => (a.approval_id === approvalId ? updated : a)),
    },
    approval: updated,
  };
}

export function simResolveIncident(
  state: SimulatedState,
  incidentId: string,
  note = 'Marked resolved by console operator',
): SimulatedState {
  const now = Date.now();
  return {
    ...state,
    incidents: state.incidents.map((inc) =>
      inc.incident_id === incidentId
        ? {
            ...inc,
            status: 'resolved',
            updated_at_ms: now,
            timeline: [
              ...inc.timeline,
              { ts_ms: now, phase: 'postmortem', summary: note },
            ],
          }
        : inc,
    ),
  };
}

export function simRunOpsCycle(state: SimulatedState): {
  state: SimulatedState;
  report: OpsLoopCycleReport;
} {
  const now = Date.now();
  const pressuredNode = state.topology.nodes.find((n) => n.memory.wired_gb >= 175);
  const target = pressuredNode?.node_id ?? 'ms004';
  const wired = pressuredNode?.memory.wired_gb ?? 168.0;

  const planned_actions: PlannedOpsAction[] = pressuredNode
    ? [
        {
          tool: 'node.inspect_hardware',
          args: { node_id: target },
          reason: `Inspect wired memory headroom on ${target} (${wired.toFixed(1)} GiB)`,
        },
        {
          tool: 'cluster.rebalance',
          args: { action: 'evict_idle', force: false },
          reason: 'Evict cold sidecars to restore safety margin below 175 GiB',
        },
      ]
    : [
        {
          tool: 'metrics.query',
          args: {},
          reason: 'Fleet healthy — collect baseline 4-layer telemetry check',
        },
      ];

  let nextState = state;
  const executed: OpsToolCallResult[] = [];
  for (const act of planned_actions) {
    const r = simExecuteTool(nextState, {
      tool: act.tool,
      args: act.args,
      dry_run: false,
      actor: 'octos-cli/openai:Qwen4-35B-A3B-oQ4e-mtp',
    });
    nextState = r.state;
    executed.push(r.result);
  }

  const incidentId = pressuredNode ? 'inc_41' : nextSimId('inc');
  const rootCause = pressuredNode
    ? `octos diagnosed ${target} wired memory at ${wired.toFixed(1)} GiB (>= 175 GiB); executed Tier 1 idle rebalance and verified wired memory dropped cleanly below guardrail.`
    : 'No active SLO or HBM/wired-memory breaches detected across 910B RoCE Pods, Mac Studio Edge Pool, and CUDA nodes.';
  const postmortem = `Cycle completed at epoch ${nextState.topology.cluster_epoch} via octos-cli/openai (Qwen4-35B-A3B-oQ4e-mtp); executed ${executed.length} tool(s); verified_cleared=true.`;

  const existing = nextState.incidents.find((i) => i.incident_id === incidentId);
  const incidents = existing
    ? nextState.incidents.map((i) =>
        i.incident_id === incidentId
          ? {
              ...i,
              status: 'resolved' as const,
              diagnosis: rootCause,
              updated_at_ms: now,
              timeline: [
                ...i.timeline,
                { ts_ms: now - 400, phase: 'act', summary: "tool 'cluster.rebalance' -> status=executed" },
                { ts_ms: now - 200, phase: 'verify', summary: `Verified: wired memory on '${target}' cleared below 175 GiB` },
                { ts_ms: now, phase: 'postmortem', summary: postmortem },
              ],
            }
          : i,
      )
    : nextState.incidents;

  const report: OpsLoopCycleReport = {
    ts_ms: now,
    cluster_epoch: nextState.topology.cluster_epoch,
    anomalies_detected: pressuredNode ? 1 : 0,
    diagnoses: pressuredNode
      ? [
          {
            incident_id: incidentId,
            severity: 'warning',
            target,
            model_used: 'Qwen4-35B-A3B-oQ4e-mtp',
            runtime: 'octos-cli/openai',
            root_cause: rootCause,
            planned_actions,
            executed_actions: executed,
            verified_cleared: true,
            postmortem,
          },
        ]
      : [],
  };

  return {
    state: {
      ...nextState,
      incidents,
      lastCycleReport: report,
    },
    report,
  };
}

export function simChatOps(
  state: SimulatedState,
  req: OpsAgentRequest,
): { state: SimulatedState; response: OpsAgentResponse } {
  const lower = req.prompt.toLowerCase();
  const planned: PlannedOpsAction[] = [];
  let reply = '';

  if (lower.includes('mistral') || lower.includes('load') || lower.includes('ocr')) {
    const model = lower.includes('ocr')
      ? 'OminiX-OCR-v2'
      : lower.includes('mistral')
        ? 'Mistral-5-Flash-422B'
        : 'Qwen4-35B-A3B';
    const node = lower.includes('ms002')
      ? 'ms002'
      : lower.includes('ms003')
        ? 'ms003'
        : lower.includes('910b2')
          ? 'bms-910b2-01'
          : 'ms002';
    planned.push({
      tool: 'model.load_on_node',
      args: { model_id: model, node_id: node },
      reason: `On-demand Single-Flight load of ${model} onto ${node}`,
    });
    reply = `Planned Single-Flight placement of ${model} onto ${node} (weights already verified on local NVMe disk).`;
  } else if (lower.includes('drain') || lower.includes('leave')) {
    const node = lower.includes('ms004') ? 'ms004' : lower.includes('ms002') ? 'ms002' : 'ms004';
    planned.push({
      tool: 'node.drain_and_leave',
      args: { node_id: node, force: false },
      reason: `Tier 2 operator-gated drain and removal of ${node}`,
    });
    reply = `Draining '${node}' is a Tier 2 high-risk mutation; ${req.dry_run && !req.execute_plan ? 'previewing dry-run impact before queueing human approval.' : 'queued approval ticket in the Tier 2 Approval Queue.'}`;
  } else if (lower.includes('cordon')) {
    const node = lower.includes('ms004') ? 'ms004' : 'ms002';
    planned.push({
      tool: 'node.cordon',
      args: { node_id: node },
      reason: `Stop new routing and placements to ${node}`,
    });
    reply = `Prepared Tier 1 cordon plan for ${node} while keeping in-flight slots uninterrupted.`;
  } else if (lower.includes('rebalance') || lower.includes('memory') || lower.includes('wired')) {
    planned.push(
      {
        tool: 'node.inspect_hardware',
        args: { node_id: 'ms004' },
        reason: 'Check wired memory headroom vs 185 GiB soft safety floor',
      },
      {
        tool: 'cluster.rebalance',
        args: { action: 'evict_idle', force: false },
        reason: 'Reclaim idle sidecar wired memory across MLX Edge pool',
      },
    );
    reply =
      'Detected ms004 operating near soft wired floor (179.6 / 185 GiB). Recommended hardware inspection followed by Tier 1 idle eviction sweep.';
  } else {
    planned.push(
      {
        tool: 'cluster.topology',
        args: {},
        reason: 'Inspect global fleet nodes, RoCE pods, and epoch',
      },
      {
        tool: 'kdn.directory',
        args: {},
        reason: 'Inspect live KDN KV-directory coverage and offload ratios',
      },
    );
    reply = `Cluster epoch #${state.topology.cluster_epoch} is healthy across ${state.topology.nodes.length} nodes (${state.topology.pods.length} RoCE EP16 pods). KDN cache hit ratio is holding above 94% with 4.26× FP4+Bitplane wire compression.`;
  }

  let nextState = state;
  const toolResults: OpsToolCallResult[] = [];
  if (req.dry_run || req.execute_plan) {
    for (const act of planned) {
      const r = simExecuteTool(nextState, {
        tool: act.tool,
        args: act.args,
        dry_run: Boolean(req.dry_run && !req.execute_plan),
        actor: req.escalate
          ? 'octos-cli/openai:DeepSeek-V4.1-Flash-1214'
          : 'octos-cli/openai:Qwen4-35B-A3B-oQ4e-mtp',
      });
      nextState = r.state;
      toolResults.push(r.result);
    }
  }

  return {
    state: nextState,
    response: {
      ok: true,
      runtime: 'octos-cli/openai',
      model_used: req.escalate
        ? 'DeepSeek-V4.1-Flash-1214-oQ4e-ngram-mtp'
        : 'Qwen4-35B-A3B-oQ4e-mtp',
      reply,
      planned_actions: planned,
      tool_results: toolResults,
    },
  };
}

export function renderSimulatedPrometheus(state: SimulatedState): string {
  const lines: string[] = [
    '# HELP ominix_cluster_epoch Monotonically increasing cluster topology epoch.',
    '# TYPE ominix_cluster_epoch gauge',
    `ominix_cluster_epoch ${state.topology.cluster_epoch}`,
    '# HELP ominix_node_wired_gib Node wired memory in GiB.',
    '# TYPE ominix_node_wired_gib gauge',
    ...state.topology.nodes.map(
      (n) => `ominix_node_wired_gib{node="${n.node_id}",arch="${n.hardware.arch}"} ${n.memory.wired_gb.toFixed(2)}`,
    ),
    '# HELP ominix_kdn_tier_hits_total LMKDN KV cache hits by tier (l1/l15/l2/l3).',
    '# TYPE ominix_kdn_tier_hits_total counter',
    `ominix_kdn_tier_hits_total{tier="l1"} ${state.dataPlane.l1_hits_total}`,
    `ominix_kdn_tier_hits_total{tier="l15"} ${state.dataPlane.l15_hits_total}`,
    `ominix_kdn_tier_hits_total{tier="l2"} ${state.dataPlane.l2_hits_total}`,
    `ominix_kdn_tier_hits_total{tier="l3"} ${state.dataPlane.l3_hits_total}`,
    `ominix_kdn_kv_misses_total ${state.dataPlane.kv_misses_total}`,
    `ominix_kdn_chunks_transferred_total ${state.dataPlane.kdn_chunks_transferred_total}`,
    `ominix_kdn_compression_bytes_saved_total ${state.dataPlane.kdn_compression_bytes_saved_total}`,
    `ominix_oasp_contexts_total ${state.telemetry.l4_agent.oasp.contexts_total}`,
    `ominix_oasp_tasks_active ${state.telemetry.l4_agent.oasp.tasks_active}`,
  ];
  return lines.join('\n') + '\n';
}
