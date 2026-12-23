import React from 'react';
import { ArrowRight, Database, HardDrive, Layers, Lock, Zap } from 'lucide-react';
import { useConsole } from '../context/ConsoleContext';
import { MultiLineChart } from '../components/SparklineChart';
import { StatusBadge } from '../components/StatusBadge';
import { formatBytes, formatNumber } from '../utils/format';

export const KdnPrefillView: React.FC = () => {
  const { dataPlane, routerMetrics, replicas, series, telemetry, l3Shield } = useConsole();

  const totalHits =
    dataPlane.l1_hits_total +
    dataPlane.l15_hits_total +
    dataPlane.l2_hits_total +
    dataPlane.l3_hits_total;
  const rawTotalLookups = totalHits + dataPlane.kv_misses_total;

  const l1Pct = rawTotalLookups > 0 ? (dataPlane.l1_hits_total / rawTotalLookups) * 100 : 0;
  const l15Pct = rawTotalLookups > 0 ? (dataPlane.l15_hits_total / rawTotalLookups) * 100 : 0;
  const l2Pct = rawTotalLookups > 0 ? (dataPlane.l2_hits_total / rawTotalLookups) * 100 : 0;
  const l3Pct = rawTotalLookups > 0 ? (dataPlane.l3_hits_total / rawTotalLookups) * 100 : 0;
  const missPct = rawTotalLookups > 0 ? (dataPlane.kv_misses_total / rawTotalLookups) * 100 : 0;
  const overallHitPct = rawTotalLookups > 0 ? (totalHits / rawTotalLookups) * 100 : 0;

  const compressionRatio =
    dataPlane.kdn_wire_bytes_transferred_total > 0
      ? dataPlane.kdn_raw_bytes_before_compression_total /
        dataPlane.kdn_wire_bytes_transferred_total
      : 0;

  const latest = series[series.length - 1];
  const transferMbps = latest?.kdn_transfer_mbps ?? 0;
  const swaRecomputeMs = latest?.swa_recompute_ms ?? 0;
  const pinOccPct = latest?.pin_occupancy_pct ?? 0;
  const pinnedContexts =
    telemetry.l4_agent.oasp.pinned_contexts ?? telemetry.l4_agent.oasp.contexts_pinned ?? 0;
  const totalContexts = telemetry.l4_agent.oasp.contexts_total;
  const evictablePct =
    totalContexts > 0
      ? Math.max(0, Math.min(100 - pinOccPct, ((totalContexts - pinnedContexts) / totalContexts) * 70))
      : 0;
  const freeKvPct = Math.max(0, 100 - pinOccPct - evictablePct);

  const rawTotalPolicy =
    dataPlane.policy_full_lossless_total +
    dataPlane.policy_elide_swa_tail_total +
    dataPlane.policy_asymmetric_wan_total;
  const policyPct = (n: number) =>
    rawTotalPolicy > 0 ? ((n / rawTotalPolicy) * 100).toFixed(0) : '0';

  const originReplicas = replicas.filter((r) => r.role === 'origin_prefill');
  const edgeReplicas = replicas.filter((r) => r.role !== 'origin_prefill');
  const originSubtitle =
    originReplicas.length > 0
      ? originReplicas
          .map((r) => r.node_id)
          .slice(0, 3)
          .join(', ')
      : 'No origin_prefill replicas';
  const edgeSubtitle =
    edgeReplicas.length > 0
      ? edgeReplicas
          .map((r) => `${r.node_id} (${r.arch})`)
          .slice(0, 2)
          .join(', ')
      : 'No edge/colocated replicas';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* KPI strip */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">
            Aggregate KDN Hit Rate <Layers size={13} />
          </div>
          <div className="kpi-value" style={{ color: '#6ee7b7' }}>
            {overallHitPct.toFixed(1)}%
          </div>
          <div className="kpi-sub">
            {formatNumber(totalHits)} hits / {formatNumber(rawTotalLookups)} lookups
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">
            Origin → Edge KV Throughput <Zap size={13} />
          </div>
          <div className="kpi-value" style={{ color: '#67e8f9' }}>
            {(transferMbps / 8).toFixed(transferMbps > 0 && transferMbps < 8 ? 1 : 0)}{' '}
            <span style={{ fontSize: 13 }}>MB/s</span>
          </div>
          <div className="kpi-sub">
            {transferMbps > 0 ? `${transferMbps.toFixed(1)} Mbps` : '0 Mbps (idle)'} ·{' '}
            {formatNumber(dataPlane.prefill_offloads_succeeded_total)} offloads OK
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">
            Compression Ratio <HardDrive size={13} />
          </div>
          <div className="kpi-value" style={{ color: '#c4b5fd' }}>
            {compressionRatio > 0 ? `${compressionRatio.toFixed(2)}×` : '—'}
          </div>
          <div className="kpi-sub">
            NVFP4/MXFP4 + Bitplane · saved {formatBytes(dataPlane.kdn_compression_bytes_saved_total)}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">
            SWA Tail Recompute <Database size={13} />
          </div>
          <div className="kpi-value" style={{ color: '#fcd34d' }}>
            {swaRecomputeMs.toFixed(1)} <span style={{ fontSize: 13 }}>ms</span>
          </div>
          <div className="kpi-sub">
            {formatNumber(dataPlane.swa_recompute_hints_total)} hints ·{' '}
            {formatNumber(dataPlane.swa_recompute_tokens_total)} tok
          </div>
        </div>
      </div>

      {/* Prefill-as-a-Service Visual Flow Diagram */}
      <div className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">
              Prefill-as-a-Service & LMKDN001 Origin → Edge KV Transfer Flow
            </h2>
            <p className="muted-text">
              Live disaggregated prefill orchestration driven by <span className="mono">lmkdn::PrefillTransferPlan::decide()</span>
            </p>
          </div>
          <div className="chip-row">
            <StatusBadge
              label={`ElideSwaTail ${policyPct(dataPlane.policy_elide_swa_tail_total)}%`}
              tone="cyan"
              mono
            />
            <StatusBadge
              label={`FullLossless ${policyPct(dataPlane.policy_full_lossless_total)}%`}
              tone="violet"
              mono
            />
            <StatusBadge
              label={`AsymmetricWan ${policyPct(dataPlane.policy_asymmetric_wan_total)}%`}
              tone="amber"
              mono
            />
          </div>
        </div>

        <div className="topology-svg-wrap">
          <svg
            className="topology-svg"
            viewBox="0 0 960 226"
            role="img"
            aria-label="KDN Prefill-as-a-Service Flow Diagram"
          >
            {/* Origin 910B Box */}
            <rect
              x="20"
              y="26"
              width="225"
              height="168"
              rx="10"
              fill="rgba(167, 139, 250, 0.08)"
              stroke="rgba(167, 139, 250, 0.55)"
            />
            <text x="36" y="52" fill="#c4b5fd" fontSize="12" fontWeight="700" fontFamily="var(--font-mono)">
              ORIGIN PREFILL
            </text>
            <text x="36" y="72" fill="#cbd5e1" fontSize="10.5" fontFamily="var(--font-mono)">
              {originSubtitle}
            </text>
            <text x="36" y="96" fill="#9fb0c8" fontSize="10" fontFamily="var(--font-mono)">
              cold prompts ≥ 8K tok
            </text>
            <text x="36" y="116" fill="#6ee7b7" fontSize="10.5" fontFamily="var(--font-mono)">
              offloads: {formatNumber(dataPlane.prefill_offload_decisions_total)}
            </text>
            <text x="36" y="136" fill="#9fb0c8" fontSize="10" fontFamily="var(--font-mono)">
              fallbacks: {formatNumber(dataPlane.prefill_fallbacks_colocated_total)}
            </text>
            <text x="36" y="164" fill="#a78bfa" fontSize="10" fontFamily="var(--font-mono)">
              chunked prefill → LMKDN001
            </text>

            {/* Wire Compression / Transport Box */}
            <rect
              x="315"
              y="26"
              width="290"
              height="100"
              rx="10"
              fill="rgba(34, 211, 238, 0.08)"
              stroke="rgba(34, 211, 238, 0.5)"
            />
            <text x="331" y="50" fill="#67e8f9" fontSize="11.5" fontWeight="700" fontFamily="var(--font-mono)">
              LMKDN-TCP-V1 WIRE PIPELINE
            </text>
            <text x="331" y="70" fill="#eef4fc" fontSize="10.5" fontFamily="var(--font-mono)">
              NVFP4 / MXFP4 + Bitplane ({compressionRatio > 0 ? `${compressionRatio.toFixed(2)}×` : 'idle'})
            </text>
            <text x="331" y="90" fill="#6ee7b7" fontSize="10" fontFamily="var(--font-mono)">
              wire: {formatBytes(dataPlane.kdn_wire_bytes_transferred_total)} ({transferMbps > 0 ? `${(transferMbps / 8).toFixed(0)} MB/s` : '0 Mbps idle'})
            </text>
            <text x="331" y="108" fill="#fcd34d" fontSize="10" fontFamily="var(--font-mono)">
              dedup skipped: {formatNumber(dataPlane.kdn_chunks_deduplicated_total)} chunks
            </text>

            {/* L3 Origin Shield Box */}
            <rect
              x="315"
              y="142"
              width="290"
              height="64"
              rx="9"
              fill={l3Shield.configured ? 'rgba(245, 158, 11, 0.08)' : 'rgba(148, 163, 184, 0.05)'}
              stroke={l3Shield.configured ? 'rgba(245, 158, 11, 0.5)' : 'rgba(148, 163, 184, 0.35)'}
              strokeDasharray={l3Shield.configured ? undefined : '4 3'}
            />
            <text x="331" y="164" fill={l3Shield.configured ? '#fcd34d' : '#cbd5e1'} fontSize="11" fontWeight="700" fontFamily="var(--font-mono)">
              {l3Shield.configured
                ? `L3 S3/R2 ORIGIN SHIELD (${l3Shield.bucket})`
                : 'L3 ObjectShield: Not configured'}
            </text>
            <text x="331" y="184" fill="#cbd5e1" fontSize="10" fontFamily="var(--font-mono)">
              {l3Shield.configured
                ? `L3 warm hits: ${formatNumber(dataPlane.l3_hits_total)} · ${l3Shield.stored_gb} GiB · ${l3Shield.rtt_ms}ms WAN`
                : '0 objects stored · L3 origin shield idle'}
            </text>

            {/* Edge Decode Box */}
            <rect
              x="675"
              y="26"
              width="265"
              height="168"
              rx="10"
              fill="rgba(16, 185, 129, 0.08)"
              stroke="rgba(16, 185, 129, 0.55)"
            />
            <text x="691" y="52" fill="#6ee7b7" fontSize="12" fontWeight="700" fontFamily="var(--font-mono)">
              EDGE / COLOCATED DECODE
            </text>
            <text x="691" y="72" fill="#cbd5e1" fontSize="10.5" fontFamily="var(--font-mono)">
              {edgeSubtitle}
            </text>
            <text x="691" y="96" fill="#67e8f9" fontSize="10.5" fontFamily="var(--font-mono)">
              SWA-128 tail recompute: {swaRecomputeMs.toFixed(1)} ms
            </text>
            <text x="691" y="116" fill="#9fb0c8" fontSize="10" fontFamily="var(--font-mono)">
              local edge decisions: {formatNumber(dataPlane.prefill_local_edge_decisions_total)}
            </text>
            <text x="691" y="136" fill="#fcd34d" fontSize="10" fontFamily="var(--font-mono)">
              OASP pinned ctxs: {telemetry.l4_agent.oasp.pinned_contexts ?? telemetry.l4_agent.oasp.contexts_pinned ?? 0}
            </text>
            <text x="691" y="164" fill="#6ee7b7" fontSize="10" fontFamily="var(--font-mono)">
              multi-turn decode · L1/L1.5 resident
            </text>

            {/* Connecting Arrows */}
            <line x1="245" y1="76" x2="315" y2="76" stroke="#22d3ee" strokeWidth="2.2" />
            <polygon points="315,76 306,71 306,81" fill="#22d3ee" />
            <line x1="605" y1="76" x2="675" y2="76" stroke="#10b981" strokeWidth="2.2" />
            <polygon points="675,76 666,71 666,81" fill="#10b981" />

            <line x1="245" y1="168" x2="315" y2="168" stroke="#f59e0b" strokeWidth="1.6" strokeDasharray="4 3" />
            <line x1="605" y1="168" x2="675" y2="168" stroke="#f59e0b" strokeWidth="1.6" strokeDasharray="4 3" />
          </svg>
        </div>
      </div>

      {/* L1 -> L1.5 -> L2 -> L3 Breakdown + OASP Pin Occupancy */}
      <div className="grid-2">
        <div className="panel">
          <div className="panel-header">
            <div>
              <h3 className="panel-title">L1 → L1.5 → L2 → L3 Tiered Cache Hit Breakdown</h3>
              <p className="muted-text">
                HBM/VRAM → Host RAM → Local NVMe → Wide-Area S3/R2 Origin Shield
              </p>
            </div>
            <StatusBadge label={`${overallHitPct.toFixed(1)}% Total Hit`} tone="emerald" mono />
          </div>

          <div className="stacked-bar" aria-label="KDN Tier Hit Rate Breakdown">
            <div className="stacked-seg" style={{ width: `${l1Pct}%`, background: '#10b981' }} title={`L1 HBM ${l1Pct.toFixed(1)}%`} />
            <div className="stacked-seg" style={{ width: `${l15Pct}%`, background: '#22d3ee' }} title={`L1.5 RAM ${l15Pct.toFixed(1)}%`} />
            <div className="stacked-seg" style={{ width: `${l2Pct}%`, background: '#a78bfa' }} title={`L2 NVMe ${l2Pct.toFixed(1)}%`} />
            <div className="stacked-seg" style={{ width: `${l3Pct}%`, background: '#f59e0b' }} title={`L3 S3/R2 ${l3Pct.toFixed(1)}%`} />
            <div className="stacked-seg" style={{ width: `${missPct}%`, background: '#334155' }} title={`Miss ${missPct.toFixed(1)}%`} />
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
              gap: 10,
              marginTop: 14,
            }}
          >
            {[
              { name: 'L1 · HBM / VRAM', pct: l1Pct, count: dataPlane.l1_hits_total, color: '#10b981' },
              { name: 'L1.5 · Host RAM', pct: l15Pct, count: dataPlane.l15_hits_total, color: '#22d3ee' },
              { name: 'L2 · Local NVMe', pct: l2Pct, count: dataPlane.l2_hits_total, color: '#a78bfa' },
              { name: 'L3 · S3/R2 Shield', pct: l3Pct, count: dataPlane.l3_hits_total, color: '#f59e0b' },
            ].map((tier) => (
              <div
                key={tier.name}
                style={{
                  padding: '9px 11px',
                  borderRadius: 8,
                  background: 'var(--bg-well)',
                  border: '1px solid var(--border-subtle)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                    <span className="legend-dot" style={{ background: tier.color }} />
                    {tier.name}
                  </div>
                  <div className="muted-text mono" style={{ fontSize: 11, marginTop: 2 }}>
                    {formatNumber(tier.count)} hits
                  </div>
                </div>
                <strong className="mono" style={{ fontSize: 16 }}>
                  {tier.pct.toFixed(1)}%
                </strong>
              </div>
            ))}
          </div>
          <div className="muted-text mono" style={{ marginTop: 10, fontSize: 11.5 }}>
            Cold KV Misses: {formatNumber(dataPlane.kv_misses_total)} ({missPct.toFixed(1)}%) ·
            Router KV-Directory Hits: {formatNumber(routerMetrics.total_kv_directory_hits)} ·
            HRW Affinity Hits: {formatNumber(routerMetrics.total_hrw_affinity_hits)}
          </div>
        </div>

        <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="panel-header" style={{ marginBottom: 0 }}>
            <div>
              <h3 className="panel-title">
                <Lock size={14} /> OASP Pin Occupancy & KV Eviction Protection
              </h3>
              <p className="muted-text">
                Pinned OASP contexts (<span className="mono">ctx.pin</span>) are protected from elastic eviction
              </p>
            </div>
            <StatusBadge label={`${pinOccPct.toFixed(1)}% Pinned`} tone="violet" mono />
          </div>

          <div className="stacked-bar" aria-label="OASP Pin Occupancy Bar">
            <div className="stacked-seg" style={{ width: `${pinOccPct}%`, background: '#a78bfa' }} />
            <div className="stacked-seg" style={{ width: `${evictablePct}%`, background: '#22d3ee' }} />
            <div className="stacked-seg" style={{ width: `${freeKvPct}%`, background: '#162033' }} />
          </div>

          <div className="chip-row" style={{ justifyContent: 'space-between', fontSize: 12 }}>
            <span className="legend-pill">
              <span className="legend-dot" style={{ background: '#a78bfa' }} />
              OASP Pinned <strong className="mono">{pinOccPct.toFixed(1)}%</strong>
            </span>
            <span className="legend-pill">
              <span className="legend-dot" style={{ background: '#22d3ee' }} />
              Evictable Warm <strong className="mono">{evictablePct.toFixed(1)}%</strong>
            </span>
            <span className="legend-pill">
              <span className="legend-dot" style={{ background: '#334155' }} />
              Free KV Budget <strong className="mono">{freeKvPct.toFixed(1)}%</strong>
            </span>
          </div>

          <MultiLineChart
            title="Origin → Edge KV Transfer Throughput"
            subtitle="Rolling LMKDN001 stream throughput (Mbps)"
            unit=" Mbps"
            height={118}
            series={[
              {
                id: 'kdn-mbps',
                label: 'Transfer',
                color: '#22d3ee',
                values: series.map((p) => p.kdn_transfer_mbps),
                fillOpacity: 0.2,
              },
            ]}
          />
        </div>
      </div>

      {/* Live KV Directory Replicas Table */}
      <div className="panel">
        <div className="panel-header">
          <h3 className="panel-title">
            Live KV Directory Snapshot (<span className="mono">/v1/oasp/kv/directory</span>)
          </h3>
          <span className="muted-text mono">{replicas.length} healthy/tracked replicas</span>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Replica</th>
                <th>Node / Arch</th>
                <th>Role</th>
                <th>Models</th>
                <th>KDN TCP Endpoint</th>
                <th>L1 / L1.5 / L2 / L3 Entries</th>
                <th>KV Epoch</th>
                <th>Slots</th>
              </tr>
            </thead>
            <tbody>
              {replicas.length === 0 ? (
                <tr>
                  <td colSpan={8} className="muted-text" style={{ textAlign: 'center', padding: 18 }}>
                    No KV directory replicas reported yet.
                  </td>
                </tr>
              ) : (
                replicas.map((r) => (
                <tr key={r.replica_id}>
                  <td className="mono" style={{ fontWeight: 600 }}>
                    {r.replica_id}
                  </td>
                  <td className="mono">
                    {r.node_id} <ArrowRight size={10} style={{ verticalAlign: 'middle' }} /> {r.arch}
                  </td>
                  <td>
                    <StatusBadge
                      label={r.role}
                      tone={
                        r.role === 'origin_prefill'
                          ? 'violet'
                          : r.role === 'edge_decode'
                            ? 'emerald'
                            : 'cyan'
                      }
                      mono
                    />
                  </td>
                  <td className="mono">{r.models.join(', ')}</td>
                  <td className="mono muted-text">{r.kdn_tcp_addr ?? 'local-in-mem'}</td>
                  <td className="mono">
                    {r.kv_entries} / {r.kv_ram_entries} / {r.kv_disk_entries} / {r.kv_l3_entries}
                  </td>
                  <td className="mono">#{r.kv_epoch}</td>
                  <td className="mono">
                    {r.active_slots}/{r.max_slots}
                  </td>
                </tr>
              )))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
