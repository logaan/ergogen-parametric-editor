import { selectionPointer } from './selectionInput'
import { List, Map, Record } from 'immutable'
import type { Dispatch, MouseEvent, PointerEvent, SetStateAction } from 'react'
import { editorHandlers, inspection, savedToDisk, type Editor } from './editor'
import { initialTree, openTree, startTree, treeHandlers } from './layerTree'
import { openEditors, type navigation, type Session } from './navigation'
import { keyboardPath } from '../models/layerTree'
import type { hierarchyHandlers } from './hierarchy'
import type { Viewport } from './canvas'

type Tree = typeof initialTree
type Tap = { id: string; x: number; y: number; time: number }
const workspace = Record({
  visible: true,
  trees: Map<string, Tree>(),
  entered: '',
  tap: undefined as Tap | undefined,
  closing: '',
})
type Workspace = ReturnType<typeof workspace>
type Update = Dispatch<SetStateAction<Workspace>>
type Pages = ReturnType<typeof navigation>
type Handlers = ReturnType<typeof editorHandlers>

export function startKeyboards() {
  return workspace({ visible: startTree().visible })
}

function currentTree(state: Workspace, id: string, editor: Editor) {
  const { config, board } = editor.current
  return (state.trees.get(id) ?? openTree(initialTree, config, board)).set(
    'visible',
    state.visible,
  )
}

export function syncKeyboards(session: Session, update: Update) {
  const editors = openEditors(session)
  update((prev) =>
    prev.merge({
      trees: editors.map((editor, id) => currentTree(prev, id, editor)).toMap(),
      entered: '',
      tap: undefined,
      closing: '',
    }),
  )
}

function updateTree(id: string, tree: Tree, update: Update) {
  return (action: SetStateAction<Tree>) =>
    update((prev) => {
      const base = prev.trees.get(id, tree).set('visible', prev.visible)
      const next = typeof action === 'function' ? action(base) : action
      return prev.merge({
        visible: next.visible,
        trees: next.drawer && next.drawer !== base.drawer
          ? prev.trees.map((item) => item.set('drawer', '')).set(id, next)
          : prev.trees.set(id, next),
      })
    })
}

function hasDraft(editor: Editor) {
  return (
    !!editor.tool.edits ||
    (editor.draft !== null && editor.draft !== inspection(editor).source)
  )
}

function unsaved(editor: Editor) {
  const changed = editor.disk ? !savedToDisk(editor) : !!editor.past.size
  return changed || hasDraft(editor)
}

function otherEditor(editor: Editor, id: string, pages: Pages) {
  const activate = () => pages.activate(id)
  return editorHandlers(
    editor,
    (action) => {
      activate()
      pages.updateBoard(id, action)
    },
    activate,
    activate,
  )
}

function namedBoards(session: Session) {
  const editors = openEditors(session)
  const counts = editors.valueSeq().countBy((editor) => editor.current.name)
  return editors
    .entrySeq()
    .toList()
    .map(([id, editor], index) => {
      const base = editor.current.name
      const name =
        counts.get(base, 0) > 1 ? base + ' (' + (index + 1) + ')' : base
      return { id, editor, name, active: id === session.id }
    })
}

export function keyboardWorkspace(
  session: Session,
  pages: Pages,
  editor: Handlers,
  state: Workspace,
  update: Update,
) {
  const boards = namedBoards(session).map((board) => {
    const { id, active } = board
    const tree = currentTree(state, id, board.editor)
    const commands = active ? editor : otherEditor(board.editor, id, pages)
    const handlers = treeHandlers(commands, tree, updateTree(id, tree, update))
    function select(event: MouseEvent<HTMLButtonElement>) {
      const root =
        event.currentTarget.dataset.path === JSON.stringify(keyboardPath)
      update((prev) => prev.merge({ entered: root ? '' : id, tap: undefined }))
      handlers.select(event)
    }
    return { ...board, tree, commands, handlers: { ...handlers, select } }
  })
  const active = boards.find((item) => item.active)
  const tree = active ? active.tree : initialTree
  const layers = active ? active.handlers : treeHandlers(editor, tree, updateTree('', tree, update))
  function close(event: MouseEvent<HTMLButtonElement>) {
    const id = event.currentTarget.dataset.id
    const board = boards.find((item) => item.id === id)
    if (!board || boards.size < 2) return
    const close = () => pages.closeBoard(board.id)
    if (!unsaved(board.editor)) return close()
    update((prev) => prev.set('closing', board.name))
    pages.requestDiscard(close)
  }
  function activate(id: string) {
    const next = boards.find((item) => item.id === id)
    if (!next) return
    if (hasDraft(next.editor)) return pages.activate(id)
    next.commands.selectLayers(List([keyboardPath]))
  }
  function setEntered(entered: string) {
    editor.selectLayers(List(), [], () =>
      update((prev) => prev.merge({ entered, tap: undefined })),
    )
  }
  const enter = () => setEntered(session.id)
  const exit = () => setEntered('')
  const multiple = boards.size > 1
  const entered =
    state.entered === session.id && session.editor.tool.path[0] !== 'keyboard'
  return {
    activeId: session.id,
    boards,
    tree,
    layers,
    close,
    activate,
    enter,
    exit,
    active,
    multiple,
    entered,
    comparing: multiple && !entered,
    leave: multiple ? exit : undefined,
    cancel: () => {
      update((prev) => prev.set('closing', ''))
      pages.cancel()
    },
  }
}

type SvgPointer = PointerEvent<SVGSVGElement>
type WorkspaceControls = ReturnType<typeof keyboardWorkspace>
function secondTap(last: Tap | undefined, next: Tap) {
  return (
    last?.id === next.id &&
    next.time - last.time < 450 &&
    Math.hypot(next.x - last.x, next.y - last.y) < 5
  )
}

export function boardCapture(
  work: WorkspaceControls,
  state: Workspace,
  update: Update,
  viewport: Viewport,
  hierarchy: ReturnType<typeof hierarchyHandlers>,
) {
  const { capture } = hierarchy
  function onPointerDownCapture(event: SvgPointer) {
    if (!selectionPointer(event, viewport)) return
    const target = event.target as Element
    if (target.closest('[data-anchor-point],[data-reference]')) return
    const handle = target.closest('[data-keyboard-handle]')
    if (!work.multiple) {
      if (!handle) capture.onPointerDownCapture(event)
      return
    }
    pickBoard(event, target, handle)
  }
  function pickBoard(event: SvgPointer, target: Element, handle: Element | null) {
    const board = target.closest<SVGGElement>('[data-board-id]')
    const id = handle ? work.activeId : board?.dataset.boardId
    if (!work.entered || handle) return pick(event, id, handle)
    if (!id || id === work.activeId) return capture.onPointerDownCapture(event)
    event.stopPropagation()
    work.exit()
  }
  function pick(
    event: SvgPointer,
    id: string | undefined,
    handle: Element | null,
  ) {
    if (!id) {
      event.stopPropagation()
      return work.exit()
    }
    if (handle?.getAttribute('data-keyboard-handle') === 'rotate') return
    const tap = {
      id,
      x: event.clientX,
      y: event.clientY,
      time: event.timeStamp,
    }
    if (secondTap(state.tap, tap)) {
      event.stopPropagation()
      return work.enter()
    }
    update((prev) => prev.set('tap', tap))
    if (handle) return
    event.stopPropagation()
    work.activate(id)
  }
  return { ...capture, onPointerDownCapture }
}
