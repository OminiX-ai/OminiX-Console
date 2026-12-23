import React, { memo } from 'react';
import {
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  getSmoothStepPath,
  type EdgeProps,
} from '@xyflow/react';
import type { FabricVariant, TopologyFlowEdge } from './types';

function strokeForVariant(variant: FabricVariant, active?: boolean): string {
  switch (variant) {
    case 'roce':
      return 'var(--accent-amber)';
    case 'mlx':
      return 'var(--accent-cyan)';
    case 'kdn':
      return active ? 'var(--accent-emerald)' : 'var(--accent-violet)';
    case 'shield':
      return 'var(--accent-violet)';
    case 'degraded':
      return 'var(--accent-rose)';
    default:
      return 'var(--text-muted)';
  }
}

export const FabricEdge: React.FC<EdgeProps<TopologyFlowEdge>> = memo(
  ({
    id,
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    data,
    markerEnd,
  }) => {
    const variant: FabricVariant = data?.variant ?? 'mlx';
    const curved = data?.curved ?? variant !== 'mlx';

    const [edgePath, labelX, labelY] = curved
      ? getBezierPath({
          sourceX,
          sourceY,
          sourcePosition,
          targetX,
          targetY,
          targetPosition,
          curvature: 0.28,
        })
      : getSmoothStepPath({
          sourceX,
          sourceY,
          sourcePosition,
          targetX,
          targetY,
          targetPosition,
          borderRadius: 12,
        });

    const color = strokeForVariant(variant, data?.active);
    const isDashed = variant === 'kdn' || variant === 'shield';
    const isAnimatedFlow = variant === 'roce' || (variant === 'kdn' && data?.active);
    const offsetY = data?.labelOffsetY ?? 0;

    return (
      <>
        <BaseEdge
          id={id}
          path={edgePath}
          markerEnd={markerEnd}
          className={isAnimatedFlow ? 'rf-edge-flow' : undefined}
          style={{
            stroke: color,
            strokeWidth: variant === 'roce' ? 2.4 : variant === 'kdn' ? 2.1 : 1.7,
            strokeOpacity: variant === 'shield' && !data?.active ? 0.48 : 0.82,
            strokeDasharray: isDashed || isAnimatedFlow ? '6 5' : undefined,
          }}
        />
        {data?.label && (
          <EdgeLabelRenderer>
            <div
              className={`rf-edge-pill rf-edge-pill-${variant} mono nodrag nopan`}
              style={{
                position: 'absolute',
                transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY + offsetY}px)`,
                pointerEvents: 'none',
              }}
            >
              <span>{data.label}</span>
              {data.sublabel && <span className="rf-edge-sub">{data.sublabel}</span>}
            </div>
          </EdgeLabelRenderer>
        )}
      </>
    );
  },
);

FabricEdge.displayName = 'FabricEdge';
