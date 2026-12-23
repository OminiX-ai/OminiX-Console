import React, { useMemo, useState } from 'react';
import { Download, Eye, Layers, Play, Trash2, X, Zap } from 'lucide-react';
import { useConsole } from '../context/ConsoleContext';
import { StatusBadge, modelStateTone } from '../components/StatusBadge';
import type { ModelCatalogEntry } from '../types/ominix';
import { formatContextTokens } from '../utils/format';

export const ModelsResidencyView: React.FC = () => {
  const { models, topology, loadModel, unloadModel } = useConsole();

  const [modalityFilter, setModalityFilter] = useState<string>('all');
  const [qosFilter, setQosFilter] = useState<string>('all');
  const [modalAction, setModalAction] = useState<{
    kind: 'load' | 'unload';
    model: ModelCatalogEntry;
  } | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string>('');
  const [forceUnload, setForceUnload] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const filteredModels = useMemo(() => {
    return models.filter((m) => {
      if (modalityFilter !== 'all' && m.modality !== modalityFilter) return false;
      if (qosFilter !== 'all' && m.latency_class !== qosFilter) return false;
      return true;
    });
  }, [models, modalityFilter, qosFilter]);

  const counts = useMemo(() => {
    return {
      ready: models.filter((m) => m.state === 'ready').length,
      warming: models.filter((m) => m.state === 'warming').length,
      cold: models.filter((m) => m.state === 'cold' || m.state === 'unloaded').length,
      draining: models.filter((m) => m.state === 'draining').length,
      realtimeQos: models.filter((m) => m.qos_reserved).length,
    };
  }, [models]);

  const openModal = (kind: 'load' | 'unload', model: ModelCatalogEntry) => {
    const runningNode = topology.nodes.find((n) =>
      n.workers.some((w) => w.model_id === model.model_id),
    );
    const diskNode = topology.nodes.find((n) => model.disk_nodes.includes(n.node_id));
    setSelectedNodeId(
      kind === 'unload'
        ? runningNode?.node_id ?? ''
        : diskNode?.node_id ?? topology.nodes[0]?.node_id ?? '',
    );
    setForceUnload(false);
    setModalAction({ kind, model });
  };

  const handleConfirmModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalAction) return;
    setSubmitting(true);
    try {
      const modelType =
        modalAction.model.modality === 'asr'
          ? 'asr'
          : modalAction.model.modality === 'tts'
            ? 'tts'
            : modalAction.model.modality === 'vlm'
              ? 'vlm'
              : 'llm';
      if (modalAction.kind === 'load') {
        await loadModel({
          model: modalAction.model.model_id,
          node_id: selectedNodeId || undefined,
          model_type: modelType,
        });
      } else {
        await unloadModel({
          model: modalAction.model.model_id,
          node_id: selectedNodeId || undefined,
          model_type: modelType,
          force: forceUnload,
        });
      }
      setModalAction(null);
    } finally {
      setSubmitting(false);
    }
  };

  const getCellState = (model: ModelCatalogEntry, nodeId: string) => {
    const node = topology.nodes.find((n) => n.node_id === nodeId);
    if (!node) return { label: '—', cls: 'hm-empty' };
    const worker = (node.workers ?? []).find((w) => w.model_id === model.model_id);
    if (worker) {
      if (worker.state === 'starting') return { label: 'WARMING', cls: 'hm-warming' };
      return { label: `READY (${worker.active_slots})`, cls: 'hm-ready' };
    }
    const onDisk =
      (model.disk_nodes ?? []).includes(nodeId) ||
      (node.disk_models ?? []).some((dm) => dm.model_id === model.model_id);
    if (onDisk) return { label: 'DISK', cls: 'hm-disk' };
    return { label: '·', cls: 'hm-empty' };
  };

  const qosTone = (q: string) =>
    q === 'realtime' ? 'rose' : q === 'interactive' ? 'cyan' : 'slate';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* KPI summary */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">Ready Models</div>
          <div className="kpi-value" style={{ color: '#6ee7b7' }}>
            {counts.ready}
          </div>
          <div className="kpi-sub">Active replicas serving traffic</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Warming (Single-Flight)</div>
          <div className="kpi-value" style={{ color: '#fcd34d' }}>
            {counts.warming}
          </div>
          <div className="kpi-sub">Coalesced cold-start loading</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Cold (Disk-Cached)</div>
          <div className="kpi-value" style={{ color: '#7dd3fc' }}>
            {counts.cold}
          </div>
          <div className="kpi-sub">Instant on-demand placement</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">
            QoS Realtime Reserved <Zap size={13} />
          </div>
          <div className="kpi-value" style={{ color: '#fda4af' }}>
            {counts.realtimeQos}
          </div>
          <div className="kpi-sub">H3 / ASR / TTS jitter-isolated slots</div>
        </div>
      </div>

      {/* Filters */}
      <div className="panel" style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <div className="chip-row">
          <span className="muted-text" style={{ marginRight: 4 }}>Modality:</span>
          {['all', 'vlm', 'llm', 'realtime_h3', 'asr', 'tts', 'ocr'].map((m) => (
            <button
              key={m}
              type="button"
              className={`chip mono ${modalityFilter === m ? 'active' : ''}`}
              onClick={() => setModalityFilter(m)}
            >
              {m}
            </button>
          ))}
        </div>
        <div className="chip-row">
          <span className="muted-text" style={{ marginRight: 4 }}>QoS Class:</span>
          {['all', 'realtime', 'interactive', 'batch'].map((q) => (
            <button
              key={q}
              type="button"
              className={`chip mono ${qosFilter === q ? 'active' : ''}`}
              onClick={() => setQosFilter(q)}
            >
              {q}
            </button>
          ))}
        </div>
      </div>

      {/* Model × Node Residency Heatmap */}
      <div className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">
              <Layers size={15} /> Heterogeneous Model × Node Residency Heatmap
            </h2>
            <p className="muted-text">
              Live residency across Ascend 910B RoCE Pods, Mac Studio MLX Edge, and CUDA nodes
            </p>
          </div>
          <div className="chip-row">
            <span className="heatmap-cell hm-ready">READY (slots)</span>
            <span className="heatmap-cell hm-warming">WARMING</span>
            <span className="heatmap-cell hm-disk">DISK (Cold)</span>
          </div>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Model</th>
                {topology.nodes.map((n) => (
                  <th key={n.node_id} className="mono">
                    {n.node_id}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filteredModels.length === 0 ? (
                <tr>
                  <td colSpan={Math.max(2, topology.nodes.length + 1)} className="muted-text" style={{ textAlign: 'center', padding: 18 }}>
                    {models.length === 0
                      ? 'No models reported by control plane yet.'
                      : 'No models match active modality / QoS filters.'}
                  </td>
                </tr>
              ) : (
                filteredModels.map((model) => (
                <tr key={model.model_id}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{model.display_name}</div>
                    <div className="muted-text mono" style={{ fontSize: 10.5 }}>
                      {model.model_id}
                    </div>
                  </td>
                  {topology.nodes.map((n) => {
                    const cell = getCellState(model, n.node_id);
                    return (
                      <td key={n.node_id}>
                        <span className={`heatmap-cell ${cell.cls}`}>{cell.label}</span>
                      </td>
                    );
                  })}
                </tr>
              )))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Multi-Model Control Table */}
      <div className="panel">
        <div className="panel-header">
          <div>
            <h3 className="panel-title">Model Catalog & On-Demand Lifecycle Controls</h3>
            <p className="muted-text">
              Trigger Single-Flight loads (<span className="mono">POST /v1/models/load</span>) or graceful evictions (<span className="mono">POST /v1/models/unload</span>)
            </p>
          </div>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Model</th>
                <th>State</th>
                <th>QoS Class</th>
                <th>Modality / Cap</th>
                <th>Replicas</th>
                <th>Footprint</th>
                <th>Context</th>
                <th>Arch</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredModels.length === 0 ? (
                <tr>
                  <td colSpan={9} className="muted-text" style={{ textAlign: 'center', padding: 18 }}>
                    {models.length === 0
                      ? 'No models reported by control plane yet.'
                      : 'No models match active modality / QoS filters.'}
                  </td>
                </tr>
              ) : (
                filteredModels.map((m) => (
                <tr key={m.model_id}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{m.display_name}</div>
                    <div className="muted-text mono" style={{ fontSize: 10.5 }}>
                      {m.kdn_profile_id ? `kdn: ${m.kdn_profile_id}` : m.model_id}
                    </div>
                  </td>
                  <td>
                    <StatusBadge
                      label={m.state.toUpperCase()}
                      tone={modelStateTone(m.state)}
                      pulse={m.state === 'ready' || m.state === 'warming'}
                      mono
                    />
                  </td>
                  <td>
                    <StatusBadge
                      label={m.qos_reserved ? `${m.latency_class} · PIN` : m.latency_class}
                      tone={qosTone(m.latency_class)}
                      mono
                    />
                  </td>
                  <td>
                    <div className="chip-row">
                      <StatusBadge label={m.modality} tone="slate" mono />
                      {m.vision && (
                        <span className="badge badge-violet">
                          <Eye size={10} /> Vision
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="mono">
                    {m.replicas} / {m.max_replicas}
                  </td>
                  <td className="mono">{m.memory_footprint_gb.toFixed(1)} GiB</td>
                  <td className="mono">{formatContextTokens(m.context_window)}</td>
                  <td className="mono">{m.supported_arch.join(', ')}</td>
                  <td>
                    <div className="row-actions">
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => openModal('load', m)}
                      >
                        <Play size={12} /> Load on Node
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        disabled={m.state === 'cold' && m.replicas === 0}
                        onClick={() => openModal('unload', m)}
                      >
                        <Trash2 size={12} /> Unload
                      </button>
                    </div>
                  </td>
                </tr>
              )))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Load / Unload Modal */}
      {modalAction && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={modalAction.kind === 'load' ? 'Load Model on Node' : 'Unload Model'}
        >
          <form className="modal-card" onSubmit={(e) => void handleConfirmModal(e)}>
            <div className="modal-header">
              <div>
                <h3>
                  {modalAction.kind === 'load' ? 'Load Model on Node' : 'Unload Model Replica'}
                </h3>
                <p className="muted-text mono">{modalAction.model.display_name}</p>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={() => setModalAction(null)}
                aria-label="Close modal"
              >
                <X size={16} />
              </button>
            </div>

            <label className="field-label">
              Target Cluster Node
              <select
                className="select mono"
                value={selectedNodeId}
                onChange={(e) => setSelectedNodeId(e.target.value)}
              >
                <option value="">Auto Placement Solver (Best Available)</option>
                {topology.nodes.map((n) => {
                  const hasDisk = modalAction.model.disk_nodes.includes(n.node_id);
                  return (
                    <option key={n.node_id} value={n.node_id}>
                      {n.node_id} ({n.hardware.arch} · free {n.memory.free_reclaimable_gb.toFixed(0)} GiB
                      {hasDisk ? ' · ON DISK' : ''})
                    </option>
                  );
                })}
              </select>
            </label>

            <div className="code-block">
              {modalAction.kind === 'load'
                ? `POST /v1/models/load\n${JSON.stringify(
                    {
                      model: modalAction.model.model_id,
                      node_id: selectedNodeId || undefined,
                      model_type: modalAction.model.modality,
                    },
                    null,
                    2,
                  )}`
                : `POST /v1/models/unload\n${JSON.stringify(
                    {
                      model: modalAction.model.model_id,
                      node_id: selectedNodeId || undefined,
                      force: forceUnload,
                    },
                    null,
                    2,
                  )}`}
            </div>

            {modalAction.kind === 'unload' && (
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
                <input
                  type="checkbox"
                  checked={forceUnload}
                  onChange={(e) => setForceUnload(e.target.checked)}
                />
                Force unload even if pinned OASP contexts or active slots exist
              </label>
            )}

            <div className="row-actions" style={{ justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setModalAction(null)}
              >
                Cancel
              </button>
              <button
                type="submit"
                className={`btn ${modalAction.kind === 'load' ? 'btn-primary' : 'btn-danger'}`}
                disabled={submitting}
              >
                <Download size={13} />{' '}
                {submitting
                  ? 'Executing...'
                  : modalAction.kind === 'load'
                    ? 'Confirm Load'
                    : 'Confirm Unload'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
