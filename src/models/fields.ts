import { List, OrderedMap } from 'immutable'
import type { Board, Config } from './design'
import { entries, write, type Path } from './tree'
import { partInfo } from './objects'
import parameters from './parameters.json'

type Fields = Record<string, unknown>
const xy = [0, 0]
const anchor = { shift: xy }
const anchors = {
  ref: '',
  orient: 0,
  shift: xy,
  rotate: 0,
  affect: ['x', 'y'],
  resist: false,
  aggregate: { parts: [{ ref: '' }] },
}
const key = {
  width: 18,
  height: 18,
  padding: 'u',
  stagger: 0,
  spread: 'u',
  splay: 0,
  origin: xy,
  orient: 0,
  rotate: 0,
  shift: xy,
  adjust: anchor,
  autobind: 2,
  bind: [0, 0, 0, 0],
  name: '{{zone.name}}_{{colrow}}',
  colrow: '{{col.name}}_{{row}}',
  skip: false,
  asym: 'both',
  mirror: {},
  tags: ['key'],
  column_net: 'GND',
  row_net: 'GND',
  key_net: 'GND',
  column_mark: '',
  footprints: {},
}
const layout = { key: {}, mirror: 0, rotate: 0 }
const placement = { where: true, adjust: anchor, asym: 'source' }
const shapes: Record<string, Fields> = {
  rectangle: { size: [18, 18], corner: 1, bevel: 0 },
  circle: { radius: 5 },
  hull: { concavity: 50, extend: true, symmetric: true },
  polygon: {},
  outline: { origin: xy },
}

export function editable(config: Config, path: Path) {
  const current = config.getIn(path)
  if (
    typeof current === 'string' &&
    path.length === 3 &&
    ['cases', 'outlines'].includes(String(path[0]))
  )
    return write(config, path, partInfo(current))
  return config
}

function pointFields(path: Path): Fields {
  if (path.length === 1) return layout
  if (path.length === 3 && path[1] === 'zones') return { ...layout, anchor }
  if (path.at(-2) === 'columns') return { key: {} }
  if (path.at(-1) === 'footprints')
    return {
      choc: {
        type: 'choc',
        nets: { from: 'GND', to: '{{key_net}}' },
        params: {},
      },
    }
  if (path.at(-1) === 'params')
    return { keycaps: true, reverse: false, hotswap: true, model: false }
  if (path.at(-1) === 'mirror')
    return { ...key, distance: 20, ref: '', shift: xy }
  if (path.at(-1) === 'key' || path.at(-2) === 'rows') return key
  return {}
}

function outlineFields(config: Config, path: Path): Fields {
  if (path.length !== 3) return {}
  const what = String(config.getIn([...path, 'what'], 'outline'))
  return {
    ...shapes[what],
    ...placement,
    operation: 'add',
    bound: false,
    fillet: 0,
    expand: 0,
    scale: 1,
    joints: 0,
  }
}

function pcbFields(config: Config, path: Path): Fields {
  if (path.length === 2)
    return { template: 'kicad8', references: true, params: {} }
  if (path[2] === 'outlines') return { layer: 'Edge.Cuts' }
  if (path.length === 4) return { ...placement, params: {} }
  if (!path.includes('params')) return {}
  const type = config.getIn([
    ...path.slice(0, 4),
    'what',
  ]) as keyof typeof parameters
  return { ...parameters[type], mirror: {} }
}

function additions(config: Config, path: Path): Fields {
  const last = path.at(-1)
  if (last === 'aggregate') return { method: 'average', parts: [{ ref: '' }] }
  if (
    ['anchor', 'adjust', 'where'].includes(String(last)) ||
    (typeof last === 'number' && path.length > 3)
  )
    return anchors
  if (last === 'mirror' && [2, 4].includes(path.length))
    return { ...anchors, distance: 0 }
  if (path[0] === 'points') return pointFields(path)
  if (path[0] === 'outlines') return outlineFields(config, path)
  if (path[0] === 'pcbs') return pcbFields(config, path)
  if (path[0] === 'meta')
    return { name: 'Keyboard', author: '', version: '1.0.0', engine: '4.3.0' }
  if (path[0] === 'cases')
    return {
      operation: 'add',
      extrude: 1.6,
      shift: [0, 0, 0],
      rotate: [0, 0, 0],
    }
  return {}
}

