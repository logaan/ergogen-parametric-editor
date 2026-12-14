import { List, OrderedMap, is } from 'immutable'
import { keyPath, type Board, type Config, type Key } from './design'
import type { Change } from './objects'
import { groupKeys, pointGroup, rotation } from './points'
import { entries, isKeyDefaults, ordered, unique, write, type Path } from './tree'

type ClipboardChange = Change & { selected?: string }

export type Clip = Readonly<{
  config: Config
  board: Board
  path: Path
  value: unknown
  key?: Key
  defaultKeys?: boolean
  members: List<Key>
}>

function keyLayers(config: Config, key: Key): unknown[] {
  const path = keyPath(key)
  return [
    config.getIn(['points', 'key']),
    config.getIn([...path.slice(0, 3), 'key']),
    config.getIn([...path.slice(0, 5), 'key']),
    config.getIn([...path.slice(0, 3), 'rows', key.row]),
    config.getIn(path),
  ]
}

function keyMetadata(config: Config, key: Key): Config {
  const metadata = List(keyLayers(config, key)).reduce<Config>((result, layer) =>
    OrderedMap.isOrderedMap(layer) ? result.merge(layer as Config) : result, OrderedMap<string, unknown>())
  const mirror = metadata.get('mirror')
  const effective = key.mirrored && OrderedMap.isOrderedMap(mirror) ? metadata.merge(mirror as Config) : metadata
  return effective.deleteAll(['mirror', 'zone', 'col', 'row', 'colrow', 'adjust'])
}

export function copy(config: Config, board: Board, path: Path, key?: Key): Clip {
  if (!path.length) {
    if (!key) throw Error('Select a key to copy.')
    const destination = keyPath(key)
    return { config, board, path: destination, value: config.getIn(destination), key, defaultKeys: true, members: List() }
  }
  const members = path[0] === 'points' ? groupKeys(board, path) : List<Key>()
  if (!config.hasIn(path) && members.isEmpty()) throw Error('Select an object to copy.')
  const point = path.length === 7 && pointGroup(path).scope === 'key' ? members.first() : undefined
  return { config, board, path, value: config.getIn(path), key: point, members }
}

function deletePath(config: Config, path: Path): Config {
  if (!config.hasIn(path)) return config
  const parent = path.slice(0, -1)
  const key = path.at(-1)!
  const value = config.getIn(parent)
  if (List.isList(value) && typeof key === 'number') return write(config, parent, value.delete(key))
  return config.deleteIn(path) as Config
}

function skipKey(config: Config, key: Key, mirroredCompanion: boolean): Config {
  const path = keyPath(key)
  if (key.mirrored) return write(config, [...path, 'mirror', 'skip'], true)
  const skipped = write(config, [...path, 'skip'], true)
  const mirrorSkip = [...path, 'mirror', 'skip']
  return mirroredCompanion && !skipped.hasIn(mirrorSkip) ? write(skipped, mirrorSkip, false) : skipped
}

function cutColumn(config: Config, clip: Clip): Config | undefined {
  if (isKeyDefaults(clip.path)) return
  if (pointGroup(clip.path).scope !== 'column' || clip.path[0] !== 'points' || clip.members.isEmpty()) return
  if (entries(config.getIn(clip.path.slice(0, -1))).length > 1) return
  return clip.members.reduce((next, key) => {
    const path = keyPath(key)
    return write(write(next, [...path, 'skip'], true), [...path, 'mirror', 'skip'], true)
  }, config)
}

export function cut(config: Config, clip: Clip): ClipboardChange {
  if (clip.key) {
    const name = 'mirror_' + clip.key.name
    return { config: skipKey(config, clip.key, clip.board.keys.some(key => key.name === name)), path: clip.defaultKeys ? [] : clip.path.slice(0, -2) }
  }
  return { config: cutColumn(config, clip) ?? deletePath(config, clip.path), path: clip.path.slice(0, -1) }
}

function resetPose(x: number, y: number, r: number) {
  const round = (value: number) => Math.round(value * 1e8) / 1e8
  return { aggregate: { parts: [] }, shift: [round(x), round(y)], rotate: round(r), resist: true }
}

function appendReset(layers: unknown[], x: number, y: number, r: number) {
  const count = Math.max(0, ...layers.map(layer => {
    const adjust = OrderedMap.isOrderedMap(layer) ? layer.get('adjust') : undefined
    return List.isList(adjust) ? adjust.size : 0
  }))
  return [...Array.from({ length: count }, () => ({})), resetPose(x, y, r)]
}

