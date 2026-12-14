import { List, OrderedMap, type Set } from 'immutable'
import { toWorkspace, type Placement } from './arrangement'
import type { Board, Config, Key } from './design'
import { rotation } from './points'
import { keyFrame, type Frame, type Vector } from './transform'
import type { Path } from './tree'
import { keyHidden } from './visibility'

export const rowTargetWidth = 14
export const rowTargetHeight = 5
const spacing = rowTargetHeight + 1.5

type RowTarget = Readonly<{
  path: Path
  label: string
  x: number
  y: number
  end: Vector
}>

function keyTarget(key: Key, placement?: Placement) {
  const center = toWorkspace(key, placement)
  const r = key.r + (placement?.angle ?? 0)
  const frame = keyFrame({ ...key, ...center, r })
  const direction = rotation({ x: 1, y: 0 }, -r)
  const distance = Math.min(
    key.width / (2 * Math.abs(direction.x)),
    key.height / (2 * Math.abs(direction.y)),
  )
  return {
    left: center.x - frame.width / 2,
    end: { x: center.x - distance, y: center.y },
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

function spaceTargets(targets: List<RowTarget>) {
  const sorted = targets.sortBy(({ y }) => y)
  const clusters = sorted.reduce(
    (packed, { y }, index) =>
      placeCluster(packed, { count: 1, offset: y - index * spacing }),
    List<Cluster>(),
  )
  const offsets = clusters.flatMap(({ count, offset }) =>
    List(Array<number>(count).fill(offset)),
  )
  return sorted.map((target, index) => ({
    ...target,
    y: offsets.get(index)! + index * spacing,
  }))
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
  const rows = config.getIn([...focus, 'rows'])
  if (!OrderedMap.isOrderedMap(rows)) return List<RowTarget>()
  const x = workspace.x - workspace.width / 2 - 10
  const byRow = board.keys
    .filter(
      (key) =>
        !key.mirrored && key.zone === zone && !keyHidden(hidden, key, board),
    )
    .groupBy((key) => key.row)
  const targets = rows.keySeq().reduce((targets, row) => {
    if (typeof row !== 'string') return targets
    const hit = byRow
      .get(row)
      ?.map((key) => keyTarget(key, placement))
      .minBy(({ left }) => left)
    if (!hit) return targets
    return targets.push({
      path: [...focus, 'rows', row],
      label: row,
      x,
      y: hit.end.y,
      end: hit.end,
    })
  }, List<RowTarget>())
  return spaceTargets(targets)
}
