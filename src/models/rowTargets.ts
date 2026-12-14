import { List, type Set } from 'immutable'
import { toWorkspace, type Placement } from './arrangement'
import { keyPath, type Board, type Config, type Key } from './design'
import { inside } from './hierarchy'
import { rotation } from './points'
import { keyFrame, type Frame, type Vector } from './transform'
import type { Path } from './tree'
import { keyHidden } from './visibility'

export const rowTargetWidth = 14
export const rowTargetHeight = 5
const gap = 3

type Kind = 'zone' | 'column' | 'row' | 'point'
type Side = 'left' | 'top'
type Axis = 'x' | 'y'
type RowTarget = Readonly<{
  kind: Kind
  path: Path
  label: string
  x: number
  y: number
  end: Vector
}>

function keyTarget(key: Key, side: Side, placement?: Placement) {
  const center = toWorkspace(key, placement)
  const r = key.r + (placement?.angle ?? 0)
  const frame = keyFrame({ ...key, ...center, r })
  const above = side === 'top'
  const direction = rotation(above ? { x: 0, y: 1 } : { x: 1, y: 0 }, -r)
  const distance = Math.min(
    key.width / (2 * Math.abs(direction.x)),
    key.height / (2 * Math.abs(direction.y)),
  )
  return {
    order: above ? -center.y - frame.height / 2 : center.x - frame.width / 2,
    end: above
      ? { x: center.x, y: center.y + distance }
      : { x: center.x - distance, y: center.y },
  }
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
  targets: List<RowTarget>,
  axis: Axis,
  spacing: number,
  minimum = -Infinity,
) {
  const sorted = targets.sortBy((target) => target[axis])
  const clusters = sorted.reduce(
    (packed, target, index) =>
      placeCluster(packed, {
        count: 1,
        offset: target[axis] - index * spacing,
      }),
    List<Cluster>(),
  )
  const offsets = clusters.flatMap(({ count, offset }) =>
    List(Array<number>(count).fill(offset)),
  )
  return sorted.map((target, index) => ({
    ...target,
    [axis]: Math.max(offsets.get(index)!, minimum) + index * spacing,
  }))
}

function groups(
  keys: List<Key>,
  kind: Kind,
  groupKey: (key: Key) => string,
  pathFor: (key: Key) => Path,
  workspace: Frame,
  placement?: Placement,
) {
  const above = kind === 'column'
  const left = workspace.x - workspace.width / 2
  const top = workspace.y + workspace.height / 2
  const labels = keys
    .groupBy(groupKey)
    .entrySeq()
    .map(([label, members]) => {
      const path = pathFor(members.first()!)
      const { end } = members
        .map((key) => keyTarget(key, above ? 'top' : 'left', placement))
        .minBy(({ order }) => order)!
      return {
        kind,
        path,
        label,
        end,
        x: above ? end.x : left - gap - rowTargetWidth / 2,
        y: above ? top + gap + rowTargetHeight / 2 : end.y,
      }
    })
    .toList()
  return above
    ? spaceTargets(labels, 'x', rowTargetWidth + 1.5, left + rowTargetWidth / 2)
    : spaceTargets(labels, 'y', rowTargetHeight + 1.5)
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

export function rowTargets(
  board: Board,
  config: Config,
  hidden: Set<string>,
  focus: Path,
  workspace: Frame,
  placement?: Placement,
) {
  const [area, scope, zone] = focus
  if (
    area !== 'points' ||
    scope !== 'zones' ||
    typeof zone !== 'string' ||
    focus.length !== 3
  )
    return List<RowTarget>()
  return zoneRows(
    visibleKeys(board, hidden, focus),
    config,
    focus,
    workspace,
    placement,
  )
}

export function constructionTargets(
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
  return List<RowTarget>()
}
