import { List, OrderedMap } from 'immutable'
import type { Board, Config } from './design'
import { entries, write, type Path } from './tree'
import { caseSources, partInfo, previousGroups } from './objects'
import { libraryOutlines, pcbTemplates, svgOutlineSettings } from './catalog'
import { footprintDefaults, isFootprintPath } from './pcb'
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
  svg: svgOutlineSettings,
  ...Object.fromEntries(Object.keys(libraryOutlines).map((what) => [what, svgOutlineSettings])),
}

export function editable(config: Config, path: Path, resolved?: Config) {
  const area = path[0]
  if (area === 'pcbs') return explicitPcbTemplate(config, path, resolved)
  if (path.length !== 3 || !['cases', 'outlines'].includes(String(area))) return config
  const current = config.getIn(path)
  if (typeof current === 'string') {
    const cases = area === 'cases' ? previousGroups(config, path) : []
    return write(config, path, partInfo(current, cases))
  }
  if (area === 'cases') return explicitCaseSource(config, path, current, resolved)
  return config
}

function allowsDefault(current: unknown, resolved: Config | undefined, path: Path, property: string): current is Config {
  return OrderedMap.isOrderedMap(current) && !current.has('$extends')
    && !resolved?.hasIn([...path, property])
}

function explicitPcbTemplate(config: Config, path: Path, resolved?: Config) {
  const current = config.getIn(path)
  if (path.length === 2 && allowsDefault(current, resolved, path, 'template') && !current.get('template'))
    return write(config, [...path, 'template'], 'kicad5')
  return config
}

function explicitCaseSource(config: Config, path: Path, current: unknown, resolved?: Config) {
  if (allowsDefault(current, resolved, path, 'what') && !current.has('what'))
    return write(config, [...path, 'what'], 'outline')
  return config
}

