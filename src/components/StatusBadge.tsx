import React from 'react';

export type BadgeTone = 'emerald' | 'cyan' | 'amber' | 'rose' | 'violet' | 'slate';

export interface StatusBadgeProps {
  label: string;
  tone?: BadgeTone;
  pulse?: boolean;
  mono?: boolean;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  label,
  tone = 'slate',
  pulse = false,
  mono = false,
}) => {
  return (
    <span className={`badge badge-${tone} ${mono ? 'mono' : ''}`}>
      {pulse && <span className={`badge-dot dot-${tone}`} aria-hidden="true" />}
      {label}
    </span>
  );
};

export function nodeStateTone(state: string): BadgeTone {
  switch (state) {
    case 'ready':
      return 'emerald';
    case 'joining':
      return 'cyan';
    case 'cordoned':
      return 'amber';
    case 'draining':
      return 'violet';
    case 'offline':
    case 'left':
      return 'rose';
    default:
      return 'slate';
  }
}

export function modelStateTone(state: string): BadgeTone {
  switch (state) {
    case 'ready':
    case 'loaded':
      return 'emerald';
    case 'warming':
    case 'loading':
      return 'amber';
    case 'draining':
      return 'violet';
    case 'cold':
    case 'unloaded':
      return 'slate';
    default:
      return 'cyan';
  }
}

export function tierTone(tier: string): BadgeTone {
  switch (tier) {
    case 'tier0_read_only':
      return 'cyan';
    case 'tier1_self_heal':
      return 'amber';
    case 'tier2_approval_required':
      return 'rose';
    default:
      return 'slate';
  }
}

export function tierShortLabel(tier: string): string {
  switch (tier) {
    case 'tier0_read_only':
      return 'Tier 0 · Read-Only';
    case 'tier1_self_heal':
      return 'Tier 1 · Self-Heal';
    case 'tier2_approval_required':
      return 'Tier 2 · Approval Req';
    default:
      return tier;
  }
}

export function severityTone(sev: string): BadgeTone {
  switch (sev) {
    case 'critical':
      return 'rose';
    case 'warning':
      return 'amber';
    case 'info':
      return 'cyan';
    default:
      return 'slate';
  }
}
