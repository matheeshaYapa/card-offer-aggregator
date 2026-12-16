import { Link } from 'react-router-dom'

/**
 * A light, dependency-free map of Sri Lanka (inline SVG, renders on the server).
 * Destinations are bubbles sized by offer count; on a destination page the
 * search radius is drawn as a circle and each nearby hotel as a pin.
 */

// Simplified coastline, [longitude, latitude], clockwise from Point Pedro.
const COAST: [number, number][] = [
  [80.23, 9.83], [80.36, 9.62], [80.59, 9.47], [80.82, 9.27], [80.95, 9.0], [81.0, 8.93],
  [81.1, 8.82], [81.19, 8.68], [81.24, 8.58], [81.3, 8.47], [81.4, 8.28], [81.43, 8.15],
  [81.56, 7.93], [81.7, 7.73], [81.83, 7.41], [81.86, 7.22], [81.85, 6.98], [81.84, 6.84],
  [81.8, 6.72], [81.73, 6.52], [81.55, 6.38], [81.4, 6.27], [81.33, 6.21], [81.12, 6.12],
  [81.03, 6.08], [80.79, 6.02], [80.68, 5.96], [80.59, 5.92], [80.55, 5.94], [80.43, 5.97],
  [80.25, 6.01], [80.21, 6.03], [80.1, 6.14], [80.05, 6.24], [79.99, 6.42], [79.96, 6.58],
  [79.9, 6.71], [79.86, 6.83], [79.84, 6.93], [79.83, 7.21], [79.79, 7.58], [79.8, 7.8],
  [79.74, 8.05], [79.73, 8.3], [79.86, 8.5], [79.93, 8.75], [79.98, 8.93], [80.05, 9.05],
  [80.2, 9.5], [80.02, 9.66], [80.04, 9.82],
]

const WEST = 79.55
const NORTH = 9.95
const SCALE = 100 // px per degree of latitude
const LNG_SCALE = SCALE * Math.cos((7.9 * Math.PI) / 180)
const WIDTH = Math.round((82.0 - WEST) * LNG_SCALE)
const HEIGHT = Math.round((NORTH - 5.7) * SCALE)
const PX_PER_KM = SCALE / 111

export function project(lat: number, lng: number): [number, number] {
  return [(lng - WEST) * LNG_SCALE, (NORTH - lat) * SCALE]
}

const COAST_PATH = `M${COAST.map(([lng, lat]) => project(lat, lng).map((n) => n.toFixed(1)).join(' ')).join('L')}Z`

export interface MapBubble {
  key: string
  name: string
  latitude: number
  longitude: number
  count: number
  href?: string
  active?: boolean
  showLabel?: boolean
}

export interface MapPin {
  key: string
  name: string
  latitude: number
  longitude: number
}

interface SriLankaMapProps {
  bubbles?: MapBubble[]
  pins?: MapPin[]
  radius?: { latitude: number; longitude: number; km: number }
  /** Zoom to the radius instead of showing the whole island. */
  zoomToRadius?: boolean
  label: string
  className?: string
}

export default function SriLankaMap({ bubbles = [], pins = [], radius, zoomToRadius, label, className }: SriLankaMapProps) {
  const max = Math.max(1, ...bubbles.map(({ count }) => count))
  let viewBox = `0 0 ${WIDTH} ${HEIGHT}`
  let zoom = 1
  if (radius && zoomToRadius) {
    const [cx, cy] = project(radius.latitude, radius.longitude)
    const half = Math.max(radius.km * PX_PER_KM * 1.35, 22)
    zoom = (HEIGHT / (half * 2))
    viewBox = `${(cx - half).toFixed(1)} ${(cy - half).toFixed(1)} ${(half * 2).toFixed(1)} ${(half * 2).toFixed(1)}`
  }
  const unit = 1 / Math.min(zoom, 6) // keep dots and text a readable size when zoomed

  return (
    <svg viewBox={viewBox} role="img" aria-label={label} className={className} preserveAspectRatio="xMidYMid meet">
      <title>{label}</title>
      <path d={COAST_PATH} className="map-land" strokeWidth={1.4 * unit} />
      {radius && (() => {
        const [cx, cy] = project(radius.latitude, radius.longitude)
        return (
          <circle cx={cx} cy={cy} r={radius.km * PX_PER_KM} className="map-radius" strokeWidth={1.4 * unit} />
        )
      })()}
      {pins.map((pin) => {
        const [x, y] = project(pin.latitude, pin.longitude)
        return (
          <g key={pin.key} className="map-pin" transform={`translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${unit})`}>
            <title>{pin.name}</title>
            <path d="M0 0 C-4 -6 -6 -8 -6 -11 A6 6 0 1 1 6 -11 C6 -8 4 -6 0 0Z" />
            <circle cy={-11} r={2.2} />
          </g>
        )
      })}
      {bubbles.map((bubble) => {
        const [x, y] = project(bubble.latitude, bubble.longitude)
        const r = (3 + 7 * Math.sqrt(bubble.count / max)) * unit
        const dot = (
          <>
            <title>{`${bubble.name}: ${bubble.count} ${bubble.count === 1 ? 'offer' : 'offers'}`}</title>
            <circle cx={x} cy={y} r={r} className={bubble.active ? 'map-bubble is-active' : 'map-bubble'} strokeWidth={1.5 * unit} />
            {bubble.showLabel && (
              <text
                x={x > WIDTH * 0.6 ? x - r - 3 * unit : x + r + 3 * unit}
                y={y + 4 * unit}
                textAnchor={x > WIDTH * 0.6 ? 'end' : 'start'}
                className="map-label"
                fontSize={11 * unit}
              >
                {bubble.name}
              </text>
            )}
          </>
        )
        return bubble.href
          ? <Link key={bubble.key} to={bubble.href} aria-label={`${bubble.name}, ${bubble.count} offers`}>{dot}</Link>
          : <g key={bubble.key}>{dot}</g>
      })}
    </svg>
  )
}
