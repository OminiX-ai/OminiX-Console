import React, { memo } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { Cpu, Eye, HardDrive, Layers, Server } from 'lucide-react';
import type { RegisteredNode } from '../../types/ominix';
import type { ComputeCardFlowNode } from './types';

function archStyle(arch: string): { key: 'ascend' | 'mlx' | 'cuda' | 'cpu'; label: string } {
  const low = arch.toLowerCase();
  if (low === 'ascend') return { key: 'ascend', label: 'ASCEND' };
  if (low === 'mlx') return { key: 'mlx', label: 'MLX' };
  if (low === 'cuda') return { key: 'cuda', label: 'CUDA' };
  return { key: 'cpu', label: arch.toUpperCase() };
}

function shortChipBadge(node: RegisteredNode): string {
  const { arch, chip } = node.hardware;
  const lowArch = arch.toLowerCase();
  const cleanChip = chip
    .replace(/^Apple\s+/i, '')
    .replace(/^Ascend\s+/i, '')
    .replace(/^8×\s*NVIDIA\s+/i, '')
    .replace(/^NVIDIA\s+/i, '')
    .replace(/\s+SXM5$/i, '')
    .trim();
  if (lowArch === 'ascend') return `ASCEND ${cleanChip || '910B'}`.toUpperCase();
  if (lowArch === 'mlx') return `MLX ${cleanChip || 'APPLE'}`.toUpperCase();
  if (lowArch === 'cuda') return `CUDA ${cleanChip || 'GPU'}`.toUpperCase();
  return `${arch.toUpperCase()} ${cleanChip}`.trim();
}

function shortModelLabel(modelId: string, hasVision = false): string {
  const low = modelId.toLowerCase();
  if (low.includes('deepseek') || low.includes('dsv41')) {
    return hasVision ? 'DS-V4.1 + Vision' : 'DS-V4.1';
  }
  if (low.includes('mistral') || low.includes('nemochonk')) return 'Mistral 5 422B';
  if (low.includes('qwen4')) return 'Qwen4-35B';
  if (low.includes('h3')) return 'H3 Realtime';
  if (low.includes('asr')) return 'ASR';
  if (low.includes('tts')) return 'TTS';
  if (low.includes('ocr')) return 'OCR';
  return modelId.length > 16 ? `${modelId.slice(0, 15)}…` : modelId;
}

export const ComputeNodeCard: React.FC<NodeProps<ComputeCardFlowNode>> = memo(({ data }) => {
  const { node, selected, onSelect } = data;
  const arch = archStyle(node.hardware.arch);
  const totalGb = Math.max(0, node.memory.total_gb);
  const wiredGb = Math.max(0, node.memory.wired_gb);
  const memPct = totalGb > 0 ? Math.min(100, (wiredGb / totalGb) * 100) : 0;

  const memTone =
    memPct > 88 ? 'bar-rose' : memPct > 75 ? 'bar-amber' : `bar-${arch.key}`;
  const softPct =
    node.soft_wired_gb && totalGb > 0
      ? Math.min(100, (node.soft_wired_gb / totalGb) * 100)
      : null;

  const visionModels = new Set(
    (node.disk_models ?? []).filter((d) => d.has_vision).map((d) => d.model_id),
  );
  const hasVisionRole = (node.roles ?? []).includes('vision');

  const workerBadges = (node.workers ?? []).slice(0, 2).map((w) => ({
    key: w.worker_id,
    label: shortModelLabel(w.model_id, visionModels.has(w.model_id) || hasVisionRole),
    vision: visionModels.has(w.model_id) || hasVisionRole,
    starting: w.state === 'starting',
  }));

  const roleFallbackBadges =
    workerBadges.length === 0
      ? (node.roles ?? [])
          .filter((r) => !['edge_decode', 'origin_prefill', 'colocated', 'elastic'].includes(r))
          .slice(0, 3)
      : [];

  const diskCount = (node.disk_models ?? []).length;
  const utilLabel = arch.key === 'ascend' ? 'NPU' : 'GPU';

  return (
    <div
      className={`rf-compute-card rf-arch-${arch.key} ${selected ? 'rf-selected' : ''} rf-state-${node.state}`}
      role="button"
      tabIndex={0}
      aria-label={`Inspect node ${node.node_id}`}
      onClick={() => onSelect(node.node_id)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(node.node_id);
        }
      }}
    >
      {/* Top Row: Architecture Pill + Node ID + Live Status */}
      <div className="rf-card-top">
        <div className="rf-card-identity">
          <span className={`rf-arch-pill rf-arch-pill-${arch.key} mono`}>
            {arch.key === 'ascend' ? <Server size={10} /> : <Cpu size={10} />}
            {shortChipBadge(node)}
          </span>
          <span className="rf-node-id mono">{node.node_id}</span>
        </div>
        <span className={`rf-status-chip rf-status-${node.state} mono`}>
          <span className={`rf-status-dot rf-dot-${node.state}`} aria-hidden="true" />
          {node.state}
        </span>
      </div>

      {/* Middle Row: HBM / Wired Memory Bar + Util */}
      <div className="rf-card-mem">
        <div className="rf-mem-header">
          <span className="rf-mem-label">
            {arch.key === 'mlx' ? 'Unified Wired' : 'HBM Wired'}
          </span>
          <span className="rf-mem-val mono">
            {wiredGb.toFixed(1)} / {totalGb.toFixed(0)} GiB
          </span>
        </div>
        <div className="rf-meter-track">
          <div className={`rf-meter-fill ${memTone}`} style={{ width: `${memPct}%` }} />
          {softPct !== null && (
            <div
              className="rf-meter-floor"
              style={{ left: `${softPct}%` }}
              title={`Soft safety floor: ${node.soft_wired_gb} GiB`}
            />
          )}
        </div>
        <div className="rf-mem-sub mono">
          <span>
            {node.hardware.device_count > 1
              ? `${node.hardware.device_count}× ${node.hardware.hbm_per_device_gb}G`
              : `${node.worker_host}`}
          </span>
          <span className="rf-util-pill">
            {utilLabel} {node.gpu_util_pct.toFixed(0)}%
          </span>
        </div>
      </div>

      {/* Bottom Row: Active Workers / Roles + Disk Cache Badge */}
      <div className="rf-card-footer">
        <div className="rf-card-tags">
          {workerBadges.map((wb) => (
            <span
              key={wb.key}
              className={`rf-model-tag mono ${wb.starting ? 'tag-warming' : 'tag-active'}`}
            >
              {wb.vision ? <Eye size={9} /> : <Layers size={9} />}
              {wb.label}
            </span>
          ))}
          {roleFallbackBadges.map((role) => (
            <span key={role} className="rf-model-tag mono tag-role">
              {role}
            </span>
          ))}
          {workerBadges.length === 0 && roleFallbackBadges.length === 0 && (
            <span className="rf-model-tag mono tag-idle">idle pool</span>
          )}
        </div>
        {diskCount > 0 && (
          <span className="rf-disk-tag mono" title={`${diskCount} model(s) cached on NVMe disk`}>
            <HardDrive size={9} /> {diskCount} disk
          </span>
        )}
      </div>

      {/* Subtle connection handles on all 4 sides */}
      <Handle type="target" position={Position.Top} id="top" className="rf-handle" />
      <Handle type="source" position={Position.Bottom} id="bottom" className="rf-handle" />
      <Handle type="target" position={Position.Left} id="left" className="rf-handle" />
      <Handle type="source" position={Position.Right} id="right" className="rf-handle" />
    </div>
  );
});

ComputeNodeCard.displayName = 'ComputeNodeCard';
