import { List, OrderedMap } from 'immutable'
import type { Config, Board } from './design'
import { entries, unique, write, type Path } from './tree'
import { footprintDefaults } from './pcb'
import { libraryOutlines } from './catalog'

export const workspaces = {
  keys: 'Keys',
  points: 'Points',
  outlines: 'Outlines',
  pcbs: 'PCBs',
  cases: 'Cases',
  units: 'Units',
  meta: 'Meta',
}
export type Workspace = keyof typeof workspaces
export type Item = { path: Path; label: string }
export type Change = { config: Config; path: Path }

const operations: Readonly<Record<string, string>> = {
  '+': 'add',
  '-': 'subtract',
  '~': 'intersect',
  '^': 'stack',
}

export function previousGroups(config: Config, path: Path) {
  const names = entries(config.get(String(path[0]))).map(([name]) => String(name))
  const index = names.indexOf(String(path[1]))
  return index < 0 ? [] : names.slice(0, index)
}

export function caseSources(config: Config, path: Path, what: unknown) {
  return what === 'case'
    ? previousGroups(config, path)
    : entries(config.get('outlines')).map(([name]) => String(name))
}

export function partInfo(value: unknown, cases: readonly string[]) {
  if (typeof value !== 'string') return value
  const operation = operations[value[0]]
  const name = operation ? value.slice(1) : value
  return OrderedMap({
    what: cases.includes(name) ? 'case' : 'outline',
    name,
    operation: operation ?? 'add',
  })
}

function partLabel(value: unknown, cases: readonly string[]) {
  const part = partInfo(value, cases)
  if (!OrderedMap.isOrderedMap(part)) return 'Part'
  const what = String(part.get('what', 'outline'))
  return [part.get('operation'), part.get('name', what)]
    .filter(Boolean)
    .join(' · ')
}

export function items(config: Config, path: Path): Item[] {
  const [area, name] = path
  if (area === 'points') return pointItems(config, path)
  if (area === 'pcbs')
    return ['footprints', 'outlines'].flatMap((group) =>
      entries(config.getIn([area, name, group])).map(([key]) => ({
        path: [area, name, group, key],
        label: group === 'outlines' ? 'Edge · ' + key : String(key),
      })),
    )
  const cases = area === 'cases' ? previousGroups(config, path) : []
  return entries(config.getIn([area, name])).map(([key, value]) => ({
    path: [area, name, key],
    label: (typeof key === 'number' ? key + 1 : key) + ' · ' + partLabel(value, cases),
  }))
}

function pointItems(config: Config, path: Path): Item[] {
  const zone = path.slice(0, 3)
  if (zone.length !== 3) return []
  const children = (base: Path, group: string) =>
    entries(config.getIn([...base, group])).map(([name]) => [
      ...base,
      group,
      name,
    ])
  const columns = children(zone, 'columns')
  const columnItems = columns.flatMap((col) => [
    { path: col, label: 'Column · ' + col[4] },
    ...children(col, 'rows').map((row) => ({
      path: row,
      label: col[4] + ' / ' + row[6],
    })),
  ])
  return [
    ...children(zone, 'rows').map((row) => ({
      path: row,
      label: 'Row · ' + row[4],
    })),
    ...columnItems,
  ]
}

export function groups(config: Config, area: Workspace): Item[] {
  const base = area === 'points' ? ['points', 'zones'] : [area]
  if (['units', 'meta', 'keys'].includes(area)) return []
  return entries(config.getIn(base)).map(([name]) => ({
    path: [...base, name],
    label: String(name),
  }))
}

export function workspacePath(config: Config, area: Workspace): Path {
  if (area === 'keys') return []
  const options = groups(config, area)
  const target = options.find((o) => !o.label.startsWith('_')) ?? options[0]
  if (!target) return [area]
  if (area === 'points') return target.path
  return items(config, target.path)[0]?.path ?? target.path
}

function newOutline(config: Config, board: Board): Change {
  const path = ['outlines', unique(config.get('outlines'), 'outline'), 0]
  const key = board.keys.first()
  const width = Math.max(1, key?.width ?? 18)
  const height = Math.max(1, key?.height ?? 18)
  return {
    path,
    config: write(config, path, {
      what: 'rectangle',
      where: true,
      size: [width, height],
      corner: Math.min(1, width / 4, height / 4),
    }),
  }
}

function outlineSource(config: Config, board: Board) {
  const source =
    groups(config, 'outlines').findLast((o) => !o.label.startsWith('_')) ??
    groups(config, 'outlines')[0]
  if (source) return { config, name: source.label }
  const change = newOutline(config, board)
  return { config: change.config, name: String(change.path[1]) }
}

function newCase(
  config: Config,
  board: Board,
  path: Path,
  create: boolean,
): Change {
  const source = outlineSource(config, board)
  const name = create ? unique(config.get('cases'), 'case') : path[1]
  return appendPart(source.config, ['cases', name], {
    what: 'outline',
    name: source.name,
    extrude: 1.6,
  })
}

