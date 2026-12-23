import React, { useEffect, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import { useConsole } from '../context/ConsoleContext';

export interface MetricsDrawerProps {
  open: boolean;
  onClose: () => void;
}

export const MetricsDrawer: React.FC<MetricsDrawerProps> = ({ open, onClose }) => {
  const { fetchPrometheusMetrics } = useConsole();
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
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Prometheus Metrics Exposition">
      <div className="modal-card modal-wide">
        <div className="modal-header">
          <div>
            <h3>Prometheus Metrics Exposition (<span className="mono">GET /metrics</span>)</h3>
            <p className="muted-text">Live OpenMetrics text/plain payload from OminiX-API v2 Telemetry Engine</p>
          </div>
          <div className="row-actions">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => void load()} disabled={loading}>
              <RefreshCw size={14} /> Refresh
            </button>
            <button type="button" className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Close metrics viewer">
              <X size={16} />
            </button>
          </div>
        </div>
        <pre className="code-block metrics-pre">{loading ? '# Loading /metrics...' : content}</pre>
      </div>
    </div>
  );
};
