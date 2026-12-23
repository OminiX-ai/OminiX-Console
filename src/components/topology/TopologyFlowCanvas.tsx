import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Node,
  type NodeMouseHandler,
  type OnNodeDrag,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Map as MapIcon, Maximize2, Minus, Plus, RotateCcw, Table2 } from 'lucide-react';
import type { L3ShieldInfo, TopologySnapshot } from '../../types/ominix';
import { ComputeNodeCard } from './ComputeNodeCard';
import { FabricEdge } from './FabricEdge';
import { OriginShieldNode } from './OriginShieldNode';
import { PodGroupNode } from './PodGroupNode';
import { buildTopologyGraph } from './layout';
import type { TopologyFlowEdge, TopologyFlowNode } from './types';

const NODE_TYPES = {
  podGroup: PodGroupNode,
  computeNode: ComputeNodeCard,
  originShield: OriginShieldNode,
};

const EDGE_TYPES = {
  fabricEdge: FabricEdge,
};

function miniMapColor(node: Node): string {
  if (node.type === 'originShield') return '#a78bfa';
  if (node.type === 'podGroup') return 'rgba(245, 158, 11, 0.34)';
  const arch = (
    node.data as { node?: { hardware?: { arch?: string } } } | undefined
  )?.node?.hardware?.arch?.toLowerCase();
  if (arch === 'ascend') return '#f59e0b';
  if (arch === 'mlx') return '#22d3ee';
  if (arch === 'cuda') return '#10b981';
  return '#64748b';
}

export interface TopologyFlowCanvasProps {
  topology: TopologySnapshot;
  l3Shield: L3ShieldInfo;
  kdnTransferMbps: number;
  selectedNodeId: string | null;
  onSelectNode: (nodeId: string) => void;
  onClearSelection: () => void;
  onOpenNodesTable: () => void;
}

