import { groups, items, workspaces, type Item, type Workspace } from './objects'
import { List, Map, OrderedSet, Set } from 'immutable'
import { editableKeys, keyPath, type Board, type Config } from './design'
import { depth, groupSelection } from './hierarchy'
import { entries, write, type Path } from './tree'
import { samePath } from './shapes'
import { reviseSelection, type SelectionMode } from './marquee'
import { isHidden } from './visibility'

export const keyboardPath: Path = ['keyboard']
export const keyboardId = JSON.stringify(keyboardPath)

export type TreeRow = Readonly<{
  path: Path
  label: string
  detail: string
  depth: number
  branch: boolean
  expanded: boolean
  selected: boolean
  active: boolean
  inherited: boolean
  hidden: boolean
  hiddenHere: boolean
  faded: boolean
  fadedHere: boolean
  outlined: boolean
  outlinedHere: boolean
}>

function columnLayerPath(path: Path): Path {
  if (path[5] === 'key') return path.slice(0, 6)
  if (path[5] === 'rows' && path.length >= 7) return path.slice(0, 7)
  return path.slice(0, 5)
}

function pointPath(path: Path): Path {
  if (['key', 'mirror'].includes(String(path[1]))) return path.slice(0, 2)
  if (path[1] !== 'zones' || path.length < 3) return ['points']
  if (['key', 'mirror'].includes(String(path[3]))) return path.slice(0, 4)
  if (path.length < 5) return path.slice(0, 3)
  if (path[3] === 'columns') return columnLayerPath(path)
  return path.slice(0, path[3] === 'rows' ? 5 : 3)
}

export function layerPath(path: Path): Path {
  switch (path[0]) {
    case 'keyboard':
      return keyboardPath
    case 'points':
      return pointPath(path)
    case 'pcbs':
      return path.slice(
        0,
        ['footprints', 'outlines'].includes(String(path[2])) && path.length >= 4
          ? 4
          : 2,
      )
    case 'cases':
    case 'outlines':
      return path.slice(0, 3)
    default:
      return []
  }
}

export function layerSelection(board: Board, paths: List<Path>, focus: Path) {
  const keys = editableKeys(board.keys)
  const level = depth(focus)
  const nodes = paths.flatMap((path) => {
    if (path[0] !== 'keys') {
      const layer = layerPath(path)
      return layer.length ? [layer] : []
    }
    const key = keys.find((k) => k.name === path[1])
    if (!key) return []
    const keyLayer = keyPath(key)
    const complete =
      level < keyLayer.length &&
      groupSelection(board, key, focus).every((member) =>
        paths.some((item) => samePath(member, item)),
      )
    return [complete ? keyLayer.slice(0, level) : keyLayer]
  })
  return reviseSelection(List<Path>(), nodes.reverse(), 'replace').reverse()
}

export function treeChoice(
  selection: List<Path>,
  path: Path,
  mode: SelectionMode,
) {
  if (mode !== 'add') return reviseSelection(selection, [path], mode)
  if (path[0] === 'keyboard') return List([path])
  return selection
    .filterNot((p) => p[0] === 'keyboard' || samePath(p, path))
    .push(path)
}

export function ancestorIds(selection: List<Path>) {
  const layers = selection.filterNot((path) => path[0] === 'keyboard')
  return Set(
    layers.flatMap((p) =>
      p.slice(1).map((_, i) => JSON.stringify(p.slice(0, i + 1))),
    ),
  ).union(layers.isEmpty() ? [] : [keyboardId])
}

function withInherited(config: Config, board: Board) {
  return editableKeys(board.keys).reduce((result, key) => {
    const path = keyPath(key)
    return result.hasIn(path) ? result : write(result, path, null)
  }, config)
}

type Layer = Item & { detail?: string }

function keyDefaults(config: Config, parent: Path): Layer[] {
  const path = [...parent, 'key']
  return config.hasIn(path) ? [{ path, label: 'key', detail: 'Defaults' }] : []
}

function pointZone(config: Config, path: Path): Layer[] {
  const children = items(config, path).filter((item) => item.path.length === 5)
  const mirror = [...path, 'mirror']
  return [
    ...keyDefaults(config, path),
    ...children.map((item) => ({
      ...item,
      label: String(item.path[4]),
      detail: item.path[3] === 'rows' ? 'Row' : 'Column',
    })),
    ...(config.hasIn(mirror) ? [{ path: mirror, label: 'Mirror' }] : []),
  ]
}

function pointColumn(config: Config, path: Path): Layer[] {
  const zone = path.slice(0, 3)
  const rows = [
    ...entries(config.getIn([...zone, 'rows'])),
    ...entries(config.getIn([...path, 'rows'])),
  ]
  const members = OrderedSet(rows.map(([row]) => row))
    .map((row) => {
      const target = [...path, 'rows', row]
      const skipped = config.getIn(
        [...target, 'skip'],
        config.getIn([...zone, 'rows', row, 'skip']),
      )
      return {
        path: target,
        label: String(row),
        detail: skipped ? 'Skipped' : '',
      }
    })
    .toArray()
  return [...keyDefaults(config, path), ...members]
}

