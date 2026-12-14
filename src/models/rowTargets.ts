import { List, OrderedMap, type Set } from 'immutable'
import { editableKeys, type Board, type Config, type Key } from './design'
import { rotation } from './points'
import type { Frame } from './transform'
import type { Path } from './tree'
import { keyHidden } from './visibility'

export const rowTargetWidth = 14
export const rowTargetHeight = 5

type RowTarget = Readonly<{
  path: Path
  label: string
  x: number
  y: number
  r: number
  leader: number
}>

function placedTarget(
  key: Key,
  path: Path,
  label: string,
  shift: number,
): RowTarget {
  const edge = rowTargetWidth / 2 + shift
  const offset = rotation({ x: -(key.width / 2 + edge + 2), y: 0 }, key.r)
  return {
    path,
    label,
    x: key.x + offset.x,
    y: key.y + offset.y,
    r: key.r,
    leader: edge,
  }
}

function bounds(target: RowTarget) {
  const direction = rotation({ x: 1, y: 0 }, target.r)
  const cosine = Math.abs(direction.x)
  const sine = Math.abs(direction.y)
  return {
    x: target.x,
    y: target.y,
    width: rowTargetWidth * cosine + rowTargetHeight * sine,
    height: rowTargetWidth * sine + rowTargetHeight * cosine,
  }
}

function overlaps(a: Frame, b: Frame) {
  return (
    Math.abs(a.x - b.x) < (a.width + b.width) / 2 + 1 &&
    Math.abs(a.y - b.y) < (a.height + b.height) / 2 + 1
  )
}

function targetFor(
  key: Key,
  path: Path,
  label: string,
  previous: List<RowTarget>,
) {
  const alternatives = [0, rowTargetWidth + 1, 2 * (rowTargetWidth + 1)].map(
    (offset) => placedTarget(key, path, label, offset),
  )
  const occupied = previous.map(bounds)
  return (
    alternatives.find((target) => {
      const frame = bounds(target)
      return !occupied.some((other) => overlaps(frame, other))
    }) ?? alternatives[0]
  )
}

export function rowTargets(
  board: Board,
  config: Config,
  hidden: Set<string>,
  focus: Path,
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
  const angle =
    (board.rotations.get('') ?? 0) + (board.rotations.get(zone) ?? 0)
  const byRow = editableKeys(board.keys)
    .filter((key) => key.zone === zone && !keyHidden(hidden, key, board))
    .groupBy((key) => key.row)
  return rows.keySeq().reduce((targets, row) => {
    if (typeof row !== 'string') return targets
    const key = byRow.get(row)?.minBy((key) => rotation(key, -angle).x)
    return key
      ? targets.push(targetFor(key, [...focus, 'rows', row], row, targets))
      : targets
  }, List<RowTarget>())
}
