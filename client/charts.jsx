import React from 'react';
// Tiny inline-SVG charts (no chart library).
const NAVY = '#1F3A5F', TEAL = '#0F8B8D', ORANGE = '#E07A1F', RED = '#C0392B', GREEN = '#2E8B57';
const money = (n) => '$' + Math.round(n).toLocaleString('en-US');

export function Gauge({ score }) {
  const r = 70, cx = 95, cy = 95, th = (Math.PI * Math.max(0, Math.min(100, score))) / 100;
  const x = cx - r * Math.cos(th), y = cy - r * Math.sin(th), col = score >= 75 ? GREEN : score >= 45 ? ORANGE : RED;
  return (<svg viewBox="0 0 190 120" width="190" role="img" aria-label={`score ${score}`}>
    <path d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`} fill="none" stroke="#E4E8EE" strokeWidth="16" strokeLinecap="round" />
    <path d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)}`} fill="none" stroke={col} strokeWidth="16" strokeLinecap="round" />
    <text x={cx} y={cy - 8} textAnchor="middle" fontSize="36" fontWeight="700" fill={NAVY}>{score}</text>
    <text x={cx} y={cy + 14} textAnchor="middle" fontSize="12" fill="#667">out of 100</text></svg>);
}

export function Bars({ data }) {
  if (!data.length) return <div className="muted">no data yet</div>;
  const W = 430, H = 170, pad = 28, base = H - 26, bw = (W - 2 * pad) / data.length;
  return (<svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img">
    {data.map((d, i) => { const h = ((base - 22) * d.score) / 100, x = pad + i * bw + bw * 0.15, last = i === data.length - 1;
      return (<g key={d.no}><rect x={x} y={base - h} width={bw * 0.7} height={h} rx="3" fill={last ? ORANGE : TEAL} />
        <text x={x + bw * 0.35} y={base - h - 5} textAnchor="middle" fontSize="11" fill="#333">{d.score}</text>
        <text x={x + bw * 0.35} y={H - 8} textAnchor="middle" fontSize="10" fill="#667">#{d.no}</text></g>); })}
    <line x1={pad - 4} y1={base} x2={W - pad + 4} y2={base} stroke="#C9D1DB" /></svg>);
}

export const SERVICE_COLORS = { compute: NAVY, storage: TEAL, network: ORANGE };
export function Stacked({ monthly, budget }) {
  const months = Object.keys(monthly); if (!months.length) return <div className="muted">no data yet</div>;
  const order = ['compute', 'storage', 'network'], totals = months.map((m) => order.reduce((s, k) => s + (monthly[m][k] || 0), 0));
  const W = 470, H = 210, pad = 34, base = H - 26, vmax = Math.max(...totals, budget || 0) * 1.12, bw = (W - 2 * pad) / months.length;
  const yb = base - ((base - 14) * budget) / vmax;
  return (<svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img">
    {months.map((m, i) => { let y0 = base; const x = pad + i * bw + bw * 0.18;
      return (<g key={m}>{order.map((k) => { const h = ((base - 14) * (monthly[m][k] || 0)) / vmax; y0 -= h; return <rect key={k} x={x} y={y0} width={bw * 0.64} height={h} fill={SERVICE_COLORS[k]} />; })}
        <text x={x + bw * 0.32} y={y0 - 4} textAnchor="middle" fontSize="10" fill="#333">{money(totals[i])}</text>
        <text x={x + bw * 0.32} y={H - 8} textAnchor="middle" fontSize="10" fill="#667">{m.slice(5)}/{m.slice(2, 4)}</text></g>); })}
    {budget ? <g><line x1={pad - 6} y1={yb} x2={W - pad + 6} y2={yb} stroke={RED} strokeDasharray="5 4" strokeWidth="1.6" /><text x={pad - 4} y={yb - 4} fontSize="10" fill={RED}>budget {money(budget)}</text></g> : null}
    <line x1={pad - 6} y1={base} x2={W - pad + 6} y2={base} stroke="#C9D1DB" /></svg>);
}

export function Line({ points, spikes }) {
  if (points.length < 2) return <div className="muted">no data yet</div>;
  const W = 760, H = 190, pad = 40, base = H - 28, vmax = Math.max(...points.map((p) => p[1])) * 1.15, n = points.length;
  const xy = points.map((p, i) => [pad + (i * (W - 2 * pad)) / (n - 1), base - ((base - 12) * p[1]) / vmax]);
  const step = Math.max(1, Math.floor(n / 6));
  return (<svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img"><line x1={pad} y1={base} x2={W - pad} y2={base} stroke="#C9D1DB" />
    <polyline fill="none" stroke={NAVY} strokeWidth="2" points={xy.map((p) => p.join(',')).join(' ')} />
    {points.map((p, i) => spikes.includes(p[0]) && (<g key={p[0]}><circle cx={xy[i][0]} cy={xy[i][1]} r="5" fill={RED} /><text x={xy[i][0]} y={xy[i][1] - 9} textAnchor="middle" fontSize="11" fill={RED} fontWeight="700">spike {money(p[1])}</text></g>))}
    {points.map((p, i) => i % step === 0 && <text key={'l' + p[0]} x={xy[i][0]} y={H - 8} textAnchor="middle" fontSize="10" fill="#667">{p[0].slice(5)}</text>)}</svg>);
}
