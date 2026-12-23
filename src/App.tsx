import React, { useState } from 'react';
import {
  Activity,
  Bot,
  Database,
  FileCode2,
  Layers,
  Moon,
  Network,
  RefreshCw,
  Settings,
  Sun,
  X,
} from 'lucide-react';
import { ConsoleProvider, useConsole } from './context/ConsoleContext';
import { I18nProvider, useI18n, type TranslationKey } from './i18n';
import { MetricsDrawer } from './components/MetricsDrawer';
import { OverviewTopologyView } from './views/OverviewTopologyView';
import { ModelsResidencyView } from './views/ModelsResidencyView';
import { KdnPrefillView } from './views/KdnPrefillView';
import { TelemetryOaspView } from './views/TelemetryOaspView';
import { AiopsCommandView } from './views/AiopsCommandView';
import type { ConsoleTab } from './types/ominix';

const NAV_ITEMS: Array<{
  id: ConsoleTab;
  labelKey: TranslationKey;
  icon: React.FC<{ size?: number }>;
}> = [
  { id: 'topology', labelKey: 'nav.topology', icon: Network },
  { id: 'models', labelKey: 'nav.models', icon: Layers },
  { id: 'kdn', labelKey: 'nav.kdn', icon: Database },
  { id: 'telemetry', labelKey: 'nav.telemetry', icon: Activity },
  { id: 'aiops', labelKey: 'nav.aiops', icon: Bot },
];

export const ConsoleShell: React.FC<{ initialTab?: ConsoleTab }> = ({
  initialTab = 'topology',
}) => {
  const { locale, setLocale, theme, toggleTheme, t } = useI18n();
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
        label: t('status.demo_ready', { ready: readyNodes, total: totalNodes }),
        tone: 'violet' as const,
      };
    }
    if (connectionState === 'offline') {
      return { label: t('status.live_offline'), tone: 'rose' as const };
    }
    if (connectionState === 'connecting') {
      return { label: t('status.live_connecting'), tone: 'amber' as const };
    }
    const transportTag =
      connectionState === 'connected_sse'
        ? 'SSE'
        : connectionState === 'connected_ws'
          ? 'WS'
          : t('mode.live');
    return {
      label:
        totalNodes > 0
          ? t('status.live_ready', { transport: transportTag, ready: readyNodes, total: totalNodes })
          : t('status.live_connected', { transport: transportTag }),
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
                stroke="var(--accent-cyan)"
                strokeWidth="1.7"
                fill="var(--badge-cyan-bg)"
              />
              <circle cx="12" cy="12" r="3" fill="var(--accent-cyan)" />
            </svg>
            <span className="brand-wordmark">OminiX</span>
          </div>

          <span className="topbar-divider" aria-hidden="true" />

          <nav className="pill-nav" aria-label={t('nav.aria')}>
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
                  <span>{t(item.labelKey)}</span>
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
            title={t('topbar.endpoint_title')}
            onClick={() => {
              setDraftUrl(apiBaseUrl);
              setDraftKey(apiKey);
              setSettingsOpen(true);
            }}
          >
            <span className={`status-led led-${status.tone}`} aria-hidden="true" />
            <span>{status.label}</span>
          </button>

          <div className="seg-toggle" role="group" aria-label={t('mode.group_aria')}>
            <button
              type="button"
              className={`seg-btn ${mode === 'live' ? 'active-live' : ''}`}
              onClick={() => setMode('live')}
            >
              {t('mode.live')}
            </button>
            <button
              type="button"
              className={`seg-btn ${mode === 'demo' ? 'active-demo' : ''}`}
              onClick={() => setMode('demo')}
            >
              {t('mode.demo')}
            </button>
          </div>

          {/* Bilingual 中文 / EN Pill Toggle */}
          <div className="seg-toggle" role="group" aria-label={t('topbar.locale_switch')}>
            <button
              type="button"
              className={`seg-btn ${locale === 'zh' ? 'active-neutral' : ''}`}
              aria-pressed={locale === 'zh'}
              onClick={() => setLocale('zh')}
            >
              中文
            </button>
            <button
              type="button"
              className={`seg-btn ${locale === 'en' ? 'active-neutral' : ''}`}
              aria-pressed={locale === 'en'}
              onClick={() => setLocale('en')}
            >
              EN
            </button>
          </div>

          {/* Dark / Light Theme Toggle */}
          <button
            type="button"
            className="icon-btn"
            aria-label={theme === 'dark' ? t('topbar.theme_to_light') : t('topbar.theme_to_dark')}
            title={theme === 'dark' ? t('topbar.theme_to_light') : t('topbar.theme_to_dark')}
            onClick={toggleTheme}
          >
            {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
          </button>

          <button
            type="button"
            className="icon-btn"
            aria-label={t('topbar.metrics_aria')}
            title={t('topbar.metrics_title')}
            onClick={() => setMetricsOpen(true)}
          >
            <FileCode2 size={15} />
          </button>

          <button
            type="button"
            className="icon-btn"
            aria-label={t('topbar.settings_aria')}
            title={t('topbar.settings_title')}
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
            aria-label={t('topbar.refresh_aria')}
            title={t('topbar.refresh_title')}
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
              {t('error.live_unreachable', {
                target: apiBaseUrl || 'proxy /v1 → 127.0.0.1:8088',
              })}{' '}
              <strong className="mono">{liveError}</strong>
            </span>
            <button
              type="button"
              className="btn btn-sm btn-warning"
              onClick={() => setMode('demo')}
            >
              {t('error.switch_demo')}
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
          aria-label={t('settings.title')}
        >
          <form className="modal-card" onSubmit={handleSaveSettings}>
            <div className="modal-header">
              <div>
                <h3>{t('settings.title')}</h3>
                <p className="muted-text">
                  {t('settings.subtitle')} (<span className="mono">/v1</span>)
                </p>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setSettingsOpen(false)}
                aria-label={t('settings.close_aria')}
              >
                <X size={16} />
              </button>
            </div>

            <label className="field-label">
              {t('settings.base_url')} (<span className="mono">VITE_OMINIX_API_URL</span>)
              <input
                type="text"
                className="input mono"
                placeholder={t('settings.url_placeholder')}
                value={draftUrl}
                onChange={(e) => setDraftUrl(e.target.value)}
              />
            </label>

            <label className="field-label">
              {t('settings.api_key')}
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
                {t('settings.cancel')}
              </button>
              <button type="submit" className="btn btn-primary">
                {t('settings.save')}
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
          {toasts.map((toast) => (
            <div key={toast.id} className={`toast toast-${toast.kind}`}>
              <div>
                <div style={{ fontWeight: 600, fontSize: 12.5 }}>{toast.title}</div>
                {toast.detail && <div className="muted-text">{toast.detail}</div>}
              </div>
              <button
                type="button"
                className="icon-btn"
                aria-label={t('toast.dismiss')}
                onClick={() => dismissToast(toast.id)}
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
    <I18nProvider>
      <ConsoleProvider>
        <ConsoleShell />
      </ConsoleProvider>
    </I18nProvider>
  );
};

export default App;
