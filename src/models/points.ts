import { List, OrderedMap, OrderedSet } from 'immutable'
import { editableKeys, keyPath, type Board, type Config, type Key } from './design'
import { transformKey } from './edit'
import { keysFrame, type Vector } from './transform'
import { entries, isKeyDefaults, unique, write, type Path } from './tree'

export type Pose = Vector & { r: number }
export type PointChange = Readonly<{ config: Config, path: Path }>
export type ColumnField = 'spread' | 'stagger' | 'splay'
export const pointActions = ['zone', 'point', 'anchor', 'mirror', 'spread', 'stagger', 'splay', 'tags', 'bind'] as const
export type PointAction = typeof pointActions[number]
export type MetadataField = 'tags' | 'bind'

export function isMetadataField(action?: PointAction): action is MetadataField {
  return action === 'tags' || action === 'bind'
}

export type PointHandle = 'move' | 'rotate' | 'mirror' | ColumnField
export type PointDrag = Readonly<{
  kind: PointHandle
  pointerId: number
  start: Vector
  end: Vector
  pivot: Vector
  scale: number
}>
type Group = { scope: 'all' | 'zone' | 'column' | 'row' | 'key', path: Path, zone?: string, column?: string, row?: string }

export function pointAction(value: string) {
  return pointActions.find(action => value === 'points-' + action)
}

export function dragSpin({ pivot, start, end }: PointDrag) {
  const a = Math.atan2(start.y - pivot.y, start.x - pivot.x)
  const b = Math.atan2(end.y - pivot.y, end.x - pivot.x)
  return ((b - a) * 180 / Math.PI + 540) % 360 - 180
}

export function rotation(point: Vector, degrees: number): Vector {
  const angle = degrees * Math.PI / 180
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  return { x: point.x * c - point.y * s, y: point.x * s + point.y * c }
}

const round = (value: number) => Math.round(value * 100000) / 100000
const coordinates = ({ x, y }: Vector) => List([round(x), round(y)])
const zonePath = (zone: string) => ['points', 'zones', zone]
const globalRotation = (board: Board) => board.rotations.get('') ?? 0
const zoneRotation = (board: Board, zone: string) => globalRotation(board) + (board.rotations.get(zone) ?? 0)

export function pointGroup(path: Path): Group {
  const [, zones, zone, collection, member] = path
  if (zones !== 'zones' || typeof zone !== 'string') return { scope: 'all', path: ['points'] }
  if (collection === 'rows' && typeof member === 'string')
    return { scope: 'row', path: path.slice(0, 5), zone, row: member }
  if (collection !== 'columns' || typeof member !== 'string')
    return { scope: 'zone', path: zonePath(zone), zone }
  return columnGroup(path, zone, member)
}

function columnGroup(path: Path, zone: string, column: string): Group {
  const row = path[6]
  if (path[5] !== 'rows' || typeof row !== 'string')
    return { scope: 'column', path: path.slice(0, 5), zone, column }
  return { scope: 'key', path: path.slice(0, 7), zone, column, row }
}

export function groupKeys(board: Board, path: Path) {
  const { scope, zone, column, row } = pointGroup(path)
  if (scope === 'all' || isKeyDefaults(path)) return List<Key>()
  return editableKeys(board.keys).filter(key => key.zone === zone &&
    (column === undefined || column === key.column) && (row === undefined || row === key.row))
}

export function anchorPose(board: Board, zone: string): Pose | undefined {
  const anchor = board.anchors.get(zone)
  if (anchor) return { ...rotation(anchor, zoneRotation(board, zone)), r: anchor.r + zoneRotation(board, zone) }
}

export function groupPivot(board: Board, path: Path): Vector | undefined {
  const group = pointGroup(path)
  if (group.scope === 'zone' && group.zone) {
    const anchor = anchorPose(board, group.zone)
    if (anchor) return anchor
  }
  return keysFrame(groupKeys(board, path))
}

