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
  layerNavigation,
  layerSelection,
  treeChoice,
  treeRows,
} from '../models/layerTree'
import type { Path } from '../models/tree'
import type { editorHandlers } from './editor'

const tree = Record({
  visible: true,
  expanded: Set(['["points"]']),
  previous: '',
  focused: '',
})

export const initialTree = tree()
export const startTree = () =>
  initialTree.set('visible', window.innerWidth >= 1060)
type Tree = typeof initialTree
type Update = Dispatch<SetStateAction<Tree>>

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

export function treeHandlers(
  editor: ReturnType<typeof editorHandlers>,
  state: Tree,
  update: Update,
) {
  const { tool, config, board } = editor.tools
  const selection = layerSelection(board, tool.selection, tool.focus)
  const current = expandSelection(state, selection)
  const rows = treeRows(config, board, selection, current.expanded)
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

  function keyDown(event: KeyboardEvent<HTMLButtonElement>) {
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
    const mode = event.altKey ? 'remove' : event.shiftKey ? 'add' : 'replace'
    if (event.detail) event.currentTarget.blur()
    editor.selectLayers(treeChoice(selection, path, mode))
  }

  return {
    rows,
    selection,
    focused,
    select,
    keyDown,
    onFocus,
    reveal,
    track,
    toggle: (event: MouseEvent<HTMLButtonElement>) =>
      expand(event.currentTarget.dataset.path!),
    collapse: () =>
      update((previous) =>
        expandSelection(previous, selection).set('visible', false),
      ),
    show: () =>
      update((previous) =>
        expandSelection(previous, selection).set('visible', true),
      ),
    togglePanel: () =>
      update((previous) =>
        expandSelection(previous, selection).set('visible', !previous.visible),
      ),
  }
}
