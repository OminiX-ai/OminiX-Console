import React, { memo } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { useI18n, type TranslationKey } from '../../i18n';
import type { RegisteredNode } from '../../types/ominix';
import type { ComputeCardFlowNode } from './types';

function archKey(arch: string): 'ascend' | 'mlx' | 'cuda' | 'cpu' {
  const low = arch.toLowerCase();
  if (low === 'ascend') return 'ascend';
  if (low === 'mlx') return 'mlx';
  if (low === 'cuda') return 'cuda';
  return 'cpu';
}

function compactArchLabel(node: RegisteredNode): string {
  const clean = node.hardware.chip
    .replace(/^Apple\s+/i, '')
    .replace(/^Ascend\s+/i, '')
    .replace(/^8×\s*NVIDIA\s+/i, '')
    .replace(/^NVIDIA\s+/i, '')
    .replace(/\s+SXM5$/i, '')
    .trim();
  if (clean && clean.toLowerCase() !== 'apple silicon') return clean;
  if (node.hardware.arch === 'mlx') return 'Apple MLX';
  return node.hardware.arch.toUpperCase();
}

function conciseFooterSummary(
  node: RegisteredNode,
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string,
): string {
  const workers = node.workers ?? [];
  const diskModels = node.disk_models ?? [];
  if (workers.length > 0) {
    const first = workers[0].model_id;
    const hasVision =
      (node.roles ?? []).includes('vision') ||
      diskModels.some((d) => d.model_id === first && d.has_vision);
    const low = first.toLowerCase();
    let shortName = first;
    if (low.includes('deepseek') || low.includes('dsv41')) {
      shortName = hasVision ? 'DeepSeek-V4.1 · Vision' : 'DeepSeek-V4.1';
    } else if (low.includes('mistral') || low.includes('nemochonk')) {
      shortName = 'Mistral 5 · 422B';
    } else if (low.includes('qwen4')) {
      shortName = 'Qwen4-35B-A3B';
    } else if (low.includes('h3')) {
      shortName = 'OminiX-H3 Duplex';
    }
    return workers.length > 1 ? `${shortName} +${workers.length - 1}` : shortName;
  }
  if (diskModels.length > 0) {
    return diskModels.length === 1
      ? t('topo.card.disk_model_one')
      : t('topo.card.disk_models', { count: diskModels.length });
  }
  const meaningfulRoles = (node.roles ?? []).filter(
    (r) => !['edge_decode', 'origin_prefill', 'colocated'].includes(r),
  );
  if (meaningfulRoles.length > 0) {
    return meaningfulRoles.slice(0, 3).join(' · ');
  }
  return t('topo.card.standby_pool');
}

export const ComputeNodeCard: React.FC<NodeProps<ComputeCardFlowNode>> = memo(({ data }) => {
  const { t } = useI18n();
  const { node, selected, onSelect } = data;
  const arch = archKey(node.hardware.arch);
  const totalGb = Math.max(0, node.memory.total_gb);
  const wiredGb = Math.max(0, node.memory.wired_gb);
  const pct = totalGb > 0 ? Math.min(100, (wiredGb / totalGb) * 100) : 0;

  const barTone = pct > 88 ? 'bar-rose' : pct > 75 ? 'bar-amber' : `bar-${arch}`;
  const softPct =
    node.soft_wired_gb && totalGb > 0
      ? Math.min(100, (node.soft_wired_gb / totalGb) * 100)
      : null;

  return (
    <div
      className={`rf-compute-card rf-arch-${arch} ${selected ? 'rf-selected' : ''} rf-state-${node.state}`}
      role="button"
      tabIndex={0}
      aria-label={t('topo.card.inspect_aria', { id: node.node_id })}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(node.node_id);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(node.node_id);
        }
      }}
    >
      {/* Row 1: Node ID + Live Status Dot + Compact Arch Pill */}
      <div className="rf-card-row-1">
        <div className="rf-card-title">
          <span className={`rf-status-dot rf-dot-${node.state}`} aria-hidden="true" />
          <span className="rf-node-id mono">{node.node_id}</span>
        </div>
        <span className={`rf-arch-chip rf-arch-chip-${arch} mono`}>
          {compactArchLabel(node)}
        </span>
      </div>

      {/* Row 2: Thin 5px Memory Bar + Crisp Right-Aligned Tabular Readout */}
      <div className="rf-card-row-2">
        <div className="rf-mem-line mono">
          <span>{arch === 'mlx' ? t('topo.card.unified') : t('topo.card.hbm')}</span>
          <span>
            <strong>{wiredGb.toFixed(0)}</strong> / {totalGb.toFixed(0)} GB · {pct.toFixed(0)}%
          </span>
        </div>
        <div className="rf-meter-track">
          <div className={`rf-meter-fill ${barTone}`} style={{ width: `${pct}%` }} />
          {softPct !== null && (
            <div
              className="rf-meter-floor"
              style={{ left: `${softPct}%` }}
              title={t('topo.inspector.soft_floor_title', { gb: node.soft_wired_gb ?? 0 })}
            />
          )}
        </div>
      </div>

      {/* Row 3: Concise Summary + Subtle Utilization */}
      <div className="rf-card-row-3">
        <span className="rf-card-summary">{conciseFooterSummary(node, t)}</span>
        <span className="rf-card-util mono">
          {t('topo.card.util', { pct: node.gpu_util_pct.toFixed(0) })}
        </span>
      </div>

      <Handle type="target" position={Position.Top} id="top" className="rf-handle" />
      <Handle type="source" position={Position.Bottom} id="bottom" className="rf-handle" />
      <Handle type="target" position={Position.Left} id="left" className="rf-handle" />
      <Handle type="source" position={Position.Right} id="right" className="rf-handle" />
    </div>
  );
});

ComputeNodeCard.displayName = 'ComputeNodeCard';
