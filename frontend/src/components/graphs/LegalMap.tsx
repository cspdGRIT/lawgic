import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { cluster, hierarchy } from 'd3-hierarchy'
import { linkRadial } from 'd3-shape'
import { useWidth } from './useWidth'
import './graphs.css'

type Kind = 'template' | 'course' | 'guide'
interface Item { name: string; kind: Kind; slug?: string }
interface Area { name: string; items: Item[] }
interface Node { name: string; kind?: Kind; children?: Node[] }

const KINDS: Record<Kind, { label: string; color: string }> = {
  template: { label: 'Document templates', color: '#b8963a' },
  course: { label: 'Courses', color: '#3987e5' },
  guide: { label: 'Free rights guides', color: '#d55181' },
}

const t = (...names: string[]): Item[] => names.map((name) => ({ name, kind: 'template' }))
const c = (...names: string[]): Item[] => names.map((name) => ({ name, kind: 'course' }))
const g = (slug: string, name: string): Item => ({ name, kind: 'guide', slug })

// Everything in the app today: the names match DOCUMENT_TEMPLATES, the course list and
// rightsCards.ts. Clockwise from the top, with short names at the sides to fit small phones.
const AREAS: Area[] = [
  { name: 'Government', items: [...t('RTI Application', 'Public Interest Litigation (PIL)', 'Writ Petition - Mandamus'), ...c('Know Your Legal Rights in India', 'RTI Mastery - Transparency Tool'), g('right-to-information', 'Getting information from a government office')] },
  { name: 'Criminal', items: [...t('Bail Application (Regular)', 'Anticipatory Bail Application', 'FIR Complaint Letter', 'Writ Petition - Habeas Corpus', 'Vakalatnama'), ...c('Criminal Law & CrPC Basics'), g('police-stop-arrest', 'Stopped or arrested by police')] },
  { name: 'Work', items: [...t('Employment Agreement', 'Labour Complaint'), ...c('Labour Law for Employees'), g('wage-labour-rights', 'Unpaid wages or unsafe working conditions'), g('workplace-harassment', 'Sexual harassment at the workplace')] },
  { name: 'Family', items: [...t('Divorce Petition (Mutual Consent)', 'Divorce Petition (Contested)', 'Child Custody Application'), ...c('Family Law in India'), g('domestic-violence', 'Domestic violence or abuse at home')] },
  { name: 'Consumer', items: [...t('Consumer Complaint (NCDRC/SCDRC)'), ...c('Consumer Rights & RERA', 'Cyber Law & Digital Rights'), g('consumer-rights', 'A defective product or bad service')] },
  { name: 'Property', items: [...t('Rental Agreement', 'Leave & License Agreement', 'Sale Deed', 'Agreement to Sell', 'RERA Complaint'), ...c('Property Law in India'), g('tenant-rights', 'Landlord disputes as a tenant')] },
  { name: 'Money', items: [...t('Cheque Bounce Notice (Sec 138 NI Act)', 'Cheque Bounce Complaint (Sec 138 NI Act)', 'Recovery/Demand Notice'), ...c('Cheque Bounce Law - Section 138 NI Act'), g('cheque-bounce', "Someone's cheque to you has bounced")] },
  { name: 'Papers', items: t('Legal Notice (General)', 'Affidavit (General)', 'General Power of Attorney', 'Specific Power of Attorney', 'Will & Testament') },
  { name: 'Business', items: [...t('Non-Disclosure Agreement (NDA)', 'Memorandum of Understanding (MOU)', 'Partnership Deed'), ...c('Legal Essentials for Startups')] },
]

const ALL = AREAS.flatMap((a) => a.items)
const count = (kind: Kind, items = ALL) => items.filter((i) => i.kind === kind).length
const point = (angle: number, r: number) => [r * Math.sin(angle), -r * Math.cos(angle)] as const
const link = linkRadial<unknown, { x: number; y: number }>().angle((d) => d.x).radius((d) => d.y)

