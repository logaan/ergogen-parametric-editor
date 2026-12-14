import { List, OrderedMap, isOrderedMap } from 'immutable'
import type { Path } from './tree'
import { keyPath, replace, type Key, type Config } from './design'

export type Geometry = Partial<Pick<Key, 'width' | 'height' | 'r' | 'x' | 'y'>>

export function section(config: Config, path: Path, key?: Key): unknown {
  const current = config.getIn(path)
  if (current != null && (!isOrderedMap(current) || current.size)) return current
  if (key && path.length === 7)
    return OrderedMap({ width: key.width, height: key.height })
  return OrderedMap()
}

const rounded = (value: number) => Math.round(value * 10000) / 10000

function adjustment(key: Key, change: Geometry) {
  const next = { ...key, ...change }
  const dx = next.x - key.x
  const dy = next.y - key.y
  const angle = (key.r * Math.PI) / 180
  const sign = key.mirrored ? -1 : 1
  const x = rounded(sign * (dx * Math.cos(angle) + dy * Math.sin(angle)))
  const y = rounded(dy * Math.cos(angle) - dx * Math.sin(angle))
  const rotate = rounded(sign * (next.r - key.r))
  return OrderedMap({
    ...(x || y ? { shift: List([x, y]) } : {}),
    ...(rotate ? { rotate } : {}),
  })
}

function adjustments(config: Config, key: Key) {
  const zone = keyPath(key).slice(0, 3)
  const column = keyPath(key).slice(0, 5)
  const paths = [
    ['points', 'key'],
    [...zone, 'key'],
    [...column, 'key'],
    [...zone, 'rows', key.row],
    keyPath(key),
  ]
  const current = paths
    .map((path) => config.getIn([...path, 'adjust']))
    .findLast((value) => value != null)
  if (List.isList(current)) return current
  return current ? List([current]) : List()
}

export function transformKey(config: Config, key: Key, change: Geometry) {
  const path = keyPath(key)
  const dims = key.mirrored ? [...path, 'mirror'] : path
  const sized = (['width', 'height'] as const).reduce((result, field) => {
    const value = change[field]
    if (value === undefined) return result
    if (value <= 0 || !Number.isFinite(value))
      throw Error('Dimensions must be positive')
    return replace(result, [...dims, field], rounded(value))
  }, config)
  const delta = adjustment(key, change)
  if (delta.isEmpty()) return sized
  return replace(
    sized,
    [...path, 'adjust'],
    adjustments(config, key).push(delta),
  )
}

export function addZone(config: Config, keys: List<Key>) {
  const zones = config.getIn(['points', 'zones']) as Config
  const name = Array.from(
    { length: zones.size + 1 },
    (_, index) => 'zone' + (index + 1),
  ).find((name) => !zones.has(name))!
  const right = keys.filter((k) => !k.mirrored).maxBy((key) => key.x)
  const anchor = right
    ? OrderedMap({ ref: right.name, shift: List([right.width + 4, 0]) })
    : OrderedMap()
  return {
    name,
    config: replace(config, ['points', 'zones', name], OrderedMap({ anchor })),
  }
}
