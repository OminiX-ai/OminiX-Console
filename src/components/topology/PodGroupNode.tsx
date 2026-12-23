import React, { memo } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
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
          <span className="rf-pod-id mono">{pod.pod_id}</span>
          <span className={`rf-status-dot ${isReady ? 'rf-dot-ready' : isDegraded ? 'rf-dot-cordoned' : 'rf-dot-offline'}`} />
        </div>
        <div className="rf-pod-sub mono">
          {pod.total_devices}× {pod.arch === 'ascend' ? 'Ascend 910B' : pod.arch.toUpperCase()} · {parallelLabel} · {fabricBadge}
        </div>
      </div>

      <Handle type="source" position={Position.Right} id="pod-right" className="rf-handle" />
      <Handle type="source" position={Position.Bottom} id="pod-bottom" className="rf-handle" />
      <Handle type="target" position={Position.Left} id="pod-left" className="rf-handle" />
    </div>
  );
});

PodGroupNode.displayName = 'PodGroupNode';
