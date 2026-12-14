import { List, OrderedMap, fromJS, isCollection, isKeyed } from 'immutable'
import { parse, stringify } from 'yaml'

export type Config = OrderedMap<string, unknown>
export type Key = Readonly<{
  name: string
  zone: string
  column: string
  row: string
  mirrored: boolean
  helper?: boolean
  legend?: string
  x: number
  y: number
  r: number
  width: number
  height: number
}>
export type Board = Readonly<{
  references?: List<import('./references').ReferenceStep>
  gridSizes?: OrderedMap<string, import('./grid').GridSize>
  anchors: OrderedMap<string, { x: number; y: number; r: number }>
  mirrors: OrderedMap<string, number>
  rotations: OrderedMap<string, number>
  units: OrderedMap<string, number>
  resolved?: Config
  shapes: import('./shapes').ShapeGeometry
  pcb: readonly import('./pcb').Pcb[]
  keys: List<Key>
  outlines: OrderedMap<string, string>
}>

export function replace(
  config: Config,
  path: string[],
  value: unknown,
): Config {
  const [head, ...rest] = path
  if (!rest.length) return config.set(head, value)
  const child = config.get(head)
  return config.set(
    head,
    replace(
      OrderedMap.isOrderedMap(child) ? (child as Config) : OrderedMap(),
      rest,
      value,
    ),
  )
}

function mapping(children: Iterable<[string, unknown]>) {
  return Array.from(children).reduce((map, [key, value]) => {
    const path = key.split('.')
    if (path.some((part) => ['__proto__', 'constructor'].includes(part)))
      throw Error('Unsafe YAML key')
    return replace(map, path, value)
  }, OrderedMap<string, unknown>())
}

export function readValue(source: string): unknown {
  const data = parse(source, { maxAliasCount: 50, merge: true })
  return fromJS(data, (_, children) =>
    isKeyed(children)
      ? mapping(children.entrySeq() as Iterable<[string, unknown]>)
      : children.toList(),
  )
}

export function read(source: string): Config {
  const config = readValue(source)
  if (!OrderedMap.isOrderedMap(config)) throw Error('Expected a YAML mapping')
  return config as Config
}

export function print(config: unknown) {
  return stringify(isCollection(config) ? config.toJS() : config, {
    lineWidth: 0,
    nullStr: '',
    collectionStyle: 'block',
  })
}

export function keyLegend(key: Key) {
  const parts = [key.column, key.row].filter((part) => part !== 'default')
  return key.legend ?? (parts.join('_') || key.name)
}

export function keyPath(key: Key) {
  return ['points', 'zones', key.zone, 'columns', key.column, 'rows', key.row]
}

export function editableKeys(keys: List<Key>): List<Key> {
  const source = keys.filter((key) => !key.mirrored)
  const paths = source.map((key) => List(keyPath(key))).toSet()
  const names = source.map((key) => `mirror_${key.name}`).toSet()
  return keys.filter(
    (key) =>
      !key.mirrored || (!paths.has(List(keyPath(key))) && !names.has(key.name)),
  )
}
