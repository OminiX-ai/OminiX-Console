import { MarkerType } from '@xyflow/react';
import type {
  ClusterPod,
  InterNodeLink,
  L3ShieldInfo,
  RegisteredNode,
  TopologySnapshot,
} from '../../types/ominix';
import { formatBandwidth } from '../../utils/format';
import type { TopologyFlowEdge, TopologyFlowNode } from './types';

const CARD_W = 272;
const CARD_H = 148;
const POD_HEADER_H = 58;
const POD_PAD_X = 20;
const POD_PAD_BOTTOM = 22;
const POD_MEMBER_GAP = 112;
const POD_GAP_X = 48;
const ROW_GAP_X = 46;
const SHIELD_W = 248;
const SHIELD_H = 140;

function inferParallelLabel(pod: ClusterPod): string {
  const n = Math.max(1, pod.member_nodes.length);
  const dev = Math.max(1, pod.total_devices);
  const perNode = Math.max(1, Math.round(dev / n));
  if (dev >= 8 && n >= 2) {
    return `EP${dev} / DP${n} / TP${perNode}`;
  }
  return `EP${dev} / TP${perNode}`;
}

function inferPodFabricBadge(
  pod: ClusterPod,
  members: RegisteredNode[],
  links: InterNodeLink[],
): string {
  const memberSet = new Set(pod.member_nodes);
  const measured = links.find(
    (l) => memberSet.has(l.from_node) && memberSet.has(l.to_node),
  );
  if (measured) {
    if (measured.label) return measured.label;
    return `${formatBandwidth(measured.bandwidth_gbps)} RoCE`;
  }
  const hwBw = members.find((m) => (m.hardware.link_bandwidth_gbps ?? 0) > 0)?.hardware
    .link_bandwidth_gbps;
  if (hwBw && hwBw >= 400) {
    return `${formatBandwidth(hwBw)} RoCE`;
  }
  if (hwBw) {
    return `${hwBw.toFixed(0)} GbE RoCE`;
  }
  return 'RoCE Fabric';
}

export interface BuildTopologyGraphOptions {
  topology: TopologySnapshot;
  l3Shield: L3ShieldInfo;
  kdnTransferMbps: number;
  selectedNodeId: string | null;
  onSelectNode: (nodeId: string) => void;
}