function selectedGroups(path: Path, selection: List<Path>) {
  const groups = selection
    .filter(item => item[0] === 'points' && !isKeyDefaults(item))
    .map(pointGroup)
    .filter(group => group.scope !== 'all')
  if (groups.isEmpty()) return isKeyDefaults(path) ? List<Group>() : List([pointGroup(path)])
  return groups.groupBy(group => List(group.path)).valueSeq().map(entries => entries.first()!).toList()
}

export function pointSelectionKeys(board: Board, path: Path, selection: List<Path>) {
  const keys = selectedGroups(path, selection).flatMap(group => groupKeys(board, group.path))
  return keys.groupBy(key => List(keyPath(key))).valueSeq().map(matches =>
    matches.find(key => !key.mirrored) ?? matches.first()!,
  ).toList()
}

export function pointSelectionPivot(board: Board, path: Path, selection: List<Path>): Vector | undefined {
  const groups = selectedGroups(path, selection)
  return groups.size === 1
    ? groupPivot(board, groups.first()!.path)
    : keysFrame(pointSelectionKeys(board, path, selection))
}

function validName(name: string) {
  if (!name || name.includes('.') || ['__proto__', 'constructor'].includes(name))
    throw Error('Use nonempty names without dots.')
  return name
}

function namedMembers(input: string, fallback: string, padding?: string) {
  const names = (input.trim() || fallback).split(',').map(name => validName(name.trim()))
  if (OrderedSet(names).size !== names.length) throw Error('Use distinct names within each list.')
  const value = padding ? OrderedMap({ padding }) : OrderedMap()
  return OrderedMap(names.map(name => [name, value] as const))
}

function zoneMembers(fields: OrderedMap<string, string>) {
  const layout = fields.get('layout')
  if (layout === 'single') return {}
  const spread = fields.get('spread', '').trim()
  const members = namedMembers(fields.get('columns', ''), 'column1')
  const columns = members.map((column, name) =>
    spread && name !== members.keySeq().first() ? column.set('key', OrderedMap({ spread })) : column,
  )
  if (layout === 'columns') return { columns }
  const rows = namedMembers(fields.get('rows', ''), 'row1', fields.get('padding', '').trim())
  return { columns, rows }
}

function standalonePoint(fields: OrderedMap<string, string>, anchor: object) {
  const tags = fields.get('pointTags', '').split(',').map(tag => tag.trim()).filter(Boolean)
  const point = { anchor: {}, ...anchor }
  return tags.length ? { ...point, key: { tags } } : point
}

export function createPointZone(
  config: Config, board: Board, position: Vector | undefined, individual: boolean,
  fields = OrderedMap<string, string>(),
): PointChange {
  const zones = config.getIn(['points', 'zones'])
  const name = fields.get(individual ? 'pointName' : 'name', '').trim() || unique(zones, individual ? 'point' : 'zone')
  const path = zonePath(validName(name))
  if (config.hasIn(path)) throw Error('A zone with this name already exists.')
  const anchor = position ? { anchor: { shift: coordinates(rotation(position, -globalRotation(board))) } } : {}
  const value = individual ? standalonePoint(fields, anchor) : { ...anchor, ...zoneMembers(fields) }
  return { config: write(config, path, value), path }
}

export function layoutOrigin(config: Config, path: Path) {
  const sources = [path, path.slice(0, 3), ['points']]
  const pair = sources.map(parent => config.getIn([...parent, 'key', 'origin'])).find(List.isList)
  return pair ?? List([0, 0])
}

export function columnRows(config: Config, path: Path) {
  const zone = path.slice(0, 3)
  const rows = [
    ...entries(config.getIn([...zone, 'rows'])),
    ...entries(config.getIn([...path, 'rows'])),
  ]
  const defaults = [['points'], zone, path].map(parent => [...parent, 'key', 'skip'])
  return OrderedSet(rows.map(([row]) => row)).map(row => {
    const target = [...path, 'rows', row]
    const sources = [...defaults, [...zone, 'rows', row, 'skip'], [...target, 'skip']]
    const skipped = sources.reduce<unknown>((value, source) => config.getIn(source) ?? value, false)
    return { path: target, label: String(row), skipped: !!skipped }
  }).toList()
}