export default function LegalMap() {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [active, setActive] = useState(1)
  const [hovered, setHovered] = useState<string | null>(null)

  const size = Math.min(width, 600)
  const small = size < 460
  const radius = Math.max(size / 2 - (small ? 66 : 96), 40)

  const root = useMemo(
    () =>
      cluster<Node>().size([2 * Math.PI, radius]).separation((a, b) => (a.parent === b.parent ? 1 : 2.4))(
        hierarchy<Node>({ name: 'Lawgic', children: AREAS.map((a) => ({ name: a.name, children: a.items })) }),
      ),
    [radius],
  )
  const area = AREAS[active]
  const height = 2 * radius + 64

  return (
    <div className="grid lg:grid-cols-[1.15fr_0.85fr] gap-8 lg:gap-12 items-center">
      <div ref={ref} className="min-w-0">
        {width > 0 && (
          <svg
            width={size} height={height} viewBox={`${-size / 2} ${-height / 2} ${size} ${height}`}
            role="group" aria-label="Map of what Lawgic covers. Choose an area of law to see what's inside." className="block mx-auto overflow-visible"
          >
            {root.children!.map((node, i) => {
              const on = i === active
              const [nx, ny] = point(node.x, node.y)
              const [lx, ly] = point(node.x, radius + (small ? 13 : 20))
              const side = Math.sin(node.x)
              const anchor = Math.abs(side) < 0.25 ? 'middle' : side > 0 ? 'start' : 'end'
              const labelWidth = small ? 66 : 96
              const boxX = anchor === 'middle' ? lx - labelWidth / 2 : side > 0 ? lx - 6 : lx - labelWidth + 6
              return (
                <g
                  key={node.data.name} role="button" tabIndex={0} aria-pressed={on} aria-label={`${node.data.name}, ${node.children!.length} items`}
                  className={`lm-area ${on ? 'lm-on' : ''}`}
                  onClick={() => setActive(i)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setActive(i) } }}
                >
                  <path className="lm-link" d={link({ source: { x: node.x, y: 0 }, target: { x: node.x, y: node.y } })!} />
                  {node.children!.map((leaf) => (
                    <path key={leaf.data.name} className="lm-link" d={link({ source: { x: node.x, y: node.y }, target: { x: leaf.x, y: leaf.y } })!} />
                  ))}
                  {/* The whole slice is the target, not only the dots */}
                  <path className="lm-hit" d={slice(node.leaves()[0].x, node.leaves()[node.children!.length - 1].x, radius + 10)} />
                  <rect className="lm-box" x={boxX} y={ly - 14} width={labelWidth} height={28} rx={4} />
                  <circle className="lm-node" cx={nx} cy={ny} r={small ? 3.5 : 5} />
                  {node.children!.map((leaf) => {
                    const [x, y] = point(leaf.x, leaf.y)
                    return (
                      <circle
                        key={leaf.data.name} className="lm-leaf" cx={x} cy={y} fill={KINDS[leaf.data.kind!].color}
                        r={(small ? 4 : 5.5) + (hovered === leaf.data.name ? 2.5 : 0)}
                        onMouseEnter={() => { setActive(i); setHovered(leaf.data.name) }}
                        onMouseLeave={() => setHovered(null)}
                      />
                    )
                  })}
                  <text className="lm-label" x={lx} y={ly} dy="0.35em" textAnchor={anchor} fontSize={small ? 11.5 : 14}>{node.data.name}</text>
                </g>
              )
            })}
            <circle r={small ? 17 : 26} className="lm-hub" />
            <text textAnchor="middle" dy="0.35em" className="font-serif" fill="#c9a84c" fontWeight="700" fontSize={small ? 15 : 22} aria-hidden="true">L</text>
          </svg>
        )}
        <ul className="flex flex-wrap justify-center gap-x-5 gap-y-2 mt-6 text-sm text-gray-300">
          {(Object.keys(KINDS) as Kind[]).map((k) => (
            <li key={k} className="flex items-center gap-2">
              <span aria-hidden="true" className="w-2.5 h-2.5 rounded-full" style={{ background: KINDS[k].color }} />
              <span><strong className="text-white font-semibold">{count(k)}</strong> {KINDS[k].label.toLowerCase()}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="frame p-6 sm:p-8 lg:min-h-[430px]" aria-live="polite">
        <h3 className="font-serif text-2xl font-bold mb-5">{area.name}</h3>
        <div className="space-y-5">
          {(Object.keys(KINDS) as Kind[]).filter((k) => count(k, area.items)).map((k) => (
            <div key={k}>
              <h4 className="font-sans flex items-center gap-2 text-sm text-gray-400 mb-2">
                <span aria-hidden="true" className="w-2 h-2 rounded-full" style={{ background: KINDS[k].color }} />
                {KINDS[k].label}
              </h4>
              <ul className="space-y-1.5 pl-4">
                {area.items.filter((i) => i.kind === k).map((i) => (
                  <li key={i.name} className={`text-sm leading-snug transition-colors ${hovered === i.name ? 'text-gold' : 'text-gray-200'}`}>
                    {i.slug ? <Link to={`/rights/${i.slug}`} className="underline decoration-zinc-600 underline-offset-4 hover:text-white">{i.name}</Link> : i.name}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function slice(from: number, to: number, r: number) {
  const [x1, y1] = point(from - 0.05, r)
  const [x2, y2] = point(to + 0.05, r)
  return `M0 0L${x1} ${y1}A${r} ${r} 0 0 1 ${x2} ${y2}Z`
}