const TopologyFlowInner: React.FC<TopologyFlowCanvasProps> = ({
  topology,
  l3Shield,
  kdnTransferMbps,
  selectedNodeId,
  onSelectNode,
  onClearSelection,
  onOpenNodesTable,
}) => {
  const { fitView, zoomIn, zoomOut } = useReactFlow();
  const [showMiniMap, setShowMiniMap] = useState(true);
  const customPositionsRef = useRef<Map<string, { x: number; y: number }>>(new Map());
  const prevStructuralSigRef = useRef<string>('');

  const computed = useMemo(
    () =>
      buildTopologyGraph({
        topology,
        l3Shield,
        kdnTransferMbps,
        selectedNodeId,
        onSelectNode,
      }),
    [topology, l3Shield, kdnTransferMbps, selectedNodeId, onSelectNode],
  );

  const [nodes, setNodes, onNodesChange] = useNodesState<TopologyFlowNode>(computed.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<TopologyFlowEdge>(computed.edges);

  useEffect(() => {
    const sig = [
      ...topology.pods.map((p) => p.pod_id),
      ...topology.nodes.map((n) => n.node_id),
    ].join('|');
    const structureChanged = sig !== prevStructuralSigRef.current;
    prevStructuralSigRef.current = sig;

    if (structureChanged) {
      customPositionsRef.current.clear();
    }

    setNodes(
      computed.nodes.map((n) => {
        const custom = customPositionsRef.current.get(n.id);
        return custom ? { ...n, position: custom } : n;
      }),
    );
    setEdges(computed.edges);

    if (structureChanged && computed.nodes.length > 0) {
      const raf = requestAnimationFrame(() => {
        void fitView({ padding: 0.14, maxZoom: 1.15, duration: 240 });
      });
      return () => cancelAnimationFrame(raf);
    }
    return undefined;
  }, [computed, topology.nodes, topology.pods, setNodes, setEdges, fitView]);

  const handleNodeDragStop: OnNodeDrag<TopologyFlowNode> = useCallback((_, node) => {
    customPositionsRef.current.set(node.id, { ...node.position });
  }, []);

  const handleNodeClick: NodeMouseHandler<TopologyFlowNode> = useCallback(
    (_, node) => {
      if (node.type === 'computeNode') {
        onSelectNode(node.id);
      }
    },
    [onSelectNode],
  );

  const handleResetLayout = useCallback(() => {
    customPositionsRef.current.clear();
    setNodes(computed.nodes);
    setEdges(computed.edges);
    requestAnimationFrame(() => {
      void fitView({ padding: 0.14, maxZoom: 1.15, duration: 280 });
    });
  }, [computed, setNodes, setEdges, fitView]);

  const handleFitView = useCallback(() => {
    void fitView({ padding: 0.14, maxZoom: 1.15, duration: 240 });
  }, [fitView]);

  return (
    <div
      className="rf-fullbleed"
      role="region"
      aria-label="Global Fleet Topology Graph"
    >
      {topology.nodes.length === 0 ? (
        <div className="rf-empty-overlay">
          <div className="mono" style={{ fontSize: 13.5, color: '#cbd5e1' }}>
            No cluster nodes registered yet
          </div>
          <p className="muted-text">
            Waiting for live <span className="mono">/v1/ops/topology</span> snapshot or node join
          </p>
        </div>
      ) : (
        <ReactFlow<TopologyFlowNode, TopologyFlowEdge>
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onNodeClick={handleNodeClick}
          onNodeDragStop={handleNodeDragStop}
          onPaneClick={onClearSelection}
          nodeTypes={NODE_TYPES}
          edgeTypes={EDGE_TYPES}
          className="dark"
          fitView
          fitViewOptions={{ padding: 0.14, maxZoom: 1.15 }}
          minZoom={0.35}
          maxZoom={1.75}
          nodesConnectable={false}
          elementsSelectable
          proOptions={{ hideAttribution: true }}
        >
          <Background
            variant={BackgroundVariant.Dots}
            gap={22}
            size={1.15}
            color="rgba(255, 255, 255, 0.11)"
          />
          {showMiniMap && (
            <MiniMap
              position="bottom-left"
              pannable
              zoomable
              nodeColor={miniMapColor}
              maskColor="rgba(8, 10, 15, 0.78)"
              style={{
                backgroundColor: 'rgba(13, 17, 26, 0.85)',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                borderRadius: 10,
                margin: 16,
              }}
            />
          )}
        </ReactFlow>
      )}

      {/* Bottom-Center Floating Glass Canvas Dock */}
      <div className="hud-canvas-dock" role="toolbar" aria-label="Topology Canvas Controls">
        <button
          type="button"
          className="dock-btn"
          onClick={handleFitView}
          title="Fit topology to viewport"
        >
          <Maximize2 size={13} /> Fit View
        </button>
        <button
          type="button"
          className="dock-btn"
          onClick={handleResetLayout}
          title="Reset node positions to auto-layout"
        >
          <RotateCcw size={13} /> Reset Layout
        </button>
        <button
          type="button"
          className="dock-btn"
          onClick={onOpenNodesTable}
          title="Open registered cluster nodes sheet"
        >
          <Table2 size={13} /> Nodes Table
        </button>
        <button
          type="button"
          className={`dock-btn ${showMiniMap ? 'active' : ''}`}
          onClick={() => setShowMiniMap((v) => !v)}
          aria-pressed={showMiniMap}
          title="Toggle MiniMap"
        >
          <MapIcon size={13} /> MiniMap
        </button>
        <span className="dock-sep" aria-hidden="true" />
        <button
          type="button"
          className="dock-btn"
          aria-label="Zoom out"
          title="Zoom out"
          onClick={() => void zoomOut({ duration: 160 })}
        >
          <Minus size={13} />
        </button>
        <button
          type="button"
          className="dock-btn"
          aria-label="Zoom in"
          title="Zoom in"
          onClick={() => void zoomIn({ duration: 160 })}
        >
          <Plus size={13} />
        </button>
      </div>
    </div>
  );
};

export const TopologyFlowCanvas: React.FC<TopologyFlowCanvasProps> = (props) => {
  return (
    <ReactFlowProvider>
      <TopologyFlowInner {...props} />
    </ReactFlowProvider>
  );
};
