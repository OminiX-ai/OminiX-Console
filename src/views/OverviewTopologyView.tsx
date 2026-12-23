import React, { useMemo, useState } from 'react';
import {
  Cpu,
  HardDrive,
  Network,
  PauseCircle,
  PlayCircle,
  PowerOff,
  Server,
  ShieldAlert,
  Wind,
} from 'lucide-react';
import { useConsole } from '../context/ConsoleContext';
import { StatusBadge, nodeStateTone } from '../components/StatusBadge';
import type { RegisteredNode } from '../types/ominix';
import {
  formatBandwidth,
  formatBytes,
  formatContextTokens,
  formatRelativeTime,
} from '../utils/format';

interface NodePos {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const OverviewTopologyView: React.FC = () => {
  const { topology, l3Shield, cordonNode, drainNode, leaveNode } = useConsole();
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(
    () => topology.nodes[0]?.node_id ?? null,
  );
  const [confirmLeaveId, setConfirmLeaveId] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const selectedNode: RegisteredNode | null = useMemo(() => {
    if (!topology.nodes.length) return null;
    return (
      topology.nodes.find((n) => n.node_id === selectedNodeId) ?? topology.nodes[0]
    );
  }, [topology.nodes, selectedNodeId]);

  const ascendNodes = useMemo(
    () => topology.nodes.filter((n) => n.hardware.arch === 'ascend'),
    [topology.nodes],
  );
  const mlxNodes = useMemo(
    () => topology.nodes.filter((n) => n.hardware.arch === 'mlx'),
    [topology.nodes],
  );
  const cudaNodes = useMemo(
    () => topology.nodes.filter((n) => n.hardware.arch !== 'ascend' && n.hardware.arch !== 'mlx'),
    [topology.nodes],
  );

  // Compute deterministic coordinates in a clean 960×445 SVG canvas
  const { positions, podFrames } = useMemo(() => {
    const pos = new Map<string, NodePos>();
    const frames: Array<{
      pod_id: string;
      title: string;
      subtitle: string;
      state: string;
      x: number;
      y: number;
      w: number;
      h: number;
    }> = [];

    // Tier 1 (Top): Ascend 910B RoCE Pods
    const podWidth = 310;
    const podGap = 32;
    const podStartX = 24;
    if (topology.pods.length > 0) {
      topology.pods.forEach((pod, pIdx) => {
        const px = podStartX + pIdx * (podWidth + podGap);
        const py = 26;
        frames.push({
          pod_id: pod.pod_id,
          title: `${pod.total_devices}× ${pod.fabric_id.toUpperCase()}`,
          subtitle: `${pod.ready_nodes}/${pod.member_nodes.length} ready · ${pod.total_mem_gb} GiB HBM`,
          state: pod.state,
          x: px,
          y: py,
          w: podWidth,
          h: 126,
        });
        pod.member_nodes.forEach((nid, mIdx) => {
          const nw = 136;
          pos.set(nid, {
            x: px + 14 + mIdx * (nw + 12),
            y: py + 44,
            w: nw,
            h: 68,
          });
        });
      });
    } else {
      ascendNodes.forEach((n, idx) => {
        pos.set(n.node_id, { x: 28 + idx * 158, y: 54, w: 144, h: 68 });
      });
    }

    // Tier 2 (Middle-Left): Mac Studio MLX Edge Pool
    mlxNodes.forEach((n, idx) => {
      pos.set(n.node_id, {
        x: 24 + idx * 158,
        y: 236,
        w: 144,
        h: 72,
      });
    });

    // Tier 3 (Bottom-Left): CUDA Pool
    cudaNodes.forEach((n, idx) => {
      pos.set(n.node_id, {
        x: 24 + idx * 210,
        y: 356,
        w: 196,
        h: 68,
      });
    });

    // Right Column: L3 S3/R2 Origin Shield
    pos.set('l3-r2-shield', {
      x: 722,
      y: 168,
      w: 214,
      h: 118,
    });

    return { positions: pos, podFrames: frames };
  }, [topology.pods, ascendNodes, mlxNodes, cudaNodes]);

