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
import { TopologyFlowCanvas } from '../components/topology/TopologyFlowCanvas';
import type { RegisteredNode } from '../types/ominix';
import {
  formatBytes,
  formatContextTokens,
  formatRelativeTime,
} from '../utils/format';

export const OverviewTopologyView: React.FC = () => {
  const { topology, l3Shield, series, cordonNode, drainNode, leaveNode } = useConsole();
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

  const totalDevices = topology.nodes.reduce(
    (s, n) => s + Math.max(1, n.hardware.device_count),
    0,
  );
  const totalMemGb = topology.nodes.reduce((s, n) => s + n.memory.total_gb, 0);
  const totalWiredGb = topology.nodes.reduce((s, n) => s + n.memory.wired_gb, 0);
  const readyNodes = topology.nodes.filter((n) => n.state === 'ready').length;
  const latestKdnMbps = series[series.length - 1]?.kdn_transfer_mbps ?? 0;

  const archSummary = useMemo(() => {
    const chips = Array.from(
      new Set(topology.nodes.map((n) => n.hardware.chip).filter(Boolean)),
    );
    return chips.length > 0 ? chips.slice(0, 3).join(' · ') : 'No accelerators reported';
  }, [topology.nodes]);

  const fabricLegend = useMemo(() => {
    const badges: Array<{ label: string; tone: 'amber' | 'cyan' | 'emerald' | 'violet' | 'slate' }> = [];
    const hasRoce =
      topology.pods.length > 0 || topology.links.some((l) => l.bandwidth_gbps >= 400);
    const hasMlx = topology.nodes.some((n) => n.hardware.arch === 'mlx');
    const hasCuda = topology.nodes.some((n) => n.hardware.arch === 'cuda');

    if (hasRoce) {
      const measuredRoce = topology.links.find((l) => l.bandwidth_gbps >= 400);
      badges.push({
        label: measuredRoce?.label ?? '200 GbE RoCE',
        tone: 'amber',
      });
    }
    if (hasMlx) {
      badges.push({ label: 'MLX TB5 / LAN', tone: 'cyan' });
    }
    if (hasCuda) {
      badges.push({ label: 'CUDA Pool', tone: 'emerald' });
    }
    if (l3Shield.configured) {
      badges.push({ label: 'WAN · S3/R2', tone: 'violet' });
    }
    if (badges.length === 0 && topology.links.length === 0) {
      badges.push({ label: 'No inter-node links measured', tone: 'slate' });
    }
    return badges;
  }, [topology.pods, topology.nodes, topology.links, l3Shield.configured]);

  const handleSelectNode = (nodeId: string) => {
    setSelectedNodeId(nodeId);
    setConfirmLeaveId(null);
  };

  const runNodeOp = async (key: string, fn: () => Promise<void>) => {
    setBusyAction(key);
    try {
      await fn();
    } finally {
      setBusyAction(null);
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
            {totalWiredGb.toFixed(0)} / {totalMemGb.toFixed(0)}{' '}
            <span style={{ fontSize: 13 }}>GiB</span>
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

      {/* Interactive React Flow Topology Canvas + Node Detail Drawer */}
      <div className="topology-layout">
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="panel-header" style={{ marginBottom: 0 }}>
            <div>
              <h2 className="panel-title">
                <Network size={15} /> Global Heterogeneous Fleet Topology
              </h2>
              <p className="muted-text">
                Drag nodes, zoom/pan, or click any compute card to inspect hardware headroom and lifecycle controls
              </p>
            </div>
            <div className="chip-row">
              {fabricLegend.map((b) => (
                <StatusBadge key={b.label} label={b.label} tone={b.tone} mono />
              ))}
            </div>
          </div>

          <TopologyFlowCanvas
            topology={topology}
            l3Shield={l3Shield}
            kdnTransferMbps={latestKdnMbps}
            selectedNodeId={selectedNode?.node_id ?? null}
            onSelectNode={handleSelectNode}
          />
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
                    {selectedNode.memory.wired_gb.toFixed(1)} /{' '}
                    {selectedNode.memory.total_gb.toFixed(0)} GiB
                  </strong>
                </div>
                <div className="meter-track">
                  <div
                    className="meter-fill"
                    style={{
                      width: `${Math.min(100, (selectedNode.memory.wired_gb / Math.max(1, selectedNode.memory.total_gb)) * 100)}%`,
                      background:
                        selectedNode.memory.total_gb > 0 &&
                        selectedNode.memory.wired_gb / selectedNode.memory.total_gb > 0.88
                          ? '#f43f5e'
                          : selectedNode.soft_wired_gb &&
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
                  <span>
                    Reclaimable: {selectedNode.memory.free_reclaimable_gb.toFixed(1)} GiB
                  </span>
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
                            :{w.port} · {w.est_wired_gb.toFixed(1)}G · {w.active_slots} slots ·{' '}
                            {w.pinned_ctxs} pin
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
                    onClick={() => handleSelectNode(n.node_id)}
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
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