export function layoutRows(config: Config, path: Path) {
  const columns = entries(config.getIn([...path, 'columns']))
  const groups = path.length === 5 ? [path] : columns.map(([name]) => [...path, 'columns', name])
  return List(groups).flatMap(group => columnRows(config, group))
}

export function bindingSides(raw: unknown) {
  if (!List.isList(raw)) return List([raw, raw, raw, raw])
  if (raw.size !== 2) return raw
  const [x, y] = raw
  return List([y, x, y, x])
}

export function onlyColumnRow(config: Config, path: Path, row: string) {
  const skipped = write(config, [...path, 'key', 'skip'], true)
  return columnRows(skipped, path).reduce((next, member) => {
    if (member.label === row) return write(next, [...member.path, 'skip'], false)
    return member.skipped ? next : write(next, [...member.path, 'skip'], true)
  }, skipped)
}

export function creationZone(config: Config, path: Path) {
  if (path[0] !== 'points' || isKeyDefaults(path)) return
  if (path.length === 1 && !entries(config.getIn(['points', 'zones'])).length) return 'matrix'
  const group = pointGroup(path)
  if (group.path.length === path.length) return group.zone
}

export function createColumn(config: Config, path: Path): PointChange | undefined {
  const zone = creationZone(config, path)
  if (!zone) return
  const parent = [...zonePath(zone), 'columns']
  const nextPath = [...parent, unique(config.getIn(parent), 'column')]
  return { config: write(config, nextPath, {}), path: nextPath }
}

export function createRow(config: Config, path: Path): PointChange | undefined {
  const zone = creationZone(config, path)
  if (!zone) return
  const { column } = pointGroup(path)
  const zoneRows = [...zonePath(zone), 'rows']
  const columns = [...zonePath(zone), 'columns']
  const target = column === 'default' && !config.hasIn([...columns, column]) ? 'column1' : column
  const parent = target ? [...columns, target, 'rows'] : zoneRows
  const names = OrderedMap([...entries(config.getIn(zoneRows)), ...entries(config.getIn(parent))])
  const nextPath = [...parent, unique(names, 'row')]
  return { config: write(config, nextPath, {}), path: nextPath }
}

function keyInRow(config: Config, columns: Path, row: string): PointChange {
  const base = entries(config.getIn(columns)).length ? config : write(config, [...columns, 'column1'], {})
  const column = [...columns, unique(base.getIn(columns), 'column')]
  return { config: onlyColumnRow(base, column, row), path: [...column, 'rows', row] }
}

export function createKey(config: Config, path: Path): PointChange | undefined {
  const zone = creationZone(config, path)
  if (!zone) return
  const group = pointGroup(path)
  const columns = [...zonePath(zone), 'columns']
  if (group.scope === 'row') return keyInRow(config, columns, group.row!)
  const last = entries(config.getIn(columns)).at(-1)
  const column = group.column ?? (last ? last[0] : 'column1')
  const added = createRow(config, [...columns, column])!
  const row = columnRows(added.config, added.path.slice(0, 5)).find(item => item.label === added.path[6])
  if (!row?.skipped) return added
  return { ...added, config: write(added.config, [...added.path, 'skip'], false) }
}

function addExpression(raw: unknown, amount: number) {
  const delta = round(amount)
  if (!delta && raw !== undefined) return raw
  if (typeof raw === 'string') return '(' + raw + ') + (' + delta + ')'
  return round((typeof raw === 'number' ? raw : 0) + delta)
}

export function mirrorScope(path: Path) {
  return pointGroup(path).zone ?? ''
}

export function mirrorAngle(board: Board, path: Path) {
  return mirrorScope(path) ? globalRotation(board) : 0
}