export function missing(config: Config, path: Path) {
  return Object.entries(additions(config, path)).filter(
    ([key]) => !config.hasIn([...path, key]),
  )
}

export function additional(
  config: Config,
  path: Path,
  key: string,
  board: Board,
) {
  const raw = additions(config, path)[key]
  const ref = board.keys.first()?.name ?? ''
  if (key === 'ref') return ref
  if (key === 'aggregate') return { parts: [{ ref }] }
  return raw
}

export function listAddition(config: Config, path: Path, board: Board) {
  const group = config.getIn(path)
  const previous = List.isList(group) ? group.last() : undefined
  if (path.at(-1) === 'points') return { ref: board.keys.first()!.name }
  if (['parts', 'anchor', 'adjust'].includes(String(path.at(-1))))
    return { shift: [0, 0] }
  if (previous != null) return previous
  return ''
}

export function options(config: Config, path: Path) {
  const leaf = path.at(-1)
  if (leaf === 'operation')
    return path[0] === 'cases'
      ? ['add', 'subtract', 'intersect']
      : ['add', 'subtract', 'intersect', 'stack']
  if (leaf === 'asym') return ['source', 'clone', 'both', 'left', 'right']
  if (leaf === 'side') return ['F', 'B']
  if (leaf === 'method') return ['average', 'intersect']
  if (leaf === 'outline' || (leaf === 'name' && path[0] === 'cases'))
    return entries(config.get('outlines')).map(([name]) => String(name))
  if (leaf === 'name' && path[0] === 'outlines')
    return entries(config.get('outlines'))
      .map(([name]) => String(name))
      .slice(
        0,
        entries(config.get('outlines')).findIndex(([name]) => name === path[1]),
      )
  return []
}

export function renameNode(config: Config, path: Path, name: string) {
  const parent = path.slice(0, -1)
  const old = path.at(-1)
  const node = config.getIn(parent)
  if (!OrderedMap.isOrderedMap(node) || typeof old !== 'string')
    throw Error('Select a named object')
  if (
    !name ||
    name.includes('.') ||
    ['__proto__', 'constructor'].includes(name)
  )
    throw Error('Use a nonempty name without dots')
  if (node.has(name)) throw Error('Name already exists')
  return write(
    config,
    parent,
    node.mapKeys((k) => (k === old ? name : k)),
  )
}

export function scalar(value: string, previous: unknown, path: Path) {
  if (typeof previous === 'string' && path.includes('params')) return value
  if (
    path[0] === 'meta' ||
    ['name', 'ref', 'tags', 'where', 'type', 'text'].includes(
      String(path.at(-1)),
    )
  )
    return value
  if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value)) return Number(value)
  return value
}

export function conversions(path: Path, value: unknown) {
  const leaf = String(path.at(-1))
  if (leaf === 'where')
    return {
      all: 'All points',
      filter: 'Filter',
      filters: 'Filter list',
      anchor: 'Anchor',
    }
  if (leaf === 'mirror' && path.length <= 4)
    return { number: 'Axis', axis: 'By reference' }
  if (leaf === 'tags') return { tags: 'Tag list', map: 'Named tags' }
  if (leaf === 'bind' && !List.isList(value)) return { list: 'Four sides' }
  if (leaf === 'size' && !List.isList(value)) return { pair: 'Width × height' }
  if (value == null) return { map: 'Object', text: 'Value', list: 'List' }
  return {}
}
