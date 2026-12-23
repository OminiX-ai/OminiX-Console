import React from 'react';
import { ArrowRight, Database, Layers, Lock } from 'lucide-react';
import { useConsole } from '../context/ConsoleContext';
import { useI18n } from '../i18n';
import { StatusBadge } from '../components/StatusBadge';
import { formatBytes, formatNumber } from '../utils/format';

export const KdnPrefillView: React.FC = () => {
  const { dataPlane, routerMetrics, replicas, series, telemetry, l3Shield } = useConsole();
  const { t, translateRole } = useI18n();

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

  const tiers = [
    {
      name: t('kdn.tier_l1'),
      pct: l1Pct,
      hits: dataPlane.l1_hits_total,
      entries: telemetry.l3_kdn.total_kv_entries,
      color: 'var(--accent-emerald)',
    },
    {
      name: t('kdn.tier_l15'),
      pct: l15Pct,
      hits: dataPlane.l15_hits_total,
      entries: telemetry.l3_kdn.total_ram_entries,
      color: 'var(--accent-cyan)',
    },
    {
      name: t('kdn.tier_l2'),
      pct: l2Pct,
      hits: dataPlane.l2_hits_total,
      entries: telemetry.l3_kdn.total_disk_entries,
      color: 'var(--accent-violet)',
    },
    {
      name: t('kdn.tier_l3'),
      pct: l3Pct,
      hits: dataPlane.l3_hits_total,
      entries: telemetry.l3_kdn.total_l3_entries,
      color: 'var(--accent-amber)',
      subNote: l3Shield.configured
        ? `${l3Shield.bucket} · ${l3Shield.rtt_ms}ms`
        : t('topo.l3_unconfigured'),
    },
  ];

  return (
    <>
      {/* Section 1: Unified Full-Width 4-Tier Cache Waterfall Container */}
      <section className="surface" aria-label={t('kdn.waterfall_title')}>
        <div className="section-header">
          <div>
            <h2 className="section-title">
              <Layers size={15} /> {t('kdn.waterfall_title')}
            </h2>
            <p className="muted-text">
              {t('kdn.waterfall_sub', {
                hits: formatNumber(totalHits),
                lookups: formatNumber(rawTotalLookups),
              })}
            </p>
          </div>

          <div className="inline-vitals">
            <span className="vital-item">
              <strong className="tone-emerald">{overallHitPct.toFixed(1)}%</strong> {t('kdn.hit_rate')}
            </span>
            <span className="vital-sep" />
            <span className="vital-item">
              <strong className="tone-cyan">
                {transferMbps > 0 ? `${transferMbps.toFixed(1)} Mbps` : t('kdn.idle_rate')}
              </strong>{' '}
              {t('kdn.origin_edge')}
            </span>
            <span className="vital-sep" />
            <span className="vital-item">
              <strong className="tone-violet">
                {compressionRatio > 0 ? `${compressionRatio.toFixed(2)}×` : '—'}
              </strong>{' '}
              {t('kdn.compression')} ({t('kdn.saved', { bytes: formatBytes(dataPlane.kdn_compression_bytes_saved_total) })})
            </span>
            <span className="vital-sep" />
            <span className="vital-item">
              <strong className="tone-amber">{swaRecomputeMs.toFixed(1)} ms</strong> {t('kdn.swa_tail')}
            </span>
          </div>
        </div>

        <div style={{ padding: '14px 20px 16px' }}>
          <div className="stacked-bar" aria-label={t('kdn.waterfall_title')}>
            <div className="stacked-seg" style={{ width: `${l1Pct}%`, background: 'var(--accent-emerald)' }} />
            <div className="stacked-seg" style={{ width: `${l15Pct}%`, background: 'var(--accent-cyan)' }} />
            <div className="stacked-seg" style={{ width: `${l2Pct}%`, background: 'var(--accent-violet)' }} />
            <div className="stacked-seg" style={{ width: `${l3Pct}%`, background: 'var(--accent-amber)' }} />
            <div className="stacked-seg" style={{ width: `${missPct}%`, background: 'var(--border-strong)' }} />
          </div>
        </div>

        <div className="waterfall-grid">
          {tiers.map((tier) => (
            <div key={tier.name} className="waterfall-col">
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12, color: 'var(--text-secondary)' }}>
                <span className="legend-dot" style={{ background: tier.color }} />
                <span>{tier.name}</span>
              </div>
              <div className="waterfall-pct mono">{tier.pct.toFixed(1)}%</div>
              <div className="muted-text mono" style={{ fontSize: 11 }}>
                {t('kdn.hits_entries', {
                  hits: formatNumber(tier.hits),
                  entries: formatNumber(tier.entries),
                })}
              </div>
              {tier.subNote && (
                <div className="muted-text mono" style={{ fontSize: 10.5 }}>
                  {tier.subNote}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Section 2: Clean 2-Column Split (Prefill Policy & Pin | Live KV Directory Replicas) */}
      <div className="grid-2">
        <section className="surface surface-pad" aria-label={t('kdn.policy_title')}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <h3 className="section-title">
              <Database size={14} /> {t('kdn.policy_title')}
            </h3>
            <StatusBadge
              label={t('kdn.offloads_ok', {
                count: formatNumber(dataPlane.prefill_offloads_succeeded_total),
              })}
              tone="cyan"
              mono
            />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {[
              {
                label: 'ElideSwaTailLossless',
                count: dataPlane.policy_elide_swa_tail_total,
                pct: Number(policyPct(dataPlane.policy_elide_swa_tail_total)),
                color: 'var(--accent-cyan)',
              },
              {
                label: 'FullLossless',
                count: dataPlane.policy_full_lossless_total,
                pct: Number(policyPct(dataPlane.policy_full_lossless_total)),
                color: 'var(--accent-violet)',
              },
              {
                label: 'AsymmetricWan',
                count: dataPlane.policy_asymmetric_wan_total,
                pct: Number(policyPct(dataPlane.policy_asymmetric_wan_total)),
                color: 'var(--accent-amber)',
              },
            ].map((pol) => (
              <div key={pol.label}>
                <div
                  className="mono"
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: 12,
                    marginBottom: 4,
                  }}
                >
                  <span>{pol.label}</span>
                  <span className="muted-text">
                    {formatNumber(pol.count)} ({pol.pct}%)
                  </span>
                </div>
                <div className="meter-track">
                  <div
                    className="meter-fill"
                    style={{ width: `${pol.pct}%`, background: pol.color }}
                  />
                </div>
              </div>
            ))}
          </div>

          <div
            style={{
              marginTop: 20,
              paddingTop: 16,
              borderTop: '1px solid var(--border-hairline)',
              display: 'flex',
              flexDirection: 'column',
              gap: 9,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="section-title" style={{ fontSize: 13 }}>
                <Lock size={13} /> {t('kdn.pin_occupancy')}
              </span>
              <span className="mono tone-violet" style={{ fontSize: 12 }}>
                {t('kdn.pinned_ctx', { pct: pinOccPct.toFixed(1), count: pinnedContexts })}
              </span>
            </div>
            <div className="stacked-bar" aria-label={t('kdn.pin_bar_aria')}>
              <div className="stacked-seg" style={{ width: `${pinOccPct}%`, background: 'var(--accent-violet)' }} />
              <div className="stacked-seg" style={{ width: `${evictablePct}%`, background: 'var(--accent-cyan)' }} />
              <div className="stacked-seg" style={{ width: `${freeKvPct}%`, background: 'transparent' }} />
            </div>
            <div className="muted-text mono" style={{ fontSize: 11.5 }}>
              {t('kdn.wire_footer', {
                wire: formatBytes(dataPlane.kdn_wire_bytes_transferred_total),
                dedup: formatNumber(dataPlane.kdn_chunks_deduplicated_total),
                kv: formatNumber(routerMetrics.total_kv_directory_hits),
              })}
            </div>
          </div>
        </section>

        <section className="surface" aria-label={t('kdn.replicas_title')}>
          <div className="section-header">
            <h3 className="section-title">{t('kdn.replicas_title')}</h3>
            <span className="muted-text mono">
              {t('kdn.tracked', { count: replicas.length })}
            </span>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t('kdn.col_replica')}</th>
                  <th>{t('kdn.col_role')}</th>
                  <th>{t('kdn.col_entries')}</th>
                  <th>{t('kdn.col_slots')}</th>
                </tr>
              </thead>
              <tbody>
                {replicas.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="muted-text" style={{ textAlign: 'center', padding: 24 }}>
                      {t('kdn.no_replicas')}
                    </td>
                  </tr>
                ) : (
                  replicas.map((r) => (
                    <tr key={r.replica_id}>
                      <td>
                        <div className="mono" style={{ fontWeight: 600 }}>
                          {r.replica_id}
                        </div>
                        <div className="muted-text mono" style={{ fontSize: 10.5 }}>
                          {r.node_id} <ArrowRight size={9} style={{ verticalAlign: 'middle' }} /> {r.arch} ·{' '}
                          {r.models.join(', ')}
                        </div>
                      </td>
                      <td>
                        <StatusBadge
                          label={translateRole(r.role)}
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
                      <td className="mono" style={{ fontSize: 12 }}>
                        {r.kv_entries} / {r.kv_ram_entries} / {r.kv_disk_entries} / {r.kv_l3_entries}
                      </td>
                      <td className="mono">
                        {r.active_slots}/{r.max_slots}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </>
  );
};
