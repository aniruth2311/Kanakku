import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { formatCurrency } from '../../lib/api';

export const AnimatedCounter: React.FC<{
  value: number;
  currency?: string;
  isCurrency?: boolean;
  suffix?: string;
}> = ({ value, currency = 'INR', isCurrency = true, suffix = '' }) => {
  const [display, setDisplay] = useState(value);
  const displayRef = useRef(value);

  useEffect(() => {
    const start = displayRef.current;
    const end = value;
    if (start === end) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      displayRef.current = end;
      setDisplay(end);
      return;
    }
    const duration = 360;
    const startedAt = performance.now();
    let raf = 0;

    const step = (now: number) => {
      const t = Math.min(1, (now - startedAt) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = start + (end - start) * eased;
      displayRef.current = next;
      setDisplay(next);
      if (t < 1) {
        raf = requestAnimationFrame(step);
      } else {
        displayRef.current = end;
        setDisplay(end);
      }
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);

  if (isCurrency) {
    return <span className="font-mono-num tabular-nums">{formatCurrency(display, currency)}</span>;
  }
  return (
    <span className="font-mono-num tabular-nums">
      {Math.round(display).toLocaleString()}
      {suffix}
    </span>
  );
};

export interface CashFlowPoint {
  label: string;
  income: number;
  expense: number;
  isProjected?: boolean;
}

export const CashFlowChart: React.FC<{
  data: CashFlowPoint[];
  currency?: string;
  emptyText?: string;
}> = ({ data, currency = 'INR', emptyText = 'No cash-flow records available yet.' }) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (!data || data.length === 0) {
    return (
      <div className="h-64 flex items-center justify-center text-sm text-[#9AA6D1] border border-dashed border-white/10 rounded-xl">
        {emptyText}
      </div>
    );
  }

  const width = 680;
  const height = 240;
  const padL = 56;
  const padR = 24;
  const padT = 20;
  const padB = 34;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const maxVal = Math.max(
    100,
    ...data.flatMap((d) => [d.income, d.expense])
  ) * 1.15;

  const xAt = (idx: number) =>
    data.length === 1 ? padL + innerW / 2 : padL + (idx / (data.length - 1)) * innerW;
  const yAt = (val: number) => padT + innerH - (val / maxVal) * innerH;

  const buildPath = (pts: Array<{ x: number; y: number }>) =>
    pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');

  const incomePts = data.map((d, i) => ({ x: xAt(i), y: yAt(d.income) }));
  const expensePts = data.map((d, i) => ({ x: xAt(i), y: yAt(d.expense) }));

  const firstProjIdx = data.findIndex((d) => d.isProjected);
  const hovered = hoverIdx !== null ? data[hoverIdx] : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-4 text-xs text-[#9AA6D1]">
        <div className="flex items-center gap-5">
          <span className="inline-flex items-center gap-2">
            <span className="w-3 h-0.5 bg-[#22D3EE] inline-block" />
            <span>Inflow</span>
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="w-3 h-0.5 bg-[#E5C17B] inline-block" />
            <span>Outflow</span>
          </span>
          {firstProjIdx >= 0 && (
            <span className="inline-flex items-center gap-2">
              <span className="w-3 h-0.5 border-t border-dashed border-[#8B5CF6] inline-block" />
              <span>Projected Horizon</span>
            </span>
          )}
        </div>
        {hovered && (
          <div className="font-mono-num text-[#EEF2FF] text-xs">
            {hovered.label} · In {formatCurrency(hovered.income, currency)} · Out{' '}
            {formatCurrency(hovered.expense, currency)}
          </div>
        )}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-60 overflow-visible"
        role="img"
        aria-label="Income and expense trend chart"
      >
        <defs>
          <linearGradient id="kanakkuIncomeGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#22D3EE" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#22D3EE" stopOpacity="0.0" />
          </linearGradient>
        </defs>

        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const y = padT + innerH * (1 - t);
          const labelVal = maxVal * t;
          return (
            <g key={t}>
              <line x1={padL} x2={width - padR} y1={y} y2={y} stroke="rgba(226,232,255,0.07)" />
              <text
                x={padL - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-[#9AA6D1] text-[10px] font-mono"
              >
                {labelVal >= 1000 ? `${(labelVal / 1000).toFixed(0)}k` : Math.round(labelVal)}
              </text>
            </g>
          );
        })}

        {firstProjIdx > 0 && (
          <rect
            x={xAt(firstProjIdx) - 10}
            y={padT}
            width={width - padR - (xAt(firstProjIdx) - 10)}
            height={innerH}
            fill="rgba(139, 92, 246, 0.06)"
          />
        )}

        {data.length > 1 && (
          <path
            d={`${buildPath(incomePts)} L ${incomePts[incomePts.length - 1].x} ${padT + innerH} L ${incomePts[0].x} ${padT + innerH} Z`}
            fill="url(#kanakkuIncomeGrad)"
          />
        )}

        <motion.path
          d={buildPath(incomePts)}
          fill="none"
          stroke="#22D3EE"
          strokeWidth={2.2}
          initial={{ pathLength: 0.2, opacity: 0.5 }}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{ duration: 0.5 }}
        />

        <motion.path
          d={buildPath(expensePts)}
          fill="none"
          stroke="#E5C17B"
          strokeWidth={2.2}
          initial={{ pathLength: 0.2, opacity: 0.5 }}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{ duration: 0.5 }}
        />

        {data.map((d, idx) => {
          const x = xAt(idx);
          return (
            <g
              key={d.label + idx}
              onMouseEnter={() => setHoverIdx(idx)}
              onMouseLeave={() => setHoverIdx(null)}
              className="cursor-pointer"
            >
              <circle
                cx={x}
                cy={yAt(d.income)}
                r={hoverIdx === idx ? 5 : 3.2}
                fill={d.isProjected ? '#8B5CF6' : '#22D3EE'}
              />
              <circle
                cx={x}
                cy={yAt(d.expense)}
                r={hoverIdx === idx ? 5 : 3.2}
                fill="#E5C17B"
              />
              <text
                x={x}
                y={height - 10}
                textAnchor="middle"
                className="fill-[#9AA6D1] text-[10px] font-mono"
              >
                {d.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};

export const CategoryBreakdownChart: React.FC<{
  items: Array<{ category: string; total: number }>;
  currency?: string;
}> = ({ items, currency = 'INR' }) => {
  if (!items || items.length === 0) {
    return (
      <div className="h-44 flex items-center justify-center text-sm text-[#9AA6D1] border border-dashed border-white/10 rounded-xl">
        No categorized expenses recorded yet.
      </div>
    );
  }

  const grandTotal = items.reduce((sum, i) => sum + i.total, 0) || 1;
  const maxVal = Math.max(...items.map((i) => i.total), 1);
  const palette = ['#22D3EE', '#E5C17B', '#8B5CF6', '#38BDF8', '#C084FC', '#FBBF24', '#67E8F9'];

  return (
    <div className="space-y-3">
      {items.slice(0, 8).map((item, idx) => {
        const pct = Math.round((item.total / grandTotal) * 1000) / 10;
        const barW = Math.max(4, (item.total / maxVal) * 100);
        const barColor = palette[idx % palette.length];
        return (
          <div key={item.category} className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#EEF2FF] font-medium">{item.category}</span>
              <span className="font-mono-num text-[#9AA6D1]">
                {formatCurrency(item.total, currency)} · {pct}%
              </span>
            </div>
            <div className="h-2 rounded-full bg-white/5 overflow-hidden">
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${barW}%` }}
                transition={{ duration: 0.45, delay: idx * 0.04 }}
                className="h-full rounded-full"
                style={{ backgroundColor: barColor }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
};
