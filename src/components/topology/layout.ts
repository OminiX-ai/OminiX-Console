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

const CARD_W = 248;
const CARD_H = 114;
const POD_HEADER_H = 62;
const POD_PAD_X = 22;
const POD_PAD_BOTTOM = 22;
const POD_MEMBER_GAP_Y = 64;
const POD_GAP_X = 36;

const MLX_GAP_X = 148;
const MLX_GAP_Y = 96;
const ORIGIN_TO_EDGE_GAP = 220;

const SHIELD_W = 226;
const SHIELD_H = 106;

function inferParallelLabel(pod: ClusterPod): string {
  const n = Math.max(1, pod.member_nodes.length);
  const dev = Math.max(1, pod.total_devices);
  const perNode = Math.max(1, Math.round(dev / n));
  if (dev >= 8 && n >= 2) {
    return `EP${dev} · DP${n} · TP${perNode}`;
  }
  return `EP${dev} · TP${perNode}`;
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

function formatLinkLabel(link: InterNodeLink): string {
  if (link.label) {
    return link.rtt_ms > 0 ? `${link.label} · ${link.rtt_ms}ms` : link.label;
  }
  return `${formatBandwidth(link.bandwidth_gbps)} · ${link.rtt_ms}ms`;
}

export interface TopologyGraphLabels {
  kdnOriginEdge: string;
  standbyRate: (rate: string) => string;
  shieldStandby: string;
}

const DEFAULT_LABELS: TopologyGraphLabels = {
  kdnOriginEdge: 'KDN Origin→Edge',
  standbyRate: (rate: string) => `Standby (${rate})`,
  shieldStandby: 'L3 Shield · Standby',
};

export interface BuildTopologyGraphOptions {
  topology: TopologySnapshot;
  l3Shield: L3ShieldInfo;
  kdnTransferMbps: number;
  selectedNodeId: string | null;
  onSelectNode: (nodeId: string) => void;
  theme?: 'dark' | 'light';
  labels?: TopologyGraphLabels;
}

/**
 * Clean Left-to-Right Tiered Auto-Layout:
 *  - Left Zone: Ascend 910B RoCE Pods (members stacked vertically with intra-pod RoCE edges)
 *  - Center Fabric Channel: KDN Origin -> Edge curved flow links
 *  - Right Zone: Mac Studio MLX Edge Pool in a crisp 2x2 grid + CUDA nodes cleanly below
 *  - Far-Right Zone: L3 Origin Shield
 */
export function buildTopologyGraph({
  topology,
  l3Shield,
  kdnTransferMbps,
  selectedNodeId,
  onSelectNode,
  theme = 'dark',
  labels = DEFAULT_LABELS,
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

  // ── Left Zone: RoCE Pods (vertical member stacks side-by-side) ──
  let leftCursorX = 28;
  const originTopY = 42;
  let originMaxRightX = 0;
  let originMaxBottomY = originTopY;

  for (const pod of topology.pods) {
    const members = pod.member_nodes
      .map((id) => nodeById.get(id))
      .filter((n): n is RegisteredNode => Boolean(n));
    if (members.length === 0) continue;

    for (const m of members) groupedIds.add(m.node_id);

    const podW = CARD_W + POD_PAD_X * 2;
    const podH =
      POD_HEADER_H +
      members.length * CARD_H +
      Math.max(0, members.length - 1) * POD_MEMBER_GAP_Y +
      POD_PAD_BOTTOM;
    const fabricBadge = inferPodFabricBadge(pod, members, topology.links);

    nodes.push({
      id: pod.pod_id,
      type: 'podGroup',
      position: { x: leftCursorX, y: originTopY },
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
          x: POD_PAD_X,
          y: POD_HEADER_H + idx * (CARD_H + POD_MEMBER_GAP_Y),
        },
        data: {
          node: member,
          selected: selectedNodeId === member.node_id,
          onSelect: onSelectNode,
        },
      });
    });

    // Vertical intra-pod RoCE edges between stacked members
    for (let i = 0; i < members.length - 1; i++) {
      const from = members[i];
      const to = members[i + 1];
      const measured = topology.links.find(
        (l) =>
          (l.from_node === from.node_id && l.to_node === to.node_id) ||
          (l.from_node === to.node_id && l.to_node === from.node_id),
      );
      const isDegraded = (measured?.packet_loss_pct ?? 0) >= 1.0;

      edges.push({
        id: `roce-${from.node_id}-${to.node_id}`,
        source: from.node_id,
        target: to.node_id,
        sourceHandle: 'bottom',
        targetHandle: 'top',
        type: 'fabricEdge',
        zIndex: 10,
        data: {
          label: measured ? formatLinkLabel(measured) : fabricBadge,
          variant: isDegraded ? 'degraded' : 'roce',
          active: true,
          curved: false,
        },
      });
    }

    originMaxRightX = Math.max(originMaxRightX, leftCursorX + podW);
    originMaxBottomY = Math.max(originMaxBottomY, originTopY + podH);
    leftCursorX += podW + POD_GAP_X;
  }

  // Standalone Ascend nodes not in any pod
  const ungroupedAscend = topology.nodes.filter(
    (n) => n.hardware.arch === 'ascend' && !groupedIds.has(n.node_id),
  );
  ungroupedAscend.forEach((n, idx) => {
    const y = originTopY + idx * (CARD_H + 36);
    nodes.push({
      id: n.node_id,
      type: 'computeNode',
      position: { x: leftCursorX, y },
      data: {
        node: n,
        selected: selectedNodeId === n.node_id,
        onSelect: onSelectNode,
      },
    });
    originMaxRightX = Math.max(originMaxRightX, leftCursorX + CARD_W);
    originMaxBottomY = Math.max(originMaxBottomY, y + CARD_H);
  });

  // ── Right Zone: Mac Studio MLX Edge Pool in a crisp 2×2 spacious grid ──
  const mlxNodes = topology.nodes.filter(
    (n) => n.hardware.arch === 'mlx' && !groupedIds.has(n.node_id),
  );
  const mlxStartX = originMaxRightX > 0 ? originMaxRightX + ORIGIN_TO_EDGE_GAP : 40;
  const mlxStartY = originTopY + 20;
  const mlxGridPos = new Map<string, { col: number; row: number }>();
  let mlxMaxRightX = mlxStartX;
  let mlxMaxBottomY = mlxStartY;

  mlxNodes.forEach((n, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = mlxStartX + col * (CARD_W + MLX_GAP_X);
    const y = mlxStartY + row * (CARD_H + MLX_GAP_Y);
    mlxGridPos.set(n.node_id, { col, row });
    nodes.push({
      id: n.node_id,
      type: 'computeNode',
      position: { x, y },
      data: {
        node: n,
        selected: selectedNodeId === n.node_id,
        onSelect: onSelectNode,
      },
    });
    mlxMaxRightX = Math.max(mlxMaxRightX, x + CARD_W);
    mlxMaxBottomY = Math.max(mlxMaxBottomY, y + CARD_H);
  });

  // MLX intra-pool links (real measured TB5 RDMA / LAN links or clean structural mesh)
  const mlxIds = new Set(mlxNodes.map((n) => n.node_id));
  const measuredMlxLinks = topology.links.filter(
    (l) => mlxIds.has(l.from_node) && mlxIds.has(l.to_node),
  );

  if (measuredMlxLinks.length > 0) {
    measuredMlxLinks.forEach((link) => {
      const pA = mlxGridPos.get(link.from_node);
      const pB = mlxGridPos.get(link.to_node);
      let sourceHandle = 'right';
      let targetHandle = 'left';
      let curved = false;
      let labelOffsetY = 0;

      if (pA && pB) {
        if (pA.row === pB.row && pA.col < pB.col) {
          sourceHandle = 'right';
          targetHandle = 'left';
        } else if (pA.col === pB.col && pA.row < pB.row) {
          sourceHandle = 'bottom';
          targetHandle = 'top';
        } else if (pA.row < pB.row && pA.col < pB.col) {
          // Diagonal ms001 (0,0) -> ms004 (1,1): curve cleanly from bottom into left
          sourceHandle = 'bottom';
          targetHandle = 'left';
          curved = true;
          labelOffsetY = 14;
        } else if (pA.row < pB.row && pA.col > pB.col) {
          sourceHandle = 'bottom';
          targetHandle = 'right';
          curved = true;
          labelOffsetY = -12;
        }
      }

      const shortLabel = link.label
        ? link.label.replace(/80 Gbps TB5 RDMA/i, '80 Gbps TB5')
        : `${formatBandwidth(link.bandwidth_gbps)}`;

      edges.push({
        id: `mlx-${link.from_node}-${link.to_node}`,
        source: link.from_node,
        target: link.to_node,
        sourceHandle,
        targetHandle,
        type: 'fabricEdge',
        data: {
          label: shortLabel,
          variant: link.packet_loss_pct >= 1.0 ? 'degraded' : 'mlx',
          curved,
          labelOffsetY,
        },
      });
    });
  } else if (mlxNodes.length > 1) {
    for (let i = 1; i < mlxNodes.length; i++) {
      const target = mlxNodes[i];
      const pB = mlxGridPos.get(target.node_id);
      edges.push({
        id: `mlx-mesh-${mlxNodes[0].node_id}-${target.node_id}`,
        source: mlxNodes[0].node_id,
        target: target.node_id,
        sourceHandle: pB?.row === 0 ? 'right' : 'bottom',
        targetHandle: pB?.col === 0 ? 'top' : 'left',
        type: 'fabricEdge',
        data: {
          label: 'TB5 / LAN',
          variant: 'mlx',
          curved: pB?.row === 1 && pB?.col === 1,
          labelOffsetY: pB?.row === 1 && pB?.col === 1 ? 14 : 0,
        },
      });
    }
  }

  // ── Elastic CUDA / Other Pool (cleanly below MLX 2×2 grid) ──
  const otherNodes = topology.nodes.filter(
    (n) => n.hardware.arch !== 'ascend' && n.hardware.arch !== 'mlx' && !groupedIds.has(n.node_id),
  );
  const cudaStartY = Math.max(mlxMaxBottomY, originMaxBottomY) + 84;
  otherNodes.forEach((n, idx) => {
    const x = mlxStartX + idx * (CARD_W + 48);
    nodes.push({
      id: n.node_id,
      type: 'computeNode',
      position: { x, y: cudaStartY },
      data: {
        node: n,
        selected: selectedNodeId === n.node_id,
        onSelect: onSelectNode,
      },
    });
    mlxMaxRightX = Math.max(mlxMaxRightX, x + CARD_W);
  });

  // ── Far-Right Zone: L3 Origin Shield ──
  const shieldX = Math.max(mlxMaxRightX, originMaxRightX) + 148;
  const shieldY = mlxStartY + 56;
  nodes.push({
    id: 'l3-r2-shield',
    type: 'originShield',
    position: { x: shieldX, y: shieldY },
    style: { width: SHIELD_W, height: SHIELD_H },
    data: { shield: l3Shield },
  });

  // ── Center Fabric: Origin Prefill (910B Pod) → Edge Decode (MLX Pool) KDN Edges ──
  const edgeHead = mlxNodes[0];
  if (edgeHead) {
    const originSources =
      topology.pods.length > 0
        ? topology.pods.map((pod, idx) => ({
            id: pod.pod_id,
            sourceHandle: 'pod-right',
            memberIds: new Set(pod.member_nodes),
            targetId: (idx === 0 ? mlxNodes[0] : mlxNodes[2] ?? mlxNodes[0]).node_id,
          }))
        : ungroupedAscend.slice(0, 1).map((n) => ({
            id: n.node_id,
            sourceHandle: 'right',
            memberIds: new Set([n.node_id]),
            targetId: edgeHead.node_id,
          }));

    originSources.forEach((src, idx) => {
      const measured = topology.links.find(
        (l) =>
          (src.memberIds.has(l.from_node) && mlxIds.has(l.to_node)) ||
          (src.memberIds.has(l.to_node) && mlxIds.has(l.from_node)) ||
          l.transport === 'kdn',
      );
      const isActiveKdn = kdnTransferMbps > 0;
      const rateLabel = isActiveKdn
        ? `${kdnTransferMbps >= 100 ? kdnTransferMbps.toFixed(0) : kdnTransferMbps.toFixed(1)} Mbps`
        : '0 Mbps';

      const mainLabel = measured?.label
        ? measured.label.replace(/10 GbE KDN Origin→Edge/i, labels.kdnOriginEdge)
        : labels.kdnOriginEdge;

      edges.push({
        id: `kdn-${src.id}-${src.targetId}`,
        source: src.id,
        target: src.targetId,
        sourceHandle: src.sourceHandle,
        targetHandle: 'left',
        type: 'fabricEdge',
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color:
            theme === 'light'
              ? isActiveKdn
                ? '#059669'
                : '#7c3aed'
              : isActiveKdn
                ? '#10b981'
                : '#a78bfa',
          width: 14,
          height: 14,
        },
        data: {
          label: mainLabel,
          sublabel: isActiveKdn ? rateLabel : labels.standbyRate(rateLabel),
          variant: (measured?.packet_loss_pct ?? 0) >= 1.0 ? 'degraded' : 'kdn',
          active: isActiveKdn,
          curved: true,
          labelOffsetY: idx === 0 ? -12 : 16,
        },
      });
    });
  }

  // ── CUDA ↔ MLX cross-tier links ──
  const otherIds = new Set(otherNodes.map((n) => n.node_id));
  for (const link of topology.links) {
    if (
      (otherIds.has(link.from_node) && mlxIds.has(link.to_node)) ||
      (mlxIds.has(link.from_node) && otherIds.has(link.to_node))
    ) {
      const fromOther = otherIds.has(link.from_node);
      const mlxTarget = fromOther ? link.to_node : link.from_node;
      const cudaNode = fromOther ? link.from_node : link.to_node;
      const anchorMlx = mlxNodes[2]?.node_id ?? mlxTarget;
      edges.push({
        id: `cuda-${cudaNode}-${anchorMlx}`,
        source: anchorMlx,
        target: cudaNode,
        sourceHandle: 'bottom',
        targetHandle: 'top',
        type: 'fabricEdge',
        data: {
          label: formatLinkLabel(link),
          variant: link.packet_loss_pct >= 1.0 ? 'degraded' : 'mlx',
          curved: true,
        },
      });
    }
  }

  // ── Far-Right L3 Origin Shield Edge ──
  const shieldAnchorId =
    mlxNodes[1]?.node_id ??
    mlxNodes[0]?.node_id ??
    topology.pods[topology.pods.length - 1]?.pod_id ??
    ungroupedAscend[0]?.node_id;

  if (shieldAnchorId) {
    const shieldLink = topology.links.find(
      (l) => l.to_node === 'l3-r2-shield' || l.from_node === 'l3-r2-shield',
    );
    const isPod = topology.pods.some((p) => p.pod_id === shieldAnchorId);
    edges.push({
      id: `shield-${shieldAnchorId}`,
      source: shieldAnchorId,
      target: 'l3-r2-shield',
      sourceHandle: isPod ? 'pod-right' : 'right',
      targetHandle: 'shield-left',
      type: 'fabricEdge',
      data: {
        label: shieldLink
          ? formatLinkLabel(shieldLink)
          : l3Shield.configured
            ? `WAN · S3/R2 · ${l3Shield.rtt_ms}ms`
            : labels.shieldStandby,
        variant: 'shield',
        active: l3Shield.configured,
        curved: true,
      },
    });
  }

  return { nodes, edges };
}
