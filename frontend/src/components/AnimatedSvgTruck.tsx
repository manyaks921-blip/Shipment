import type { MouseEvent } from 'react';

interface AnimatedSvgTruckProps {
  x: number;
  y: number;
  angleDeg: number;
  delayed?: boolean;
  focused?: boolean;
  isMoving?: boolean;
  label?: string;
  scale?: number;
  tooltip?: string;
  onClick?: (e: MouseEvent<SVGGElement>) => void;
}

export function AnimatedSvgTruck({
  x,
  y,
  angleDeg,
  delayed = false,
  focused = false,
  isMoving = true,
  label,
  scale = 1,
  tooltip,
  onClick,
}: AnimatedSvgTruckProps) {
  const normalized = (((angleDeg + 180) % 360) + 360) % 360 - 180;
  const flipY = Math.abs(normalized) > 90;
  const bodyColor = delayed ? '#DC2626' : focused ? '#183D32' : '#285B48';
  const accentColor = delayed ? '#FEE2E2' : '#D6A84B';
  const haloColor = delayed
    ? 'rgba(220,38,38,0.22)'
    : focused
      ? 'rgba(214,168,75,0.34)'
      : 'rgba(40,91,72,0.16)';

  return (
    <g
      transform={`translate(${x.toFixed(2)}, ${y.toFixed(2)}) scale(${scale})`}
      onClick={onClick}
      className={onClick ? 'cursor-pointer' : undefined}
    >
      {tooltip && <title>{tooltip}</title>}
      {isMoving && (
        <circle r={12} fill={haloColor} stroke="#FFFFFF" strokeWidth={0.8} strokeOpacity={0.7} />
      )}
      <g
        transform={`rotate(${normalized.toFixed(1)})${flipY ? ' scale(1,-1)' : ''} translate(-18,-11)`}
      >
        {isMoving && (
          <>
            <line
              x1={-5}
              y1={8}
              x2={0.5}
              y2={8}
              stroke={accentColor}
              strokeWidth={1.6}
              strokeLinecap="round"
              opacity={0.9}
            />
            <line
              x1={-7.5}
              y1={12.5}
              x2={-0.5}
              y2={12.5}
              stroke={accentColor}
              strokeWidth={1.4}
              strokeLinecap="round"
              opacity={0.75}
            />
          </>
        )}
        <rect
          x={2}
          y={4}
          width={20}
          height={12}
          rx={2}
          fill={bodyColor}
          stroke="#FFFFFF"
          strokeWidth={1.4}
        />
        <line
          x1={5}
          y1={8}
          x2={18}
          y2={8}
          stroke={accentColor}
          strokeWidth={1.3}
          strokeLinecap="round"
        />
        <path
          d="M22 7 H28.5 L32.2 10.8 V16 H22 Z"
          fill={bodyColor}
          stroke="#FFFFFF"
          strokeWidth={1.4}
          strokeLinejoin="round"
        />
        <path d="M23.6 8.7 H27.8 L30.4 11.4 H23.6 Z" fill="#F5F1E8" />
        <circle cx={33} cy={13.2} r={1.3} fill={accentColor} />
        <circle cx={9} cy={16.8} r={2.6} fill="#1C241E" stroke="#FFFFFF" strokeWidth={1.2} />
        <circle cx={9} cy={16.8} r={0.9} fill={accentColor} />
        <circle cx={27} cy={16.8} r={2.6} fill="#1C241E" stroke="#FFFFFF" strokeWidth={1.2} />
        <circle cx={27} cy={16.8} r={0.9} fill={accentColor} />
      </g>
      {label && (
        <g transform="translate(0, 17)">
          <rect
            x={-28}
            y={-5}
            width={56}
            height={11}
            rx={3}
            fill={delayed ? '#991B1B' : '#183D32'}
            stroke={delayed ? '#FCA5A5' : '#D6A84B'}
            strokeWidth={0.8}
          />
          <text
            textAnchor="middle"
            y={2.8}
            fontSize="6.8"
            fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
            fontWeight="700"
            fill="#F5F1E8"
          >
            {label}
          </text>
        </g>
      )}
    </g>
  );
}