function pointFields(path: Path): Fields {
  if (path.length === 1) return layout
  if (path.length === 3 && path[1] === 'zones') return { ...layout, anchor: {} }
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

function outlineFields(config: Config, path: Path, resolved?: Config): Fields {
  if (path.length !== 3) return {}
  const key = [...path, 'what']
  const what = String(config.getIn(key) ?? resolved?.getIn(key) ?? 'outline')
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

function footprintParameters(config: Config, path: Path): Fields {
  if (!isFootprintPath(path) || path.length !== 4) return {}
  const type = String(config.getIn([...path, 'what']))
  return (parameters as Record<string, Fields>)[type] ?? {}
}

export function footprintFlags(config: Config, path: Path, resolved?: Config) {
  return Object.entries(footprintParameters(config, path)).flatMap(([name, fallback]) => {
    if (typeof fallback !== 'boolean') return []
    const field = [...path, 'params', name]
    const value = config.getIn(field) ?? resolved?.getIn(field) ?? fallback
    return typeof value === 'boolean' ? [{ name, field, value, fallback }] : []
  })
}

export function controllerPins(config: Config, path: Path) {
  const params = footprintParameters(config, path)
  return Object.keys(params).filter(name => Object.hasOwn(params, name + '_label'))
}

export function labelAssignedPins(config: Config, path: Path) {
  const params = [...path, 'params']
  return controllerPins(config, path).reduce((next, pin) => {
    const label = [...params, pin + '_label']
    if (!config.hasIn([...params, pin]) || config.hasIn(label)) return next
    return write(next, label, pin)
  }, config)
}

function pcbFields(config: Config, path: Path): Fields {
  if (path.length === 2) return { template: 'kicad5', references: true, params: {} }
  if (path[2] === 'outlines') return { layer: 'Edge.Cuts' }
  if (!isFootprintPath(path)) return {}
  if (path.length === 4) return { ...placement, params: {} }
  const suffix = path.slice(4).join('.')
  if (suffix !== 'params' && suffix !== 'params.mirror') return {}
  const type = String(config.getIn([...path.slice(0, 4), 'what']))
  return {
    ...(parameters as Record<string, Fields>)[type],
    ...footprintDefaults[type],
    ...(suffix === 'params' ? { mirror: {} } : {}),
  }
}

function outlineSegment(path: Path) {
  return path[0] === 'outlines' && path[3] === 'segments' && typeof path[4] === 'number'
}

function segmentFields(config: Config, path: Path): Fields {
  return config.getIn([...path, 'type']) === 'bezier' ? { accuracy: 0.1 } : {}
}

function nestedFields(config: Config, path: Path): Fields | undefined {
  const last = path.at(-1)
  if (path.length === 5 && outlineSegment(path)) return segmentFields(config, path)
  if (last === 'aggregate') return { method: 'average', parts: [{ ref: '' }] }
  if (
    ['anchor', 'adjust', 'where'].includes(String(last)) ||
    (typeof last === 'number' && path.length > 3)
  )
    return anchors
  if (last === 'mirror' && [2, 4].includes(path.length))
    return { ...anchors, distance: 0 }
}

function additions(config: Config, path: Path, resolved?: Config): Fields {
  const nested = nestedFields(config, path)
  if (nested) return nested
  if (path[0] === 'points') return pointFields(path)
  if (path[0] === 'outlines') return outlineFields(config, path, resolved)
  if (path[0] === 'pcbs') return pcbFields(config, path)
  if (path[0] === 'meta')
    return { name: 'Keyboard', author: '', version: '1.0.0', engine: '4.3.0' }
  if (path[0] === 'cases') return caseFields(config, path, resolved)
  return {}
}

function caseFields(config: Config, path: Path, resolved?: Config): Fields {
  if (path.length !== 3) return {}
  const key = [...path, 'what']
  const what = config.getIn(key) ?? resolved?.getIn(key)
  return {
    operation: 'add',
    ...(what === 'case' ? {} : { extrude: 1.6 }),
    shift: [0, 0, 0],
    rotate: [0, 0, 0],
  }
}

export function missing(config: Config, path: Path, resolved?: Config) {
  return Object.entries(additions(config, path, resolved)).filter(
    ([key]) => !config.hasIn([...path, key]),
  )
}

export function additional(
  config: Config,
  path: Path,
  key: string,
  board: Board,
) {
  const raw = additions(config, path, board.resolved)[key]
  const ref = board.keys.first()?.name ?? ''
  if (key === 'ref') return ref
  if (key === 'aggregate') return { parts: [{ ref }] }
  return raw
}

export function polygonVertices(config: Config, path: Path) {
  if (path[0] !== 'outlines' || path.length !== 4 || path[3] !== 'points') return false
  if (config.getIn([...path.slice(0, 3), 'what']) !== 'polygon') return false
  const points = config.getIn(path)
  return List.isList(points) && points.every(point =>
    OrderedMap.isOrderedMap(point) && List.isList(point.get('shift')) &&
    typeof point.get('ref', '') === 'string',
  )
}

export function listAddition(config: Config, path: Path, board: Board) {
  const group = config.getIn(path)
  const previous = List.isList(group) ? group.last() : undefined
  if (polygonVertices(config, path)) return { shift: [4, 2] }
  if (path.at(-1) === 'points') return outlineSegment(path)
    ? { shift: [4, 2] }
    : { ref: board.keys.first()!.name }
  if (['parts', 'anchor', 'adjust'].includes(String(path.at(-1))))
    return { shift: [0, 0] }
  if (previous != null) return previous
  return ''
}

const propertyChoices: ReadonlyMap<string, readonly string[]> = new Map([
  ['asym', ['source', 'clone', 'both', 'left', 'right']],
  ['side', ['F', 'B']],
  ['method', ['average', 'intersect']],
])

export function options(config: Config, path: Path, resolved?: Config): readonly string[] {
  const leaf = path.at(-1)
  if (leaf === 'operation')
    return path[0] === 'cases'
      ? ['add', 'subtract', 'intersect']
      : ['add', 'subtract', 'intersect', 'stack']
  if (path[0] === 'pcbs') return pcbOptions(config, path)
  if (path[0] === 'cases' && path.length === 4) return caseOptions(config, path, resolved)
  if (path[0] === 'outlines') return outlineOptions(config, path)
  return propertyChoices.get(String(leaf)) ?? []
}

function outlineOptions(config: Config, path: Path): readonly string[] {
  const leaf = path.at(-1)
  if (leaf === 'name') return previousGroups(config, path)
  if (leaf === 'type' && path.length === 6 && outlineSegment(path))
    return ['line', 'arc', 's_curve', 'bezier']
  return propertyChoices.get(String(leaf)) ?? []
}

function pcbOptions(config: Config, path: Path): readonly string[] {
  const leaf = path.at(-1)
  if (leaf === 'template' && path.length === 3) return Object.keys(pcbTemplates)
  if (leaf === 'outline') return caseSources(config, path, 'outline')
  return propertyChoices.get(String(leaf)) ?? []
}

function caseOptions(config: Config, path: Path, resolved?: Config) {
  const part = path.slice(0, -1)
  const type = [...part, 'what']
  if (path.at(-1) === 'name')
    return caseSources(config, part, config.getIn(type) ?? resolved?.getIn(type))
  if (path.at(-1) === 'what')
    return ['outline', 'case'].filter((what) => caseSources(config, part, what).length)
  return []
}

export function writeProperty(config: Config, path: Path, value: unknown) {
  if (path[0] === 'cases' && path.length === 4 && path[3] === 'what')
    return writeCaseSource(config, path, value)
  const next = write(config, path, value)
  if (outlineSegment(path) && path.length === 6 && path[5] === 'type' && value !== 'bezier')
    return next.deleteIn([...path.slice(0, -1), 'accuracy'])
  return next
}

function writeCaseSource(config: Config, path: Path, value: unknown) {
  const part = path.slice(0, -1)
  const namePath = [...part, 'name']
  const choices = caseSources(config, part, value)
  const previous = String(config.getIn(namePath))
  const name = choices.includes(previous) ? previous : choices.at(-1)
  if (!name) throw Error('Choose a source for the case part.')
  const next = write(write(config, path, value), namePath, name)
  return value === 'case' ? next.deleteIn([...part, 'extrude']) : next
}

export function renameNode(config: Config, path: Path, name: string): Config {
  const parent = path.slice(0, -1)
  const old = path.at(-1)
  const node = config.getIn(parent)
  if (List.isList(node) && typeof old === 'number' && node.has(old)) {
    const named = OrderedMap(node.map((part, index) => ['part' + (index + 1), part] as const))
    const current = 'part' + (old + 1)
    const next = write(config, parent, named)
    return current === name ? next : renameNode(next, [...parent, current], name)
  }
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

export function isSvgPathText(path: Path) {
  return path[0] === 'outlines' && path[3] === 'paths' && path.length <= 5
}

export function scalar(value: string, previous: unknown, path: Path) {
  if (isSvgPathText(path) || (typeof previous === 'string' && path.includes('params'))) return value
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
  return dimensionConversions(leaf, value)
}

function dimensionConversions(leaf: string, value: unknown) {
  if (leaf === 'bind') return List.isList(value) ? { uniform: 'All sides equal' } : { margins: 'Four sides' }
  if (leaf === 'size') return List.isList(value) ? { uniform: 'Square' } : { pair: 'Width × height' }
  if (leaf === 'paths' && typeof value === 'string') return { pathList: 'Path list' }
  if (value == null) return { map: 'Object', text: 'Value', list: 'List' }
  return {}
}
