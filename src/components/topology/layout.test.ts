import { describe, expect, it, vi } from 'vitest';
import { EMPTY_LIVE_L3_SHIELD, EMPTY_LIVE_TOPOLOGY } from '../../context/ConsoleContext';
import { createInitialSimulatedState } from '../../simulation/fleetSimulator';
import type { TopologySnapshot } from '../../types/ominix';
import { buildTopologyGraph } from './layout';

describe('buildTopologyGraph (React Flow layout & fabric edges)', () => {
  it('returns empty nodes and edges for an empty live topology', () => {
    const out = buildTopologyGraph({
      topology: EMPTY_LIVE_TOPOLOGY,
      l3Shield: EMPTY_LIVE_L3_SHIELD,
      kdnTransferMbps: 0,
      selectedNodeId: null,
      onSelectNode: vi.fn(),
    });
    expect(out.nodes).toEqual([]);
    expect(out.edges).toEqual([]);
  });

  it('builds parent PodGroupNode, member ComputeNodeCards, OriginShieldNode, and animated RoCE/KDN edges in Simulation Mode', () => {
    const sim = createInitialSimulatedState();
    const out = buildTopologyGraph({
      topology: sim.topology,
      l3Shield: sim.l3Shield,
      kdnTransferMbps: 6480,
      selectedNodeId: 'ms004',
      onSelectNode: vi.fn(),
    });

    const podGroups = out.nodes.filter((n) => n.type === 'podGroup');
    const computeNodes = out.nodes.filter((n) => n.type === 'computeNode');
    const shields = out.nodes.filter((n) => n.type === 'originShield');

    expect(podGroups).toHaveLength(2);
    expect(computeNodes).toHaveLength(sim.topology.nodes.length);
    expect(shields).toHaveLength(1);

    // Members of RoCE pods are parented inside their podGroup container
    const bms1 = computeNodes.find((n) => n.id === 'bms-910b1-01');
    expect(bms1?.parentId).toBe('pod-roce-910b1-ep16');
    expect(bms1?.extent).toBe('parent');

    // Intra-pod RoCE edges + active KDN edge exist with expected variants
    const roceEdges = out.edges.filter((e) => e.data?.variant === 'roce');
    const kdnEdges = out.edges.filter((e) => e.data?.variant === 'kdn');
    expect(roceEdges.length).toBe(2);
    expect(kdnEdges.length).toBe(2);
    expect(kdnEdges[0].data?.active).toBe(true);
    expect(kdnEdges[0].data?.sublabel).toContain('6480 Mbps');
  });

  it('renders honest Standby (0 Mbps) KDN edge and L3 Shield Standby for live idle cluster with links=[]', () => {
    const liveTopo: TopologySnapshot = {
      api_version: 'v1',
      cluster_epoch: 5,
      ts_ms: Date.now(),
      pods: [
        {
          pod_id: 'pod-xian-910b1-roce',
          fabric_id: 'xian-910b1-roce',
          arch: 'ascend',
          member_nodes: ['bms-910b-01', 'bms-910b-02'],
          ready_nodes: 2,
          total_devices: 16,
          total_mem_gb: 1024,
          state: 'ready',
        },
      ],
      links: [],
      nodes: [
        {
          node_id: 'bms-910b-01',
          agent_url: 'http://127.0.0.1:18099',
          worker_host: '192.168.23.132',
          state: 'ready',
          roles: ['origin_prefill', 'dsv41', 'vision'],
          dedicated_elastic: false,
          preference_penalty_gb: 0,
          port_range_start: 8000,
          port_range_end: 8088,
          soft_wired_gb: 480,
          hard_wired_gb: 505,
          hardware: {
            arch: 'ascend',
            chip: 'Ascend 910B1',
            device_count: 8,
            total_mem_gb: 512,
            hbm_per_device_gb: 64,
            nvme_free_gb: 1200,
            roce_fabric_id: 'xian-910b1-roce',
            link_bandwidth_gbps: 200,
            supported_engines: ['dsv41-ascend-serve'],
          },
          memory: {
            total_gb: 512,
            wired_gb: 502,
            active_gb: 502,
            inactive_gb: 0,
            free_gb: 10,
            speculative_gb: 0,
            free_reclaimable_gb: 10,
            compressor_gb: 0,
            page_size_bytes: 65536,
          },
          gpu_util_pct: 0,
          disk_models: [],
          workers: [],
          joined_at_ms: 1,
          last_heartbeat_ms: 1,
          heartbeat_ttl_ms: 15000,
          dynamic: true,
        },
        {
          node_id: 'bms-910b-02',
          agent_url: 'http://192.168.23.184:8088',
          worker_host: '192.168.23.184',
          state: 'ready',
          roles: ['origin_prefill', 'dsv41', 'vision'],
          dedicated_elastic: false,
          preference_penalty_gb: 0,
          port_range_start: 8000,
          port_range_end: 8088,
          soft_wired_gb: 480,
          hard_wired_gb: 505,
          hardware: {
            arch: 'ascend',
            chip: 'Ascend 910B1',
            device_count: 8,
            total_mem_gb: 512,
            hbm_per_device_gb: 64,
            nvme_free_gb: 1200,
            roce_fabric_id: 'xian-910b1-roce',
            link_bandwidth_gbps: 200,
            supported_engines: ['dsv41-ascend-serve'],
          },
          memory: {
            total_gb: 512,
            wired_gb: 502,
            active_gb: 502,
            inactive_gb: 0,
            free_gb: 10,
            speculative_gb: 0,
            free_reclaimable_gb: 10,
            compressor_gb: 0,
            page_size_bytes: 65536,
          },
          gpu_util_pct: 0,
          disk_models: [],
          workers: [],
          joined_at_ms: 1,
          last_heartbeat_ms: 1,
          heartbeat_ttl_ms: 15000,
          dynamic: true,
        },
        {
          node_id: 'ms001',
          agent_url: 'http://127.0.0.1:8091',
          worker_host: '127.0.0.1',
          state: 'ready',
          roles: ['gateway', 'dsv41', 'asr', 'tts'],
          dedicated_elastic: false,
          preference_penalty_gb: 0,
          port_range_start: 8014,
          port_range_end: 8080,
          hard_wired_gb: 200,
          hardware: {
            arch: 'mlx',
            chip: 'Apple M5 Ultra',
            device_count: 1,
            total_mem_gb: 256,
            hbm_per_device_gb: 256,
            nvme_free_gb: 0,
            supported_engines: ['dsv41-mlx'],
          },
          memory: {
            total_gb: 256,
            wired_gb: 162.5,
            active_gb: 20,
            inactive_gb: 20,
            free_gb: 2,
            speculative_gb: 0,
            free_reclaimable_gb: 22,
            compressor_gb: 48,
            page_size_bytes: 16384,
          },
          gpu_util_pct: 0,
          disk_models: [],
          workers: [],
          joined_at_ms: 1,
          last_heartbeat_ms: 1,
          heartbeat_ttl_ms: 15000,
          dynamic: true,
        },
      ],
    };

    const out = buildTopologyGraph({
      topology: liveTopo,
      l3Shield: EMPTY_LIVE_L3_SHIELD,
      kdnTransferMbps: 0,
      selectedNodeId: 'ms001',
      onSelectNode: vi.fn(),
    });

    const podNode = out.nodes.find((n) => n.id === 'pod-xian-910b1-roce');
    expect(podNode?.type).toBe('podGroup');
    expect((podNode?.data as { fabricBadge: string }).fabricBadge).toBe('200 GbE RoCE');
    expect((podNode?.data as { parallelLabel: string }).parallelLabel).toBe('EP16 · DP2 · TP8');

    const kdnEdge = out.edges.find((e) => e.data?.variant === 'kdn');
    expect(kdnEdge?.data?.active).toBe(false);
    expect(kdnEdge?.data?.sublabel).toBe('Standby (0 Mbps)');

    const shieldEdge = out.edges.find((e) => e.data?.variant === 'shield');
    expect(shieldEdge?.data?.label).toBe('L3 Shield · Standby');
    expect(shieldEdge?.data?.active).toBe(false);
  });

  it('positions Origin RoCE Pods left, MLX 2x2 pool right, L3 Shield far-right and consumes live tb5_rdma/roce/kdn links', () => {
    const sim = createInitialSimulatedState();
    const out = buildTopologyGraph({
      topology: {
        ...sim.topology,
        links: [
          {
            from_node: 'bms-910b1-01',
            to_node: 'bms-910b1-02',
            rtt_ms: 0.05,
            bandwidth_gbps: 200,
            packet_loss_pct: 0,
            measured_at_ms: 1,
            transport: 'roce',
            label: '200 GbE RoCE',
          },
          {
            from_node: 'bms-910b1-01',
            to_node: 'ms001',
            rtt_ms: 1.0,
            bandwidth_gbps: 10,
            packet_loss_pct: 0,
            measured_at_ms: 1,
            transport: 'kdn',
            label: '10 GbE KDN Origin→Edge',
          },
          {
            from_node: 'ms001',
            to_node: 'ms002',
            rtt_ms: 0.15,
            bandwidth_gbps: 80,
            packet_loss_pct: 0,
            measured_at_ms: 1,
            transport: 'tb5_rdma',
            label: '80 Gbps TB5 RDMA',
          },
          {
            from_node: 'ms001',
            to_node: 'ms003',
            rtt_ms: 0.15,
            bandwidth_gbps: 80,
            packet_loss_pct: 0,
            measured_at_ms: 1,
            transport: 'tb5_rdma',
            label: '80 Gbps TB5 RDMA',
          },
          {
            from_node: 'ms001',
            to_node: 'ms004',
            rtt_ms: 0.15,
            bandwidth_gbps: 80,
            packet_loss_pct: 0,
            measured_at_ms: 1,
            transport: 'tb5_rdma',
            label: '80 Gbps TB5 RDMA',
          },
        ],
      },
      l3Shield: EMPTY_LIVE_L3_SHIELD,
      kdnTransferMbps: 0,
      selectedNodeId: null,
      onSelectNode: vi.fn(),
    });

    const pod = out.nodes.find((n) => n.id === 'pod-roce-910b1-ep16')!;
    const ms001 = out.nodes.find((n) => n.id === 'ms001')!;
    const ms002 = out.nodes.find((n) => n.id === 'ms002')!;
    const ms003 = out.nodes.find((n) => n.id === 'ms003')!;
    const ms004 = out.nodes.find((n) => n.id === 'ms004')!;
    const shield = out.nodes.find((n) => n.id === 'l3-r2-shield')!;

    // Left-to-right flow ordering: Origin Pod < MLX 2x2 Grid < L3 Shield
    expect(pod.position.x).toBeLessThan(ms001.position.x);
    expect(ms002.position.x).toBeLessThan(shield.position.x);

    // 2x2 MLX grid geometry
    expect(ms001.position.y).toBe(ms002.position.y);
    expect(ms003.position.y).toBe(ms004.position.y);
    expect(ms003.position.y).toBeGreaterThan(ms001.position.y);
    expect(ms001.position.x).toBe(ms003.position.x);
    expect(ms002.position.x).toBe(ms004.position.x);

    // Consumes live TB5 RDMA links cleanly
    const tb5Edges = out.edges.filter((e) => e.data?.variant === 'mlx');
    expect(tb5Edges).toHaveLength(3);
    expect(tb5Edges[0].data?.label).toBe('80 Gbps TB5');
  });
});