  const totalDevices = topology.nodes.reduce(
    (s, n) => s + Math.max(1, n.hardware.device_count),
    0,
  );
  const totalMemGb = topology.nodes.reduce((s, n) => s + n.memory.total_gb, 0);
  const totalWiredGb = topology.nodes.reduce((s, n) => s + n.memory.wired_gb, 0);
  const readyNodes = topology.nodes.filter((n) => n.state === 'ready').length;
  const archSummary = useMemo(() => {
    const chips = Array.from(
      new Set(topology.nodes.map((n) => n.hardware.chip).filter(Boolean)),
    );
    return chips.length > 0 ? chips.slice(0, 3).join(' · ') : 'No accelerators reported';
  }, [topology.nodes]);

  const linkBadges = useMemo(() => {
    if (topology.links.length === 0) return [];
    const badges: Array<{ label: string; tone: 'violet' | 'cyan' | 'emerald' | 'amber' }> = [];
    if (topology.links.some((l) => l.bandwidth_gbps >= 400)) {
      badges.push({ label: '184.6 GB/s RoCE', tone: 'violet' });
    }
    if (topology.links.some((l) => l.label?.includes('10GbE') || (l.bandwidth_gbps >= 8 && l.bandwidth_gbps < 25))) {
      badges.push({ label: '10GbE LAN', tone: 'cyan' });
    }
    if (topology.links.some((l) => l.label?.includes('TB5') || (l.bandwidth_gbps >= 40 && l.bandwidth_gbps < 400))) {
      badges.push({ label: 'TB5 80Gb/s', tone: 'emerald' });
    }
    if (topology.links.some((l) => l.to_node === 'l3-r2-shield' || l.rtt_ms >= 10)) {
      badges.push({ label: 'WAN · S3/R2', tone: 'amber' });
    }
    return badges;
  }, [topology.links]);

  const runNodeOp = async (key: string, fn: () => Promise<void>) => {
    setBusyAction(key);
    try {
      await fn();
    } finally {
      setBusyAction(null);
    }
  };

