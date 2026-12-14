import { List, OrderedMap, isCollection } from 'immutable'
import type { Config } from './design'

export type Path = (string | number)[]

export function isKeyDefaults(path: Path) {
  if (path[0] !== 'points' || path.at(-1) !== 'key') return false
  if (path.length === 2) return true
  if (path[1] !== 'zones') return false
  return path.length === 4 || (path.length === 6 && path[3] === 'columns')
}

export function ordered(value: unknown): unknown {
  if (isCollection(value)) return value
  if (Array.isArray(value)) return List(value.map(ordered))
  if (value && typeof value === 'object')
    return OrderedMap(
      Object.entries(value).map(
        ([k, v]) => [k, ordered(v)] as [string, unknown],
      ),
    )
  return value
}

function put(node: unknown, path: Path, value: unknown): unknown {
  const [head, ...rest] = path
  if (head === undefined) return ordered(value)
  if (typeof head === 'number') {
    const list = List.isList(node) ? node : List()
    return list.set(head, put(list.get(head), rest, value))
  }
  if (!head || ['__proto__', 'constructor'].includes(head))
    throw Error('Choose a different name')
  const map = OrderedMap.isOrderedMap(node) ? node : OrderedMap()
  return map.set(head, put(map.get(head), rest, value))
}

export function write(config: Config, path: Path, value: unknown): Config {
  return put(config, path, value) as Config
}

export function entries(value: unknown): [string | number, unknown][] {
  if (List.isList(value)) return value.entrySeq().toArray()
  if (OrderedMap.isOrderedMap(value))
    return value.entrySeq().toArray() as [string, unknown][]
  return []
}

export function unique(node: unknown, stem: string) {
  const used = entries(node).map(([name]) => name)
  return Array.from({ length: used.length + 1 }, (_, i) => stem + (i + 1)).find(
    (name) => !used.includes(name),
  )!
}

export function supportsPointTools(path: Path) {
  return path[0] === 'points' && !isKeyDefaults(path)
}
