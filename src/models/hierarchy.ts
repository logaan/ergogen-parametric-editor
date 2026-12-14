import { List } from 'immutable'
import { editableKeys, keyPath, type Board, type Key } from './design'
import type { Path } from './tree'
import { reviseSelection, type SelectionMode } from './marquee'
import { samePath } from './shapes'

export function inside(key: Key, focus: Path) {
  return focus.every((part, i) => part === keyPath(key)[i])
}

export function depth(focus: Path) {
  if (focus.length === 1) return 3
  return focus.length >= 5 ? 7 : 5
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
  if (focus.length === 5) return focus.slice(0, 3)
  if (focus.length === 3) return ['points']
  return []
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
    ? reviseSelection(
        current.filter((p) => !group.some((g) => samePath(p, g))),
        group,
        'add',
      )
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