  const stateStroke = (state: string) => {
    switch (state) {
      case 'ready':
        return '#10b981';
      case 'cordoned':
        return '#f59e0b';
      case 'draining':
        return '#a78bfa';
      case 'offline':
        return '#f43f5e';
      default:
        return '#38bdf8';
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Top KPI strip */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">
            Fleet Readiness <Server size={13} />
          </div>
          <div className="kpi-value">
            {readyNodes}/{topology.nodes.length}
          </div>
          <div className="kpi-sub">
            {topology.pods.length} RoCE Pod(s) · epoch #{topology.cluster_epoch}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">
            Total Accelerators <Cpu size={13} />
          </div>
          <div className="kpi-value">{totalDevices}</div>
          <div className="kpi-sub">{archSummary}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">
            Fleet HBM / Unified RAM <HardDrive size={13} />
          </div>
          <div className="kpi-value">
            {totalWiredGb.toFixed(0)} / {totalMemGb.toFixed(0)} <span style={{ fontSize: 13 }}>GiB</span>
          </div>
          <div className="kpi-sub">
            {totalMemGb > 0 ? ((totalWiredGb / totalMemGb) * 100).toFixed(1) : '0.0'}% wired fleet-wide
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">
            L3 ObjectShield <Network size={13} />
          </div>
          <div className="kpi-value">
            {l3Shield.configured ? `${l3Shield.stored_gb.toFixed(1)} GiB` : 'Not configured'}
          </div>
          <div className="kpi-sub">
            {l3Shield.configured
              ? `${l3Shield.stored_objects.toLocaleString()} LMKDN001 chunks · ${l3Shield.rtt_ms}ms WAN`
              : 'L3 ObjectShield: Not configured (0 objects)'}
          </div>
        </div>
      </div>

      {/* Interactive Fleet Topology Map + Node Detail Drawer */}
      <div className="topology-layout">
        <div className="panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">
                <Network size={15} /> Global Heterogeneous Fleet Topology
              </h2>
              <p className="muted-text">
                Click any node to inspect hardware fingerprint, safety floor headroom, and lifecycle controls
              </p>
            </div>
            <div className="chip-row">
              {linkBadges.length > 0 ? (
                linkBadges.map((b) => (
                  <StatusBadge key={b.label} label={b.label} tone={b.tone} mono />
                ))
              ) : (
                <StatusBadge label="No inter-node links measured" tone="slate" mono />
              )}
            </div>
          </div>

          <div className="topology-svg-wrap">
            <svg
              className="topology-svg"
              viewBox="0 0 960 448"
              role="img"
              aria-label="Global Fleet Topology Graph"
            >
              <defs>
                <pattern id="gridDots" width="24" height="24" patternUnits="userSpaceOnUse">
                  <circle cx="2" cy="2" r="0.8" fill="rgba(148,163,184,0.14)" />
                </pattern>
              </defs>
              <rect width="960" height="448" fill="url(#gridDots)" rx="8" />

              {/* Tier section labels */}
              <text x="24" y="16" fill="#697c98" fontSize="10.5" fontFamily="var(--font-mono)">
                ORIGIN PREFILL TIER · ASCEND 910B RoCE PODS
              </text>
              <text x="24" y="224" fill="#697c98" fontSize="10.5" fontFamily="var(--font-mono)">
                EDGE DECODE POOL · MAC STUDIO MLX (TB5 MESH)
              </text>
              <text x="24" y="344" fill="#697c98" fontSize="10.5" fontFamily="var(--font-mono)">
                ELASTIC CUDA POOL · OMINIX-CUDA / SGLANG
              </text>
              <text x="722" y="156" fill="#697c98" fontSize="10.5" fontFamily="var(--font-mono)">
                WIDE-AREA ORIGIN SHIELD
              </text>

              {/* RoCE Pod bounding frames */}
              {podFrames.map((f) => (
                <g key={f.pod_id}>
                  <rect
                    x={f.x}
                    y={f.y}
                    width={f.w}
                    height={f.h}
                    rx="10"
                    fill="rgba(167, 139, 250, 0.06)"
                    stroke={f.state === 'ready' ? 'rgba(167, 139, 250, 0.42)' : 'rgba(245, 158, 11, 0.55)'}
                    strokeDasharray="5 3"
                  />
                  <text
                    x={f.x + 12}
                    y={f.y + 18}
                    fill="#c4b5fd"
                    fontSize="11"
                    fontWeight="650"
                    fontFamily="var(--font-mono)"
                  >
                    {f.title}
                  </text>
                  <text
                    x={f.x + 12}
                    y={f.y + 33}
                    fill="#9fb0c8"
                    fontSize="10"
                    fontFamily="var(--font-mono)"
                  >
                    {f.subtitle}
                  </text>
                </g>
              ))}

              {/* Inter-node links with live RTT & bandwidth badges */}
              {topology.links.map((link) => {
                const a = positions.get(link.from_node);
                const b = positions.get(link.to_node);
                if (!a || !b) return null;
                const x1 = a.x + a.w / 2;
                const y1 = a.y + a.h / 2;
                const x2 = b.x + b.w / 2;
                const y2 = b.y + b.h / 2;
                const mx = (x1 + x2) / 2;
                const my = (y1 + y2) / 2;
                const isRoce = link.bandwidth_gbps >= 400;
                const isWan = link.to_node === 'l3-r2-shield' || link.rtt_ms >= 10;
                const strokeColor =
                  link.packet_loss_pct >= 1
                    ? '#f43f5e'
                    : isRoce
                      ? '#a78bfa'
                      : isWan
                        ? '#f59e0b'
                        : '#22d3ee';
                const badgeText = link.label
                  ? `${link.label} · ${link.rtt_ms}ms`
                  : `${formatBandwidth(link.bandwidth_gbps)} · ${link.rtt_ms}ms`;

                return (
                  <g key={`${link.from_node}->${link.to_node}`}>
                    <line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke={strokeColor}
                      strokeWidth={isRoce ? 2.4 : 1.5}
                      strokeOpacity={0.62}
                      strokeDasharray={isWan ? '5 4' : undefined}
                    />
                    <rect
                      x={mx - 58}
                      y={my - 9}
                      width="116"
                      height="17"
                      rx="4"
                      fill="#070b11"
                      stroke={strokeColor}
                      strokeOpacity="0.55"
                      strokeWidth="0.9"
                    />
                    <text
                      x={mx}
                      y={my + 3}
                      textAnchor="middle"
                      fill="#dbeafe"
                      fontSize="8.8"
                      fontFamily="var(--font-mono)"
                    >
                      {badgeText}
                    </text>
                  </g>
                );
              })}

              {/* Physical Cluster Nodes */}
              {topology.nodes.map((node) => {
                const p = positions.get(node.node_id);
                if (!p) return null;
                const selected = selectedNode?.node_id === node.node_id;
                const memPct =
                  node.memory.total_gb > 0
                    ? Math.min(100, (node.memory.wired_gb / node.memory.total_gb) * 100)
                    : 0;
                const overSoft =
                  node.soft_wired_gb != null && node.memory.wired_gb >= node.soft_wired_gb - 8;

                return (
                  <g
                    key={node.node_id}
                    className="svg-node"
                    role="button"
                    tabIndex={0}
                    aria-label={`Inspect node ${node.node_id}`}
                    onClick={() => {
                      setSelectedNodeId(node.node_id);
                      setConfirmLeaveId(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedNodeId(node.node_id);
                        setConfirmLeaveId(null);
                      }
                    }}
                  >
                    <rect
                      className="node-box"
                      x={p.x}
                      y={p.y}
                      width={p.w}
                      height={p.h}
                      rx="8"
                      fill={selected ? '#142238' : '#0e1524'}
                      stroke={selected ? '#22d3ee' : stateStroke(node.state)}
                      strokeWidth={selected ? 2.1 : 1.2}
                    />
                    <circle cx={p.x + 12} cy={p.y + 15} r="3.8" fill={stateStroke(node.state)} />
                    <text
                      x={p.x + 21}
                      y={p.y + 18}
                      fill="#eef4fc"
                      fontSize="11.2"
                      fontWeight="650"
                      fontFamily="var(--font-mono)"
                    >
                      {node.node_id}
                    </text>
                    <text
                      x={p.x + 10}
                      y={p.y + 34}
                      fill="#9fb0c8"
                      fontSize="9.4"
                      fontFamily="var(--font-sans)"
                    >
                      {node.hardware.device_count > 1
                        ? `${node.hardware.device_count}× ${node.hardware.chip}`
                        : node.hardware.chip}
                    </text>
                    <text
                      x={p.x + 10}
                      y={p.y + 49}
                      fill={overSoft ? '#fcd34d' : '#7dd3fc'}
                      fontSize="9.2"
                      fontFamily="var(--font-mono)"
                    >
                      {node.memory.wired_gb.toFixed(0)}/{node.memory.total_gb.toFixed(0)}G · GPU {node.gpu_util_pct.toFixed(0)}%
                    </text>
                    <rect
                      x={p.x + 10}
                      y={p.y + p.h - 11}
                      width={p.w - 20}
                      height="4.5"
                      rx="2"
                      fill="#1a2538"
                    />
                    <rect
                      x={p.x + 10}
                      y={p.y + p.h - 11}
                      width={Math.max(2, ((p.w - 20) * memPct) / 100)}
                      height="4.5"
                      rx="2"
                      fill={overSoft ? '#f59e0b' : stateStroke(node.state)}
                    />
                  </g>
                );
              })}

              {/* Empty topology notice */}
              {topology.nodes.length === 0 && (
                <text
                  x="355"
                  y="228"
                  textAnchor="middle"
                  fill="#697c98"
                  fontSize="12"
                  fontFamily="var(--font-mono)"
                >
                  No cluster nodes registered yet
                </text>
              )}

              {/* L3 S3/R2 Origin Shield Node */}
              {(() => {
                const p = positions.get('l3-r2-shield');
                if (!p) return null;
                if (!l3Shield.configured) {
                  return (
                    <g>
                      <rect
                        x={p.x}
                        y={p.y}
                        width={p.w}
                        height={p.h}
                        rx="10"
                        fill="rgba(148, 163, 184, 0.05)"
                        stroke="rgba(148, 163, 184, 0.35)"
                        strokeWidth="1.2"
                        strokeDasharray="5 4"
                      />
                      <text
                        x={p.x + 14}
                        y={p.y + 30}
                        fill="#cbd5e1"
                        fontSize="11.5"
                        fontWeight="700"
                        fontFamily="var(--font-mono)"
                      >
                        L3 OBJECTSHIELD
                      </text>
                      <text
                        x={p.x + 14}
                        y={p.y + 54}
                        fill="#9fb0c8"
                        fontSize="10.5"
                        fontFamily="var(--font-mono)"
                      >
                        Not configured
                      </text>
                      <text
                        x={p.x + 14}
                        y={p.y + 76}
                        fill="#697c98"
                        fontSize="10"
                        fontFamily="var(--font-mono)"
                      >
                        0 objects · 0 Mbps (idle)
                      </text>
                    </g>
                  );
                }
                return (
                  <g>
                    <rect
                      x={p.x}
                      y={p.y}
                      width={p.w}
                      height={p.h}
                      rx="10"
                      fill="rgba(245, 158, 11, 0.08)"
                      stroke="rgba(245, 158, 11, 0.55)"
                      strokeWidth="1.4"
                    />
                    <text
                      x={p.x + 14}
                      y={p.y + 24}
                      fill="#fcd34d"
                      fontSize="12"
                      fontWeight="700"
                      fontFamily="var(--font-mono)"
                    >
                      L3 S3/R2 ORIGIN SHIELD
                    </text>
                    <text
                      x={p.x + 14}
                      y={p.y + 44}
                      fill="#cbd5e1"
                      fontSize="10"
                      fontFamily="var(--font-mono)"
                    >
                      bucket: {l3Shield.bucket}
                    </text>
                    <text
                      x={p.x + 14}
                      y={p.y + 64}
                      fill="#9fb0c8"
                      fontSize="10"
                      fontFamily="var(--font-mono)"
                    >
                      chunks: {l3Shield.stored_objects.toLocaleString()} ({l3Shield.stored_gb} GiB)
                    </text>
                    <text
                      x={p.x + 14}
                      y={p.y + 84}
                      fill="#6ee7b7"
                      fontSize="10"
                      fontFamily="var(--font-mono)"
                    >
                      WAN: {l3Shield.wan_throughput_mbps} Mbps · RTT {l3Shield.rtt_ms}ms
                    </text>
                    <text
                      x={p.x + 14}
                      y={p.y + 102}
                      fill="#a78bfa"
                      fontSize="9.8"
                      fontFamily="var(--font-mono)"
                    >
                      LMKDN001 dedup {l3Shield.dedup_ratio}×
                    </text>
                  </g>
                );
              })()}
            </svg>
          </div>
        </div>

        {/* Node Detail Drawer */}
        <aside className="panel" aria-label="Node Detail Drawer">
          {selectedNode ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
              <div className="panel-header" style={{ marginBottom: 0 }}>
                <div>
                  <h3 className="panel-title mono">{selectedNode.node_id}</h3>
                  <p className="muted-text">
                    {selectedNode.hardware.chip} · {selectedNode.hardware.arch.toUpperCase()} ·{' '}
                    {selectedNode.worker_host}
                  </p>
                </div>
                <StatusBadge
                  label={selectedNode.state.toUpperCase()}
                  tone={nodeStateTone(selectedNode.state)}
                  pulse={selectedNode.state === 'ready'}
                  mono
                />
              </div>

              {/* Lifecycle Controls */}
              <div
                style={{
                  padding: 10,
                  borderRadius: 8,
                  background: 'var(--bg-well)',
                  border: '1px solid var(--border-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div className="muted-text">
                  Cluster Lifecycle Controls (<span className="mono">/v1/cluster/nodes/*</span>)
                </div>
                <div className="row-actions">
                  {selectedNode.state === 'cordoned' ? (
                    <button
                      type="button"
                      className="btn btn-success btn-sm"
                      disabled={busyAction !== null}
                      onClick={() =>
                        void runNodeOp('uncordon', () => cordonNode(selectedNode.node_id, false))
                      }
                    >
                      <PlayCircle size={13} /> Uncordon
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-warning btn-sm"
                      disabled={busyAction !== null || selectedNode.state === 'offline'}
                      onClick={() =>
                        void runNodeOp('cordon', () => cordonNode(selectedNode.node_id, true))
                      }
                    >
                      <PauseCircle size={13} /> Cordon
                    </button>
                  )}

                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={busyAction !== null || selectedNode.state === 'draining'}
                    onClick={() =>
                      void runNodeOp('drain', () => drainNode(selectedNode.node_id, false))
                    }
                  >
                    <Wind size={13} /> Drain
                  </button>

                  {confirmLeaveId === selectedNode.node_id ? (
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      disabled={busyAction !== null}
                      onClick={() =>
                        void runNodeOp('leave', async () => {
                          await leaveNode(selectedNode.node_id, 'operator_console_leave');
                          setConfirmLeaveId(null);
                        })
                      }
                    >
                      <ShieldAlert size={13} /> Confirm Leave
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      disabled={busyAction !== null}
                      onClick={() => setConfirmLeaveId(selectedNode.node_id)}
                    >
                      <PowerOff size={13} /> Leave
                    </button>
                  )}
                </div>
              </div>

              {/* Wired Memory vs Safety Floor */}
              <div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: 12,
                    marginBottom: 5,
                  }}
                >
                  <span>Wired HBM / RAM vs Safety Floor</span>
                  <strong className="mono">
                    {selectedNode.memory.wired_gb.toFixed(1)} / {selectedNode.memory.total_gb.toFixed(0)} GiB
                  </strong>
                </div>
                <div className="meter-track">
                  <div
                    className="meter-fill"
                    style={{
                      width: `${Math.min(100, (selectedNode.memory.wired_gb / Math.max(1, selectedNode.memory.total_gb)) * 100)}%`,
                      background:
                        selectedNode.soft_wired_gb &&
                        selectedNode.memory.wired_gb >= selectedNode.soft_wired_gb - 8
                          ? '#f59e0b'
                          : '#22d3ee',
                    }}
                  />
                  {selectedNode.soft_wired_gb && (
                    <div
                      className="meter-marker"
                      title={`Soft cap ${selectedNode.soft_wired_gb} GiB`}
                      style={{
                        left: `${Math.min(100, (selectedNode.soft_wired_gb / Math.max(1, selectedNode.memory.total_gb)) * 100)}%`,
                      }}
                    />
                  )}
                </div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: 11,
                    color: 'var(--text-muted)',
                    marginTop: 5,
                  }}
                  className="mono"
                >
                  <span>Reclaimable: {selectedNode.memory.free_reclaimable_gb.toFixed(1)} GiB</span>
                  <span>
                    Floor: {selectedNode.soft_wired_gb ?? '—'}/{selectedNode.hard_wired_gb ?? '—'} GiB
                  </span>
                </div>
              </div>

              {/* Hardware Fingerprint */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: 8,
                  fontSize: 12,
                }}
              >
                <div className="kpi-card" style={{ padding: '8px 10px' }}>
                  <span className="kpi-label">Utilization</span>
                  <span className="mono" style={{ fontSize: 15, fontWeight: 700 }}>
                    {selectedNode.gpu_util_pct.toFixed(1)}%
                  </span>
                </div>
                <div className="kpi-card" style={{ padding: '8px 10px' }}>
                  <span className="kpi-label">NVMe Free</span>
                  <span className="mono" style={{ fontSize: 15, fontWeight: 700 }}>
                    {selectedNode.hardware.nvme_free_gb.toFixed(0)} GB
                  </span>
                </div>
                <div className="kpi-card" style={{ padding: '8px 10px' }}>
                  <span className="kpi-label">Devices</span>
                  <span className="mono" style={{ fontSize: 14, fontWeight: 650 }}>
                    {selectedNode.hardware.device_count}× ({selectedNode.hardware.hbm_per_device_gb}G)
                  </span>
                </div>
                <div className="kpi-card" style={{ padding: '8px 10px' }}>
                  <span className="kpi-label">Heartbeat</span>
                  <span className="mono" style={{ fontSize: 13 }}>
                    {formatRelativeTime(selectedNode.last_heartbeat_ms)}
                  </span>
                </div>
              </div>

