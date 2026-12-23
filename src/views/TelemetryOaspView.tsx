import React, { useMemo, useState } from 'react';
import { AlertTriangle, Search } from 'lucide-react';
import { useConsole } from '../context/ConsoleContext';
import { useI18n } from '../i18n';
import { MultiLineChart } from '../components/SparklineChart';
import { StatusBadge } from '../components/StatusBadge';
import { formatRelativeTime } from '../utils/format';

export const TelemetryOaspView: React.FC = () => {
  const { series, telemetry, traces } = useConsole();
  const { theme, t, translateState } = useI18n();
  const isLight = theme === 'light';

  const [query, setQuery] = useState('');
  const [selectedSessionId, setSelectedSessionId] = useState<string>(
    () => traces[0]?.session_id ?? '',
  );

  const filteredTraces = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return traces;
    return traces.filter(
      (tr) =>
        tr.session_id.toLowerCase().includes(q) ||
        tr.ctx_id.toLowerCase().includes(q) ||
        (tr.group_id && tr.group_id.toLowerCase().includes(q)) ||
        tr.model.toLowerCase().includes(q) ||
        tr.principal.toLowerCase().includes(q),
    );
  }, [traces, query]);

  const selectedTrace = useMemo(() => {
    return (
      filteredTraces.find((tr) => tr.session_id === selectedSessionId) ??
      filteredTraces[0] ??
      null
    );
  }, [filteredTraces, selectedSessionId]);

  const latest = series[series.length - 1];
  const oasp = telemetry.l4_agent.oasp;
  const pinnedContexts = oasp.pinned_contexts ?? oasp.contexts_pinned ?? 0;

  const traceTone = (st: string) => {
    switch (st) {
      case 'running':
        return 'emerald';
      case 'completed':
        return 'cyan';
      case 'tool_wait':
        return 'amber';
      case 'preempted':
        return 'rose';
      default:
        return 'slate';
    }
  };

  // Theme-tuned crisp chart colors for SVG linearGradients
  const cEmerald = isLight ? '#059669' : '#10b981';
  const cCyan = isLight ? '#0891b2' : '#22d3ee';
  const cAmber = isLight ? '#d97706' : '#f59e0b';
  const cSky = isLight ? '#0284c7' : '#38bdf8';
  const cViolet = isLight ? '#7c3aed' : '#a78bfa';

  return (
    <>
      {/* Calm Inline OASP Vitals Strip */}
      <div className="view-toolbar">
        <div className="inline-vitals">
          <span className="vital-item">
            <strong className="tone-violet">
              {latest ? latest.dspark_tok_per_step.toFixed(2) : '0.00'}
            </strong>{' '}
            {t('tel.dspark_label')}
          </span>
          <span className="vital-sep" />
          <span className="vital-item">
            <strong className="tone-emerald">
              {latest ? `${latest.apc_prefix_hit_pct.toFixed(1)}%` : '0.0%'}
            </strong>{' '}
            {t('tel.apc_label')}
          </span>
          <span className="vital-sep" />
          <span className="vital-item">
            <strong>{oasp.contexts_total}</strong>{' '}
            {t('tel.contexts_label', { pin: pinnedContexts })}
          </span>
          <span className="vital-sep" />
          <span className="vital-item">
            <strong>{oasp.tasks_active}</strong> {t('tel.tasks_groups')}{' '}
            <strong>{oasp.groups_open ?? oasp.groups_total}</strong> {t('tel.groups')}
          </span>
        </div>
        <span className="muted-text mono">
          {t('tel.epoch_resp', {
            epoch: oasp.engine_epoch_id ?? 'live',
            resp: telemetry.l4_agent.active_responses,
          })}
        </span>
      </div>

      {/* Section 1: 2×2 Generous 200px SVG Area-Chart Grid */}
      <div className="grid-2">
        <MultiLineChart
          title={t('tel.chart_latency_title')}
          subtitle={t('tel.chart_latency_sub')}
          unit=" ms"
          height={200}
          series={[
            {
              id: 'ttft-p50',
              label: 'TTFT P50',
              color: cEmerald,
              values: series.map((p) => p.ttft_p50_ms),
              fillOpacity: isLight ? 0.14 : 0.16,
            },
            {
              id: 'ttft-p95',
              label: 'TTFT P95',
              color: cCyan,
              values: series.map((p) => p.ttft_p95_ms),
              dashed: true,
            },
            {
              id: 'itl-p50',
              label: 'ITL P50',
              color: cAmber,
              values: series.map((p) => p.itl_p50_ms),
            },
          ]}
        />

        <MultiLineChart
          title={t('tel.chart_kdn_title')}
          subtitle={t('tel.chart_kdn_sub')}
          unit=" Mbps"
          height={200}
          minY={0}
          series={[
            {
              id: 'kdn-mbps',
              label: t('tel.legend_rate'),
              color: cSky,
              values: series.map((p) => p.kdn_transfer_mbps),
              fillOpacity: isLight ? 0.15 : 0.2,
            },
          ]}
        />

        <MultiLineChart
          title={t('tel.chart_apc_title')}
          subtitle={t('tel.chart_apc_sub')}
          unit="%"
          height={200}
          minY={0}
          maxY={100}
          series={[
            {
              id: 'apc-hit',
              label: t('tel.legend_apc'),
              color: cEmerald,
              values: series.map((p) => p.apc_prefix_hit_pct),
              fillOpacity: isLight ? 0.15 : 0.18,
            },
          ]}
        />

        <MultiLineChart
          title={t('tel.chart_pin_title')}
          subtitle={t('tel.chart_pin_sub')}
          unit="%"
          extraReadout={`DSpark ${latest ? latest.dspark_tok_per_step.toFixed(2) : '0.00'} tok/step`}
          height={200}
          minY={0}
          maxY={100}
          series={[
            {
              id: 'oasp-pin',
              label: t('tel.legend_pinned'),
              color: cViolet,
              values: series.map((p) => p.pin_occupancy_pct),
              fillOpacity: isLight ? 0.15 : 0.2,
            },
          ]}
        />
      </div>

      {/* Section 2: Full-Width OASP Session & Task Traces Table */}
      <section className="surface" aria-label={t('tel.traces_title')}>
        <div className="section-header">
          <div>
            <h2 className="section-title">{t('tel.traces_title')}</h2>
            <p className="muted-text">{t('tel.traces_sub')}</p>
          </div>
          <div style={{ position: 'relative', minWidth: 260 }}>
            <Search
              size={14}
              style={{
                position: 'absolute',
                left: 10,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-muted)',
              }}
            />
            <input
              type="search"
              className="input mono"
              style={{ paddingLeft: 30 }}
              placeholder={t('tel.traces_filter_placeholder')}
              aria-label={t('tel.traces_filter_aria')}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </div>

        <div className="table-wrap">
          <table className="data-table spacious-rows">
            <thead>
              <tr>
                <th>{t('tel.col_session')}</th>
                <th>{t('tel.col_group')}</th>
                <th>{t('tel.col_model')}</th>
                <th>{t('tel.col_state')}</th>
                <th>{t('tel.col_priority')}</th>
                <th>{t('tel.col_latency')}</th>
                <th>{t('tel.col_apc')}</th>
                <th>{t('tel.col_dspark')}</th>
              </tr>
            </thead>
            <tbody>
              {filteredTraces.length === 0 ? (
                <tr>
                  <td colSpan={8} className="muted-text" style={{ textAlign: 'center', padding: 26 }}>
                    {traces.length === 0
                      ? t('tel.traces_empty')
                      : t('tel.traces_no_match', { query })}
                  </td>
                </tr>
              ) : (
                filteredTraces.map((tr) => (
                  <tr
                    key={tr.session_id}
                    className={`clickable ${selectedTrace?.session_id === tr.session_id ? 'selected-row' : ''}`}
                    onClick={() => setSelectedSessionId(tr.session_id)}
                  >
                    <td>
                      <div className="mono" style={{ fontWeight: 600 }}>
                        {tr.session_id}
                      </div>
                      <div className="muted-text mono" style={{ fontSize: 11 }}>
                        {tr.ctx_id}
                      </div>
                    </td>
                    <td>
                      {tr.group_id ? (
                        <StatusBadge
                          label={`${tr.group_id} (${tr.group_policy ?? 'all'})`}
                          tone="violet"
                          mono
                        />
                      ) : (
                        <span className="muted-text mono">—</span>
                      )}
                    </td>
                    <td>
                      <div className="mono" style={{ fontSize: 12 }}>
                        {tr.model}
                      </div>
                      <div className="muted-text" style={{ fontSize: 11 }}>
                        {tr.principal}
                      </div>
                    </td>
                    <td>
                      <StatusBadge
                        label={translateState(tr.state)}
                        tone={traceTone(tr.state)}
                        pulse={tr.state === 'running'}
                        mono
                      />
                    </td>
                    <td className="mono">
                      P{tr.priority} {tr.pinned ? '· PIN' : ''}
                    </td>
                    <td className="mono">
                      {tr.total_ttft_ms}ms / {tr.avg_itl_ms}ms
                    </td>
                    <td className="mono tone-emerald">{tr.apc_hit_pct.toFixed(1)}%</td>
                    <td className="mono tone-violet">{tr.dspark_tok_per_step.toFixed(2)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Inline Turn-by-Turn Drilldown */}
        {selectedTrace && (
          <div
            style={{
              padding: '16px 20px',
              borderTop: '1px solid var(--border-hairline)',
              background: 'var(--bg-well)',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 10,
                flexWrap: 'wrap',
                gap: 8,
              }}
            >
              <div>
                <span className="mono" style={{ fontWeight: 650, fontSize: 13 }}>
                  {t('tel.drilldown_title', {
                    session: selectedTrace.session_id,
                    ctx: selectedTrace.ctx_id,
                  })}
                </span>
                <span className="muted-text mono" style={{ marginLeft: 10 }}>
                  E2E {(selectedTrace.e2e_ms / 1000).toFixed(2)}s ·{' '}
                  {formatRelativeTime(selectedTrace.updated_at_ms)}
                </span>
              </div>
              <div className="chip-row">
                {selectedTrace.pinned && <StatusBadge label="OASP ctx.pin" tone="violet" mono />}
                {selectedTrace.group_id && (
                  <StatusBadge
                    label={`${selectedTrace.group_id} · ${selectedTrace.group_policy}`}
                    tone="cyan"
                    mono
                  />
                )}
              </div>
            </div>

            {selectedTrace.error_reason && (
              <div className="live-error-bar" style={{ marginBottom: 10 }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                  <AlertTriangle size={14} /> {selectedTrace.error_reason}
                </span>
              </div>
            )}

            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{t('tel.col_turn')}</th>
                    <th>{t('tel.col_phase')}</th>
                    <th>{t('tel.col_route')}</th>
                    <th>{t('tel.col_tokens')}</th>
                    <th>{t('tel.col_kdn_tier')}</th>
                    <th>{t('tel.col_latency')}</th>
                    <th>{t('tel.col_tool_wait')}</th>
                    <th>{t('tel.col_status')}</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedTrace.turns.map((turn) => (
                    <tr key={turn.turn}>
                      <td className="mono">#{turn.turn}</td>
                      <td className="mono">{turn.role}</td>
                      <td className="mono">
                        {turn.origin_node
                          ? `${turn.origin_node} → ${turn.decode_node}`
                          : turn.decode_node}
                      </td>
                      <td className="mono">
                        {turn.prompt_tokens.toLocaleString()} / {turn.cached_tokens.toLocaleString()}
                      </td>
                      <td>
                        <StatusBadge
                          label={turn.kdn_tier}
                          tone={
                            turn.kdn_tier === 'L1'
                              ? 'emerald'
                              : turn.kdn_tier === 'L1.5'
                                ? 'cyan'
                                : 'amber'
                          }
                          mono
                        />
                      </td>
                      <td className="mono">
                        {turn.ttft_ms}ms / {turn.itl_ms}ms
                      </td>
                      <td className="mono">
                        {turn.tool_wait_ms > 0 ? `${turn.tool_wait_ms}ms` : '—'}
                      </td>
                      <td>
                        <StatusBadge
                          label={translateState(turn.status)}
                          tone={turn.status === 'ok' ? 'emerald' : 'rose'}
                          mono
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </>
  );
};
