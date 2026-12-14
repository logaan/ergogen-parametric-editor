import { List } from 'immutable'
import { editableKeys, keyPath, type Board, type Key } from './design'
import { pointGroup, pointSelectionKeys } from './points'
import { isKeyDefaults, type Path } from './tree'
import { reviseSelection, type SelectionMode } from './marquee'
import { samePath } from './shapes'

export function inside(key: Key, focus: Path) {
  return focus.every((part, i) => part === keyPath(key)[i])
}

export function depth(focus: Path) {
  if (focus.length < 3) return 3
  return focus.length >= 5 ? 7 : 5
}

export function canonicalFocus(focus: Path): Path {
  return focus.length < 3 ? [] : focus
}

export function selectionLevel(focus: Path, layer?: Path): 'key' | 'zone' | 'column' {
  const size = layer?.length ?? depth(focus)
  if (size === 3) return 'zone'
  if (size === 5) return 'column'
  return 'key'
}

export function layerFocus(path: Path): Path {
  if (isKeyDefaults(path)) return canonicalFocus(path.slice(0, -1))
  const { scope, path: group } = pointGroup(path)
  if (scope === 'key') return group.slice(0, 5)
  if (scope === 'column' || scope === 'row') return group.slice(0, 3)
  return []
}

export function pointsFocus(path: Path, selection: List<Path>): Path {
  if (path[0] !== 'points') return []
  const focus = layerFocus(path)
  const points = selection.filter(item => item[0] === 'points')
  const depth = [5, 3].find(size => size <= focus.length &&
    points.every(item => samePath(layerFocus(item).slice(0, size), focus.slice(0, size))))
  return focus.slice(0, depth ?? 0)
}

export function pointKeyPaths(board: Board, path: Path, selection: List<Path>) {
  if (selection.isEmpty()) return List<Path>()
  return pointSelectionKeys(board, path, selection).map<Path>(key => ['keys', key.name])
}

export function keyGroup(board: Board, key: Key, focus: Path) {
  const node = keyPath(key).slice(0, depth(focus))
  const keys = editableKeys(board.keys)
  if (!keys.some((candidate) => candidate.name === key.name)) return List<Key>()
  return keys.filter((candidate) => inside(candidate, node))
}

export function groupSelection(
  board: Board,
  key: Key,
  focus: Path,
): List<Path> {
  const group = keyGroup(board, key, focus)
  if (group.isEmpty()) return List<Path>()
  const others = group.filter((candidate) => candidate.name !== key.name)
  return others
    .map<Path>((candidate) => ['keys', candidate.name])
    .push(['keys', key.name])
}

export function ascend(focus: Path): Path {
  return focus.length >= 5 ? focus.slice(0, 3) : []
}

export function scopedHits(
  board: Board,
  keys: boolean,
  focus: Path,
  hits: List<Path>,
) {
  const candidates = editableKeys(board.keys)
  const paths = hits.flatMap((path) => {
    if (!keys) return [path.slice(0, depth(focus))]
    const key = candidates.find((k) => k.name === path[1])
    return key && inside(key, focus) ? groupSelection(board, key, focus) : []
  })
  return reviseSelection(List<Path>(), paths, 'replace')
}

export function clicked(current: List<Path>, group: List<Path>) {
  return current.size > group.size &&
    group.every((path) => current.some((p) => samePath(path, p)))
    ? current
    : group
}

export function projectSelection(
  board: Board,
  keys: boolean,
  focus: Path,
  current: List<Path>,
  hits: List<Path>,
  mode: SelectionMode,
) {
  const valid = keys
    ? hits
    : hits.filter((path) => focus.every((part, i) => path[i] === part))
  return reviseSelection(current, scopedHits(board, keys, focus, valid), mode)
}
