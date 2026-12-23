import React, { useMemo, useState } from 'react';
import { AlertTriangle, Search } from 'lucide-react';
import { useConsole } from '../context/ConsoleContext';
import { MultiLineChart } from '../components/SparklineChart';
import { StatusBadge } from '../components/StatusBadge';
import { formatRelativeTime } from '../utils/format';

export const TelemetryOaspView: React.FC = () => {
  const { series, telemetry, traces } = useConsole();
  const [query, setQuery] = useState('');
  const [selectedSessionId, setSelectedSessionId] = useState<string>(
    () => traces[0]?.session_id ?? '',
  );

  const filteredTraces = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return traces;
    return traces.filter(
      (t) =>
        t.session_id.toLowerCase().includes(q) ||
        t.ctx_id.toLowerCase().includes(q) ||
        (t.group_id && t.group_id.toLowerCase().includes(q)) ||
        t.model.toLowerCase().includes(q) ||
        t.principal.toLowerCase().includes(q),
    );
  }, [traces, query]);

  const selectedTrace = useMemo(() => {
    return (
      filteredTraces.find((t) => t.session_id === selectedSessionId) ??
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

  return (
    <>
      {/* Calm Inline OASP Vitals Strip */}
      <div className="view-toolbar">
        <div className="inline-vitals">
          <span className="vital-item">
            <strong style={{ color: '#c4b5fd' }}>
              {latest ? latest.dspark_tok_per_step.toFixed(2) : '0.00'}
            </strong>{' '}
            DSpark tok/step
          </span>
          <span className="vital-sep" />
          <span className="vital-item">
            <strong style={{ color: '#6ee7b7' }}>
              {latest ? `${latest.apc_prefix_hit_pct.toFixed(1)}%` : '0.0%'}
            </strong>{' '}
            APC Prefix Hit
          </span>
          <span className="vital-sep" />
          <span className="vital-item">
            <strong>{oasp.contexts_total}</strong> Contexts ({pinnedContexts} pin)
          </span>
          <span className="vital-sep" />
          <span className="vital-item">
            <strong>{oasp.tasks_active}</strong> Active Tasks ·{' '}
            <strong>{oasp.groups_open ?? oasp.groups_total}</strong> Groups
          </span>
        </div>
        <span className="muted-text mono">
          OASP Epoch {oasp.engine_epoch_id ?? 'live'} · {telemetry.l4_agent.active_responses} active responses
        </span>
      </div>

      {/* Section 1: 2×2 Generous 200px SVG Area-Chart Grid */}
      <div className="grid-2">
        <MultiLineChart
          title="TTFT / ITL Latency"
          subtitle="Time-to-First-Token (P50 / P95) & Inter-Token Latency (ms)"
          unit=" ms"
          height={200}
          series={[
            {
              id: 'ttft-p50',
              label: 'TTFT P50',
              color: '#10b981',
              values: series.map((p) => p.ttft_p50_ms),
              fillOpacity: 0.16,
            },
            {
              id: 'ttft-p95',
              label: 'TTFT P95',
              color: '#22d3ee',
              values: series.map((p) => p.ttft_p95_ms),
              dashed: true,
            },
            {
              id: 'itl-p50',
              label: 'ITL P50',
              color: '#f59e0b',
              values: series.map((p) => p.itl_p50_ms),
            },
          ]}
        />

        <MultiLineChart
          title="KDN Transfer Throughput"
          subtitle="Instantaneous LMKDN001 Origin → Edge wire rate (Mbps)"
          unit=" Mbps"
          height={200}
          minY={0}
          series={[
            {
              id: 'kdn-mbps',
              label: 'Rate',
              color: '#38bdf8',
              values: series.map((p) => p.kdn_transfer_mbps),
              fillOpacity: 0.2,
            },
          ]}
        />

        <MultiLineChart
          title="APC Prefix Cache Hit %"
          subtitle="Prompt tokens served from warm KV prefix blocks"
          unit="%"
          height={200}
          minY={0}
          maxY={100}
          series={[
            {
              id: 'apc-hit',
              label: 'APC Hit',
              color: '#10b981',
              values: series.map((p) => p.apc_prefix_hit_pct),
              fillOpacity: 0.18,
            },
          ]}
        />

        <MultiLineChart
          title="OASP Pin Occupancy & DSpark"
          subtitle="Protected ctx.pin occupancy (%) & speculative decode acceptance"
          unit="%"
          extraReadout={`DSpark ${latest ? latest.dspark_tok_per_step.toFixed(2) : '0.00'} tok/step`}
          height={200}
          minY={0}
          maxY={100}
          series={[
            {
              id: 'oasp-pin',
              label: 'Pinned',
              color: '#a78bfa',
              values: series.map((p) => p.pin_occupancy_pct),
              fillOpacity: 0.2,
            },
          ]}
        />
      </div>

      {/* Section 2: Full-Width OASP Session & Task Traces Table */}
      <section className="surface" aria-label="OASP Session and Task Traces">
        <div className="section-header">
          <div>
            <h2 className="section-title">OASP Session &amp; Task Traces</h2>
            <p className="muted-text">
              Inspect <span className="mono">session_id</span>, <span className="mono">ctx_id</span>,{' '}
              <span className="mono">group_id</span> fan-out policy, KDN tier hits, and preemptions
            </p>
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
              placeholder="Filter session_id, ctx_id, group_id..."
              aria-label="Filter OASP traces"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </div>

        <div className="table-wrap">
          <table className="data-table spacious-rows">
            <thead>
              <tr>
                <th>session_id / ctx_id</th>
                <th>group_id</th>
                <th>Model / Principal</th>
                <th>State</th>
                <th>Priority / Pin</th>
                <th>TTFT / ITL</th>
                <th>APC Hit</th>
                <th>DSpark</th>
              </tr>
            </thead>
            <tbody>
              {filteredTraces.length === 0 ? (
                <tr>
                  <td colSpan={8} className="muted-text" style={{ textAlign: 'center', padding: 26 }}>
                    {traces.length === 0
                      ? 'No live OASP traces yet — submit an OASP session to stream trace records.'
                      : `No OASP traces match filter "${query}".`}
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
                        label={tr.state}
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
                    <td className="mono" style={{ color: '#6ee7b7' }}>
                      {tr.apc_hit_pct.toFixed(1)}%
                    </td>
                    <td className="mono" style={{ color: '#c4b5fd' }}>
                      {tr.dspark_tok_per_step.toFixed(2)}
                    </td>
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
              background: 'rgba(8, 10, 15, 0.55)',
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
                  Trace Drilldown: {selectedTrace.session_id} ({selectedTrace.ctx_id})
                </span>
                <span className="muted-text mono" style={{ marginLeft: 10 }}>
                  E2E {(selectedTrace.e2e_ms / 1000).toFixed(2)}s · {formatRelativeTime(selectedTrace.updated_at_ms)}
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
                    <th>Turn</th>
                    <th>Phase</th>
                    <th>Origin → Decode</th>
                    <th>Prompt / Cached</th>
                    <th>KDN Tier</th>
                    <th>TTFT / ITL</th>
                    <th>Tool Wait</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedTrace.turns.map((turn) => (
                    <tr key={turn.turn}>
                      <td className="mono">#{turn.turn}</td>
                      <td className="mono">{turn.role}</td>
                      <td className="mono">
                        {turn.origin_node ? `${turn.origin_node} → ${turn.decode_node}` : turn.decode_node}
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
                          label={turn.status}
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
