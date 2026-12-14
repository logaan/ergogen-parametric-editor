import { badgeText, labelledSteps, type ReferenceStep } from './references'
import { List, type Set } from 'immutable'
import { toWorkspace, type Placement } from './arrangement'
import { keyPath, type Board, type Config, type Key } from './design'
import { inside } from './hierarchy'
import { rotation } from './points'
import type { Frame, Vector } from './transform'
import type { Path } from './tree'
import { keyHidden } from './visibility'
import { wrapLabel } from './wrapLabel'

export const targetWidth = 14
export const targetHeight = 5
export const lineHeight = 3.2
const lineWidth = 7
const labelSpacing = 1.5
const gap = 3
const rotationClearance = 9

type Kind = 'zone' | 'column' | 'row' | 'point'
type Side = 'left' | 'right' | 'top' | 'bottom'
const sideOptions: Record<Kind, readonly Side[]> = {
  zone: ['left', 'right', 'top', 'bottom'],
  column: ['top', 'bottom'],
  row: ['left', 'right'],
  point: ['left', 'right', 'top', 'bottom'],
}
const sideGeometry = {
  left: { axis: 'x', sign: -1 },
  right: { axis: 'x', sign: 1 },
  top: { axis: 'y', sign: 1 },
  bottom: { axis: 'y', sign: -1 },
} as const
const allSides = sideOptions.zone
type Axis = 'x' | 'y'
export type ConstructionTarget = Readonly<{
  kind: Kind | 'reference'
  reference?: ReferenceStep
  side: Side
  path: Path
  label: string
  lines: List<string>
  height: number
  x: number
  y: number
  end: Vector
}>

function distanceToEdge(size: number, component: number) {
  const magnitude = Math.abs(component)
  return magnitude > 1e-12 ? size / (2 * magnitude) : Infinity
}

function keyTarget(key: Key, side: Side, placement?: Placement): Vector {
  const center = toWorkspace(key, placement)
  if (key.helper) return { x: center.x, y: center.y }
  const r = key.r + (placement?.angle ?? 0)
  const { axis, sign } = sideGeometry[side]
  const direction = axis === 'x' ? { x: sign, y: 0 } : { x: 0, y: sign }
  const local = rotation(direction, -r)
  const distance = Math.min(
    distanceToEdge(key.width, local.x),
    distanceToEdge(key.height, local.y),
  )
  return { x: center.x + direction.x * distance, y: center.y + direction.y * distance }
}

function frameEdge(frame: Frame, side: Side) {
  const { axis, sign } = sideGeometry[side]
  const extent = axis === 'x' ? frame.width : frame.height
  return frame[axis] + sign * extent / 2
}

function bestPlacement(
  members: List<Key>,
  sides: readonly Side[],
  workspace: Frame,
  placement?: Placement,
) {
  return List(sides).flatMap((side) => {
    const { axis } = sideGeometry[side]
    const edge = frameEdge(workspace, side)
    return members.map((key) => {
      const end = keyTarget(key, side, placement)
      return { side, end, distance: Math.abs(edge - end[axis]) }
    })
  }).minBy(({ distance }) => distance)!
}

type Cluster = Readonly<{ offset: number; count: number }>

function placeCluster(
  clusters: List<Cluster>,
  cluster: Cluster,
): List<Cluster> {
  const prior = clusters.last()
  if (!prior || prior.offset <= cluster.offset) return clusters.push(cluster)
  const count = prior.count + cluster.count
  const offset =
    (prior.offset * prior.count + cluster.offset * cluster.count) / count
  return placeCluster(clusters.pop(), { count, offset })
}

function spaceTargets(
  targets: List<ConstructionTarget>,
  axis: Axis,
  lower: number,
  upper: number,
) {
  const sorted = targets
    .sortBy((target) => target[axis])
    .reduce((packed, target) => {
      const edge = packed.last()?.nextEdge ?? 0
      const size = axis === 'x' ? targetWidth : target.height
      return packed.push({
        target,
        center: edge + size / 2,
        nextEdge: edge + size + labelSpacing,
      })
    }, List<{ target: ConstructionTarget; center: number; nextEdge: number }>())
  const clusters = sorted.reduce(
    (packed, { target, center }) =>
      placeCluster(packed, {
        count: 1,
        offset: target[axis] - center,
      }),
    List<Cluster>(),
  )
  const offsets = clusters.flatMap(({ count, offset }) =>
    List(Array<number>(count).fill(offset)),
  )
  const length = (sorted.last()?.nextEdge ?? labelSpacing) - labelSpacing
  const maximum = upper - length
  return sorted.map(({ target, center }, index) => {
    const offset = offsets.get(index)!
    const bounded = maximum >= lower ? Math.max(lower, Math.min(maximum, offset)) : offset
    return { ...target, [axis]: bounded + center }
  })
}

