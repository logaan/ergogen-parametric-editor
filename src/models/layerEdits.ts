import { List, OrderedMap } from 'immutable'
import type { Config } from './design'
import { renameNode } from './fields'
import { samePath } from './shapes'
import { entries, write, type Path } from './tree'

export function editableLayer(config: Config, path: Path) {
  if (path.length < 2 || !config.hasIn(path)) return false
  if (path[0] !== 'points') return true
  return path[1] === 'zones' && [3, 5, 7].includes(path.length)
}

export function renameLayer(config: Config, path: Path, name: string) {
  const renamed = renameNode(config, path, name)
  if (path[0] !== 'points' || path.length !== 5 || path[3] !== 'rows') return renamed
  const columns = [...path.slice(0, 3), 'columns']
  return entries(config.getIn(columns)).reduce((next, [column]) => {
    const rows = [...columns, column, 'rows']
    if (config.hasIn([...rows, name])) throw Error('Row already exists in column ' + column)
    const original = [...rows, path[4]]
    return config.hasIn(original) ? renameNode(next, original, name) : next
  }, renamed)
}

export function dropAllowed(config: Config, moving: List<Path>, target: Path) {
  if (moving.isEmpty() || !editableLayer(config, target)) return false
  const parent = target.slice(0, -1)
  return moving.every(path => editableLayer(config, path) &&
    samePath(path.slice(0, -1), parent) && !samePath(path, target))
}

export function reorderLayers(config: Config, moving: List<Path>, target: Path, after: boolean) {
  if (!dropAllowed(config, moving, target)) return
  const parent = target.slice(0, -1)
  const node = config.getIn(parent)
  const pairs = List(entries(node))
  const names = moving.map(path => path.at(-1)).toSet()
  const [rest, block] = pairs.partition(([key]) => names.has(key))
  const index = rest.findIndex(([key]) => key === target.at(-1)) + Number(after)
  const ordered = rest.slice(0, index).concat(block, rest.slice(index))
  if (pairs.equals(ordered)) return
  if (!List.isList(node)) return { config: write(config, parent, OrderedMap(ordered)), selection: moving }
  const selection = moving.map(path => [...parent, ordered.findIndex(([key]) => key === path.at(-1))])
  return { config: write(config, parent, ordered.map(([, value]) => value)), selection }
}
