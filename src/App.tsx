import React, { useState } from 'react';
import {
  Activity,
  Bot,
  Cpu,
  Database,
  FileCode2,
  Layers,
  Network,
  Radio,
  RefreshCw,
  Settings,
  Sliders,
  X,
} from 'lucide-react';
import { ConsoleProvider, useConsole } from './context/ConsoleContext';
import { MetricsDrawer } from './components/MetricsDrawer';
import { StatusBadge } from './components/StatusBadge';
import { OverviewTopologyView } from './views/OverviewTopologyView';
import { ModelsResidencyView } from './views/ModelsResidencyView';
import { KdnPrefillView } from './views/KdnPrefillView';
import { TelemetryOaspView } from './views/TelemetryOaspView';
import { AiopsCommandView } from './views/AiopsCommandView';
import type { ConsoleTab } from './types/ominix';
import { formatClockTime } from './utils/format';

const NAV_ITEMS: Array<{
  id: ConsoleTab;
  label: string;
  title: string;
  icon: React.FC<{ size?: number }>;
}> = [
  {
    id: 'topology',
    label: 'Fleet Topology',
    title: 'Overview · Global Fleet Topology Map',
    icon: Network,
  },
  {
    id: 'models',
    label: 'Model Residency',
    title: 'Multi-Model Residency & On-Demand Control Matrix',
    icon: Layers,
  },
  {
    id: 'kdn',
    label: 'KDN & Prefill',
    title: 'KDN Cache & Prefill-as-a-Service Flow',
    icon: Database,
  },
  {
    id: 'telemetry',
    label: 'Telemetry & OASP',
    title: 'Telemetry & OASP Session / Request Tracer',
    icon: Activity,
  },
  {
    id: 'aiops',
    label: 'AIOps Center',
    title: 'AIOps Command Center · octos Autonomous OpsLoop',
    icon: Bot,
  },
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
    lastSyncMs,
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
  const currentNav = NAV_ITEMS.find((i) => i.id === activeTab) ?? NAV_ITEMS[0];

  const streamBadge = () => {
    switch (connectionState) {
      case 'simulated':
        return { label: 'SIMULATED FLEET', tone: 'violet' as const, pulse: true };
      case 'connected_sse':
        return { label: 'LIVE SSE STREAM', tone: 'emerald' as const, pulse: true };
      case 'connected_ws':
        return { label: 'LIVE WS STREAM', tone: 'emerald' as const, pulse: true };
      case 'polling':
        return { label: 'LIVE REST POLL', tone: 'cyan' as const, pulse: true };
      case 'connecting':
        return { label: 'CONNECTING...', tone: 'amber' as const, pulse: true };
      case 'offline':
      default:
        return { label: 'API OFFLINE', tone: 'rose' as const, pulse: false };
    }
  };

  const badge = streamBadge();

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    setApiBaseUrl(draftUrl);
    setApiKey(draftKey);
    setSettingsOpen(false);
    if (mode === 'live') {
      void refreshAll();
    }
  };

  return (
    <div className="app-shell">
      {/* Left Navigation Rail */}
      <aside className="sidebar" aria-label="Console Navigation">
        <div className="brand-block">
          <div className="brand-mark">
            <Cpu size={18} />
          </div>
          <div>
            <div className="brand-title">OminiX-Console</div>
            <div className="brand-sub mono">v2 Mission Control</div>
          </div>
        </div>

        <nav className="nav-list">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const showBadge = item.id === 'aiops' && pendingApprovalsCount > 0;
            return (
              <button
                key={item.id}
                type="button"
                className={`nav-item ${activeTab === item.id ? 'active' : ''}`}
                aria-current={activeTab === item.id ? 'page' : undefined}
                onClick={() => setActiveTab(item.id)}
              >
                <span className="nav-item-main">
                  <Icon size={15} />
                  <span>{item.label}</span>
                </span>
                {showBadge && <span className="nav-counter">{pendingApprovalsCount}</span>}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-kv">
            <span>Cluster Epoch</span>
            <strong className="mono">#{topology.cluster_epoch}</strong>
          </div>
          <div className="sidebar-kv">
            <span>Active Nodes</span>
            <strong className="mono">{topology.nodes.length}</strong>
          </div>
          <div className="sidebar-kv">
            <span>Open Incidents</span>
            <strong className="mono" style={{ color: openIncidentsCount > 0 ? '#fcd34d' : '#6ee7b7' }}>
              {openIncidentsCount}
            </strong>
          </div>
          <div className="sidebar-kv">
            <span>Last Sync</span>
            <strong className="mono">{lastSyncMs ? formatClockTime(lastSyncMs) : '—'}</strong>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="main-column">
        <header className="topbar">
          <div className="topbar-left">
            <h1 className="view-heading">{currentNav.title}</h1>
            <StatusBadge label={badge.label} tone={badge.tone} pulse={badge.pulse} mono />
          </div>

          <div className="topbar-right">
            {/* Dual Data Source Toggle */}
            <div className="mode-switch" role="group" aria-label="Data Source Mode">
              <button
                type="button"
                className={`mode-btn ${mode === 'demo' ? 'active' : ''}`}
                onClick={() => setMode('demo')}
              >
                <Sliders size={12} /> Simulation Mode
              </button>
              <button
                type="button"
                className={`mode-btn ${mode === 'live' ? 'active-live' : ''}`}
                onClick={() => setMode('live')}
              >
                <Radio size={12} /> Live OminiX-API v2
              </button>
            </div>

            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setMetricsOpen(true)}
            >
              <FileCode2 size={13} /> /metrics
            </button>

            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setDraftUrl(apiBaseUrl);
                setDraftKey(apiKey);
                setSettingsOpen(true);
              }}
            >
              <Settings size={13} /> Endpoint
            </button>

            <button
              type="button"
              className="btn btn-ghost btn-icon"
              aria-label="Refresh telemetry"
              onClick={() => void refreshAll()}
            >
              <RefreshCw size={14} />
            </button>
          </div>
        </header>

        <main className="content-body">
          {mode === 'live' && liveError && (
            <div className="alert-banner" role="alert">
              <span>
                Unable to reach Live OminiX-API v2 ({apiBaseUrl || 'Vite proxy /v1 -> http://127.0.0.1:8088'}):{' '}
                <strong className="mono">{liveError}</strong>
              </span>
              <button
                type="button"
                className="btn btn-sm btn-warning"
                onClick={() => setMode('demo')}
              >
                Switch to Simulation Mode
              </button>
            </div>
          )}

          {activeTab === 'topology' && <OverviewTopologyView />}
          {activeTab === 'models' && <ModelsResidencyView />}
          {activeTab === 'kdn' && <KdnPrefillView />}
          {activeTab === 'telemetry' && <TelemetryOaspView />}
          {activeTab === 'aiops' && <AiopsCommandView />}
        </main>
      </div>

      {/* API Endpoint Settings Modal */}
      {settingsOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="API Endpoint Configuration">
          <form className="modal-card" onSubmit={handleSaveSettings}>
            <div className="modal-header">
              <div>
                <h3>OminiX-API v2 Connection Settings</h3>
                <p className="muted-text">
                  Leave Base URL blank to use Vite dev proxy (<span className="mono">/v1 → http://127.0.0.1:8088</span>)
                </p>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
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
                placeholder="http://127.0.0.1:8088 (or blank for proxy)"
                value={draftUrl}
                onChange={(e) => setDraftUrl(e.target.value)}
              />
            </label>

            <label className="field-label">
              Optional Bearer API Key (for non-loopback endpoints)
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
                <div style={{ fontWeight: 620, fontSize: 12.5 }}>{t.title}</div>
                {t.detail && <div className="muted-text">{t.detail}</div>}
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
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
