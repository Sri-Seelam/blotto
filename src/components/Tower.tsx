import { motion } from 'framer-motion';
import { useId } from 'react';

export type Owner = 'none' | 'red' | 'blue' | 'tie' | 'gold';

const FLAG: Record<Owner, string> = {
  none: '#6B7488',
  gold: '#E9BF55',
  red: '#E0524F',
  blue: '#4C8DF6',
  tie: '#B7BECC',
};

/**
 * A medieval tower drawn in SVG. `scale` (0–1) makes valuable towers taller;
 * `fill` (0–1) shows how much of the army is garrisoned inside.
 */
export function TowerArt({
  value,
  scale = 1,
  fill = 0,
  owner = 'gold',
  fillColor = '#E9BF55',
  className = '',
  showValue = true,
}: {
  value: number;
  scale?: number;
  fill?: number;
  owner?: Owner;
  fillColor?: string;
  className?: string;
  showValue?: boolean;
}) {
  const id = useId().replace(/:/g, '');
  // body grows with value
  const bodyH = 70 + 60 * scale;
  const W = 100;
  const GROUND = 190;
  const top = GROUND - bodyH; // body top (y)
  const bodyX = 22;
  const bodyW = 56;
  const merlonY = top - 12;
  const fillH = Math.max(0, Math.min(1, fill)) * (bodyH - 6);
  const flagColor = FLAG[owner];
  return (
    <svg viewBox={`0 0 ${W} 198`} className={className} role="img" aria-label={`Tower worth ${value} points`}>
      <defs>
        <linearGradient id={`stone-${id}`} x1="0" x2="1">
          <stop offset="0" stopColor="#3A465F" />
          <stop offset="0.45" stopColor="#56637F" />
          <stop offset="1" stopColor="#2B354B" />
        </linearGradient>
        <linearGradient id={`fill-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={fillColor} stopOpacity="0.95" />
          <stop offset="1" stopColor={fillColor} stopOpacity="0.45" />
        </linearGradient>
        <clipPath id={`clip-${id}`}>
          <rect x={bodyX + 3} y={top + 3} width={bodyW - 6} height={bodyH - 6} rx="2" />
        </clipPath>
      </defs>
      {/* ground shadow */}
      <ellipse cx="50" cy={GROUND + 2} rx="40" ry="5" fill="#000" opacity="0.45" />
      {/* flag pole + flag */}
      <line x1="50" y1={merlonY - 30} x2="50" y2={merlonY} stroke="#9AA3B5" strokeWidth="1.6" />
      <motion.path
        d={`M50 ${merlonY - 30} q 10 4 20 0 q -3 6 0 12 q -10 4 -20 0 z`}
        initial={false}
        animate={{ fill: flagColor }}
        transition={{ duration: 0.6 }}
        style={{ filter: owner === 'none' ? undefined : `drop-shadow(0 0 6px ${flagColor}88)` }}
      />
      {/* merlons */}
      {[0, 1, 2, 3, 4].map((k) => (
        <rect key={k} x={bodyX - 4 + k * 13} y={merlonY} width="9" height="14" rx="1" fill={`url(#stone-${id})`} stroke="#1A2234" strokeWidth="1" />
      ))}
      <rect x={bodyX - 4} y={top - 1} width={bodyW + 8} height="6" fill="#4A5670" stroke="#1A2234" strokeWidth="1" />
      {/* body */}
      <rect x={bodyX} y={top} width={bodyW} height={bodyH} rx="2" fill={`url(#stone-${id})`} stroke="#1A2234" strokeWidth="1.5" />
      {/* garrison fill */}
      <g clipPath={`url(#clip-${id})`}>
        <motion.rect
          x={bodyX}
          width={bodyW}
          initial={false}
          animate={{ y: GROUND - 3 - fillH, height: fillH }}
          transition={{ type: 'spring', stiffness: 160, damping: 22 }}
          fill={`url(#fill-${id})`}
          opacity="0.55"
        />
      </g>
      {/* brick lines */}
      {Array.from({ length: Math.floor(bodyH / 14) }, (_, k) => (
        <line key={k} x1={bodyX + 2} x2={bodyX + bodyW - 2} y1={top + 12 + k * 14} y2={top + 12 + k * 14} stroke="#1A2234" strokeOpacity="0.45" strokeWidth="1" />
      ))}
      {/* arrow slits */}
      <rect x="47" y={top + 14} width="6" height="16" rx="3" fill="#0B1120" />
      {bodyH > 100 && <rect x="47" y={top + 44} width="6" height="14" rx="3" fill="#0B1120" />}
      {/* door */}
      <path d={`M40 ${GROUND} v-18 a10 10 0 0 1 20 0 v18 z`} fill="#1A1206" stroke="#8A6519" strokeWidth="1.5" />
      {/* torch glow */}
      <circle cx="33" cy={top + 30} r="2.2" fill="#F5D27A" className="torch" />
      <circle cx="67" cy={top + 30} r="2.2" fill="#F5D27A" className="torch" />
      {showValue && (
        <g>
          <rect x="30" y={top + bodyH / 2 - 4} width="40" height="22" rx="4" fill="#0B1120" stroke="#E9BF55" strokeWidth="1.5" />
          <text x="50" y={top + bodyH / 2 + 12} textAnchor="middle" fontFamily="Cinzel, Georgia, serif" fontWeight="900" fontSize="16" fill="#F5D27A">
            {value}
          </text>
        </g>
      )}
    </svg>
  );
}

