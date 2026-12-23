import React, { memo } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { Cloud } from 'lucide-react';
import { useI18n } from '../../i18n';
import type { OriginShieldFlowNode } from './types';

export const OriginShieldNode: React.FC<NodeProps<OriginShieldFlowNode>> = memo(({ data }) => {
  const { t } = useI18n();
  const { shield } = data;
  const active = shield.configured;

  return (
    <div
      className={`rf-shield-card ${active ? 'rf-shield-active' : 'rf-shield-standby'}`}
      aria-label={t('topo.shield.active_title')}
    >
      <div className="rf-card-row-1">
        <div className="rf-card-title">
          <span className={`rf-status-dot ${active ? 'rf-dot-violet' : 'rf-dot-standby'}`} />
          <span className="rf-node-id" style={{ fontSize: 13 }}>
            {active ? t('topo.shield.active_title') : t('topo.shield.standby_title')}
          </span>
        </div>
        <Cloud
          size={13}
          color={active ? 'var(--accent-violet)' : 'var(--text-muted)'}
        />
      </div>

      {active ? (
        <div className="rf-shield-meta mono">
          <span>{shield.bucket}</span>
          <span>
            {t('topo.shield.chunks', {
              count: shield.stored_objects.toLocaleString(),
              gb: shield.stored_gb.toFixed(1),
            })}
          </span>
          <span className="tone-emerald">
            {t('topo.shield.dedup', {
              mbps: shield.wan_throughput_mbps,
              ratio: shield.dedup_ratio,
            })}
          </span>
        </div>
      ) : (
        <div className="rf-shield-meta mono">
          <span>{t('topo.shield.not_configured')}</span>
          <span style={{ color: 'var(--text-muted)' }}>{t('topo.shield.idle_meta')}</span>
        </div>
      )}

      <Handle type="target" position={Position.Left} id="shield-left" className="rf-handle" />
      <Handle type="target" position={Position.Top} id="shield-top" className="rf-handle" />
    </div>
  );
});

OriginShieldNode.displayName = 'OriginShieldNode';
