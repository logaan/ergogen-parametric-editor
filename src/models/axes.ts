import type { List } from 'immutable'
import type { Board, Key } from './design'
import { depth } from './hierarchy'
import { isFootprintPath } from './pcb'
import { anchorPose, groupKeys, pointGroup } from './points'
import { rotate, samePath } from './shapes'
import { caseGuides } from './shapesCase'
import { keysFrame } from './transform'
import { isKeyDefaults, type Path } from './tree'

type Axes = Readonly<{ x: number; y: number; r: number }>
const zero: Axes = { x: 0, y: 0, r: 0 }

function pose({ x, y, r }: Axes): Axes {
  return { x, y, r }
}

function spanAngle(keys: List<Key>, base: number, vertical: boolean) {
  const direction = rotate(vertical ? { x: 0, y: 1 } : { x: 1, y: 0 }, base)
  const projected = (key: Key) => key.x * direction.x + key.y * direction.y
  const start = keys.minBy(projected)
  const end = keys.maxBy(projected)
  if (!start || !end || start === end) return base
  const dx = end.x - start.x
  const dy = end.y - start.y
  return Math.atan2(vertical ? -dx : dy, vertical ? dy : dx) * 180 / Math.PI
}

function keyGroupAxes(keys: List<Key>, representative: Key, vertical: boolean): Axes {
  const pivot = keysFrame(keys) ?? representative
  return { x: pivot.x, y: pivot.y, r: spanAngle(keys, representative.r, vertical) }
}

function keyAxes(
  board: Board,
  path: Path,
  selection: List<Path>,
  focus: Path,
): Axes {
  const key = board.keys.find((item) => item.name === path[1])
  if (!key) return zero
  const level = depth(focus)
  if (level === 7) return pose(key)
  const names = selection
    .filter((item) => item[0] === 'keys')
    .map((item) => item[1])
    .toSet()
  const zone = board.keys.filter(
    (item) => item.zone === key.zone && names.has(item.name),
  )
  if (level === 3) {
    const { x, y } = keysFrame(zone) ?? key
    return { x, y, r: anchorPose(board, key.zone)?.r ?? key.r }
  }
  const column = zone.filter(
    (item) => item.column === key.column && item.mirrored === key.mirrored,
  )
  if (column.size < 2) return pose(key)
  return keyGroupAxes(column, column.first()!, true)
}

function pointAxes(board: Board, path: Path): Axes {
  const group = pointGroup(path)
  const keys = groupKeys(board, path)
  const first = keys.first()
  if (group.scope === 'zone' && group.zone) {
    const anchor = anchorPose(board, group.zone)
    if (anchor) return anchor
  }
  if (!first) return zero
  if (group.scope === 'column' || group.scope === 'row')
    return keyGroupAxes(keys, first, group.scope === 'column')
  return pose(first)
}

function outlineAxes(board: Board, path: Path, index: number): Axes {
  const part = board.shapes.outlines.find((item) => samePath(item.path, path))
  const outline = part?.instances[index] ?? part?.instances[0]
  if (!part || !outline) return zero
  const { x, y, r } = outline.pose
  return { x: x * part.scale, y: y * part.scale, r: r + (part.scale < 0 ? 180 : 0) }
}

function pcbAxes(board: Board, path: Path, index: number): Axes {
  if (!isFootprintPath(path)) return zero
  const footprints = board.pcb.find((pcb) => pcb.name === path[1])?.footprints
    .filter((item) => item.group === String(path[3]))
  const footprint = footprints?.find((item) => item.index === index) ?? footprints?.[0]
  return footprint ? pose(footprint) : zero
}

function caseAxes(board: Board, path: Path): Axes {
  const part = board.shapes.cases.find((item) => samePath(item.path, path))
  if (!part) return zero
  return { ...caseGuides(part).center, r: part.rotate[2] }
}

export function selectionAxes(
  board: Board,
  selection: List<Path>,
  instance: number,
  focus: Path = [],
): Axes {
  const path = selection.findLast((item) => !isKeyDefaults(item))
  if (!path) return zero
  switch (path[0]) {
    case 'keys':
      return keyAxes(board, path, selection, focus)
    case 'points':
      return pointAxes(board, path)
    case 'outlines':
      return outlineAxes(board, path, instance)
    case 'pcbs':
      return pcbAxes(board, path, instance)
    case 'cases':
      return caseAxes(board, path)
    default:
      return zero
  }
}