function groups(
  keys: List<Key>,
  kind: Kind,
  groupKey: (key: Key) => string,
  pathFor: (key: Key) => Path,
  workspace: Frame,
  placement?: Placement,
) {
  return keys
    .groupBy(groupKey)
    .entrySeq()
    .map(([label, members]): ConstructionTarget => {
      const path = pathFor(members.first()!)
      const { side, end } = bestPlacement(members, sideOptions[kind], workspace, placement)
      return labelTarget(kind, path, label, side, end, workspace)
    })
    .toList()
}

function labelTarget(
  kind: ConstructionTarget['kind'], path: Path, label: string, side: Side, end: Vector, workspace: Frame,
): ConstructionTarget {
  const lines = wrapLabel(label, lineWidth)
  const height = targetHeight + Math.max(0, lines.size - 1) * lineHeight
  const { axis, sign } = sideGeometry[side]
  const clearance = kind === 'column' ? rotationClearance : gap
  const size = axis === 'x' ? targetWidth : height
  return {
    kind, side, path, label, lines, height, end, x: end.x, y: end.y,
    [axis]: frameEdge(workspace, side) + sign * (clearance + size / 2),
  }
}

function referenceTarget(reference: ReferenceStep, workspace: Frame, placement?: Placement) {
  const { start, end, field } = reference
  const center = toWorkspace({ x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 }, placement)
  const side = List(allSides).minBy(side =>
    Math.abs(frameEdge(workspace, side) - center[sideGeometry[side].axis]))!
  return { ...labelTarget('reference', field, badgeText(reference), side, center, workspace), reference }
}

function clearCorners(target: ConstructionTarget, sideLabels: List<ConstructionTarget>) {
  const { axis, sign } = sideGeometry[target.side]
  if (axis === 'x') return target
  const start = sign * target.y - target.height / 2
  const clear = sideLabels.reduce((edge, label) => {
    const horizontal = Math.abs(label.x - target.x) < targetWidth + labelSpacing
    return horizontal
      ? Math.max(edge, sign * label.y + label.height / 2 + labelSpacing)
      : edge
  }, start)
  return { ...target, y: target.y + sign * (clear - start) }
}

function packSides(labels: List<ConstructionTarget>, workspace: Frame) {
  const packed = List(allSides).flatMap((side) => {
    const group = labels.filter((label) => label.side === side)
    return sideGeometry[side].axis === 'x'
      ? spaceTargets(group, 'y', frameEdge(workspace, 'bottom'), frameEdge(workspace, 'top'))
      : spaceTargets(group, 'x', frameEdge(workspace, 'left'), frameEdge(workspace, 'right'))
  })
  const sideLabels = packed.filter(({ side }) => sideGeometry[side].axis === 'x')
  return packed.map((label) => clearCorners(label, sideLabels))
}

function visibleKeys(board: Board, hidden: Set<string>, focus: Path) {
  return board.keys.filter(
    (key) =>
      !key.mirrored && inside(key, focus) && !keyHidden(hidden, key, board),
  )
}

function zoneRows(
  keys: List<Key>,
  config: Config,
  focus: Path,
  workspace: Frame,
  placement?: Placement,
) {
  const rowPath = (key: Key) => [...focus, 'rows', key.row]
  return groups(
    keys.filter((key) => config.hasIn(rowPath(key))),
    'row',
    (key) => key.row,
    rowPath,
    workspace,
    placement,
  )
}

function constructionGroups(
  board: Board,
  config: Config,
  hidden: Set<string>,
  focus: Path,
  workspace: Frame,
  placement?: Placement,
) {
  const keys = visibleKeys(board, hidden, focus)
  if (focus.length === 0)
    return groups(
      keys,
      'zone',
      (key) => key.zone,
      (key) => keyPath(key).slice(0, 3),
      workspace,
      placement,
    )
  if (focus.length === 3)
    return zoneRows(keys, config, focus, workspace, placement).concat(
      groups(
        keys,
        'column',
        (key) => key.column,
        (key) => keyPath(key).slice(0, 5),
        workspace,
        placement,
      ),
    )
  if (focus.length === 5)
    return groups(
      keys,
      'point',
      (key) => key.row,
      keyPath,
      workspace,
      placement,
    )
  return List<ConstructionTarget>()
}

export function constructionTargets(
  board: Board,
  config: Config,
  hidden: Set<string>,
  focus: Path,
  workspace: Frame,
  placement?: Placement,
  steps = List<ReferenceStep>(),
  showGroups = true,
) {
  const labels = showGroups
    ? constructionGroups(board, config, hidden, focus, workspace, placement)
    : List<ConstructionTarget>()
  const references = labelledSteps(steps).map(item => referenceTarget(item, workspace, placement))
  return packSides(labels.concat(references), workspace)
}