function addCaseReference(config: Config, path: Path) {
  const name = previousGroups(config, path).at(-1)
  if (!name) throw Error('Create a second case to reference an earlier case.')
  return appendPart(config, path.slice(0, 2), { what: 'case', name })
}

export function appendPart(config: Config, group: Path, part: unknown): Change {
  const parts = config.getIn(group)
  const index = OrderedMap.isOrderedMap(parts)
    ? unique(parts, 'part')
    : entries(parts).length
  const path = [...group, index]
  return { config: write(config, path, part), path }
}

function addPcb(config: Config): Change {
  const path = ['pcbs', unique(config.get('pcbs'), 'board')]
  return {
    config: write(config, path, { template: 'kicad8', footprints: {} }),
    path,
  }
}

function pcbPart(
  config: Config,
  board: Board,
  path: Path,
  kind: string,
): Change {
  const base = path.slice(0, 2)
  const group = [...base, kind === 'edge' ? 'outlines' : 'footprints']
  if (kind === 'edge') {
    const source = outlineSource(config, board)
    return appendPart(source.config, group, {
      outline: source.name,
      layer: 'Edge.Cuts',
    })
  }
  const params = footprintDefaults[kind]
  if (!Object.hasOwn(footprintDefaults, kind)) throw Error('Choose a footprint')
  const key = board.keys.first()
  const node = config.getIn(group)
  const index = List.isList(node)
    ? node.size
    : unique(node, kind.split('/').at(-1)!)
  const target = [...group, index]
  return {
    config: write(config, target, {
      what: kind,
      where: key ? { ref: key.name } : {},
      params,
    }),
    path: target,
  }
}

function defaultOutlinePart(board: Board, what: string) {
  const first = board.keys.first()
  const where = { shift: [first?.x ?? 0, first?.y ?? 0] }
  if (Object.hasOwn(libraryOutlines, what)) return { what, where }
  if (what === 'rectangle') return { what, where, size: [22, 18], corner: 1 }
  if (what === 'circle') return { what, where, radius: 6 }
  if (what === 'svg')
    return { what, where, paths: ['M -8 -8 H 8 V 8 H -8 Z'] }
  if (what === 'hull')
    return {
      what,
      points: board.keys.map((k) => k.name).toArray(),
      concavity: 50,
      symmetric: board.keys.size >= 3,
    }
  const points = [
    [-12, -12],
    [24, 0],
    [0, 24],
    [-24, 0],
  ].map((shift) => ({ shift }))
  return what === 'path'
    ? { what, where, segments: [{ type: 'line', points }] }
    : { what, where, points }
}

function newPart(config: Config, board: Board, path: Path, kind: string) {
  const group = path.slice(0, 2)
  if (kind === 'keycaps')
    return appendPart(config, group, {
      what: 'rectangle',
      where: true,
      size: 18,
      corner: 1,
    })
  if (kind !== 'outline') return appendPart(config, group, defaultOutlinePart(board, kind))
  const source = previousGroups(config, group).at(-1)
  if (!source)
    throw Error('Create a second outline to reference an earlier outline.')
  return appendPart(config, group, {
    what: 'outline',
    name: source,
    operation: 'add',
  })
}

export function startOutline(config: Config, board: Board, name: string, kind: string): Change {
  const group = ['outlines', name || unique(config.get('outlines'), 'outline')]
  if (name.includes('.') || config.hasIn(group)) throw Error('Choose a new outline name without dots.')
  const base = write(config, group, [])
  const part = newPart(base, board, group, kind)
  if (kind !== 'polygon') return part
  return { ...part, config: part.config.deleteIn([...part.path, 'where']) }
}

export function create(
  config: Config,
  board: Board,
  path: Path,
  kind: string,
): Change {
  if (kind === 'new-outline') return newOutline(config, board)
  if (kind === 'new-pcb') return addPcb(config)
  if (kind === 'case-reference') return addCaseReference(config, path)
  if (path[0] === 'cases')
    return newCase(config, board, path, kind === 'new-case')
  if (path[0] === 'pcbs') return pcbPart(config, board, path, kind)
  return newPart(config, board, path, kind)
}

export function reorder(config: Config, path: Path, direction: number) {
  const parent = path.slice(0, -1)
  const node = config.getIn(parent)
  const pairs = List(entries(node))
  const index = pairs.findIndex(([key]) => key === path.at(-1))
  const next = index + direction
  if (index < 0 || next < 0 || next >= pairs.size)
    throw Error('Already at the edge')
  const moved = pairs.delete(index).insert(next, pairs.get(index)!)
  if (List.isList(node))
    return {
      config: write(
        config,
        parent,
        moved.map(([, v]) => v),
      ),
      path: [...parent, next],
    }
  return { config: write(config, parent, OrderedMap(moved)), path }
}
