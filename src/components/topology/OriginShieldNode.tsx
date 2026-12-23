import React, { memo } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { Cloud } from 'lucide-react';
import type { OriginShieldFlowNode } from './types';

export const OriginShieldNode: React.FC<NodeProps<OriginShieldFlowNode>> = memo(({ data }) => {
  const { shield } = data;
  const active = shield.configured;

  return (
    <div
      className={`rf-shield-card ${active ? 'rf-shield-active' : 'rf-shield-standby'}`}
      aria-label="L3 Origin Shield"
    >
      <div className="rf-card-row-1">
        <div className="rf-card-title">
          <span className={`rf-status-dot ${active ? 'rf-dot-violet' : 'rf-dot-standby'}`} />
          <span className="rf-node-id" style={{ fontSize: 13 }}>
            {active ? 'L3 Origin Shield' : 'L3 Shield · Standby'}
          </span>
        </div>
        <Cloud size={13} color={active ? '#c4b5fd' : '#64748b'} />
      </div>

      {active ? (
        <div className="rf-shield-meta mono">
          <span>{shield.bucket}</span>
          <span>
            {shield.stored_objects.toLocaleString()} chunks · {shield.stored_gb.toFixed(1)} GiB
          </span>
          <span style={{ color: '#6ee7b7' }}>
            {shield.wan_throughput_mbps} Mbps · {shield.dedup_ratio}× dedup
          </span>
        </div>
      ) : (
        <div className="rf-shield-meta mono">
          <span>Not configured</span>
          <span style={{ color: 'var(--text-muted)' }}>0 objects · 0 Mbps (idle)</span>
        </div>
      )}

      <Handle type="target" position={Position.Left} id="shield-left" className="rf-handle" />
      <Handle type="target" position={Position.Top} id="shield-top" className="rf-handle" />
    </div>
  );
});

OriginShieldNode.displayName = 'OriginShieldNode';