function pointLayers(config: Config, path: Path): Layer[] {
  if (path.length === 1) {
    const mirror = ['points', 'mirror']
    return [
      ...keyDefaults(config, path),
      ...groups(config, 'points'),
      ...(config.hasIn(mirror) ? [{ path: mirror, label: 'Mirror' }] : []),
    ]
  }
  if (path[1] !== 'zones') return []
  if (path.length === 3) return pointZone(config, path)
  if (path[3] === 'columns' && path.length === 5)
    return pointColumn(config, path)
  return []
}

function layers(config: Config, path: Path): Layer[] {
  const area = path[0] as Workspace
  if (!area) return [{ path: keyboardPath, label: 'Keyboard' }]
  if (path[0] === 'keyboard')
    return (['points', 'outlines', 'pcbs', 'cases'] as const).map((a) => ({
      path: [a],
      label: workspaces[a],
    }))
  if (area === 'points') return pointLayers(config, path)
  if (path.length === 1) return groups(config, area)
  if (path.length !== 2) return []
  return items(config, path).map((item) => {
    if (area === 'cases') return { ...item, detail: 'Extrusion' }
    if (area !== 'pcbs' || item.path[2] === 'outlines') return item
    const kind = String(config.getIn([...item.path, 'what']) ?? '')
      .split('/')
      .at(-1)
    return { ...item, detail: kind }
  })
}

export function pointPaintOrder(config: Config, board: Board) {
  const effective = withInherited(config, board)
  function descendants(parent: Path): string[] {
    if (parent.length === 7) return [JSON.stringify(parent)]
    return layers(effective, parent).flatMap(({ path }) => descendants(path))
  }
  const ids = descendants(['points'])
  const order = Map(ids.map((id, index) => [id, index] as const))
  return board.keys
    .sortBy((key) => order.get(JSON.stringify(keyPath(key)), ids.length))
    .reverse()
}

export function underscoreLayerIds(config: Config, board: Board) {
  const effective = withInherited(config, board)
  function visit(parent: Path): string[] {
    return layers(effective, parent).flatMap(({ path }) => {
      const children = visit(path)
      return String(path.at(-1)).startsWith('_')
        ? [JSON.stringify(path), ...children]
        : children
    })
  }
  return Set(visit([]))
}

function pointRowDetail(config: Config, path: Path, inherited: boolean) {
  if (path[0] !== 'points' || path.length !== 7) return ''
  if (!inherited) return 'Key'
  return config.hasIn([...path.slice(0, 3), 'rows', path[6]])
    ? 'Inherited'
    : 'Generated'
}

export function treeRows(
  config: Config,
  board: Board,
  selection: List<Path>,
  expanded: Set<string>,
  hidden = Set<string>(),
  faded = Set<string>(),
  outlined = Set<string>(),
) {
  const marked = Set(selection.map((p) => JSON.stringify(p)))
  const helpers = board.keys
    .filter((key) => key.helper)
    .map((key) => JSON.stringify(keyPath(key)))
    .toSet()
  const active = JSON.stringify(selection.last())
  const effective = withInherited(config, board)
  function visit(children: Layer[], depth: number): TreeRow[] {
    return children.flatMap(({ path, label, detail = '' }) => {
      const id = JSON.stringify(path)
      const nodes = layers(effective, path)
      const branch = nodes.length > 0
      const inherited = path.length > 1 && !config.hasIn(path)
      const row = {
        path,
        label,
        detail: helpers.has(id)
          ? 'Helper'
          : detail || pointRowDetail(config, path, inherited),
        depth,
        branch,
        expanded: branch && expanded.has(id),
        selected: marked.has(id),
        active: id === active,
        inherited,
        hidden: isHidden(hidden, path),
        hiddenHere: hidden.has(id),
        faded: isHidden(faded, path),
        fadedHere: faded.has(id),
        outlined: isHidden(outlined, path),
        outlinedHere: outlined.has(id),
      }
      return row.expanded ? [row, ...visit(nodes, depth + 1)] : [row]
    })
  }
  return List(visit(layers(effective, []), 0))
}

type Navigation = Readonly<{ action: 'focus' | 'toggle'; path: Path }>

function focus(row?: TreeRow): Navigation | undefined {
  return row && { action: 'focus', path: row.path }
}

function branchNavigation(
  rows: List<TreeRow>,
  row: TreeRow,
  index: number,
  direction: string,
): Navigation | undefined {
  if (direction === 'ArrowRight') {
    if (!row.branch) return
    return row.expanded
      ? focus(rows.get(index + 1))
      : { action: 'toggle', path: row.path }
  }
  if (row.expanded) return { action: 'toggle', path: row.path }
  return focus(
    rows
      .slice(0, index)
      .findLast((candidate) => candidate.depth === row.depth - 1),
  )
}

export function layerNavigation(
  rows: List<TreeRow>,
  path: Path,
  key: string,
): Navigation | undefined {
  const index = rows.findIndex((row) => samePath(row.path, path))
  const row = rows.get(index)
  if (!row || index < 0) return
  switch (key) {
    case 'Home':
      return focus(rows.first())
    case 'End':
      return focus(rows.last())
    case 'ArrowUp':
      return focus(rows.slice(0, index).last())
    case 'ArrowDown':
      return focus(rows.get(index + 1))
    case 'ArrowRight':
    case 'ArrowLeft':
      return branchNavigation(rows, row, index, key)
  }
}
