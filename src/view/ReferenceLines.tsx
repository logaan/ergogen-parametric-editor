import { Map, type List } from 'immutable'
import type { referenceEditing } from '../controllers/referenceEditing'
import { lineHeight, targetWidth, type ConstructionTarget } from '../models/constructionTargets'
import type { ReferenceStep, ReferenceTarget } from '../models/references'
import { samePath } from '../models/shapes'
import { rotation } from '../models/points'
import './references.css'

export type ReferenceControls = {
  steps: List<ReferenceStep>
  active?: ReferenceTarget
  handlers: ReturnType<typeof referenceEditing>
  transform?: string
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

function Line({ item, handlers, badge, active, transform }: Pick<ReferenceControls, 'handlers' | 'transform'> & {
  item: ReferenceStep
  badge?: ConstructionTarget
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
      <g transform={transform}>
        <path className="reference-hit" d={path + aim} />
        <path className="reference-line" d={path + aim} />
        <Direction {...item} />
        <path className="reference-angle" d={angleArc(item)} />
        <circle className="reference-point" cx={start.x} cy={-start.y} r={0.62} />
        <circle className="reference-point" cx={end.x} cy={-end.y} r={0.62} />
      </g>
      {badge && (
        <g>
          <line className="reference-leader" x1={badge.end.x} y1={-badge.end.y}
            x2={badge.x} y2={-badge.y} />
          <g transform={`translate(${badge.x} ${-badge.y})`}>
            <rect className="reference-label" x={-targetWidth / 2} y={-badge.height / 2} width={targetWidth} height={badge.height} rx={0.8} />
            <text textAnchor="middle" dominantBaseline="central">
              {badge.lines.map((line, index) => (
                <tspan key={index} x={0} y={(index - (badge.lines.size - 1) / 2) * lineHeight}>{line}</tspan>
              ))}
            </text>
          </g>
        </g>
      )}
    </g>
  )
}

export function ReferenceLines({ steps, active, handlers, targets, transform }: ReferenceControls & {
  targets: List<ConstructionTarget>
}) {
  const badges = targets.reduce((map, target) =>
    target.reference ? map.set(target.reference, target) : map, Map<ReferenceStep, ConstructionTarget>())
  return (
    <g className="reference-lines">
      {steps.map((item, index) => (
        <Line key={index} item={item} handlers={handlers} badge={badges.get(item)} transform={transform}
          active={active?.operation === item.operation && samePath(active.field, item.field)} />
      ))}
    </g>
  )
}
