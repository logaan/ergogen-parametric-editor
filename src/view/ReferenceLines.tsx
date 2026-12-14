import type { Set } from 'immutable'
import type { referenceEditing } from '../controllers/referenceEditing'
import type { ToolProps } from '../controllers/tools'
import { badgeText, referenceBadges, visibleReferences, type ReferenceStep } from '../models/references'
import { samePath } from '../models/shapes'
import { rotation } from '../models/points'
import './references.css'

type Props = ToolProps & {
  hidden: Set<string>
  editing: boolean
  comparing: boolean
  handlers: ReturnType<typeof referenceEditing>
}

function angleArc({ start, end }: ReferenceStep) {
  const delta = (end.r - start.r) % 360
  if (!delta) return ''
  const a = rotation({ x: 0, y: 3 }, start.r)
  const b = rotation({ x: 0, y: 3 }, end.r)
  return `M${start.x} ${-start.y}l${a.x} ${-a.y}a3 3 0 ${Math.abs(delta) > 180 ? 1 : 0} ${delta > 0 ? 0 : 1} ${b.x - a.x} ${a.y - b.y}Z`
}

function Direction({ start, end }: ReferenceStep) {
  const dx = end.x - start.x
  const dy = start.y - end.y
  if (Math.hypot(dx, dy) < 4) return null
  const angle = Math.atan2(dy, dx) * 180 / Math.PI
  return <path className="reference-direction" transform={`translate(${end.x},${-end.y}) rotate(${angle})`}
    d="M-3 -0.9L-1 0L-3 0.9Z" />
}

function Line({ item, handlers, badge, active }: Pick<Props, 'handlers'> & {
  item: ReferenceStep
  badge?: { x: number; y: number; width: number }
  active: boolean
}) {
  const { start, end, operation, value, toward, field, owner } = item
  const path = `M${start.x} ${-start.y}L${end.x} ${-end.y}`
  const aim = toward ? `L${toward.x} ${-toward.y}` : ''
  const label = `${field.join('.')} · ${operation} ${value}`
  return (
    <g className="reference-step" data-reference={JSON.stringify({ owner, field, operation })}
      data-operation={operation} data-active={active} tabIndex={0} role="button" aria-label={'Edit ' + label}
      onPointerDown={handlers.down} onDoubleClick={handlers.open} onKeyDown={handlers.key}>
      <title>{label + ' · Double-click to edit (Enter or Space)'}</title>
      <path className="reference-hit" d={path + aim} />
      <path className="reference-line" d={path + aim} />
      <Direction {...item} />
      <path className="reference-angle" d={angleArc(item)} />
      <circle className="reference-point" cx={start.x} cy={-start.y} r={0.62} />
      <circle className="reference-point" cx={end.x} cy={-end.y} r={0.62} />
      {badge && (
        <g>
          <line className="reference-leader" x1={(start.x + end.x) / 2} y1={-(start.y + end.y) / 2}
            x2={badge.x} y2={-badge.y} />
          <g transform={`translate(${badge.x} ${-badge.y})`}>
            <rect className="reference-label" x={-badge.width / 2} y={-1.8} width={badge.width} height={3.6} rx={0.8} />
            <text textAnchor="middle" dominantBaseline="central">{badgeText(item)}</text>
          </g>
        </g>
      )}
    </g>
  )
}

export function ReferenceLines({ board, hidden, path, tool, editing, comparing, handlers }: Props) {
  if (!editing || comparing || tool.action || tool.anchorPick) return null
  const steps = visibleReferences(board, hidden, path)
  const badges = referenceBadges(board, steps)
  return (
    <g className="reference-lines">
      {steps.map((item, index) => (
        <Line key={index} item={item} handlers={handlers} badge={badges.get(item)}
          active={tool.reference?.operation === item.operation && samePath(tool.reference.field, item.field)} />
      ))}
    </g>
  )
}