export function mirrorAt(config: Config, board: Board, path: Path, target: Vector): PointChange {
  const zone = mirrorScope(path)
  const axis = rotation(target, -mirrorAngle(board, path)).x
  const destination = [...(zone ? zonePath(zone) : ['points']), 'mirror']
  const previous = board.mirrors.get(zone)
  const raw = config.getIn(destination)
  if (raw != null && previous === undefined) throw Error('Edit this mirror axis in the inspector.')
  if (OrderedMap.isOrderedMap(raw) && previous !== undefined) {
    const distance = addExpression(raw.get('distance'), (axis - previous) * 2)
    return { config: write(config, [...destination, 'distance'], distance), path: destination }
  }
  const value = mirrorValue(raw, axis, previous)
  return { config: write(config, destination, value), path: destination }
}

function mirrorValue(raw: unknown, axis: number, previous?: number) {
  if (typeof raw === 'string' && previous !== undefined) return addExpression(raw, axis - previous)
  return round(axis)
}

export function moveZone(config: Config, board: Board, zone: string, delta: Vector, spin: number): Config {
  const pose = anchorPose(board, zone)
  if (!pose) throw Error('The current zone anchor could not be resolved.')
  const destination = [...zonePath(zone), 'anchor']
  const current = config.getIn(destination)
  const steps = List.isList(current) ? current : current ? List([current]) : List()
  const shift = coordinates(rotation(delta, -pose.r))
  return write(config, destination, steps.push(OrderedMap({ shift, rotate: round(spin), resist: true })))
}

export function groupTransform(
  config: Config, board: Board, path: Path, pivot: Vector, delta: Vector, spin: number,
): PointChange {
  const group = pointGroup(path)
  if (group.scope === 'zone' && group.zone)
    return { config: moveZone(config, board, group.zone, delta, spin), path: group.path }
  return { config: transformPoints(config, groupKeys(board, path), pivot, delta, spin), path: group.path }
}

function transformPoints(config: Config, keys: List<Key>, pivot: Vector, delta: Vector, spin: number): Config {
  return keys.reduce((changed, key) => {
    const relative = rotation({ x: key.x - pivot.x, y: key.y - pivot.y }, spin)
    return transformKey(changed, key, { x: pivot.x + relative.x + delta.x, y: pivot.y + relative.y + delta.y, r: key.r + spin })
  }, config)
}

export function pointSelectionTransform(
  config: Config, board: Board, path: Path, selection: List<Path>, pivot: Vector, delta: Vector, spin: number,
): PointChange {
  const groups = selectedGroups(path, selection)
  if (groups.size === 1) {
    const moved = groupTransform(config, board, groups.first()!.path, pivot, delta, spin)
    return selection.size > 1 ? { ...moved, path } : moved
  }
  const keys = pointSelectionKeys(board, path, selection)
  return { config: transformPoints(config, keys, pivot, delta, spin), path }
}

function previousZoneNames(config: Config, zone: string) {
  const zones = entries(config.getIn(['points', 'zones']))
  return zones.slice(0, Math.max(0, zones.findIndex(([name]) => name === zone))).map(([name]) => name)
}

export function mirrorKeys(config: Config, board: Board, zone?: string) {
  if (!zone) return board.keys.filter(key => !key.mirrored)
  const earlier = referenceKeys(config, board, zone)
  return earlier.concat(board.keys.filter(key => key.zone === zone && !key.mirrored))
}

export function referenceKeys(config: Config, board: Board, zone: string) {
  const previous = previousZoneNames(config, zone)
  return editableKeys(board.keys).filter(key =>
    previous.includes(key.zone) && (!key.mirrored || board.mirrors.has(key.zone)),
  )
}

function enginePose(board: Board, key: Key): Pose {
  const degrees = (key.mirrored ? -1 : 1) * globalRotation(board)
  return { ...rotation(key, -degrees), r: key.r - degrees }
}

