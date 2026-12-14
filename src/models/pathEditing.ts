import { List, OrderedMap } from 'immutable'
import type { Config } from './design'
import type { PathControl, PathDraft, PathSegment } from './outlinePath'
import { pathControlSuffix } from './outlinePath'
import {
  add,
  multiply,
  rotate,
  round,
  samePath,
  subtract,
  insertOutlineVertex,
  moveOutlineVertex,
  type OutlineInstance,
  type OutlinePart,
  type Pose,
} from './shapes'
import { ordered, write, type Path } from './tree'
import type { Vector } from './transform'

export function selectedPath(
  parts: readonly OutlinePart[],
  path: Path,
  index: number,
) {
  const part = parts.find(
    (part) => part.kind === 'path' && samePath(part.path, path),
  )
  const instance = part?.instances[Math.min(index, part.instances.length - 1)]
  return part && instance ? { part, instance } : undefined
}

const zero = { x: 0, y: 0 }
const vector = ({ x, y }: Vector) => [round(x), round(y)]

function relativeSegments(
  draft: PathDraft,
  transform: (delta: Vector) => Vector,
) {
  let previous = draft.start!
  return draft.segments
    .map(({ kind, points }) => ({
      type: kind,
      points: points.map((point) => {
        const shift = vector(transform(subtract(point, previous)))
        previous = point
        return { shift }
      }),
    }))
    .toArray()
}

export function pathParts(draft: PathDraft) {
  const segments = relativeSegments(draft, (delta) => delta)
  const first = segments[0]
  return [
    {
      ...first,
      points: [{ shift: vector(draft.start ?? zero) }, ...first.points],
    },
    ...segments.slice(1),
  ]
}

function relativeToInstance(
  delta: Vector,
  part: OutlinePart,
  instance: OutlineInstance,
  end: Pose,
) {
  const local = rotate(
    multiply(delta, 1 / part.scale),
    -instance.pose.r - end.r,
  )
  return { x: end.mirrored ? -local.x : local.x, y: local.y }
}

function segmentList(config: Config, part: OutlinePart) {
  const path = [...part.path, 'segments']
  const current = config.getIn(path) ?? ordered(part.parameters.segments)
  if (!List.isList(current)) throw Error('Select a segmented path.')
  return { path, segments: current }
}

export function extendPath(
  config: Config,
  part: OutlinePart,
  instance: OutlineInstance,
  draft: PathDraft,
) {
  const { path, segments } = segmentList(config, part)
  const end = instance.vertices.at(-1)!
  const added = relativeSegments(draft, (delta) =>
    relativeToInstance(delta, part, instance, end),
  )
  return write(config, path, segments.concat(added.map(ordered)))
}

function declaresStart(control: PathControl) {
  return control.segment === 0 ? 1 : 0
}

function canRemoveControl(segment: PathSegment<Pose>, point: PathControl) {
  const size = segment.points.length - declaresStart(point)
  if (segment.kind === 'line') return size > 1
  return (
    segment.kind === 'bezier' && size === 3 && point.handle === 'control point'
  )
}

function canInsertControl(segment: PathSegment<Pose>, point: PathControl) {
  if (segment.kind === 'line') return point.index < segment.points.length - 1
  return (
    segment.kind === 'bezier' &&
    point.handle === 'control point' &&
    segment.points.length - declaresStart(point) === 2
  )
}

export function availablePathEdits(
  instance: OutlineInstance | undefined,
  index: number | undefined,
) {
  const control =
    index === undefined ? undefined : instance?.pathControls?.[index]
  const segments = instance?.pathSegments
  if (!control || !segments)
    return { insert: false, remove: false, segment: false }
  const segment = segments[control.segment]
  return {
    insert: canInsertControl(segment, control),
    remove: canRemoveControl(segment, control),
    segment: segments.length > 1,
  }
}

function asSteps(value: unknown) {
  return List.isList(value) ? value : List([value])
}

function segmentPoints(segment: unknown) {
  const points = OrderedMap.isOrderedMap(segment)
    ? segment.get('points')
    : undefined
  if (!List.isList(points)) throw Error('Select a segment with anchor points.')
  return points
}

export function removePathPoint(
  config: Config,
  part: OutlinePart,
  instance: OutlineInstance,
  index: number,
) {
  const control = instance.pathControls?.[index]
  const next = instance.pathControls?.[index + 1]
  if (!control || !availablePathEdits(instance, index).remove) return config
  const { path, segments } = segmentList(config, part)
  const normalized = write(config, path, segments)
  const pointPath = [...part.path, ...pathControlSuffix(control)]
  const removed = normalized.getIn(pointPath)
  const nextPath = next && [...part.path, ...pathControlSuffix(next)]
  const updated = nextPath
    ? write(
        normalized,
        nextPath,
        asSteps(removed).concat(asSteps(normalized.getIn(nextPath))),
      )
    : normalized
  return updated.deleteIn(pointPath)
}

export function removePathSegment(
  config: Config,
  part: OutlinePart,
  instance: OutlineInstance,
  index: number,
) {
  const control = instance.pathControls?.[index]
  if (!control || !availablePathEdits(instance, index).segment) return config
  const { path, segments } = segmentList(config, part)
  const current = control.segment
  const following = segments.get(current + 1)
  const removed = segmentPoints(segments.get(current)).flatMap(asSteps)
  if (following === undefined)
    return write(config, path, segments.delete(current))
  const points = segmentPoints(following)
  const revised =
    current === 0
      ? points.unshift(removed)
      : points.update(0, (value) => removed.concat(asSteps(value)))
  return write(
    write(config, path, segments.delete(current)),
    [...path, current, 'points'],
    revised,
  )
}

function addBezierControl(
  config: Config,
  part: OutlinePart,
  instance: OutlineInstance,
  index: number,
) {
  const start = instance.vertices[index - 1]
  const control = instance.vertices[index]
  const end = instance.vertices[index + 1]
  const first = add(start, multiply(subtract(control, start), 2 / 3))
  const second = add(end, multiply(subtract(control, end), 2 / 3))
  const moved = moveOutlineVertex(
    config,
    part,
    instance,
    index,
    subtract(first, control),
  )
  return insertOutlineVertex(
    moved,
    part,
    instance,
    index,
    subtract(second, first),
  )
}

export function insertPathPoint(
  config: Config,
  part: OutlinePart,
  instance: OutlineInstance,
  index: number,
) {
  const control = instance.pathControls?.[index]
  if (!control || !availablePathEdits(instance, index).insert) return config
  if (control.handle === 'control point')
    return addBezierControl(config, part, instance, index)
  const delta = subtract(instance.vertices[index + 1], instance.vertices[index])
  return insertOutlineVertex(
    config,
    part,
    instance,
    index,
    multiply(delta, 0.5),
  )
}