function restoreKey(config: Config, clip: Clip, key: Key): Config | undefined {
  const cutConfig = cut(clip.config, clip).config
  if (is(config.get('points'), cutConfig.get('points'))) return write(config, ['points'], clip.config.get('points'))
  if (!is(config.getIn(clip.path), cutConfig.getIn(clip.path))) return
  if (!is(config.getIn(clip.path.slice(0, 5)), cutConfig.getIn(clip.path.slice(0, 5)))) return
  const target = clip.config.hasIn(clip.path) ? write(config, clip.path, clip.value) : deletePath(config, clip.path)
  return is(target.get('points'), clip.config.get('points')) ? target : undefined
}

function copyKey(config: Config, clip: Clip, key: Key, board: Board): ClipboardChange {
  const restored = restoreKey(config, clip, key)
  if (restored) return { config: restored, path: clip.defaultKeys ? [] : clip.path, selected: key.name }
  const zones = config.getIn(['points', 'zones'])
  const stem = key.name.replace(/_default$/, '') + '_copy'
  const names = OrderedMap(entries(zones)).merge(OrderedMap(board.keys.map(item => [item.name, true])))
  const name = unique(names, stem)
  const globalAngle = board.rotations.get('') ?? 0
  const pose = rotation(key, -globalAngle)
  const metadata = keyMetadata(clip.config, key).merge({
    name,
    asym: 'source',
    skip: false,
    adjust: ordered(appendReset([config.getIn(['points', 'key'])], pose.x, pose.y, key.r - globalAngle)),
  })
  const path = ['points', 'zones', name]
  return { config: write(config, path, { key: metadata }), path: clip.defaultKeys ? [] : path, selected: name }
}

function nodeTarget(config: Config, clip: Clip) {
  const parent = clip.path.slice(0, -1)
  const base = config.getIn(parent)
  const key = clip.path.at(-1)!
  const restorePath = affectedParent(clip)
  const afterCut = cut(clip.config, clip).config.getIn(restorePath)
  const original = clip.config.getIn(restorePath)
  if (!is(original, afterCut) && is(config.getIn(restorePath), afterCut)) {
    return { parent, key, restorePath }
  }
  if (List.isList(base)) return { parent, key: base.size }
  if (clip.path[0] === 'points' && pointGroup(clip.path).scope === 'column' && key === 'default' &&
    !entries(base).length && config.hasIn(clip.path.slice(0, 3)))
    return { parent, key: 'default_copy1', keepDefault: true }
  const member = typeof key === 'string' && OrderedMap.isOrderedMap(base) && base.has(key)
    ? unique(base, key + '_copy')
    : key
  return { parent, key: member }
}

function sourcePose(board: Board, key: Key) {
  if (!key.mirrored) return key
  const localAxis = board.mirrors.get(key.zone)
  if (localAxis === undefined) {
    const axis = board.mirrors.get('') ?? key.x
    return { x: 2 * axis - key.x, y: key.y, r: -key.r }
  }
  const global = board.rotations.get('') ?? 0
  const before = rotation(key, global)
  const point = rotation({ x: 2 * localAxis - before.x, y: before.y }, global)
  return { ...point, r: -key.r }
}

function adjustCopiedMembers(config: Config, clip: Clip, path: Path, board: Board) {
  const group = pointGroup(path)
  if (!['column', 'row', 'key'].includes(group.scope)) return config
  const degrees = (board.rotations.get('') ?? 0) + (board.rotations.get(group.zone ?? '') ?? 0)
  return clip.members.reduce((next, key) => {
    const pose = sourcePose(clip.board, key)
    const position = rotation(pose, -degrees)
    const target = keyPath({ ...key, column: group.column ?? key.column, row: group.row ?? key.row })
    const layers = keyLayers(next, { ...key, column: group.column ?? key.column, row: group.row ?? key.row })
    const name = String(path.at(-1))
    const existing = next.getIn(target)
    const raw = OrderedMap.isOrderedMap(existing) ? existing : OrderedMap<string, unknown>()
    return write(next, target, raw.merge({
      name: `${key.name.replace(/^mirror_/, '')}_${name}`,
      adjust: ordered(appendReset(layers, position.x, position.y, pose.r - degrees)),
    }))
  }, config)
}

