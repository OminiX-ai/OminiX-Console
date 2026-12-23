import React, { useState } from 'react';
import {
  Activity,
  Bot,
  Database,
  FileCode2,
  Layers,
  Network,
  RefreshCw,
  Settings,
  X,
} from 'lucide-react';
import { ConsoleProvider, useConsole } from './context/ConsoleContext';
import { MetricsDrawer } from './components/MetricsDrawer';
import { OverviewTopologyView } from './views/OverviewTopologyView';
import { ModelsResidencyView } from './views/ModelsResidencyView';
import { KdnPrefillView } from './views/KdnPrefillView';
import { TelemetryOaspView } from './views/TelemetryOaspView';
import { AiopsCommandView } from './views/AiopsCommandView';
import type { ConsoleTab } from './types/ominix';

const NAV_ITEMS: Array<{
  id: ConsoleTab;
  label: string;
  icon: React.FC<{ size?: number }>;
}> = [
  { id: 'topology', label: 'Topology', icon: Network },
  { id: 'models', label: 'Models', icon: Layers },
  { id: 'kdn', label: 'KDN', icon: Database },
  { id: 'telemetry', label: 'Telemetry', icon: Activity },
  { id: 'aiops', label: 'AIOps', icon: Bot },
];

export const ConsoleShell: React.FC<{ initialTab?: ConsoleTab }> = ({
  initialTab = 'topology',
}) => {
  const {
    mode,
    setMode,
    apiBaseUrl,
    setApiBaseUrl,
    apiKey,
    setApiKey,
    connectionState,
    liveError,
    topology,
    approvals,
    incidents,
    refreshAll,
    toasts,
    dismissToast,
  } = useConsole();

  const [activeTab, setActiveTab] = useState<ConsoleTab>(initialTab);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [metricsOpen, setMetricsOpen] = useState(false);
  const [draftUrl, setDraftUrl] = useState(apiBaseUrl);
  const [draftKey, setDraftKey] = useState(apiKey);

  const pendingApprovalsCount = approvals.filter((a) => a.status === 'pending').length;
  const openIncidentsCount = incidents.filter((i) => i.status !== 'resolved').length;
  const aiopsAlertCount = pendingApprovalsCount + openIncidentsCount;
  const readyNodes = topology.nodes.filter((n) => n.state === 'ready').length;
  const totalNodes = topology.nodes.length;

  const healthStatus = () => {
    if (mode === 'demo') {
      return {
        label: `Demo · ${readyNodes}/${totalNodes} Ready`,
        tone: 'violet' as const,
      };
    }
    if (connectionState === 'offline') {
      return { label: 'Live · Offline', tone: 'rose' as const };
    }
    if (connectionState === 'connecting') {
      return { label: 'Live · Connecting', tone: 'amber' as const };
    }
    const transportTag =
      connectionState === 'connected_sse'
        ? 'SSE'
        : connectionState === 'connected_ws'
          ? 'WS'
          : 'Live';
    return {
      label:
        totalNodes > 0
          ? `${transportTag} · ${readyNodes}/${totalNodes} Ready`
          : `${transportTag} · Connected`,
      tone: 'emerald' as const,
    };
  };

  const status = healthStatus();

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    setApiBaseUrl(draftUrl);
    setApiKey(draftKey);
    setSettingsOpen(false);
    if (mode === 'live') {
      void refreshAll();
    }
  };

  const isTopology = activeTab === 'topology';

  return (
    <div className="console-app">
      {/* Unified 52px Sticky Glass Top Bar */}
      <header className="glass-topbar">
        <div className="topbar-cluster">
          <div className="brand-inline" aria-label="OminiX Console">
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              className="brand-glyph"
              aria-hidden="true"
            >
              <polygon
                points="12,2 21,7 21,17 12,22 3,17 3,7"
                stroke="#22d3ee"
                strokeWidth="1.7"
                fill="rgba(34,211,238,0.1)"
              />
              <circle cx="12" cy="12" r="3" fill="#22d3ee" />
            </svg>
            <span className="brand-wordmark">OminiX</span>
          </div>

          <span className="topbar-divider" aria-hidden="true" />

          <nav className="pill-nav" aria-label="Console Navigation">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const showAlert = item.id === 'aiops' && aiopsAlertCount > 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`pill-tab ${activeTab === item.id ? 'active' : ''}`}
                  aria-current={activeTab === item.id ? 'page' : undefined}
                  onClick={() => setActiveTab(item.id)}
                >
                  <Icon size={14} />
                  <span>{item.label}</span>
                  {showAlert && <span className="pill-tab-count mono">{aiopsAlertCount}</span>}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="topbar-cluster">
          <button
            type="button"
            className={`health-pill health-${status.tone} mono`}
            title="Configure OminiX-API v2 endpoint & credentials"
            onClick={() => {
              setDraftUrl(apiBaseUrl);
              setDraftKey(apiKey);
              setSettingsOpen(true);
            }}
          >
            <span className={`status-led led-${status.tone}`} aria-hidden="true" />
            <span>{status.label}</span>
          </button>

          <div className="seg-toggle" role="group" aria-label="Data Source Mode">
            <button
              type="button"
              className={`seg-btn ${mode === 'live' ? 'active-live' : ''}`}
              onClick={() => setMode('live')}
            >
              Live
            </button>
            <button
              type="button"
              className={`seg-btn ${mode === 'demo' ? 'active-demo' : ''}`}
              onClick={() => setMode('demo')}
            >
              Demo
            </button>
          </div>

          <button
            type="button"
            className="icon-btn"
            aria-label="Prometheus metrics"
            title="Inspect GET /metrics"
            onClick={() => setMetricsOpen(true)}
          >
            <FileCode2 size={15} />
          </button>

          <button
            type="button"
            className="icon-btn"
            aria-label="Endpoint settings"
            title="Connection settings"
            onClick={() => {
              setDraftUrl(apiBaseUrl);
              setDraftKey(apiKey);
              setSettingsOpen(true);
            }}
          >
            <Settings size={15} />
          </button>

          <button
            type="button"
            className="icon-btn"
            aria-label="Refresh telemetry"
            title="Refresh snapshot"
            onClick={() => void refreshAll()}
          >
            <RefreshCw size={14} />
          </button>
        </div>
      </header>

      {/* Main Content Surface: Full-Bleed for Topology, Spacious Container for Sibling Views */}
      <main className={isTopology ? 'main-fullbleed' : 'main-canvas'}>
        {mode === 'live' && liveError && (
          <div
            className={`live-error-bar ${isTopology ? 'live-error-floating' : ''}`}
            role="alert"
          >
            <span>
              Live API unreachable ({apiBaseUrl || 'proxy /v1 → 127.0.0.1:8088'}):{' '}
              <strong className="mono">{liveError}</strong>
            </span>
            <button
              type="button"
              className="btn btn-sm btn-warning"
              onClick={() => setMode('demo')}
            >
              Switch to Demo
            </button>
          </div>
        )}

        {activeTab === 'topology' && <OverviewTopologyView />}
        {activeTab === 'models' && <ModelsResidencyView />}
        {activeTab === 'kdn' && <KdnPrefillView />}
        {activeTab === 'telemetry' && <TelemetryOaspView />}
        {activeTab === 'aiops' && <AiopsCommandView />}
      </main>

      {/* API Endpoint Settings Modal */}
      {settingsOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="API Endpoint Configuration"
        >
          <form className="modal-card" onSubmit={handleSaveSettings}>
            <div className="modal-header">
              <div>
                <h3>OminiX-API v2 Connection</h3>
                <p className="muted-text">
                  Leave Base URL blank to use Vite dev proxy (<span className="mono">/v1</span>)
                </p>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setSettingsOpen(false)}
                aria-label="Close settings"
              >
                <X size={16} />
              </button>
            </div>

            <label className="field-label">
              OminiX-API Base URL (<span className="mono">VITE_OMINIX_API_URL</span>)
              <input
                type="text"
                className="input mono"
                placeholder="http://127.0.0.1:8000 (or blank for proxy)"
                value={draftUrl}
                onChange={(e) => setDraftUrl(e.target.value)}
              />
            </label>

            <label className="field-label">
              Bearer API Key (optional, non-loopback)
              <input
                type="password"
                className="input mono"
                placeholder="sk-ominix-..."
                value={draftKey}
                onChange={(e) => setDraftKey(e.target.value)}
              />
            </label>

            <div className="row-actions" style={{ justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setSettingsOpen(false)}
              >
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                Save Connection
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Prometheus /metrics Viewer Modal */}
      <MetricsDrawer open={metricsOpen} onClose={() => setMetricsOpen(false)} />

      {/* Toast Notifications */}
      {toasts.length > 0 && (
        <div className="toast-stack" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className={`toast toast-${t.kind}`}>
              <div>
                <div style={{ fontWeight: 600, fontSize: 12.5 }}>{t.title}</div>
                {t.detail && <div className="muted-text">{t.detail}</div>}
              </div>
              <button
                type="button"
                className="icon-btn"
                aria-label="Dismiss notification"
                onClick={() => dismissToast(t.id)}
              >
                <X size={13} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <ConsoleProvider>
      <ConsoleShell />
    </ConsoleProvider>
  );
};

export default App;
