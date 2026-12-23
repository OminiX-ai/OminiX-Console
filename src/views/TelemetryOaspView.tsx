import React, { useMemo, useState } from 'react';
import { Activity, AlertTriangle, GitBranch, Lock, Search, Sparkles } from 'lucide-react';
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
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* L2 / L4 KPI Strip */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">
            DSpark Speculative Accept <Sparkles size={13} />
          </div>
          <div className="kpi-value" style={{ color: '#c4b5fd' }}>
            {latest ? latest.dspark_tok_per_step.toFixed(2) : '0.00'}{' '}
            <span style={{ fontSize: 12 }}>tok/step</span>
          </div>
          <div className="kpi-sub">Multi-token MTP + N-gram acceptance</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">
            APC Prefix Hit % <Activity size={13} />
          </div>
          <div className="kpi-value" style={{ color: '#6ee7b7' }}>
            {latest ? latest.apc_prefix_hit_pct.toFixed(1) : '0.0'}%
          </div>
          <div className="kpi-sub">Automatic Prefix Caching across fleet</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">
            OASP Contexts / Pinned <Lock size={13} />
          </div>
          <div className="kpi-value">
            {oasp.contexts_total}{' '}
            <span style={{ fontSize: 13, color: '#c4b5fd' }}>
              ({oasp.pinned_contexts ?? oasp.contexts_pinned ?? 0} pin)
            </span>
          </div>
          <div className="kpi-sub">Epoch {oasp.engine_epoch_id ?? 'live'}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">
            OASP Tasks & Groups <GitBranch size={13} />
          </div>
          <div className="kpi-value">
            {oasp.tasks_active} active / {oasp.groups_open ?? oasp.groups_total} grp
          </div>
          <div className="kpi-sub">
            {oasp.tasks_completed ?? 0} done · {oasp.tasks_failed ?? 0} failed · {telemetry.l4_agent.active_responses} resp
          </div>
        </div>
      </div>

      {/* TTFT / ITL / E2E P50-P95-P99 Charts */}
      <div className="grid-3">
        <MultiLineChart
          title="TTFT Latency (P50 / P95 / P99)"
          subtitle="Time-to-First-Token across active replicas"
          unit=" ms"
          series={[
            {
              id: 'ttft-p50',
              label: 'P50',
              color: '#10b981',
              values: series.map((p) => p.ttft_p50_ms),
              fillOpacity: 0.14,
            },
            {
              id: 'ttft-p95',
              label: 'P95',
              color: '#22d3ee',
              values: series.map((p) => p.ttft_p95_ms),
            },
            {
              id: 'ttft-p99',
              label: 'P99',
              color: '#f43f5e',
              values: series.map((p) => p.ttft_p99_ms),
              dashed: true,
            },
          ]}
        />

        <MultiLineChart
          title="ITL Latency (P50 / P95 / P99)"
          subtitle="Inter-Token Latency per decode step"
          unit=" ms"
          series={[
            {
              id: 'itl-p50',
              label: 'P50',
              color: '#10b981',
              values: series.map((p) => p.itl_p50_ms),
              fillOpacity: 0.14,
            },
            {
              id: 'itl-p95',
              label: 'P95',
              color: '#38bdf8',
              values: series.map((p) => p.itl_p95_ms),
            },
            {
              id: 'itl-p99',
              label: 'P99',
              color: '#f59e0b',
              values: series.map((p) => p.itl_p99_ms),
              dashed: true,
            },
          ]}
        />

        <MultiLineChart
          title="E2E Request Duration (P50 / P95 / P99)"
          subtitle="End-to-end completion time including KDN handoff"
          unit=" s"
          series={[
            {
              id: 'e2e-p50',
              label: 'P50',
              color: '#22d3ee',
              values: series.map((p) => p.e2e_p50_s),
              fillOpacity: 0.14,
            },
            {
              id: 'e2e-p95',
              label: 'P95',
              color: '#a78bfa',
              values: series.map((p) => p.e2e_p95_s),
            },
            {
              id: 'e2e-p99',
              label: 'P99',
              color: '#f43f5e',
              values: series.map((p) => p.e2e_p99_s),
              dashed: true,
            },
          ]}
        />
      </div>

      {/* DSpark Acceptance & APC Prefix Hit Charts */}
      <div className="grid-2">
        <MultiLineChart
          title="DSpark Speculative Decoding Acceptance"
          subtitle="Accepted tokens per decode step (tok/step)"
          unit=" tok/s"
          minY={0}
          maxY={5}
          series={[
            {
              id: 'dspark',
              label: 'Accept',
              color: '#a78bfa',
              values: series.map((p) => p.dspark_tok_per_step),
              fillOpacity: 0.22,
            },
          ]}
        />
        <MultiLineChart
          title="APC Prefix Cache Hit Ratio"
          subtitle="Prompt tokens served directly from warm KV prefix blocks"
          unit="%"
          minY={0}
          maxY={100}
          series={[
            {
              id: 'apc-hit',
              label: 'APC Hit',
              color: '#10b981',
              values: series.map((p) => p.apc_prefix_hit_pct),
              fillOpacity: 0.2,
            },
          ]}
        />
      </div>

      {/* OASP Session / Context / Group Trace Inspector */}
      <div className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">
              OASP/1.0 Session, Context & Group Request Tracer
            </h2>
            <p className="muted-text">
              Inspect <span className="mono">session_id</span>, <span className="mono">ctx_id</span>,{' '}
              <span className="mono">group_id</span> fan-out policy, KDN tier hits, tool-wait pauses, and preemptions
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
          <table className="data-table">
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
                  <td colSpan={8} className="muted-text" style={{ textAlign: 'center', padding: 18 }}>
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
                    <div className="muted-text mono" style={{ fontSize: 10.5 }}>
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
              )))}
            </tbody>
          </table>
        </div>

        {/* Selected Trace Turn-by-Turn Drilldown */}
        {selectedTrace && (
          <div
            style={{
              marginTop: 14,
              padding: 13,
              borderRadius: 10,
              background: 'var(--bg-well)',
              border: '1px solid var(--border-strong)',
            }}
          >
            <div className="panel-header" style={{ marginBottom: 8 }}>
              <div>
                <h3 className="panel-title mono">
                  Trace Drilldown: {selectedTrace.session_id} ({selectedTrace.ctx_id})
                </h3>
                <p className="muted-text">
                  Principal: <span className="mono">{selectedTrace.principal}</span> · E2E{' '}
                  <span className="mono">{(selectedTrace.e2e_ms / 1000).toFixed(2)}s</span> ·
                  Updated {formatRelativeTime(selectedTrace.updated_at_ms)}
                </p>
              </div>
              <div className="chip-row">
                {selectedTrace.pinned && <StatusBadge label="OASP ctx.pin ACTIVE" tone="violet" mono />}
                {selectedTrace.group_id && (
                  <StatusBadge
                    label={`Group ${selectedTrace.group_id} · ${selectedTrace.group_policy}`}
                    tone="cyan"
                    mono
                  />
                )}
              </div>
            </div>

            {selectedTrace.error_reason && (
              <div className="alert-banner" style={{ marginBottom: 10 }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                  <AlertTriangle size={15} /> {selectedTrace.error_reason}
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
                    <th>DSpark</th>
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
                          tone={turn.kdn_tier === 'L1' ? 'emerald' : turn.kdn_tier === 'L1.5' ? 'cyan' : 'amber'}
                          mono
                        />
                      </td>
                      <td className="mono">
                        {turn.ttft_ms}ms / {turn.itl_ms}ms
                      </td>
                      <td className="mono">{turn.dspark_accept.toFixed(2)}</td>
                      <td className="mono">{turn.tool_wait_ms > 0 ? `${turn.tool_wait_ms}ms` : '—'}</td>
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
      </div>
    </div>
  );
};
