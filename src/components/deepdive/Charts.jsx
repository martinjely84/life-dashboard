// Tiny dependency-free SVG charts for the deep-dive modules.
import { keyLabel } from '../../lib/ceoModel'

const DAY = 864e5
const t = (key) => Date.parse(`${key}T12:00:00Z`)

/**
 * Line chart over a date range.
 * points: [{ x:'YYYY-MM-DD', y:number }]
 * range:  [fromKey, toKey] (x-axis extent)
 */
export function LineChart({ points, range, yFmt = (v) => v, refY, refLabel, height = 150, invert = false, unit = '' }) {
  const W = 560; const H = height; const L = 42; const R = 10; const T = 12; const B = 24
  if (!points.length) return null
  const [fromK, toK] = range
  const x0 = t(fromK); const x1 = Math.max(t(toK), x0 + DAY)
  const ys = points.map((p) => p.y).concat(refY != null ? [refY] : [])
  let lo = Math.min(...ys); let hi = Math.max(...ys)
  if (lo === hi) { lo -= 1; hi += 1 }
  const pad = (hi - lo) * 0.15; lo -= pad; hi += pad
  const X = (k) => L + ((t(k) - x0) / (x1 - x0)) * (W - L - R)
  const Y = (v) => (invert ? T + ((v - lo) / (hi - lo)) * (H - T - B) : H - B - ((v - lo) / (hi - lo)) * (H - T - B))
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join(' ')
  const ticks = [lo + pad, (lo + hi) / 2, hi - pad]
  return (
    <svg className="dd-chart" viewBox={`0 0 ${W} ${H}`} role="img">
      {ticks.map((v, i) => (
        <g key={i}>
          <line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} className="dd-grid" />
          <text x={L - 6} y={Y(v) + 3} className="dd-ax" textAnchor="end">{yFmt(v)}</text>
        </g>
      ))}
      {refY != null && (
        <g>
          <line x1={L} x2={W - R} y1={Y(refY)} y2={Y(refY)} className="dd-ref" />
          {refLabel && <text x={W - R} y={Y(refY) - 4} className="dd-ax dd-refl" textAnchor="end">{refLabel}</text>}
        </g>
      )}
      <text x={L} y={H - 6} className="dd-ax">{keyLabel(fromK, true)}</text>
      <text x={W - R} y={H - 6} className="dd-ax" textAnchor="end">{keyLabel(toK, true)}</text>
      {points.length > 1 && <path d={path} className="dd-line" />}
      {points.map((p, i) => (
        <circle key={i} cx={X(p.x)} cy={Y(p.y)} r="3.6" className="dd-dot">
          <title>{`${keyLabel(p.x, true)}: ${yFmt(p.y)}${unit}${p.note ? ` (${p.note})` : ''}`}</title>
        </circle>
      ))}
    </svg>
  )
}
