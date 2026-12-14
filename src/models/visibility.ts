import { Set, type List } from 'immutable'
import { keyPath, type Board, type Key } from './design'
import type { Path } from './tree'
import { groupKeys } from './points'

export type Visibility = 'visible' | 'transparent' | 'outline' | 'hidden'

export function visibilityState(
  targets: Set<string>,
  hidden: Set<string>,
  faded: Set<string>,
  outlined: Set<string>,
): Visibility {
  if (targets.isSubset(hidden)) return 'hidden'
  const bare = hidden.union(outlined)
  if (targets.isSubset(bare)) return 'outline'
  return targets.isSubset(bare.union(faded)) ? 'transparent' : 'visible'
}

export function oppositeVisibility(state: Visibility): Visibility {
  return state === 'hidden' ? 'visible' : 'hidden'
}

function hiddenAncestor(hidden: Set<string>, path: Path) {
  return path.some((_, index) =>
    hidden.has(JSON.stringify(path.slice(0, index + 1))),
  )
}

function sourceKey(key: Key, board?: Board) {
  if (!key.mirrored || !board) return key
  const name = key.name.slice('mirror_'.length)
  return board.keys.find((candidate) => candidate.name === name) ?? key
}

function mirrorHidden(hidden: Set<string>, zone: Path, board?: Board) {
  const local = hidden.has(JSON.stringify([...zone, 'mirror']))
  const global = hidden.has(JSON.stringify(['points', 'mirror']))
  if (!board) return local || global
  return board.mirrors.has(String(zone[2])) ? local : global
}

export function keyHidden(hidden: Set<string>, key: Key, board?: Board) {
  if (hidden.isEmpty()) return false
  const path = keyPath(sourceKey(key, board))
  if (isHidden(hidden, path)) return true
  return key.mirrored && mirrorHidden(hidden, path.slice(0, 3), board)
}

function pointRowHidden(hidden: Set<string>, path: Path) {
  if (path[0] !== 'points' || path[1] !== 'zones' || path[3] !== 'columns')
    return false
  if (path[5] !== 'rows' || path.length < 7) return false
  return (
    [1, 3, 5].some((length) =>
      hidden.has(JSON.stringify([...path.slice(0, length), 'key'])),
    ) || hiddenAncestor(hidden, [...path.slice(0, 3), 'rows', path[6]])
  )
}

export function isHidden(hidden: Set<string>, path: Path) {
  if (hidden.isEmpty() || !path.length) return false
  if (hidden.has('["keyboard"]')) return true
  return hiddenAncestor(hidden, path) || pointRowHidden(hidden, path)
}

export function visibleHits(
  board: Board,
  paths: List<Path>,
  hidden: Set<string>,
) {
  if (hidden.isEmpty()) return paths
  return paths.filterNot((path) => {
    if (path[0] === 'keyboard') return false
    if (path[0] !== 'keys') return isHidden(hidden, path)
    const key = board.keys.find((key) => key.name === path[1])
    return key !== undefined && keyHidden(hidden, key, board)
  })
}

export function selectionAfterVisibility(
  board: Board,
  paths: List<Path>,
  layers: List<Path>,
  before: Set<string>,
  after: Set<string>,
) {
  const affected = layers.flatMap((layer) => {
    if (layer[0] !== 'points' || layer.at(-1) === 'mirror') return []
    const members = groupKeys(board, layer)
    if (
      !members.some(
        (key) => keyHidden(after, key, board) && !keyHidden(before, key, board),
      )
    )
      return []
    return [{ layer, members }]
  })
  const removedLayers = Set(affected.map(({ layer }) => JSON.stringify(layer)))
  const removedKeys = Set(
    affected.flatMap(({ members }) => members.map(({ name }) => name)),
  )
  return visibleHits(board, paths, after).filterNot((path) =>
    path[0] === 'keys'
      ? removedKeys.has(String(path[1]))
      : removedLayers.has(JSON.stringify(path)),
  )
}