export function placeAnchor(config: Config, board: Board, zone: string, target: Vector, key?: Key): PointChange {
  const anchor = board.anchors.get(zone)
  if (!anchor) throw Error('The current zone anchor could not be resolved.')
  const path = [...zonePath(zone), 'anchor']
  if (!key) {
    const value = { shift: coordinates(rotation(target, -zoneRotation(board, zone))), rotate: round(anchor.r) }
    return { config: write(config, path, value), path }
  }
  const reference = enginePose(board, key)
  const shift = coordinates(rotation({ x: anchor.x - reference.x, y: anchor.y - reference.y }, -reference.r))
  const value = { ref: key.name, shift, rotate: round(anchor.r - reference.r), resist: true }
  return { config: write(config, path, value), path }
}

function columnSources(config: Config, zone: string, column: string, field: ColumnField) {
  const root = zonePath(zone)
  const columnPath = [...root, 'columns', column]
  const row = (entries(config.getIn([...root, 'rows']))[0] ?? entries(config.getIn([...columnPath, 'rows']))[0])?.[0] ?? 'default'
  return [
    ['points', 'key', field],
    [...root, 'key', field],
    [...columnPath, 'key', field],
    [...root, 'rows', row, field],
    [...columnPath, 'rows', row, field],
  ]
}

export function canSetColumnField(config: Config, path: Path, field: ColumnField) {
  const { zone, column } = pointGroup(path)
  if (!zone || !column) return false
  return field !== 'spread' || column !== (entries(config.getIn([...zonePath(zone), 'columns']))[0]?.[0] ?? 'default')
}

export function changeColumnField(config: Config, board: Board, path: Path, field: ColumnField, delta: number): PointChange | undefined {
  const { zone, column } = pointGroup(path)
  if (!zone || !column || !canSetColumnField(config, path, field)) return
  const sources = columnSources(config, zone, column, field)
  const inherited = sources.findLastIndex(source => config.getIn(source) != null)
  const destination = sources[Math.max(inherited, 2)]
  const value = inherited >= 0 ? config.getIn(sources[inherited]) : board.units.get('$default_' + field)
  return { config: write(config, destination, addExpression(value, delta)), path: destination }
}

export function pointMetadataPath(path: Path) {
  const group = pointGroup(path)
  return group.scope === 'key' || group.scope === 'row' ? group.path : [...group.path, 'key']
}

function bindingMargins(value: string) {
  const margins = value.trim().split(/[\s,]+/).map(Number)
  if (!value || ![1, 2, 4].includes(margins.length) || !margins.every(Number.isFinite))
    throw Error('Enter one, two, or four binding margins, in millimeters.')
  return margins.length === 1 ? margins[0] : margins
}

function addTag(config: Config, destination: Path, value: string) {
  if (!/^[\p{L}\p{N}_-]+$/u.test(value) || ['__proto__', 'constructor'].includes(value))
    throw Error('Enter a tag using letters, numbers, underscores, or hyphens.')
  const current = config.getIn(destination)
  if (List.isList(current) || typeof current === 'string') {
    const tags = List.isList(current) ? current : List([current])
    return write(config, destination, tags.includes(value) ? tags : tags.push(value))
  }
  return write(config, [...destination, value], true)
}

export function pointMetadata(
  config: Config, path: Path, field: MetadataField, value: string,
): PointChange {
  const destination = [...pointMetadataPath(path), field]
  const updated = field === 'bind'
    ? write(config, destination, bindingMargins(value))
    : addTag(config, destination, value)
  return { config: updated, path: destination }
}

export function pointSelectionMetadata(
  config: Config, path: Path, selection: List<Path>, field: MetadataField, value: string,
): PointChange {
  const groups = selectedGroups(path, selection)
  if (groups.size === 1 && selection.size <= 1) return pointMetadata(config, groups.first()!.path, field, value)
  const changed = groups.reduce((next, group) => pointMetadata(next, group.path, field, value).config, config)
  return { config: changed, path }
}
