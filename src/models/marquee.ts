import { List } from 'immutable'
import { editableKeys, type Key } from './design'
import { rotate, samePath, subtract } from './shapes'
import type { Vector } from './transform'
import type { Path } from './tree'

export type SelectionMode = 'replace' | 'add' | 'remove'
export type Bounds = Readonly<{
  left: number
  right: number
  top: number
  bottom: number
}>
export type MarqueeDrag = Readonly<{
  kind: 'marquee'
  pointer: number
  mode: SelectionMode
  start: Vector
  end: Vector
  screen: Vector
}>

export function marqueeDrag(value: unknown): MarqueeDrag | undefined {
  if (
    value &&
    typeof value === 'object' &&
    'kind' in value &&
    value.kind === 'marquee'
  )
    return value as MarqueeDrag
}

export function bounds(first: Vector, last: Vector): Bounds {
  return {
    left: Math.min(first.x, last.x),
    right: Math.max(first.x, last.x),
    top: Math.min(first.y, last.y),
    bottom: Math.max(first.y, last.y),
  }
}

export function overlaps(first: Bounds, second: Bounds) {
  return (
    first.left <= second.right &&
    first.right >= second.left &&
    first.top <= second.bottom &&
    first.bottom >= second.top
  )
}

function projectionsOverlap(
  offset: Vector,
  axis: Vector,
  width: number,
  height: number,
  key: Key,
) {
  const local = rotate(axis, -key.r)
  const bound = width * Math.abs(axis.x) + height * Math.abs(axis.y)
  const projectedKey =
    (key.width / 2) * Math.abs(local.x) + (key.height / 2) * Math.abs(local.y)
  return Math.abs(offset.x * axis.x + offset.y * axis.y) <= bound + projectedKey
}

export function overlapsKey(box: Bounds, key: Key) {
  const width = (box.right - box.left) / 2
  const height = (box.bottom - box.top) / 2
  const center = { x: box.left + width, y: box.top + height }
  const offset = subtract(key, center)
  const x = { x: 1, y: 0 }
  const y = { x: 0, y: 1 }
  return [x, y, rotate(x, key.r), rotate(y, key.r)].every((axis) =>
    projectionsOverlap(offset, axis, width, height, key),
  )
}

export function keyHits(keys: List<Key>, rectangle: Bounds): List<Key> {
  return editableKeys(keys).filter((key) => overlapsKey(rectangle, key))
}

export function reviseSelection(
  current: List<Path>,
  paths: Iterable<Path>,
  mode: SelectionMode,
) {
  if (mode === 'remove') {
    const remove = new Set(Array.from(paths, (path) => JSON.stringify(path)))
    return current.filterNot((path) => remove.has(JSON.stringify(path)))
  }
  const initial = mode === 'add' ? current : List<Path>()
  return List(paths).reduce(
    (selection, path) =>
      selection.some((item) => samePath(item, path))
        ? selection
        : selection.push(path),
    initial,
  )
}
