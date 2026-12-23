import React, { memo } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { Network } from 'lucide-react';
import type { PodGroupFlowNode } from './types';

export const PodGroupNode: React.FC<NodeProps<PodGroupFlowNode>> = memo(({ data }) => {
  const { pod, parallelLabel, fabricBadge } = data;
  const isReady = pod.state === 'ready';
  const isDegraded = pod.state === 'degraded';

  return (
    <div
      className={`rf-pod-group ${isReady ? 'rf-pod-ready' : isDegraded ? 'rf-pod-degraded' : 'rf-pod-offline'}`}
      aria-label={`RoCE Pod ${pod.pod_id}`}
    >
      <div className="rf-pod-header">
        <div className="rf-pod-title-row">
          <span className="rf-pod-icon" aria-hidden="true">
            <Network size={13} />
          </span>
          <span className="rf-pod-id mono">{pod.pod_id}</span>
          <span
            className={`rf-mini-pill mono ${isReady ? 'pill-emerald' : isDegraded ? 'pill-amber' : 'pill-rose'}`}
          >
            {pod.ready_nodes}/{pod.member_nodes.length} {pod.state.toUpperCase()}
          </span>
        </div>

        <div className="rf-pod-meta">
          <span className="rf-mini-pill mono pill-amber">{pod.total_devices}× NPUs</span>
          <span className="rf-mini-pill mono pill-violet">{parallelLabel}</span>
          <span className="rf-mini-pill mono pill-roce">{fabricBadge}</span>
          <span className="rf-mini-pill mono pill-slate">{pod.total_mem_gb.toFixed(0)} GiB HBM</span>
        </div>
      </div>

      {/* Handles for inter-tier KDN / L3 Shield links */}
      <Handle
        type="source"
        position={Position.Bottom}
        id="pod-bottom"
        className="rf-handle"
      />
      <Handle
        type="source"
        position={Position.Right}
        id="pod-right"
        className="rf-handle"
      />
      <Handle
        type="target"
        position={Position.Top}
        id="pod-top"
        className="rf-handle"
      />
    </div>
  );
});

PodGroupNode.displayName = 'PodGroupNode';
