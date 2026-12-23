import React, { useEffect, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import { useConsole } from '../context/ConsoleContext';
import { useI18n } from '../i18n';

export interface MetricsDrawerProps {
  open: boolean;
  onClose: () => void;
}

export const MetricsDrawer: React.FC<MetricsDrawerProps> = ({ open, onClose }) => {
  const { fetchPrometheusMetrics } = useConsole();
  const { t } = useI18n();
  const [content, setContent] = useState<string>('');
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const txt = await fetchPrometheusMetrics();
      setContent(txt);
    } catch (err) {
      setContent(`# Error fetching /metrics: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      void load();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t('metrics.title')}
      onClick={onClose}
    >
      <div className="modal-card modal-wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h3>
              {t('metrics.title')} (<span className="mono">GET /metrics</span>)
            </h3>
            <p className="muted-text">{t('metrics.subtitle')}</p>
          </div>
          <div className="row-actions">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => void load()}
              disabled={loading}
            >
              <RefreshCw size={14} /> {t('metrics.refresh')}
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={onClose}
              aria-label={t('metrics.close_aria')}
            >
              <X size={16} />
            </button>
          </div>
        </div>
        <pre className="code-block metrics-pre">{loading ? t('metrics.loading') : content}</pre>
      </div>
    </div>
  );
};