export function buildTopologyGraph({
  topology,
  l3Shield,
  kdnTransferMbps,
  selectedNodeId,
  onSelectNode,
}: BuildTopologyGraphOptions): {
  nodes: TopologyFlowNode[];
  edges: TopologyFlowEdge[];
} {
  if (topology.nodes.length === 0) {
    return { nodes: [], edges: [] };
  }

  const nodes: TopologyFlowNode[] = [];
  const edges: TopologyFlowEdge[] = [];
  const nodeById = new Map(topology.nodes.map((n) => [n.node_id, n]));
  const groupedIds = new Set<string>();

  let maxComputeRightX = 0;

  // ── Tier 1 (Top): Multi-node RoCE Pods + standalone Ascend nodes ──
  let cursorX = 24;
  const tier1Y = 24;
  let tier1BottomY = tier1Y;

  for (const pod of topology.pods) {
    const members = pod.member_nodes
      .map((id) => nodeById.get(id))
      .filter((n): n is RegisteredNode => Boolean(n));
    if (members.length === 0) continue;

    for (const m of members) groupedIds.add(m.node_id);

    const podW =
      POD_PAD_X * 2 +
      members.length * CARD_W +
      Math.max(0, members.length - 1) * POD_MEMBER_GAP;
    const podH = POD_HEADER_H + CARD_H + POD_PAD_BOTTOM;
    const fabricBadge = inferPodFabricBadge(pod, members, topology.links);

    nodes.push({
      id: pod.pod_id,
      type: 'podGroup',
      position: { x: cursorX, y: tier1Y },
      style: { width: podW, height: podH },
      data: {
        pod,
        parallelLabel: inferParallelLabel(pod),
        fabricBadge,
      },
    });

    members.forEach((member, idx) => {
      nodes.push({
        id: member.node_id,
        type: 'computeNode',
        parentId: pod.pod_id,
        extent: 'parent',
        position: {
          x: POD_PAD_X + idx * (CARD_W + POD_MEMBER_GAP),
          y: POD_HEADER_H,
        },
        data: {
          node: member,
          selected: selectedNodeId === member.node_id,
          onSelect: onSelectNode,
        },
      });
    });

    // Intra-Pod RoCE edges connecting adjacent members
    for (let i = 0; i < members.length - 1; i++) {
      const from = members[i];
      const to = members[i + 1];
      const measured = topology.links.find(
        (l) =>
          (l.from_node === from.node_id && l.to_node === to.node_id) ||
          (l.from_node === to.node_id && l.to_node === from.node_id),
      );
      const isDegraded = (measured?.packet_loss_pct ?? 0) >= 1.0;
      const edgeLabel = measured
        ? measured.label
          ? `${measured.label} · ${measured.rtt_ms}ms`
          : `${formatBandwidth(measured.bandwidth_gbps)} · ${measured.rtt_ms}ms`
        : fabricBadge;

      edges.push({
        id: `roce-${from.node_id}-${to.node_id}`,
        source: from.node_id,
        target: to.node_id,
        sourceHandle: 'right',
        targetHandle: 'left',
        type: 'fabricEdge',
        zIndex: 10,
        data: {
          label: edgeLabel,
          variant: isDegraded ? 'degraded' : 'roce',
          active: true,
          curved: false,
        },
      });
    }

    cursorX += podW + POD_GAP_X;
    maxComputeRightX = Math.max(maxComputeRightX, cursorX - POD_GAP_X);
    tier1BottomY = Math.max(tier1BottomY, tier1Y + podH);
  }

  // Standalone Ascend nodes not in any pod
  const ungroupedAscend = topology.nodes.filter(
    (n) => n.hardware.arch === 'ascend' && !groupedIds.has(n.node_id),
  );
  for (const n of ungroupedAscend) {
    nodes.push({
      id: n.node_id,
      type: 'computeNode',
      position: { x: cursorX, y: tier1Y + 24 },
      data: {
        node: n,
        selected: selectedNodeId === n.node_id,
        onSelect: onSelectNode,
      },
    });
    cursorX += CARD_W + ROW_GAP_X;
    maxComputeRightX = Math.max(maxComputeRightX, cursorX - ROW_GAP_X);
    tier1BottomY = Math.max(tier1BottomY, tier1Y + 24 + CARD_H);
  }

  // ── Tier 2 (Middle): Edge Decode Pool (Apple Silicon MLX) ──
  const mlxNodes = topology.nodes.filter(
    (n) => n.hardware.arch === 'mlx' && !groupedIds.has(n.node_id),
  );
  const tier2Y = tier1BottomY > tier1Y ? tier1BottomY + 96 : 24;
  let tier2BottomY = tier2Y;

  mlxNodes.forEach((n, idx) => {
    const x = 24 + idx * (CARD_W + ROW_GAP_X);
    nodes.push({
      id: n.node_id,
      type: 'computeNode',
      position: { x, y: tier2Y },
      data: {
        node: n,
        selected: selectedNodeId === n.node_id,
        onSelect: onSelectNode,
      },
    });
    maxComputeRightX = Math.max(maxComputeRightX, x + CARD_W);
    tier2BottomY = Math.max(tier2BottomY, tier2Y + CARD_H);
  });

  // Intra-MLX links: prefer real measured links; otherwise show clean structural TB5/LAN pool link without fake numbers
  const mlxIds = new Set(mlxNodes.map((n) => n.node_id));
  const measuredMlxLinks = topology.links.filter(
    (l) => mlxIds.has(l.from_node) && mlxIds.has(l.to_node),
  );

  if (measuredMlxLinks.length > 0) {
    for (const link of measuredMlxLinks) {
      edges.push({
        id: `mlx-${link.from_node}-${link.to_node}`,
        source: link.from_node,
        target: link.to_node,
        sourceHandle: 'right',
        targetHandle: 'left',
        type: 'fabricEdge',
        data: {
          label: link.label
            ? `${link.label} · ${link.rtt_ms}ms`
            : `${formatBandwidth(link.bandwidth_gbps)} · ${link.rtt_ms}ms`,
          variant: link.packet_loss_pct >= 1.0 ? 'degraded' : 'mlx',
          curved: false,
        },
      });
    }
  } else if (mlxNodes.length > 1) {
    for (let i = 0; i < mlxNodes.length - 1; i++) {
      edges.push({
        id: `mlx-mesh-${mlxNodes[i].node_id}-${mlxNodes[i + 1].node_id}`,
        source: mlxNodes[i].node_id,
        target: mlxNodes[i + 1].node_id,
        sourceHandle: 'right',
        targetHandle: 'left',
        type: 'fabricEdge',
        data: {
          label: 'TB5 / LAN',
          variant: 'mlx',
          curved: false,
        },
      });
    }
  }

  // ── Tier 3 (Bottom): Elastic CUDA / CPU Pool ──
  const otherNodes = topology.nodes.filter(
    (n) => n.hardware.arch !== 'ascend' && n.hardware.arch !== 'mlx' && !groupedIds.has(n.node_id),
  );
  const tier3Y = tier2BottomY > tier2Y ? tier2BottomY + 90 : tier1BottomY + 90;

  otherNodes.forEach((n, idx) => {
    const x = 24 + idx * (CARD_W + ROW_GAP_X);
    nodes.push({
      id: n.node_id,
      type: 'computeNode',
      position: { x, y: tier3Y },
      data: {
        node: n,
        selected: selectedNodeId === n.node_id,
        onSelect: onSelectNode,
      },
    });
    maxComputeRightX = Math.max(maxComputeRightX, x + CARD_W);
  });

  // ── Right Column: L3 Origin Shield ──
  const shieldX = Math.max(760, maxComputeRightX + 128);
  const shieldY = Math.max(72, Math.round((tier2Y + tier1Y) / 2) - 24);
  nodes.push({
    id: 'l3-r2-shield',
    type: 'originShield',
    position: { x: shieldX, y: shieldY },
    style: { width: SHIELD_W, height: SHIELD_H },
    data: { shield: l3Shield },
  });

  // ── Cross-Tier Origin Prefill (910B Pod) → Edge Decode (Mac Studio MLX) KDN Links ──
  const edgePrimary = mlxNodes[0];
  if (edgePrimary) {
    const originPodSources =
      topology.pods.length > 0
        ? topology.pods.map((p, idx) => ({
            id: p.pod_id,
            sourceHandle: 'pod-bottom',
            memberIds: new Set(p.member_nodes),
            targetNode: mlxNodes[Math.min(idx * 3, mlxNodes.length - 1)] ?? edgePrimary,
          }))
        : ungroupedAscend.slice(0, 1).map((n) => ({
            id: n.node_id,
            sourceHandle: 'bottom',
            memberIds: new Set([n.node_id]),
            targetNode: edgePrimary,
          }));

    originPodSources.forEach((src, idx) => {
      const measured = topology.links.find(
        (l) =>
          (src.memberIds.has(l.from_node) && mlxIds.has(l.to_node)) ||
          (src.memberIds.has(l.to_node) && mlxIds.has(l.from_node)),
      );
      const isActiveKdn = kdnTransferMbps > 0;
      const kdnRateLabel = isActiveKdn
        ? `${kdnTransferMbps >= 100 ? kdnTransferMbps.toFixed(0) : kdnTransferMbps.toFixed(1)} Mbps`
        : 'Standby (0 Mbps)';

      const linkPrefix = measured
        ? measured.label
          ? `${measured.label} · ${measured.rtt_ms}ms`
          : `${formatBandwidth(measured.bandwidth_gbps)} · ${measured.rtt_ms}ms`
        : 'KDN Prefill → Edge';

      edges.push({
        id: `kdn-${src.id}-${src.targetNode.node_id}`,
        source: src.id,
        target: src.targetNode.node_id,
        sourceHandle: src.sourceHandle,
        targetHandle: 'top',
        type: 'fabricEdge',
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: isActiveKdn ? '#10b981' : '#a78bfa',
          width: 15,
          height: 15,
        },
        data: {
          label: linkPrefix,
          sublabel: kdnRateLabel,
          variant: (measured?.packet_loss_pct ?? 0) >= 1.0 ? 'degraded' : 'kdn',
          active: isActiveKdn,
          curved: true,
          labelOffsetY: idx % 2 === 0 ? -4 : 8,
        },
      });
    });
  }

  // ── CUDA / Other cross-tier links ──
  const otherIds = new Set(otherNodes.map((n) => n.node_id));
  for (const link of topology.links) {
    if (
      (otherIds.has(link.from_node) && mlxIds.has(link.to_node)) ||
      (mlxIds.has(link.from_node) && otherIds.has(link.to_node))
    ) {
      const fromIsOther = otherIds.has(link.from_node);
      edges.push({
        id: `cuda-${link.from_node}-${link.to_node}`,
        source: fromIsOther ? link.to_node : link.from_node,
        target: fromIsOther ? link.from_node : link.to_node,
        sourceHandle: 'bottom',
        targetHandle: 'top',
        type: 'fabricEdge',
        data: {
          label: link.label
            ? `${link.label} · ${link.rtt_ms}ms`
            : `${formatBandwidth(link.bandwidth_gbps)} · ${link.rtt_ms}ms`,
          variant: link.packet_loss_pct >= 1.0 ? 'degraded' : 'mlx',
          curved: true,
        },
      });
    }
  }

  // ── L3 Origin Shield Links ──
  const primaryOriginId =
    topology.pods[topology.pods.length - 1]?.pod_id ??
    ungroupedAscend[ungroupedAscend.length - 1]?.node_id ??
    mlxNodes[mlxNodes.length - 1]?.node_id;

  if (primaryOriginId) {
    const shieldLink = topology.links.find(
      (l) => l.to_node === 'l3-r2-shield' || l.from_node === 'l3-r2-shield',
    );
    const isPod = topology.pods.some((p) => p.pod_id === primaryOriginId);
    edges.push({
      id: `shield-${primaryOriginId}`,
      source: primaryOriginId,
      target: 'l3-r2-shield',
      sourceHandle: isPod ? 'pod-right' : 'right',
      targetHandle: 'shield-left',
      type: 'fabricEdge',
      data: {
        label: shieldLink
          ? `${shieldLink.label ?? 'WAN · S3/R2'} · ${shieldLink.rtt_ms}ms`
          : l3Shield.configured
            ? `WAN · S3/R2 · ${l3Shield.rtt_ms}ms`
            : 'L3 Shield · Standby',
        variant: 'shield',
        active: l3Shield.configured,
        curved: true,
      },
    });
  }

  return { nodes, edges };
}