              {/* Active Workers */}
              <div>
                <div className="kpi-label" style={{ marginBottom: 6 }}>
                  Active Workers ({selectedNode.workers.length})
                </div>
                {selectedNode.workers.length === 0 ? (
                  <p className="muted-text">No active worker processes on this node.</p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {selectedNode.workers.map((w) => (
                      <div
                        key={w.worker_id}
                        style={{
                          padding: '7px 9px',
                          borderRadius: 6,
                          background: 'var(--bg-well)',
                          border: '1px solid var(--border-subtle)',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 8,
                        }}
                      >
                        <div>
                          <div className="mono" style={{ fontSize: 11.5, fontWeight: 600 }}>
                            {w.model_id}
                          </div>
                          <div className="muted-text mono" style={{ fontSize: 10.5 }}>
                            :{w.port} · {w.est_wired_gb.toFixed(1)}G · {w.active_slots} slots · {w.pinned_ctxs} pin
                          </div>
                        </div>
                        <StatusBadge
                          label={w.state}
                          tone={w.state === 'ready' ? 'emerald' : 'amber'}
                          mono
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Local Disk Models */}
              <div>
                <div className="kpi-label" style={{ marginBottom: 6 }}>
                  Local Disk Models ({selectedNode.disk_models.length})
                </div>
                {selectedNode.disk_models.length === 0 ? (
                  <p className="muted-text">No local disk models reported by node agent.</p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    {selectedNode.disk_models.map((dm) => (
                      <div
                        key={`${dm.model_id}-${dm.path}`}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          fontSize: 11.5,
                          padding: '5px 8px',
                          borderRadius: 5,
                          background: 'var(--bg-well)',
                        }}
                      >
                        <span className="mono">{dm.model_id}</span>
                        <span className="mono muted-text">
                          {formatBytes(dm.size_bytes)} · ctx {formatContextTokens(dm.context_window)}
                          {dm.has_vision ? ' · V' : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <p className="muted-text">No nodes registered in topology.</p>
          )}
        </aside>
      </div>

      {/* Compact Fleet Roster Table */}
      <div className="panel">
        <div className="panel-header">
          <h3 className="panel-title">Registered Cluster Nodes</h3>
          <span className="muted-text mono">{topology.nodes.length} online / registered</span>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Node ID</th>
                <th>Arch / Chip</th>
                <th>State</th>
                <th>Roles</th>
                <th>Wired / Total</th>
                <th>GPU/NPU</th>
                <th>Workers</th>
                <th>Disk Models</th>
              </tr>
            </thead>
            <tbody>
              {topology.nodes.length === 0 ? (
                <tr>
                  <td colSpan={8} className="muted-text" style={{ textAlign: 'center', padding: 18 }}>
                    No cluster nodes registered yet.
                  </td>
                </tr>
              ) : (
                topology.nodes.map((n) => (
                <tr
                  key={n.node_id}
                  className={`clickable ${selectedNode?.node_id === n.node_id ? 'selected-row' : ''}`}
                  onClick={() => {
                    setSelectedNodeId(n.node_id);
                    setConfirmLeaveId(null);
                  }}
                >
                  <td className="mono" style={{ fontWeight: 600 }}>
                    {n.node_id}
                  </td>
                  <td>
                    <span className="mono">{n.hardware.arch}</span> · {n.hardware.chip}
                  </td>
                  <td>
                    <StatusBadge
                      label={n.state}
                      tone={nodeStateTone(n.state)}
                      pulse={n.state === 'ready'}
                      mono
                    />
                  </td>
                  <td>
                    <div className="chip-row">
                      {n.roles.slice(0, 3).map((r) => (
                        <StatusBadge key={r} label={r} tone="slate" mono />
                      ))}
                    </div>
                  </td>
                  <td className="mono">
                    {n.memory.wired_gb.toFixed(1)} / {n.memory.total_gb.toFixed(0)} GiB
                  </td>
                  <td className="mono">{n.gpu_util_pct.toFixed(1)}%</td>
                  <td className="mono">{n.workers.length}</td>
                  <td className="mono">{n.disk_models.length}</td>
                </tr>
              )))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
