import React from 'react';
import { useI18n } from '../i18n';

export interface ChartSeries {
  id: string;
  label: string;
  color: string;
  values: number[];
  dashed?: boolean;
  fillOpacity?: number;
}

export interface MultiLineChartProps {
  title: string;
  subtitle?: string;
  unit?: string;
  extraReadout?: string;
  series: ChartSeries[];
  height?: number;
  minY?: number;
  maxY?: number;
  ariaLabel?: string;
}

export const MultiLineChart: React.FC<MultiLineChartProps> = ({
  title,
  subtitle,
  unit = '',
  extraReadout,
  series,
  height = 200,
  minY,
  maxY,
  ariaLabel,
}) => {
  const { t } = useI18n();
  const width = 560;
  const padLeft = 44;
  const padRight = 12;
  const padTop = 14;
  const padBottom = 18;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const allVals = series.flatMap((s) => s.values).filter((v) => Number.isFinite(v));
  const hasData = allVals.length > 0;
  const computedMin = minY !== undefined ? minY : hasData ? Math.min(0, ...allVals) : 0;
  const rawMax = maxY !== undefined ? maxY : hasData ? Math.max(1, ...allVals) : 1;
  const computedMax = rawMax <= computedMin ? computedMin + 1 : rawMax * 1.08;

  const yFor = (v: number) => {
    const ratio = (v - computedMin) / (computedMax - computedMin);
    return padTop + plotH - Math.max(0, Math.min(1, ratio)) * plotH;
  };

  const xFor = (idx: number, len: number) => {
    if (len <= 1) return padLeft + plotW;
    return padLeft + (idx / (len - 1)) * plotW;
  };

  const gridTicks = [0, 0.5, 1].map((tick) => {
    const val = computedMin + (computedMax - computedMin) * tick;
    return {
      y: yFor(val),
      label: val >= 100 ? val.toFixed(0) : val >= 10 ? val.toFixed(1) : val.toFixed(2),
    };
  });

  return (
    <div className="chart-card">
      <div className="chart-header">
        <div>
          <h3 className="chart-title">{title}</h3>
          {subtitle && <p className="chart-subtitle">{subtitle}</p>}
        </div>
        <div className="chart-legend">
          {series.map((s) => {
            const latest = s.values[s.values.length - 1];
            return (
              <span key={s.id} className="legend-pill">
                <span className="legend-dot" style={{ backgroundColor: s.color }} />
                <span>{s.label}</span>
                <strong className="mono" style={{ color: 'var(--text-primary)' }}>
                  {latest !== undefined ? `${latest}${unit}` : '—'}
                </strong>
              </span>
            );
          })}
          {extraReadout && (
            <span className="legend-pill mono" style={{ color: 'var(--metric-violet)' }}>
              {extraReadout}
            </span>
          )}
        </div>
      </div>

      <svg
        className="chart-svg"
        style={{ height }}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={ariaLabel ?? title}
        preserveAspectRatio="none"
      >
        <defs>
          {series.map((s) => (
            <linearGradient key={s.id} id={`grad-${s.id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={s.color} stopOpacity={s.fillOpacity ?? 0.22} />
              <stop offset="100%" stopColor={s.color} stopOpacity={0} />
            </linearGradient>
          ))}
        </defs>

        {gridTicks.map((g, idx) => (
          <g key={idx}>
            <line
              x1={padLeft}
              x2={width - padRight}
              y1={g.y}
              y2={g.y}
              stroke="var(--chart-grid)"
              strokeDasharray="3 4"
            />
            <text
              x={padLeft - 8}
              y={g.y + 3}
              textAnchor="end"
              fill="var(--chart-axis)"
              fontSize="10"
              fontFamily="var(--font-mono)"
            >
              {g.label}
            </text>
          </g>
        ))}

        {!hasData && (
          <text
            x={padLeft + plotW / 2}
            y={padTop + plotH / 2 + 4}
            textAnchor="middle"
            fill="var(--text-muted)"
            fontSize="11.5"
            fontFamily="var(--font-mono)"
          >
            {t('tel.chart_awaiting')}
          </text>
        )}

        {series.map((s) => {
          if (s.values.length === 0) return null;
          const pts = s.values.map(
            (v, idx) => `${xFor(idx, s.values.length).toFixed(1)},${yFor(v).toFixed(1)}`,
          );
          const pathD = `M ${pts.join(' L ')}`;
          const areaD = `${pathD} L ${xFor(s.values.length - 1, s.values.length).toFixed(1)},${(padTop + plotH).toFixed(1)} L ${xFor(0, s.values.length).toFixed(1)},${(padTop + plotH).toFixed(1)} Z`;
          const lastX = xFor(s.values.length - 1, s.values.length);
          const lastY = yFor(s.values[s.values.length - 1]);

          return (
            <g key={s.id}>
              {s.fillOpacity && s.fillOpacity > 0 ? (
                <path d={areaD} fill={`url(#grad-${s.id})`} />
              ) : null}
              <path
                d={pathD}
                fill="none"
                stroke={s.color}
                strokeWidth="1.9"
                strokeDasharray={s.dashed ? '4 4' : undefined}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              <circle cx={lastX} cy={lastY} r="2.8" fill={s.color} />
            </g>
          );
        })}
      </svg>
    </div>
  );
};
