import { List, OrderedMap, is } from 'immutable'
import { keyPath, type Key, type Board, type Config } from './design'
import { transformKey, type Geometry } from './edit'
import { samePath } from './shapes'
import { write, type Path } from './tree'
import { editable } from './fields'
import { items } from './objects'
import { nudge } from './nudge'
import { keysFrame, type Vector } from './transform'
import {
  rotation,
  pointGroup,
  pointSelectionTransform,
  pointSelectionKeys,
  dragSpin,
  type PointDrag,
} from './points'

export function focused(paths: List<Path>, next: Path) {
  if (!next.length) return List<Path>()
  if (!paths.some((path) => samePath(path, next))) return List([next])
  return paths.filter((path) => !samePath(path, next)).push(next)
}

export function allItems(config: Config, board: Board, path: Path): List<Path> {
  if (!path.length) return board.keys.map((key) => ['keys', key.name])
  if (path[0] === 'points')
    return board.keys
      .map(keyPath)
      .filter(
        (key, index, list) =>
          list.findIndex((other) => samePath(other, key)) === index,
      )
  return List(items(config, path).map((i) => i.path))
}

export function selectedKeys(board: Board, selection: List<Path>) {
  return selection
    .map((path) => board.keys.find((key) => key.name === path[1]))
    .filter((key): key is Key => !!key)
}

export function relatedChange(
  key: Key,
  leader: Key,
  change: Geometry,
  pivot: Vector = leader,
): Geometry {
  const delta = Object.fromEntries(
    (Object.keys(change) as (keyof Geometry)[]).map((field) => [
      field,
      key[field] + change[field]! - leader[field],
    ]),
  )
  if (change.r === undefined) return delta
  const offset = rotation(
    { x: key.x - pivot.x, y: key.y - pivot.y },
    change.r - leader.r,
  )
  return { ...delta, x: pivot.x + offset.x, y: pivot.y + offset.y }
}

export function canonicalKeys(keys: List<Key>) {
  return keys.filter(
    (key) =>
      !key.mirrored || !keys.some((other) => other.name === key.name.slice(7)),
  )
}

export function intended(keys: List<Key>, leader: Key, change: Geometry) {
  const pivot = keysFrame(keys)
  return canonicalKeys(keys).map((key) => ({
    ...key,
    ...relatedChange(key, leader, change, pivot),
  }))
}

export function movedKeys(
  board: Board,
  path: Path,
  selection: List<Path>,
  delta: Vector,
) {
  const points = selection.filter((item) => item[0] === 'points')
  const point = points.last()
  const keys = point
    ? pointSelectionKeys(board, point, points)
    : path.length ? List<Key>() : selectedKeys(board, selection)
  return canonicalKeys(keys).map((key) => ({
    ...key,
    x: key.x + delta.x,
    y: key.y + delta.y,
  }))
}

export function dragTargets(
  board: Board,
  path: Path,
  selection: List<Path>,
  drag?: PointDrag,
) {
  if (!drag || path[0] !== 'points' || !['move', 'rotate'].includes(drag.kind))
    return List<Key>()
  const keys = pointSelectionKeys(board, path, selection)
  if (drag.kind === 'move')
    return movedKeys(board, path, selection, {
      x: drag.end.x - drag.start.x,
      y: drag.end.y - drag.start.y,
    })
  const angle = dragSpin(drag)
  return keys.map((key) => ({
    ...key,
    ...relatedChange(key, key, { r: key.r + angle }, drag.pivot),
  }))
}

export function changeKeys(
  config: Config,
  board: Board,
  selection: List<Path>,
  leader: Key,
  change: Geometry,
) {
  const targets = selectedKeys(board, focused(selection, ['keys', leader.name]))
  const pivot = keysFrame(targets)
  return canonicalKeys(targets).reduce((next, key) => {
    const geometry = relatedChange(key, leader, change, pivot)
    return transformKey(next, key, geometry)
  }, config)
}

export function moveItems(
  config: Config,
  board: Board,
  selection: List<Path>,
  instance: number,
  delta: Vector,
) {
  return selection.reduce((next, path) => {
    const key =
      path[0] === 'keys'
        ? board.keys.find((k) => k.name === path[1])
        : undefined
    if (key?.mirrored && selection.some((p) => p[1] === key.name.slice(7)))
      return next
    return nudge(next, board, key ? [] : path, instance, key, delta)
  }, config)
}

export function moveLayers(
  config: Config, board: Board, selection: List<Path>, instance: number, delta: Vector,
) {
  const points = selection.filter((path) => path[0] === 'points')
  const primary = points.last()
  const moved = primary
    ? pointSelectionTransform(config, board, primary, points, { x: 0, y: 0 }, delta, 0).config
    : config
  return moveItems(moved, board, selection.filterNot((path) => path[0] === 'points'), instance, delta)
}

function changes(
  config: Config,
  path: Path,
  before: unknown,
  after: unknown,
): Config {
  if (is(before, after)) return config
  if (after === undefined) return config.deleteIn(path)
  if (!OrderedMap.isOrderedMap(after)) return write(config, path, after)
  const original = OrderedMap.isOrderedMap(before) ? before : OrderedMap()
  const names = new Set([...original.keys(), ...after.keys()] as string[])
  return [...names].reduce(
    (next, k) => changes(next, [...path, k], original.get(k), after.get(k)),
    config,
  )
}

function fieldFamily(config: Config, path: Path) {
  const [area, , category] = path
  if (area === 'points') {
    if (path.at(-1) === 'mirror') return 'points:mirror'
    const { scope } = pointGroup(path)
    return 'points:' + (scope === 'key' ? 'row' : scope)
  }
  const type = editable(config, path).getIn([...path, 'what'])
  if (area === 'pcbs') return JSON.stringify([area, path.length, category, type])
  return JSON.stringify([area, path.length, type])
}

export function applyFields(
  config: Config,
  edits: Config,
  path: Path,
  selection: List<Path>,
) {
  if (selection.size < 2) return edits
  const before = editable(config, path).getIn(path)
  const after = edits.getIn(path)
  if (is(before, after)) return edits
  const family = fieldFamily(config, path)
  if (selection.some((target) => fieldFamily(config, target) !== family))
    throw Error('Select layers with matching properties to apply this edit to all of them.')
  return selection.reduce(
    (next, target) =>
      samePath(target, path)
        ? next
        : changes(editable(next, target), target, before, after),
    edits,
  )
}
