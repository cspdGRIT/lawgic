import { curveCatmullRomClosed, lineRadial } from 'd3-shape'

const POINTS = 180
const wave = lineRadial<number>().curve(curveCatmullRomClosed)

/** One engraved band: the same wavy ring repeated at shifted phases, so the lines weave. */
function band(radius: number, depth: number, petals: number, lines: number) {
  return Array.from({ length: lines }, (_, k) => {
    const shift = (k / lines) * 2 * Math.PI
    return wave
      .angle((i) => (i / POINTS) * 2 * Math.PI)
      .radius((i) => radius + depth * Math.sin((i / POINTS) * 2 * Math.PI * petals + shift))(
      Array.from({ length: POINTS }, (_, i) => i),
    )!
  }).join('')
}

const BANDS = [band(440, 46, 12, 9), band(330, 60, 8, 10), band(205, 62, 6, 10), band(95, 34, 6, 7)]

/** The fine line pattern printed on stamp paper and certificates. Decoration only. */
export default function Rosette({ className }: { className?: string }) {
  return (
    <svg viewBox="-500 -500 1000 1000" aria-hidden="true" className={className} fill="none" stroke="#c9a84c" strokeWidth="1">
      {BANDS.map((d, i) => <path key={i} d={d} vectorEffect="non-scaling-stroke" />)}
    </svg>
  )
}
