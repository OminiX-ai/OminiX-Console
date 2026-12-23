import React, { useMemo, useState } from 'react';
import { Download, Eye, Plus, Trash2, X } from 'lucide-react';
import { useConsole } from '../context/ConsoleContext';
import { StatusBadge, modelStateTone } from '../components/StatusBadge';
import type { ModelCatalogEntry } from '../types/ominix';
import { formatContextTokens } from '../utils/format';

type FilterGroup = 'all' | 'llm_vlm' | 'audio' | 'vision';

export const ModelsResidencyView: React.FC = () => {
  const { models, topology, loadModel, unloadModel } = useConsole();

  const [filter, setFilter] = useState<FilterGroup>('all');
  const [modalAction, setModalAction] = useState<{
    kind: 'load' | 'unload';
    modelId: string;
  } | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string>('');
  const [forceUnload, setForceUnload] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const filteredModels = useMemo(() => {
    return models.filter((m) => {
      if (filter === 'all') return true;
      if (filter === 'llm_vlm') return m.modality === 'llm' || m.modality === 'vlm';
      if (filter === 'audio') {
        return m.modality === 'asr' || m.modality === 'tts' || m.modality === 'realtime_h3';
      }
      if (filter === 'vision') return m.vision || m.modality === 'vlm' || m.modality === 'ocr';
      return true;
    });
  }, [models, filter]);

  const counts = useMemo(
    () => ({
      ready: models.filter((m) => m.state === 'ready').length,
      warming: models.filter((m) => m.state === 'warming').length,
      cold: models.filter((m) => m.state === 'cold' || m.state === 'unloaded').length,
      realtimeQos: models.filter((m) => m.qos_reserved).length,
    }),
    [models],
  );

  const maxFootprint = useMemo(
    () => Math.max(64, ...models.map((m) => m.memory_footprint_gb)),
    [models],
  );

  const modalModel: ModelCatalogEntry | null = useMemo(() => {
    if (!modalAction) return null;
    return models.find((m) => m.model_id === modalAction.modelId) ?? models[0] ?? null;
  }, [modalAction, models]);

  const openModal = (kind: 'load' | 'unload', model?: ModelCatalogEntry) => {
    const target = model ?? models[0];
    if (!target) return;
    const runningNode = topology.nodes.find((n) =>
      (n.workers ?? []).some((w) => w.model_id === target.model_id),
    );
    const diskNode = topology.nodes.find((n) => (target.disk_nodes ?? []).includes(n.node_id));
    setSelectedNodeId(
      kind === 'unload'
        ? runningNode?.node_id ?? ''
        : diskNode?.node_id ?? topology.nodes[0]?.node_id ?? '',
    );
    setForceUnload(false);
    setModalAction({ kind, modelId: target.model_id });
  };

  const handleConfirmModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalAction || !modalModel) return;
    setSubmitting(true);
    try {
      const modelType =
        modalModel.modality === 'asr'
          ? 'asr'
          : modalModel.modality === 'tts'
            ? 'tts'
            : modalModel.modality === 'vlm'
              ? 'vlm'
              : 'llm';
      if (modalAction.kind === 'load') {
        await loadModel({
          model: modalModel.model_id,
          node_id: selectedNodeId || undefined,
          model_type: modelType,
        });
      } else {
        await unloadModel({
          model: modalModel.model_id,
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

  const placementNodesFor = (model: ModelCatalogEntry) => {
    const pills: Array<{ nodeId: string; status: 'ready' | 'warming' | 'disk'; slots?: number }> =
      [];
    for (const n of topology.nodes) {
      const worker = (n.workers ?? []).find((w) => w.model_id === model.model_id);
      if (worker) {
        pills.push({
          nodeId: n.node_id,
          status: worker.state === 'starting' ? 'warming' : 'ready',
          slots: worker.active_slots,
        });
      } else if (
        (model.disk_nodes ?? []).includes(n.node_id) ||
        (n.disk_models ?? []).some((dm) => dm.model_id === model.model_id)
      ) {
        pills.push({ nodeId: n.node_id, status: 'disk' });
      }
    }
    return pills;
  };

  return (
    <>
      {/* Section 1: Sleek Inline Metric Strip + Modality Filters + Primary Action */}
      <div className="view-toolbar">
        <div className="inline-vitals">
          <span className="vital-item">
            <strong style={{ color: '#6ee7b7' }}>{counts.ready}</strong> Ready
          </span>
          <span className="vital-sep" />
          <span className="vital-item">
            <strong style={{ color: '#fcd34d' }}>{counts.warming}</strong> Warming
          </span>
          <span className="vital-sep" />
          <span className="vital-item">
            <strong style={{ color: '#7dd3fc' }}>{counts.cold}</strong> Cold
          </span>
          <span className="vital-sep" />
          <span className="vital-item">
            <strong style={{ color: '#fda4af' }}>{counts.realtimeQos}</strong> Realtime QoS
          </span>
        </div>

        <div className="row-actions" style={{ gap: 10 }}>
          <div className="chip-row" role="group" aria-label="Filter models by modality">
            {(
              [
                ['all', 'All'],
                ['llm_vlm', 'LLM / VLM'],
                ['audio', 'Audio'],
                ['vision', 'Vision'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`chip ${filter === key ? 'active' : ''}`}
                onClick={() => setFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="btn btn-primary"
            disabled={models.length === 0}
            onClick={() => openModal('load')}
          >
            <Plus size={14} /> Load Model
          </button>
        </div>
      </div>

      {/* Section 2: Single High-Craft Unified Model Residency Table */}
      <section className="surface" aria-label="Model Residency Matrix">
        <div className="table-wrap">
          <table className="data-table spacious-rows">
            <thead>
              <tr>
                <th>Model</th>
                <th>Residency</th>
                <th>Placement &amp; Replicas</th>
                <th style={{ width: 170 }}>Memory Footprint</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredModels.length === 0 ? (
                <tr>
                  <td colSpan={5} className="muted-text" style={{ textAlign: 'center', padding: 28 }}>
                    {models.length === 0
                      ? 'No models reported by control plane yet.'
                      : 'No models match active modality filter.'}
                  </td>
                </tr>
              ) : (
                filteredModels.map((m) => {
                  const placements = placementNodesFor(m);
                  const footprintPct = Math.min(100, (m.memory_footprint_gb / maxFootprint) * 100);
                  return (
                    <tr key={m.model_id}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                            {m.display_name}
                          </span>
                          {m.vision && (
                            <span className="badge badge-violet">
                              <Eye size={10} /> Vision
                            </span>
                          )}
                          {m.qos_reserved && (
                            <StatusBadge label="Realtime QoS" tone="rose" mono />
                          )}
                        </div>
                        <div className="muted-text mono" style={{ fontSize: 11, marginTop: 2 }}>
                          {m.modality} · ctx {formatContextTokens(m.context_window)} ·{' '}
                          {m.supported_arch.join('/')}
                          {m.kdn_profile_id ? ` · ${m.kdn_profile_id}` : ''}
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
                        <div className="chip-row">
                          <span className="mono muted-text" style={{ marginRight: 4, fontSize: 11.5 }}>
                            {m.replicas}/{m.max_replicas}
                          </span>
                          {placements.slice(0, 5).map((p) => (
                            <StatusBadge
                              key={p.nodeId}
                              label={
                                p.status === 'ready'
                                  ? `${p.nodeId} (${p.slots ?? 0})`
                                  : p.status === 'warming'
                                    ? `${p.nodeId} · warm`
                                    : `${p.nodeId} · disk`
                              }
                              tone={
                                p.status === 'ready'
                                  ? 'emerald'
                                  : p.status === 'warming'
                                    ? 'amber'
                                    : 'slate'
                              }
                              mono
                            />
                          ))}
                          {placements.length > 5 && (
                            <span className="muted-text mono" style={{ fontSize: 11 }}>
                              +{placements.length - 5}
                            </span>
                          )}
                        </div>
                      </td>

                      <td>
                        <div
                          className="mono"
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            fontSize: 11.5,
                            marginBottom: 4,
                          }}
                        >
                          <span>{m.memory_footprint_gb.toFixed(1)} GiB</span>
                        </div>
                        <div className="meter-track">
                          <div
                            className="meter-fill"
                            style={{
                              width: `${footprintPct}%`,
                              background:
                                m.state === 'ready'
                                  ? '#22d3ee'
                                  : m.state === 'warming'
                                    ? '#f59e0b'
                                    : '#475569',
                            }}
                          />
                        </div>
                      </td>

                      <td style={{ textAlign: 'right' }}>
                        <div className="row-actions" style={{ justifyContent: 'flex-end' }}>
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            onClick={() => openModal('load', m)}
                          >
                            Load
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-ghost"
                            disabled={m.state === 'cold' && m.replicas === 0}
                            onClick={() => openModal('unload', m)}
                          >
                            <Trash2 size={12} /> Unload
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* On-Demand Load / Unload Modal */}
      {modalAction && modalModel && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={modalAction.kind === 'load' ? 'Load Model on Node' : 'Unload Model'}
          onClick={() => setModalAction(null)}
        >
          <form
            className="modal-card"
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => void handleConfirmModal(e)}
          >
            <div className="modal-header">
              <div>
                <h3>
                  {modalAction.kind === 'load' ? 'Load Model on Node' : 'Unload Model Replica'}
                </h3>
                <p className="muted-text mono">{modalModel.display_name}</p>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setModalAction(null)}
                aria-label="Close modal"
              >
                <X size={16} />
              </button>
            </div>

            {modalAction.kind === 'load' && (
              <label className="field-label">
                Model
                <select
                  className="select mono"
                  value={modalModel.model_id}
                  onChange={(e) =>
                    setModalAction({ kind: 'load', modelId: e.target.value })
                  }
                >
                  {models.map((m) => (
                    <option key={m.model_id} value={m.model_id}>
                      {m.display_name} ({m.state})
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label className="field-label">
              Target Cluster Node
              <select
                className="select mono"
                value={selectedNodeId}
                onChange={(e) => setSelectedNodeId(e.target.value)}
              >
                <option value="">Auto Placement Solver (Best Available)</option>
                {topology.nodes.map((n) => {
                  const hasDisk = (modalModel.disk_nodes ?? []).includes(n.node_id);
                  return (
                    <option key={n.node_id} value={n.node_id}>
                      {n.node_id} ({n.hardware.arch} · free {n.memory.free_reclaimable_gb.toFixed(0)} GiB
                      {hasDisk ? ' · ON DISK' : ''})
                    </option>
                  );
                })}
              </select>
            </label>

            <pre className="code-block">
              {modalAction.kind === 'load'
                ? `POST /v1/models/load\n${JSON.stringify(
                    {
                      model: modalModel.model_id,
                      node_id: selectedNodeId || undefined,
                      model_type: modalModel.modality,
                    },
                    null,
                    2,
                  )}`
                : `POST /v1/models/unload\n${JSON.stringify(
                    {
                      model: modalModel.model_id,
                      node_id: selectedNodeId || undefined,
                      force: forceUnload,
                    },
                    null,
                    2,
                  )}`}
            </pre>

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
    </>
  );
};
