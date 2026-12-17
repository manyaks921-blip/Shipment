import { useState } from 'react';
import { motion } from 'framer-motion';

export interface PieSlice {
  id: string;
  label: string;
  value: number;
  color: string;
  subLabel?: string;
}

interface InteractivePieChartProps {
  slices: PieSlice[];
  totalLabel: string;
  onSliceClick?: (id: string) => void;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describePieSlice(
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number,
): string {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArcFlag = endAngle - startAngle <= 180 ? '0' : '1';
  return [
    'M',
    cx,
    cy,
    'L',
    start.x.toFixed(3),
    start.y.toFixed(3),
    'A',
    r,
    r,
    0,
    largeArcFlag,
    0,
    end.x.toFixed(3),
    end.y.toFixed(3),
    'Z',
  ].join(' ');
}

export function InteractivePieChart({
  slices,
  totalLabel,
  onSliceClick,
}: InteractivePieChartProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const nonZeroSlices = slices.filter((s) => s.value > 0);
  const total = nonZeroSlices.reduce((sum, s) => sum + s.value, 0);

  if (total === 0) {
    return (
      <div className="py-10 text-center text-xs text-[#5A655D]">
        No data available to plot pie distribution yet.
      </div>
    );
  }

  const cx = 110;
  const cy = 110;
  const radius = 92;

  let currentAngle = 0;
  const computedSlices = nonZeroSlices.map((slice) => {
    const pct = (slice.value / total) * 100;
    const sweep = (slice.value / total) * 360;
    const startAngle = currentAngle;
    const endAngle = currentAngle + sweep;
    currentAngle = endAngle;
    return {
      ...slice,
      pct,
      startAngle,
      endAngle,
      isFullCircle: nonZeroSlices.length === 1,
    };
  });

  const hoveredSlice = computedSlices.find((s) => s.id === hoveredId) ?? null;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-5">
      <div className="relative shrink-0">
        <svg
          viewBox="0 0 220 220"
          className="w-44 h-44 sm:w-48 sm:h-48 overflow-visible"
          role="img"
          aria-label={`Pie chart of ${totalLabel}`}
        >
          {computedSlices.map((slice, idx) => {
            const isHovered = hoveredId === slice.id;
            const dimmed = hoveredId !== null && !isHovered;

            if (slice.isFullCircle) {
              return (
                <motion.circle
                  key={slice.id}
                  cx={cx}
                  cy={cy}
                  r={radius}
                  fill={slice.color}
                  stroke="#FFFFFF"
                  strokeWidth={2}
                  initial={{ scale: 0.9, opacity: 0 }}
                  animate={{ scale: isHovered ? 1.03 : 1, opacity: 1 }}
                  transition={{ duration: 0.2 }}
                  style={{ transformOrigin: `${cx}px ${cy}px` }}
                  onMouseEnter={() => setHoveredId(slice.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  onClick={() => onSliceClick?.(slice.id)}
                  className={onSliceClick ? 'cursor-pointer' : undefined}
                >
                  <title>
                    {slice.label}: {slice.value.toLocaleString()} ({slice.pct.toFixed(1)}%)
                  </title>
                </motion.circle>
              );
            }

            const d = describePieSlice(cx, cy, radius, slice.startAngle, slice.endAngle);
            return (
              <motion.path
                key={slice.id}
                d={d}
                fill={slice.color}
                stroke="#FFFFFF"
                strokeWidth={2}
                strokeLinejoin="round"
                initial={{ opacity: 0, scale: 0.94 }}
                animate={{
                  opacity: dimmed ? 0.65 : 1,
                  scale: isHovered ? 1.04 : 1,
                }}
                transition={{
                  duration: 0.18,
                  delay: idx * 0.02,
                  ease: [0.16, 1, 0.3, 1],
                }}
                style={{ transformOrigin: `${cx}px ${cy}px` }}
                onMouseEnter={() => setHoveredId(slice.id)}
                onMouseLeave={() => setHoveredId(null)}
                onClick={() => onSliceClick?.(slice.id)}
                className={onSliceClick ? 'cursor-pointer' : undefined}
              >
                <title>
                  {slice.label}: {slice.value.toLocaleString()} ({slice.pct.toFixed(1)}%)
                </title>
              </motion.path>
            );
          })}
        </svg>

        <div className="mt-2 text-center">
          {hoveredSlice ? (
            <div className="text-xs font-medium text-forest">
              <span>{hoveredSlice.label}: </span>
              <span className="font-mono tabular-nums font-semibold">
                {hoveredSlice.value.toLocaleString()} ({hoveredSlice.pct.toFixed(1)}%)
              </span>
            </div>
          ) : (
            <div className="text-xs text-[#5A655D] font-mono tabular-nums">
              Total: {total.toLocaleString()} {totalLabel}
            </div>
          )}
        </div>
      </div>

      <div className="flex-1 w-full space-y-1.5">
        {slices.map((slice) => {
          const pct = total > 0 ? (slice.value / total) * 100 : 0;
          const isHovered = hoveredId === slice.id;
          return (
            <button
              key={slice.id}
              type="button"
              onMouseEnter={() => setHoveredId(slice.id)}
              onMouseLeave={() => setHoveredId(null)}
              onClick={() => onSliceClick?.(slice.id)}
              className={`w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 text-xs text-left transition-colors ${
                isHovered ? 'bg-muted-green/55' : 'hover:bg-cream'
              } ${onSliceClick ? 'cursor-pointer' : ''}`}
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-xs shrink-0"
                  style={{ backgroundColor: slice.color }}
                  aria-hidden="true"
                />
                <span className="font-medium text-charcoal truncate">{slice.label}</span>
              </span>
              <span className="font-mono tabular-nums text-[#5A655D] whitespace-nowrap shrink-0">
                {slice.value.toLocaleString()} ({Math.round(pct)}%)
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