function copyZoneNames(config: Config, clip: Clip, path: Path) {
  const zone = String(path[2])
  return clip.members.reduce((next, key) => {
    const original = String(keyLayers(clip.config, key).reduce<unknown>((name, layer) =>
      OrderedMap.isOrderedMap(layer) ? layer.get('name', name) : name, ''))
    if (!original || original.includes('{{zone')) return next
    const destination = [...keyPath({ ...key, zone }), 'name']
    return write(next, destination, key.name.replace(/^mirror_/, '') + '_' + zone)
  }, config)
}

function pasteNode(config: Config, clip: Clip, board: Board): ClipboardChange {
  if (clip.path.length === 1 || isKeyDefaults(clip.path))
    return { config: write(config, clip.path, clip.value), path: clip.path }
  const { parent, key, restorePath, keepDefault } = nodeTarget(config, clip)
  const path = [...parent, key]
  if (restorePath) return { config: write(config, restorePath, clip.config.getIn(restorePath)), path }
  const value = clip.value === undefined ? OrderedMap() : clip.value
  const destination = keepDefault ? write(config, [...parent, 'default'], {}) : config
  const pasted = write(destination, path, value)
  if (path[0] !== 'points' || List(path).equals(List(clip.path))) return { config: pasted, path }
  if (path.length === 3) return { config: copyZoneNames(pasted, clip, path), path }
  return { config: adjustCopiedMembers(pasted, clip, path, board), path }
}

export function paste(config: Config, clip: Clip, board: Board = clip.board): ClipboardChange {
  return clip.key ? copyKey(config, clip, clip.key, board) : pasteNode(config, clip, board)
}

function nested(path: Path, parent: Path) {
  return parent.length < path.length && parent.every((part, index) => path[index] === part)
}

export function copyMany(config: Config, board: Board, paths: List<Path>): List<Clip> {
  return paths.filter((path, index) =>
    !paths.some((other, otherIndex) => nested(path, other) || (otherIndex < index && List(path).equals(List(other)))),
  ).map(path => {
    if (path[0] !== 'keys') return copy(config, board, path)
    return copy(config, board, [], board.keys.find(key => key.name === path[1]))
  })
}

function cutOrder(left: Clip, right: Clip) {
  const a = left.path.at(-1)
  const b = right.path.at(-1)
  const index = (key: string | number | undefined) => typeof key === 'number' ? key : -1
  return index(b) - index(a)
}

export function cutMany(config: Config, clips: List<Clip>): ClipboardChange {
  const changed = clips.sort(cutOrder).reduce((next, clip) => cut(next, clip).config, config)
  const first = clips.first()
  const path = first ? cut(config, first).path : []
  return { config: changed, path }
}

function affectedParent(clip: Clip): Path {
  if (clip.key) return ['points']
  const parent = clip.path.slice(0, -1)
  if (clip.path[0] === 'points' && pointGroup(clip.path).scope === 'column' && !clip.config.hasIn(parent))
    return parent.slice(0, -1)
  return parent
}

function restoredSelection(clip: Clip): Path {
  return clip.defaultKeys && clip.key ? ['keys', clip.key.name] : clip.path
}

function pastedSelection(clip: Clip, result: ClipboardChange): Path {
  return clip.defaultKeys && result.selected ? ['keys', result.selected] : result.path
}

export function pasteMany(config: Config, clips: List<Clip>, board: Board) {
  const original = clips.first()?.config
  const selection = List<Path>()
  if (!original) return { config, path: [] as Path, selection }
  const cutConfig = cutMany(original, clips).config
  const result = clips.reduce((result, clip) => {
    const parent = affectedParent(clip)
    const earlier = original.getIn(parent)
    const cutValue = cutConfig.getIn(parent)
    if (!is(earlier, cutValue) && is(config.getIn(parent), cutValue)) {
      const restored = write(result.config, parent, earlier)
      return { config: restored, selection: result.selection.push(restoredSelection(clip)) }
    }
    const change = paste(result.config, clip, board)
    return { config: change.config, selection: result.selection.push(pastedSelection(clip, change)) }
  }, { config, selection })
  const path = result.selection.first() ?? []
  const selected = path[0] === 'keys' ? String(path[1]) : undefined
  return { ...result, selected, path: selected ? [] : path }
}
