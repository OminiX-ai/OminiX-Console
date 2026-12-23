import React, { memo } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { Cloud, Database } from 'lucide-react';
import type { OriginShieldFlowNode } from './types';

export const OriginShieldNode: React.FC<NodeProps<OriginShieldFlowNode>> = memo(({ data }) => {
  const { shield } = data;
  const active = shield.configured;

  return (
    <div
      className={`rf-shield-card ${active ? 'rf-shield-active' : 'rf-shield-standby'}`}
      aria-label="L3 Origin Shield"
    >
      <div className="rf-card-top">
        <div className="rf-card-identity">
          <span className="rf-arch-pill rf-arch-pill-shield mono">
            <Cloud size={10} /> L3 SHIELD
          </span>
        </div>
        <span className={`rf-status-chip mono ${active ? 'rf-status-ready' : 'rf-status-standby'}`}>
          <span className={`rf-status-dot ${active ? 'rf-dot-violet' : 'rf-dot-standby'}`} />
          {active ? 'active' : 'standby'}
        </span>
      </div>

      <div className="rf-shield-title mono">
        {active ? 'L3 S3/R2 Origin Shield' : 'L3 Shield · Standby'}
      </div>

      {active ? (
        <div className="rf-shield-stats mono">
          <div className="rf-shield-row">
            <span>Bucket</span>
            <strong>{shield.bucket}</strong>
          </div>
          <div className="rf-shield-row">
            <span>LMKDN001</span>
            <strong>
              {shield.stored_objects.toLocaleString()} ({shield.stored_gb.toFixed(1)} GiB)
            </strong>
          </div>
          <div className="rf-shield-row">
            <span>WAN / Dedup</span>
            <strong style={{ color: '#6ee7b7' }}>
              {shield.wan_throughput_mbps} Mbps · {shield.dedup_ratio}×
            </strong>
          </div>
        </div>
      ) : (
        <div className="rf-shield-empty mono">
          <div className="rf-shield-row">
            <span>
              <Database size={10} style={{ verticalAlign: 'middle', marginRight: 4 }} />
              Status
            </span>
            <span>Not configured</span>
          </div>
          <div className="rf-shield-row">
            <span>Objects</span>
            <span>0 objects · 0 Mbps (idle)</span>
          </div>
        </div>
      )}

      <Handle type="target" position={Position.Left} id="shield-left" className="rf-handle" />
      <Handle type="target" position={Position.Top} id="shield-top" className="rf-handle" />
    </div>
  );
});

OriginShieldNode.displayName = 'OriginShieldNode';