/** Rows of tiny soldiers: one icon per `unit` soldiers. */
export function Garrison({ count, unit, color = '#E9BF55', max = 60 }: { count: number; unit: number; color?: string; max?: number }) {
  const icons = Math.min(max, Math.ceil(count / unit));
  return (
    <div className="flex min-h-[18px] flex-wrap justify-center gap-[3px]" aria-hidden="true">
      {Array.from({ length: icons }, (_, i) => (
        <svg key={i} viewBox="0 0 10 14" className="h-[13px] w-[9px]" style={{ animation: 'none' }}>
          <circle cx="5" cy="3.2" r="2.6" fill={color} />
          <path d="M1.5 13 L2.4 6.6 Q5 5.4 7.6 6.6 L8.5 13 z" fill={color} opacity="0.85" />
        </svg>
      ))}
    </div>
  );
}

/** Compact bars for showing a whole army in a table or card. */
export function ArmyBars({
  allocation,
  values,
  soldiers,
  color = '#E9BF55',
  compare,
  compareColor = '#8E97AA',
  height = 44,
  showNumbers = true,
}: {
  allocation: number[];
  values: number[];
  soldiers: number;
  color?: string;
  compare?: number[];
  compareColor?: string;
  height?: number;
  showNumbers?: boolean;
}) {
  const max = Math.max(1, ...allocation, ...(compare ?? []));
  return (
    <div className="flex items-end gap-1.5" style={{ height: height + (showNumbers ? 30 : 14) }}>
      {allocation.map((a, i) => (
        <div key={i} className="flex flex-1 flex-col items-center gap-0.5">
          {showNumbers && <span className="text-[11px] font-semibold tabular-nums text-stone-200">{a}</span>}
          <div className="relative flex w-full items-end justify-center gap-[2px]" style={{ height }}>
            <div className="w-full rounded-t" style={{ height: `${(a / max) * 100}%`, background: color, minHeight: a > 0 ? 2 : 0 }} title={`${a} of ${soldiers}`} />
            {compare && (
              <div className="w-full rounded-t opacity-70" style={{ height: `${(compare[i] / max) * 100}%`, background: compareColor, minHeight: 2 }} />
            )}
          </div>
          <span className="font-display text-[10px] font-bold text-gold-400">{values[i]}</span>
        </div>
      ))}
    </div>
  );
}
