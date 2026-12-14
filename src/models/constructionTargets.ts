import { List, Range, type Set } from 'immutable'
import { toWorkspace, type Placement } from './arrangement'
import { keyPath, type Board, type Config, type Key } from './design'
import { inside } from './hierarchy'
import { rotation } from './points'
import { keyFrame, type Frame, type Vector } from './transform'
import type { Path } from './tree'
import { keyHidden } from './visibility'

export const targetWidth = 14
export const targetHeight = 5
export const lineHeight = 3.2
const lineWidth = 7
const labelSpacing = 1.5
const gap = 3
const rotationClearance = 9

type Kind = 'zone' | 'column' | 'row' | 'point'
type Side = 'left' | 'top'
type Axis = 'x' | 'y'
type ConstructionTarget = Readonly<{
  kind: Kind
  path: Path
  label: string
  lines: List<string>
  height: number
  x: number
  y: number
  end: Vector
}>

const separator = /[\s\p{P}]/u

function breakPreference(characters: string[], end: number) {
  const before = characters[end - 1]
  const after = characters[end]
  if (separator.test(before)) return 0
  if (separator.test(after) || (/\p{Ll}/u.test(before) && /\p{Lu}/u.test(after)))
    return 1
  return 2
}

function labelLineLength(characters: string[], start: number) {
  const remaining = characters.length - start
  if (remaining <= lineWidth) return remaining
  const lines = Math.ceil(remaining / lineWidth)
  const minimum = remaining - (lines - 1) * lineWidth
  const balanced = Math.ceil(remaining / lines)
  return Range(minimum, lineWidth + 1).minBy(
    (length) =>
      breakPreference(characters, start + length) * lineWidth +
      Math.abs(length - balanced),
  )!
}

function labelLines(label: string) {
  const characters = Array.from(label)
  return Range(0, Math.ceil(characters.length / lineWidth)).reduce(
    ({ start, lines }) => {
      const end = start + labelLineLength(characters, start)
      return {
        start: end,
        lines: lines.push(characters.slice(start, end).join('')),
      }
    },
    { start: 0, lines: List<string>() },
  ).lines
}

function keyTarget(key: Key, side: Side, placement?: Placement) {
  const center = toWorkspace(key, placement)
  const r = key.r + (placement?.angle ?? 0)
  const frame = keyFrame({ ...key, ...center, r })
  const above = side === 'top'
  if (key.helper)
    return {
      order: above ? -center.y : center.x,
      end: { x: center.x, y: center.y },
    }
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
  targets: List<ConstructionTarget>,
  axis: Axis,
  minimum = -Infinity,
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
  return sorted.map(({ target, center }, index) => ({
    ...target,
    [axis]: Math.max(offsets.get(index)!, minimum) + center,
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
      const lines = labelLines(label)
      const height = targetHeight + Math.max(0, lines.size - 1) * lineHeight
      const { end } = members
        .map((key) => keyTarget(key, above ? 'top' : 'left', placement))
        .minBy(({ order }) => order)!
      return {
        kind,
        path,
        label,
        lines,
        height,
        end,
        x: above ? end.x : left - gap - targetWidth / 2,
        y: above ? top + rotationClearance + height / 2 : end.y,
      }
    })
    .toList()
  return above ? spaceTargets(labels, 'x', left) : spaceTargets(labels, 'y')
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
  return List<ConstructionTarget>()
}
