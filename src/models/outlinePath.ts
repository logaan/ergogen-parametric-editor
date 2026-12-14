import { List, Record } from 'immutable'
import type { Vector } from './transform'

export type SegmentKind = 'line' | 'arc' | 's_curve' | 'bezier'

export const pathPens = {
  line: { label: 'Line', kind: 'line', points: ['endpoint'] },
  arc: { label: 'Arc', kind: 'arc', points: ['point on the arc', 'endpoint'] },
  s_curve: { label: 'S-curve', kind: 's_curve', points: ['endpoint'] },
  quadratic: {
    label: 'Quadratic Bézier',
    kind: 'bezier',
    points: ['control point', 'endpoint'],
  },
  cubic: {
    label: 'Cubic Bézier',
    kind: 'bezier',
    points: ['first control point', 'second control point', 'endpoint'],
  },
} as const

export type PathPen = keyof typeof pathPens
export type PathSegment<T> = Readonly<{
  kind: SegmentKind
  points: readonly T[]
}>
export type PathControl = Readonly<{
  segment: number
  index: number
  handle: 'vertex' | 'arc point' | 'control point'
}>

export const pathDraft = Record({
  pen: 'line' as PathPen,
  start: undefined as Vector | undefined,
  segments: List<PathSegment<Vector>>(),
  pending: List<Vector>(),
  extending: false,
})

export type PathDraft = ReturnType<typeof pathDraft>

export function drawingOutline({ pathDraft, action }: { pathDraft?: PathDraft; action: string }) {
  return !!pathDraft || action === 'draw-polygon'
}

function samePoint(first: Vector, second: Vector) {
  return Math.hypot(first.x - second.x, first.y - second.y) < 0.005
}

function crossProduct(start: Vector, through: Vector, end: Vector) {
  return (
    (through.x - start.x) * (end.y - start.y) -
    (through.y - start.y) * (end.x - start.x)
  )
}

export function pathEnd(draft: PathDraft) {
  return draft.segments.last()?.points.at(-1) ?? draft.start
}

export function addPathPoint(draft: PathDraft, position: Vector) {
  const start = pathEnd(draft)
  if (!start) return draft.set('start', position)
  const pen = pathPens[draft.pen]
  const end = draft.pending.last() ?? start
  if (samePoint(end, position))
    throw Error('Place the next point away from the previous point.')
  const pending = draft.pending.push(position)
  if (pending.size < pen.points.length) return draft.set('pending', pending)
  if (
    pen.kind === 's_curve' &&
    (start.x === position.x || start.y === position.y)
  )
    throw Error('Place the endpoint at a different X and Y for an S-curve.')
  if (
    pen.kind === 'arc' &&
    Math.abs(crossProduct(start, pending.first()!, position)) < 1e-6
  )
    throw Error('Place the endpoint off the line through the first two points.')
  return draft.merge({
    segments: draft.segments.push({
      kind: pen.kind,
      points: pending.toArray(),
    }),
    pending: pending.clear(),
  })
}

export function undoPathPoint(draft: PathDraft) {
  if (draft.pending.size) return draft.set('pending', draft.pending.pop())
  const segment = draft.segments.last()
  if (segment)
    return draft.merge({
      segments: draft.segments.pop(),
      pending: List(segment.points.slice(0, -1)),
    })
  return draft.extending ? draft : draft.set('start', undefined)
}

export function pathDraftStatus(draft: PathDraft) {
  if (!draft.start) return 'Click the canvas to place the start point.'
  const pen = pathPens[draft.pen]
  const point = pen.points[draft.pending.size]
  if (
    !draft.extending &&
    draft.pen === 'line' &&
    draft.segments.size > 0 &&
    !enclosesArea(draft)
  )
    return 'Place a point off the existing line to enclose an area.'
  return `${pen.label} segment. Place the ${point}.`
}

function enclosesArea(draft: PathDraft) {
  if (draft.segments.some((segment) => segment.kind !== 'line')) return true
  const start = draft.start!
  const end = draft.segments.first()!.points[0]
  return draft.segments.some((segment) =>
    segment.points.some(
      (point) => Math.abs(crossProduct(start, end, point)) > 1e-6,
    ),
  )
}

export function canFinishPath(draft: PathDraft) {
  return (
    draft.segments.size > 0 &&
    draft.pending.isEmpty() &&
    (draft.extending || enclosesArea(draft))
  )
}

export function pathControl(
  segment: number,
  index: number,
  kind: SegmentKind,
  length: number,
): PathControl {
  const interior = !(segment === 0 && index === 0) && index < length - 1
  const handles = {
    line: 'vertex',
    arc: 'arc point',
    s_curve: 'vertex',
    bezier: 'control point',
  } as const
  return { segment, index, handle: interior ? handles[kind] : 'vertex' }
}

export function pathControlSuffix(control: PathControl) {
  return ['segments', control.segment, 'points', control.index]
}

function svgPoint({ x, y }: Vector) {
  return `${x} ${-y}`
}

function distance(from: Vector, to: Vector) {
  return Math.hypot(to.x - from.x, to.y - from.y)
}

function arcPath(start: Vector, through: Vector, end: Vector) {
  const cross = crossProduct(start, through, end)
  if (Math.abs(cross) < 1e-9) return `L ${svgPoint(through)} ${svgPoint(end)}`
  const radius =
    (distance(start, through) * distance(through, end) * distance(end, start)) /
    (2 * Math.abs(cross))
  const dot =
    (start.x - through.x) * (end.x - through.x) +
    (start.y - through.y) * (end.y - through.y)
  return `A ${radius} ${radius} 0 ${Number(dot > 0)} ${Number(cross < 0)} ${svgPoint(end)}`
}

function sCurvePath(start: Vector, end: Vector) {
  const dx = end.x - start.x
  const dy = end.y - start.y
  if (dx === 0 || dy === 0) return `L ${svgPoint(end)}`
  const radius =
    (dx * dx + dy * dy) / (4 * Math.min(Math.abs(dx), Math.abs(dy)))
  const sweep = Number(Math.abs(dx) <= Math.abs(dy) === dx * dy > 0)
  const middle = { x: start.x + dx / 2, y: start.y + dy / 2 }
  return `A ${radius} ${radius} 0 0 ${sweep} ${svgPoint(middle)} A ${radius} ${radius} 0 0 ${1 - sweep} ${svgPoint(end)}`
}

function segmentPath(start: Vector, { kind, points }: PathSegment<Vector>) {
  const coordinates = points.map(svgPoint).join(' ')
  if (kind === 'line') return `L ${coordinates}`
  if (kind === 'arc') return arcPath(start, points[0], points[1])
  if (kind === 's_curve') return sCurvePath(start, points[0])
  return `${points.length === 2 ? 'Q' : 'C'} ${coordinates}`
}

export function pathPreview(
  start: Vector,
  segments: Iterable<PathSegment<Vector>>,
) {
  let previous = start
  let d = `M ${svgPoint(start)}`
  for (const segment of segments) {
    d += ' ' + segmentPath(previous, segment)
    previous = segment.points.at(-1)!
  }
  return d
}
