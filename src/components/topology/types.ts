import type { Edge, Node } from '@xyflow/react';
import type { ClusterPod, L3ShieldInfo, RegisteredNode } from '../../types/ominix';

export interface PodGroupNodeData extends Record<string, unknown> {
  pod: ClusterPod;
  parallelLabel: string;
  fabricBadge: string;
}

export interface ComputeNodeCardData extends Record<string, unknown> {
  node: RegisteredNode;
  selected: boolean;
  onSelect: (nodeId: string) => void;
}

export interface OriginShieldNodeData extends Record<string, unknown> {
  shield: L3ShieldInfo;
}

export type FabricVariant = 'roce' | 'mlx' | 'kdn' | 'shield' | 'degraded';

export interface FabricEdgeData extends Record<string, unknown> {
  label: string;
  sublabel?: string;
  variant: FabricVariant;
  active?: boolean;
  curved?: boolean;
  labelOffsetY?: number;
}

export type PodGroupFlowNode = Node<PodGroupNodeData, 'podGroup'>;
export type ComputeCardFlowNode = Node<ComputeNodeCardData, 'computeNode'>;
export type OriginShieldFlowNode = Node<OriginShieldNodeData, 'originShield'>;

export type TopologyFlowNode =
  | PodGroupFlowNode
  | ComputeCardFlowNode
  | OriginShieldFlowNode;

export type TopologyFlowEdge = Edge<FabricEdgeData, 'fabricEdge'>;
