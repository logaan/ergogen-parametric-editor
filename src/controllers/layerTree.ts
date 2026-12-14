import { Record, Set, type List } from 'immutable'
import type {
  Dispatch,
  FocusEvent,
  KeyboardEvent,
  MouseEvent,
  SetStateAction,
} from 'react'
import {
  ancestorIds,
  underscoreLayerIds,
  keyboardId,
  layerNavigation,
  layerPath,
  layerSelection,
  treeChoice,
  treeRows,
} from '../models/layerTree'
import type { Board, Config } from '../models/design'
import { ascend } from '../models/hierarchy'
import type { Path } from '../models/tree'
import {
  isHidden,
  selectionAfterVisibility,
  visibleHits,
} from '../models/visibility'
import type { editorHandlers } from './editor'

const tree = Record({
  visible: true,
  hidden: Set<string>(),
  expanded: Set([keyboardId, '["points"]']),
  previous: '',
  focused: '',
})

export const initialTree = tree()
export const startTree = () =>
  initialTree.set('visible', window.innerWidth >= 1060)
type Tree = typeof initialTree
type Update = Dispatch<SetStateAction<Tree>>

export function openTree(previous: Tree, config: Config, board: Board) {
  return initialTree.merge({
    visible: previous.visible,
    hidden: underscoreLayerIds(config, board),
  })
}

export function expandSelection(state: Tree, selection: List<Path>) {
  const signature = JSON.stringify(selection.toArray())
  if (signature === state.previous) return state
  const active = selection.last()
  return state.merge({
    expanded: state.expanded.union(ancestorIds(selection)),
    previous: signature,
    focused: active ? JSON.stringify(active) : '',
  })
}

function reveal(node: HTMLElement | null) {
  node?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}

function rowPath(button: HTMLButtonElement) {
  return JSON.parse(button.dataset.path!) as Path
}

export function keepLayerButtonActivation(
  event: Pick<KeyboardEvent<HTMLButtonElement>, 'key' | 'stopPropagation'>,
) {
  if (event.key === 'Enter' || event.key === ' ') event.stopPropagation()
}

function moveFocus(button: HTMLButtonElement, path: Path) {
  const tree = button.closest('[role=tree]')
  const buttons = tree?.querySelectorAll<HTMLButtonElement>(
    'button[role=treeitem]',
  )
  const id = JSON.stringify(path)
  Array.from(buttons ?? [])
    .find((row) => row.dataset.path === id)
    ?.focus()
}

const navigationKeys = Set([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Home',
  'End',
])

function visibleFocus(hidden: Set<string>, focus: Path): Path {
  return isHidden(hidden, focus) ? visibleFocus(hidden, ascend(focus)) : focus
}

function visibleParent(hidden: Set<string>, path: Path): Path {
  if (path.length <= 1 || !isHidden(hidden, path)) return path
  return visibleParent(hidden, layerPath(path.slice(0, -1)))
}

export function treeHandlers(
  editor: ReturnType<typeof editorHandlers>,
  state: Tree,
  update: Update,
) {
  const { tool, config, board } = editor.tools
  const semanticSelection = layerSelection(board, tool.selection, tool.focus)
  const selection = visibleHits(board, semanticSelection, state.hidden)
  const current = expandSelection(state, selection)
  const rows = treeRows(
    config,
    board,
    selection,
    current.expanded,
    current.hidden,
  )
  const focused = rows.some(
    (row) => JSON.stringify(row.path) === current.focused,
  )
    ? current.focused
    : JSON.stringify((rows.find((row) => row.active) ?? rows.first())?.path)

  function track(node: HTMLElement | null) {
    if (node && current !== state)
      update((previous) => expandSelection(previous, selection))
  }

  function expand(id: string) {
    update((previous) => {
      const next = expandSelection(previous, selection)
      const expanded = next.expanded.has(id)
        ? next.expanded.remove(id)
        : next.expanded.add(id)
      return next.merge({ expanded, focused: id })
    })
  }

  function changeVisibility(path: Path) {
    if (path[0] === 'keyboard') return
    const id = JSON.stringify(path)
    const hidden = current.hidden.has(id)
      ? current.hidden.remove(id)
      : current.hidden.add(id)
    const remaining = selectionAfterVisibility(
      board,
      tool.selection,
      semanticSelection,
      current.hidden,
      hidden,
    )
    const focus = visibleFocus(hidden, tool.focus)
    const selectedLayer = layerPath(tool.path)
    const active = visibleParent(hidden, selectedLayer)
    const apply = () => update((previous) => previous.set('hidden', hidden))
    if (
      remaining.size === tool.selection.size &&
      focus === tool.focus &&
      active === selectedLayer
    )
      apply()
    else if (tool.path.length) editor.selectLayers(remaining, active, apply)
    else editor.selectMany(remaining, focus, apply)
  }

  function visibilityKey(event: KeyboardEvent<HTMLButtonElement>) {
    const shortcut = event.shiftKey && event.key.toLowerCase() === 'h'
    const activate = event.key === ' ' || event.key === 'Enter'
    if (!shortcut && !activate) return
    event.stopPropagation()
    if (!shortcut) return
    event.preventDefault()
    if (!event.repeat) changeVisibility(rowPath(event.currentTarget))
  }

  function keyDown(event: KeyboardEvent<HTMLButtonElement>) {
    visibilityKey(event)
    if (!navigationKeys.has(event.key)) return
    event.preventDefault()
    event.stopPropagation()
    const next = layerNavigation(rows, rowPath(event.currentTarget), event.key)
    if (!next) return
    if (next.action === 'toggle') expand(JSON.stringify(next.path))
    else moveFocus(event.currentTarget, next.path)
  }

  function onFocus(event: FocusEvent<HTMLButtonElement>) {
    const id = event.currentTarget.dataset.path!
    update((previous) =>
      expandSelection(previous, selection).set('focused', id),
    )
  }

  function select(event: MouseEvent<HTMLButtonElement>) {
    const path = rowPath(event.currentTarget)
    if (isHidden(current.hidden, path)) {
      if (path.length === 1) editor.selectLayers(tool.selection.clear(), path)
      return
    }
    const mode = event.altKey ? 'remove' : event.shiftKey ? 'add' : 'replace'
    if (event.detail) event.currentTarget.blur()
    editor.selectLayers(
      visibleHits(board, treeChoice(selection, path, mode), current.hidden),
    )
  }

  return {
    rows,
    selection,
    focused,
    select,
    keyDown,
    onFocus,
    visibilityKey,
    toggleVisibility: (event: MouseEvent<HTMLButtonElement>) =>
      changeVisibility(rowPath(event.currentTarget)),
    reveal,
    track,
    toggle: (event: MouseEvent<HTMLButtonElement>) =>
      expand(event.currentTarget.dataset.path!),
    togglePanel: () =>
      update((previous) =>
        expandSelection(previous, selection).set('visible', !previous.visible),
      ),
  }
}
