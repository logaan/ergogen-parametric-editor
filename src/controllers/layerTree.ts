import { initialLayerEdit, layerEdits } from './layerEdits'
import { selectionMode } from './selectionInput'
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
import { entries, type Path } from '../models/tree'
import {
  isHidden,
  oppositeVisibility,
  selectionAfterVisibility,
  visibilityState,
  visibleHits,
  type Visibility,
} from '../models/visibility'
import type { editorHandlers } from './editor'

const tree = Record({
  visible: true,
  edit: initialLayerEdit,
  hidden: Set<string>(),
  faded: Set<string>(),
  outlined: Set<string>(),
  lastHidden: Set<string>(),
  drawer: '',
  expanded: Set([keyboardId, '["points"]']),
  previous: '',
  temporaryColumn: '',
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

function expandedLayers(state: Tree, selection: List<Path>) {
  const active = selection.last()
  const previous = state.expanded.remove(state.temporaryColumn)
  const expanded = previous.union(ancestorIds(selection))
  if (active?.length === 3 && active[0] === 'points' && active[1] === 'zones')
    return { expanded: expanded.add(JSON.stringify(active)), temporaryColumn: '' }
  const defaults = active?.length === 6 && active[3] === 'columns' && active[5] === 'key'
  const column = defaults ? JSON.stringify(active.slice(0, 5)) : ''
  return { expanded, temporaryColumn: previous.has(column) ? '' : column }
}

export function expandSelection(state: Tree, selection: List<Path>) {
  const signature = JSON.stringify(selection.toArray())
  if (signature === state.previous) return state
  const active = selection.last()
  return state.merge({
    ...expandedLayers(state, selection),
    previous: signature,
    focused: active ? JSON.stringify(active) : '',
    lastHidden: active ? state.lastHidden.clear() : state.lastHidden,
    drawer: state.drawer === 'selection' ? '' : state.drawer,
  })
}

function reveal(node: HTMLElement | null) {
  node?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}

function rowPath(button: HTMLButtonElement) {
  return JSON.parse(button.dataset.path!) as Path
}

function chosenVisibility(button: HTMLButtonElement): Visibility | undefined {
  switch (button.dataset.visibility) {
    case 'visible':
    case 'transparent':
    case 'outline':
    case 'hidden':
      return button.dataset.visibility
  }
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
    current.faded,
    current.outlined,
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
      return next.merge({ expanded, focused: id, temporaryColumn: next.temporaryColumn === id ? '' : next.temporaryColumn })
    })
  }

  function clearHiddenSelection(hidden: Set<string>, apply: () => void) {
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
    if (
      remaining.size === tool.selection.size &&
      focus === tool.focus &&
      active === selectedLayer
    )
      apply()
    else if (tool.path.length) editor.selectLayers(remaining, active, apply)
    else editor.selectMany(remaining, focus, apply)
  }

  function applyVisibility(
    targets: Set<string>,
    next: Visibility,
    remember: boolean,
  ) {
    const hiding = next === 'hidden'
    const hidden = hiding
      ? current.hidden.union(targets)
      : current.hidden.subtract(targets)
    const faded =
      next === 'transparent'
        ? current.faded.union(targets)
        : current.faded.subtract(targets)
    const outlined =
      next === 'outline'
        ? current.outlined.union(targets)
        : current.outlined.subtract(targets)
    const apply = () =>
      update((previous) =>
        previous.merge({
          hidden,
          faded,
          outlined,
          drawer: '',
          lastHidden:
            remember && hiding
              ? targets
              : previous.lastHidden.intersect(hidden),
        }),
      )
    if (hiding && !hidden.equals(current.hidden))
      clearHiddenSelection(hidden, apply)
    else apply()
  }

  function toggleDrawer(id: string) {
    update((previous) => {
      const state = expandSelection(previous, selection)
      return state.set('drawer', state.drawer === id ? '' : id)
    })
  }

  function closeDrawer() {
    update((previous) => previous.set('drawer', ''))
  }

  function toggleRowDrawer(button: HTMLButtonElement) {
    const path = rowPath(button)
    if (path[0] !== 'keyboard') toggleDrawer(JSON.stringify(path))
  }

  function targetVisibility(targets: Set<string>) {
    return visibilityState(
      targets,
      current.hidden,
      current.faded,
      current.outlined,
    )
  }

  function toggleVisibility(event: MouseEvent<HTMLButtonElement>) {
    const path = rowPath(event.currentTarget)
    if (path[0] === 'keyboard') return
    const id = JSON.stringify(path)
    if (event.detail !== 2) return toggleDrawer(id)
    const targets = Set([id])
    applyVisibility(
      targets,
      oppositeVisibility(targetVisibility(targets)),
      false,
    )
  }

  function setVisibility(event: MouseEvent<HTMLButtonElement>) {
    const path = rowPath(event.currentTarget)
    const next = chosenVisibility(event.currentTarget)
    if (path[0] !== 'keyboard' && next)
      applyVisibility(Set([JSON.stringify(path)]), next, false)
  }

  function visibilityKey(event: KeyboardEvent<HTMLButtonElement>) {
    const shortcut = event.shiftKey && event.key.toLowerCase() === 'h'
    const activate = event.key === ' ' || event.key === 'Enter'
    if (!shortcut && !activate) return
    event.stopPropagation()
    if (!shortcut) return
    event.preventDefault()
    if (!event.repeat) toggleRowDrawer(event.currentTarget)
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
    if (path[0] !== 'keyboard' && isHidden(current.hidden, path)) {
      if (path.length === 1) editor.selectLayers(tool.selection.clear(), path)
      return
    }
    const mode = selectionMode(event)
    if (event.detail) event.currentTarget.focus({ preventScroll: true })
    editor.selectLayers(
      visibleHits(board, treeChoice(selection, path, mode), current.hidden),
    )
  }

  const targets = selection.isEmpty()
    ? current.lastHidden.intersect(current.hidden)
    : Set(selection.map((path) => JSON.stringify(path)))
  const construction = Set(entries(config.get('outlines'))
    .filter(([name]) => String(name).startsWith('_'))
    .map(([name]) => JSON.stringify(['outlines', name])))
  const showConstruction = construction.isSubset(current.hidden)
  const status = targetVisibility(targets)
  const visibility = targets.isEmpty()
    ? undefined
    : {
        state: status,
        expanded: current.drawer === 'selection',
        toggle: (event: MouseEvent<HTMLButtonElement>) => {
          if (event.detail === 2)
            applyVisibility(targets, oppositeVisibility(status), true)
          else toggleDrawer('selection')
        },
        choose: (event: MouseEvent<HTMLButtonElement>) => {
          const next = chosenVisibility(event.currentTarget)
          if (next) applyVisibility(targets, next, true)
        },
        run: () => toggleDrawer('selection'),
      }

  return {
    rows,
    edit: layerEdits(editor, selection, current.edit, edit =>
      update(previous => previous.set('edit', edit))),
    selection,
    focused,
    select,
    keyDown,
    onFocus,
    visibilityKey,
    construction: construction.isEmpty() ? undefined : {
      show: showConstruction,
      toggle: () => applyVisibility(construction, showConstruction ? 'visible' : 'hidden', false),
    },
    faded: current.faded,
    outlined: current.outlined,
    drawer: current.drawer,
    visibility,
    closeDrawer,
    toggleVisibility,
    setVisibility,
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
