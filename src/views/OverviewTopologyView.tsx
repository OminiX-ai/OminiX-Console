import React, { useEffect, useMemo, useState } from 'react';
import {
  PauseCircle,
  PlayCircle,
  PowerOff,
  ShieldAlert,
  Wind,
  X,
} from 'lucide-react';
import { useConsole } from '../context/ConsoleContext';
import { useI18n } from '../i18n';
import { StatusBadge, nodeStateTone } from '../components/StatusBadge';
import { TopologyFlowCanvas } from '../components/topology/TopologyFlowCanvas';
import type { RegisteredNode } from '../types/ominix';
import {
  formatBytes,
  formatContextTokens,
  formatNumber,
  formatRelativeTime,
} from '../utils/format';

export const OverviewTopologyView: React.FC = () => {
  const { topology, models, l3Shield, series, cordonNode, drainNode, leaveNode } = useConsole();
  const { t, translateState } = useI18n();

  // Hidden by default so the full-viewport topology opens completely unobstructed
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [nodesTableOpen, setNodesTableOpen] = useState(false);
  const [confirmLeaveId, setConfirmLeaveId] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const selectedNode: RegisteredNode | null = useMemo(() => {
    if (!selectedNodeId) return null;
    return topology.nodes.find((n) => n.node_id === selectedNodeId) ?? null;
  }, [topology.nodes, selectedNodeId]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (nodesTableOpen) {
          setNodesTableOpen(false);
        } else if (selectedNodeId) {
          setSelectedNodeId(null);
          setConfirmLeaveId(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [nodesTableOpen, selectedNodeId]);

  const readyNodes = topology.nodes.filter((n) => n.state === 'ready').length;
  const totalMemGb = topology.nodes.reduce((s, n) => s + n.memory.total_gb, 0);
  const totalWiredGb = topology.nodes.reduce((s, n) => s + n.memory.wired_gb, 0);
  const readyModels = models.filter((m) => m.state === 'ready').length;
  const latestKdnMbps = series[series.length - 1]?.kdn_transfer_mbps ?? 0;

  const acceleratorSummary = useMemo(() => {
    let npus = 0;
    let mlx = 0;
    let cuda = 0;
    for (const n of topology.nodes) {
      const arch = n.hardware.arch.toLowerCase();
      const count = Math.max(1, n.hardware.device_count);
      if (arch === 'ascend') npus += count;
      else if (arch === 'mlx') mlx += count;
      else if (arch === 'cuda') cuda += count;
    }
    const parts: string[] = [];
    if (npus > 0) parts.push(`${npus} NPUs`);
    if (mlx > 0) parts.push(`${mlx} MLX`);
    if (cuda > 0) parts.push(`${cuda} CUDA`);
    return parts.length > 0 ? parts.join(' · ') : t('topo.accelerators_zero');
  }, [topology.nodes, t]);

  const handleSelectNode = (nodeId: string) => {
    setSelectedNodeId(nodeId);
    setConfirmLeaveId(null);
  };

  const handleCloseInspector = () => {
    setSelectedNodeId(null);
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
    <section className="topology-stage" aria-label={t('topo.stage_aria')}>
      {/* Top-Left Floating Frosted Vitals Bar */}
      <div className="hud-vitals-bar" aria-label={t('topo.vitals_aria')}>
        <span className="hud-vital">
          <strong>
            {readyNodes}/{topology.nodes.length}
          </strong>
          <span>{t('topo.nodes')}</span>
        </span>
        <span className="hud-sep" aria-hidden="true" />
        <span className="hud-vital">
          <strong>{acceleratorSummary}</strong>
        </span>
        <span className="hud-sep" aria-hidden="true" />
        <span className="hud-vital">
          <strong>
            {formatNumber(totalWiredGb)} / {formatNumber(totalMemGb)} GiB
          </strong>
        </span>
        <span className="hud-sep" aria-hidden="true" />
        <span className="hud-vital">
          <strong>{readyModels}</strong>
          <span>{t('topo.models_ready')}</span>
        </span>
        <span className="hud-sep" aria-hidden="true" />
        <span className="hud-vital">
          <span>{t('topo.epoch')}</span>
          <strong>#{topology.cluster_epoch}</strong>
        </span>
        {!l3Shield.configured && (
          <>
            <span className="hud-sep" aria-hidden="true" />
            <span className="hud-vital" style={{ color: 'var(--text-muted)' }}>
              {t('topo.l3_unconfigured')}
            </span>
          </>
        )}
      </div>

      {/* Full-Viewport Edge-to-Edge React Flow Topology Canvas */}
      <TopologyFlowCanvas
        topology={topology}
        l3Shield={l3Shield}
        kdnTransferMbps={latestKdnMbps}
        selectedNodeId={selectedNode?.node_id ?? null}
        onSelectNode={handleSelectNode}
        onClearSelection={handleCloseInspector}
        onOpenNodesTable={() => setNodesTableOpen(true)}
      />

      {/* On-Demand Slide-Over Right Node Inspector Drawer (Closed by Default) */}
      {selectedNode && (
        <aside className="node-inspector-drawer" aria-label={t('topo.inspector.aria')}>
          <div className="inspector-header">
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <h2 className="mono" style={{ margin: 0, fontSize: 15, fontWeight: 680 }}>
                  {selectedNode.node_id}
                </h2>
                <StatusBadge
                  label={translateState(selectedNode.state).toUpperCase()}
                  tone={nodeStateTone(selectedNode.state)}
                  pulse={selectedNode.state === 'ready'}
                  mono
                />
              </div>
              <p className="muted-text" style={{ marginTop: 3 }}>
                {selectedNode.hardware.chip} · {selectedNode.hardware.arch.toUpperCase()} ·{' '}
                <span className="mono">{selectedNode.worker_host}</span>
              </p>
            </div>
            <button
              type="button"
              className="icon-btn"
              aria-label={t('topo.inspector.close_aria')}
              onClick={handleCloseInspector}
            >
              <X size={15} />
            </button>
          </div>

          <div className="inspector-body">
            {/* Lifecycle Actions */}
            <div className="inspector-section">
              <div className="inspector-label">{t('topo.inspector.lifecycle')}</div>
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
                    <PlayCircle size={13} /> {t('topo.inspector.uncordon')}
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
                    <PauseCircle size={13} /> {t('topo.inspector.cordon')}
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
                  <Wind size={13} /> {t('topo.inspector.drain')}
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
                        setSelectedNodeId(null);
                      })
                    }
                  >
                    <ShieldAlert size={13} /> {t('topo.inspector.confirm_leave')}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    disabled={busyAction !== null}
                    onClick={() => setConfirmLeaveId(selectedNode.node_id)}
                  >
                    <PowerOff size={13} /> {t('topo.inspector.leave')}
                  </button>
                )}
              </div>
            </div>

            {/* Memory Breakdown */}
            <div className="inspector-section">
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'baseline',
                }}
              >
                <span className="inspector-label">
                  {selectedNode.hardware.arch === 'mlx'
                    ? t('topo.inspector.unified_mem')
                    : t('topo.inspector.hbm_mem')}
                </span>
                <strong className="mono" style={{ fontSize: 12.5 }}>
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
                        ? 'var(--accent-rose)'
                        : selectedNode.soft_wired_gb &&
                            selectedNode.memory.wired_gb >= selectedNode.soft_wired_gb - 8
                          ? 'var(--accent-amber)'
                          : 'var(--accent-cyan)',
                  }}
                />
                {selectedNode.soft_wired_gb && (
                  <div
                    className="meter-marker"
                    title={t('topo.inspector.soft_floor_title', {
                      gb: selectedNode.soft_wired_gb,
                    })}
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
                }}
                className="mono"
              >
                <span>
                  {t('topo.inspector.reclaimable', {
                    gb: selectedNode.memory.free_reclaimable_gb.toFixed(1),
                  })}
                </span>
                <span>
                  {t('topo.inspector.floor', {
                    soft: selectedNode.soft_wired_gb ?? '—',
                    hard: selectedNode.hard_wired_gb ?? '—',
                  })}
                </span>
              </div>
            </div>

            {/* Hardware Specs (Flat Hairline Grid) */}
            <div className="inspector-section">
              <div className="inspector-label">{t('topo.inspector.hardware')}</div>
              <div className="kv-list">
                <div className="kv-pair">
                  <span>{t('topo.inspector.accelerator')}</span>
                  <strong className="mono">
                    {selectedNode.hardware.device_count}× ({selectedNode.hardware.hbm_per_device_gb}G)
                  </strong>
                </div>
                <div className="kv-pair">
                  <span>{t('topo.inspector.utilization')}</span>
                  <strong className="mono">{selectedNode.gpu_util_pct.toFixed(1)}%</strong>
                </div>
                <div className="kv-pair">
                  <span>{t('topo.inspector.nvme_free')}</span>
                  <strong className="mono">{selectedNode.hardware.nvme_free_gb.toFixed(0)} GB</strong>
                </div>
                <div className="kv-pair">
                  <span>{t('topo.inspector.heartbeat')}</span>
                  <strong className="mono">{formatRelativeTime(selectedNode.last_heartbeat_ms)}</strong>
                </div>
              </div>
            </div>

            {/* Active Workers */}
            <div className="inspector-section">
              <div className="inspector-label">
                {t('topo.inspector.workers', { count: selectedNode.workers.length })}
              </div>
              {selectedNode.workers.length === 0 ? (
                <p className="muted-text">{t('topo.inspector.no_workers')}</p>
              ) : (
                <div>
                  {selectedNode.workers.map((w) => (
                    <div key={w.worker_id} className="inspector-row">
                      <div style={{ minWidth: 0 }}>
                        <div className="mono" style={{ fontWeight: 600 }}>
                          {w.model_id}
                        </div>
                        <div className="muted-text mono" style={{ fontSize: 10.5 }}>
                          :{w.port} · {w.est_wired_gb.toFixed(1)}G ·{' '}
                          {t('topo.inspector.slots', { count: w.active_slots })}
                        </div>
                      </div>
                      <StatusBadge
                        label={translateState(w.state)}
                        tone={w.state === 'ready' ? 'emerald' : 'amber'}
                        mono
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Local Disk Models */}
            <div className="inspector-section">
              <div className="inspector-label">
                {t('topo.inspector.disk_models', { count: selectedNode.disk_models.length })}
              </div>
              {selectedNode.disk_models.length === 0 ? (
                <p className="muted-text">{t('topo.inspector.no_disk_models')}</p>
              ) : (
                <div>
                  {selectedNode.disk_models.map((dm) => (
                    <div key={`${dm.model_id}-${dm.path}`} className="inspector-row">
                      <span
                        className="mono"
                        style={{
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {dm.model_id}
                      </span>
                      <span className="mono muted-text" style={{ flexShrink: 0 }}>
                        {formatBytes(dm.size_bytes)} · {formatContextTokens(dm.context_window)}
                        {dm.has_vision ? ' · V' : ''}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </aside>
      )}

      {/* On-Demand Registered Nodes Table Modal Sheet */}
      {nodesTableOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={t('topo.table.title')}
          onClick={() => setNodesTableOpen(false)}
        >
          <div className="modal-card modal-wide" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3>{t('topo.table.title')}</h3>
                <p className="muted-text mono">
                  {t('topo.table.sub', {
                    count: topology.nodes.length,
                    epoch: topology.cluster_epoch,
                  })}
                </p>
              </div>
              <button
                type="button"
                className="icon-btn"
                aria-label={t('topo.table.close_aria')}
                onClick={() => setNodesTableOpen(false)}
              >
                <X size={16} />
              </button>
            </div>

            <div className="table-wrap" style={{ maxHeight: '60vh', overflowY: 'auto' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{t('topo.table.col_node')}</th>
                    <th>{t('topo.table.col_hardware')}</th>
                    <th>{t('topo.table.col_state')}</th>
                    <th>{t('topo.table.col_mem')}</th>
                    <th>{t('topo.table.col_util')}</th>
                    <th>{t('topo.table.col_workers')}</th>
                    <th>{t('topo.table.col_disk')}</th>
                  </tr>
                </thead>
                <tbody>
                  {topology.nodes.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="muted-text" style={{ textAlign: 'center', padding: 20 }}>
                        {t('topo.table.empty')}
                      </td>
                    </tr>
                  ) : (
                    topology.nodes.map((n) => (
                      <tr
                        key={n.node_id}
                        className={`clickable ${selectedNode?.node_id === n.node_id ? 'selected-row' : ''}`}
                        onClick={() => {
                          handleSelectNode(n.node_id);
                          setNodesTableOpen(false);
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
                            label={translateState(n.state)}
                            tone={nodeStateTone(n.state)}
                            pulse={n.state === 'ready'}
                            mono
                          />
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
      )}
    </section>
  );
};
