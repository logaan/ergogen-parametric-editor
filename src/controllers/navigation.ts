import { List, Map, OrderedMap, Record } from 'immutable'
import type { Dispatch, MouseEvent, SetStateAction } from 'react'
import { flushSync } from 'react-dom'
import type { Action } from './commands'
import { pointWorkspace } from './pointWorkspace'
import { initialEditor, openingDocument, type Editor } from './editor'
import { selectionAxes } from '../models/axes'
import { layerSelection } from '../models/layerTree'
import { samePath } from '../models/shapes'
import { fileSupportError } from './files'
import { templateFromHash, templates } from '../models/templates'

const titles = {
  home: 'Home',
  editor: 'Editor',
  outputs: 'Generated files',
  help: 'Keyboard shortcuts',
  search: 'Command search',
}
export type Screen = keyof typeof titles
const hashes: { [K in Screen]: string } = {
  home: '#home',
  editor: '#editor',
  outputs: '#outputs',
  help: '#shortcuts',
  search: '#search',
}
const addHash = '#add-keyboard'
type Proceed = () => void
const session = Record({
  screen: 'home' as Screen,
  adding: false,
  editor: initialEditor,
  id: '',
  ids: List<string>(),
  saved: Map<string, Editor>(),
  opened: false,
  proceed: undefined as Proceed | undefined,
})
export type Session = ReturnType<typeof session>
type SetSession = Dispatch<SetStateAction<Session>>

export function fromHash(hash: string, hasBoard: boolean): Screen {
  const screen = (Object.keys(hashes) as Screen[]).find(
    (key) => hashes[key] === hash,
  )
  if (!hasBoard && screen !== 'help' && screen !== 'search') return 'home'
  return screen ?? 'home'
}

export function startSession() {
  const hash = location.hash
  return session({
    screen: fromHash(hash, false),
    editor: templateEditor(hash) ?? initialEditor,
  })
}

function templateEditor(hash: string) {
  const name = templateFromHash(hash)
  if (!name) return
  try {
    return initialEditor.set(
      'pending',
      openingDocument(name, templates.get(name)!),
    )
  } catch (error) {
    return initialEditor.set('error', String(error))
  }
}

function save(current: Session) {
  if (!current.id) return current.saved
  const { editor } = current
  const pending = editor.pending?.opened ? null : editor.pending
  return current.saved.set(current.id, editor.merge({
    pending,
    importPrompt: null,
    reading: null,
    error: '',
  }))
}

export function openEditors(current: Session): OrderedMap<string, Editor> {
  return OrderedMap(current.ids.map((id) =>
    [id, id === current.id ? current.editor : current.saved.get(id)!] as const,
  ))
}

function sameSelection(previous: Editor, next: Editor) {
  const a = previous.tool
  const b = next.tool
  if (a.instance !== b.instance || !samePath(a.focus, b.focus)) return false
  if (a.selection === b.selection) return true
  if (a.selection.size !== b.selection.size) return false
  if (
    a.selection.every((path, index) => samePath(path, b.selection.get(index)!))
  )
    return true
  if (a.path.length || b.path.length) return false
  const before = layerSelection(previous.current.board, a.selection, a.focus)
  const after = layerSelection(next.current.board, b.selection, b.focus)
  return (
    before.size === after.size &&
    before.every((path, index) => samePath(path, after.get(index)!))
  )
}

function anchorSelection(previous: Editor, next: Editor) {
  if (sameSelection(previous, next)) return next
  const { selection, instance, focus } = next.tool
  const { x, y } = selectionAxes(next.current.board, selection, instance, focus)
  return next.set('gridOrigin', { x, y })
}

function edit(previous: Editor, action: SetStateAction<Editor>) {
  const next = typeof action === 'function' ? action(previous) : action
  return anchorSelection(previous, pointWorkspace(next))
}

export function updateEditor(
  current: Session,
  action: SetStateAction<Editor>,
  id: string,
) {
  const previous = current.editor
  const editor = edit(previous, action)
  if (!previous.pending?.opened || editor.current === previous.current)
    return current.merge({
      editor,
      proceed: editor === previous ? current.proceed : undefined,
    })
  return current.merge({
    editor,
    id,
    ids: openingIds(current, id),
    saved: save(current),
    opened: true,
    adding: false,
    proceed: undefined,
  })
}

function openingIds(current: Session, id: string) {
  if (current.adding || current.ids.isEmpty()) return current.ids.push(id)
  return current.ids.set(current.ids.indexOf(current.id), id)
}

function activateBoard(current: Session, id: string) {
  const editor = current.saved.get(id)
  if (!editor || current.id === id) return current
  return current.merge({ id, editor, saved: save(current), proceed: undefined })
}

function closeBoard(current: Session, id: string) {
  const index = current.ids.indexOf(id)
  if (index === -1 || current.ids.size === 1) return current
  const ids = current.ids.delete(index)
  const next = current.id === id
    ? activateBoard(current, ids.get(index) ?? ids.last()!)
    : current
  return next.merge({ ids, saved: next.saved.delete(id), proceed: undefined })
}

export function restore(current: Session, hash: string, id: string) {
  const canActivate = current.ids.includes(id) || current.ids.size === 1
  const active = canActivate ? activateBoard(current, id) : current
  const next = active.id && !active.ids.includes(active.id)
    ? active.set('ids', List([active.id]))
    : active
  return restoreScreen(next, hash)
}

function restoreScreen(next: Session, hash: string) {
  const screen = fromHash(hash, !!next.id)
  const linked = next.id ? undefined : templateEditor(hash)
  const editor = linked ?? next.editor
  return next.merge({
    screen,
    adding: hash === addHash && !!next.id,
    proceed: undefined,
    opened: false,
    editor: editor.merge({
      pending: !linked && editor.pending?.opened ? null : editor.pending,
      importPrompt: null,
      reading: null,
    }),
  })
}

function write(hash: string, id: string, replace = false) {
  const from = replace ? history.state?.from : location.hash
  history[replace ? 'replaceState' : 'pushState'](
    { id, from },
    '',
    hash,
  )
}

function normalizePage(hash: string, id: string, replace: boolean) {
  if (location.hash !== hash || history.state?.id !== id)
    write(hash, id, replace)
}

export function syncPage(current: Session, set: SetSession, reset: () => void) {
  const { screen, id, adding } = current
  const template = templateFromHash(location.hash)
  if (current.opened) {
    normalizePage(hashes.editor, id, !!template)
    window.scrollTo(0, 0)
    if (current.ids.size === 1) reset()
    set((value) => value.merge({ screen: 'editor', opened: false }))
    return
  }
  const hash = adding ? addHash : hashes[screen]
  const loadingTemplate = template && current.editor.pending?.name === template
  if (!loadingTemplate) normalizePage(hash, id, true)
  document.title = titles[screen] + ' · Ergogen Studio'
  function pop() {
    const destination = history.state?.id
    if (destination !== id && current.ids.size === 1 && current.saved.has(destination))
      reset()
    set((value) => restore(value, location.hash, destination))
  }
  window.addEventListener('popstate', pop)
  return () => window.removeEventListener('popstate', pop)
}

export function navigation(current: Session, set: SetSession) {
  const { id, screen, proceed, adding } = current
  function go(target: Screen, replace = false, add = false) {
    if (target === screen && adding === add) return
    const hash = add ? addHash : hashes[target]
    write(hash, id, replace)
    set((value) => restoreScreen(value, hash))
    window.scrollTo(0, 0)
  }
  function onHome(event?: MouseEvent<HTMLAnchorElement>) {
    if (event?.metaKey || event?.ctrlKey || event?.shiftKey || event?.altKey) return
    event?.preventDefault()
    go('home')
  }
  function onOpen() {
    flushSync(() => go('home', false, adding))
    const selector = fileSupportError() ? '.gallery-upload input' : '.gallery-disk'
    document.querySelector<HTMLElement>(selector)?.click()
  }
  function back() {
    const target = id ? 'editor' : 'home'
    if (history.state?.from) history.back()
    else go(target, true)
  }
  function resume() {
    if (history.state?.from === hashes.editor) history.back()
    else go('editor')
  }
  function available(actions: Action[]) {
    if (id || screen !== 'search') return actions
    return actions.filter((action) =>
      ['home', 'open', 'help'].includes(action.id),
    )
  }
  function cancel() {
    set((value) => value.merge({
      proceed: undefined,
      editor: value.editor.set('reading', null),
    }))
  }
  function discard() {
    set((value) => value.set('proceed', undefined))
    proceed?.()
  }
  function run(execute: (id: string) => void) {
    return (action: string) => {
      if (!['home', 'open', 'help', 'search', 'outputs'].includes(action))
        flushSync(() => go(id ? 'editor' : 'home'))
      execute(action)
    }
  }
  const update: Dispatch<SetStateAction<Editor>> = (action) => {
    const nextId = current.editor.pending?.opened ? crypto.randomUUID() : id
    set((value) => {
      if (value.id !== id || (adding && !value.adding)) return value
      return updateEditor(value, action, nextId)
    })
  }
  function updateBoard(id: string, action: SetStateAction<Editor>) {
    set((value) => {
      if (value.id === id) return value.set('editor', edit(value.editor, action))
      const saved = value.saved.get(id)
      return saved ? value.set('saved', value.saved.set(id, edit(saved, action))) : value
    })
  }
  return {
    update,
    updateBoard,
    addAnother: () => { if (id) go('home', false, true) },
    activate: (id: string) => set((value) =>
      value.ids.includes(id) ? activateBoard(value, id) : value,
    ),
    closeBoard: (id: string) => set((value) => closeBoard(value, id)),
    resume,
    available,
    back,
    discard,
    run,
    cancel,
    requestDiscard(resume: Proceed, eligible?: (editor: Editor) => boolean) {
      set((value) => eligible && !eligible(value.editor) ? value : value.set('proceed', resume))
    },
    onHome,
    onOpen,
    outputs: () => { if (id) go('outputs') },
    help: () => go('help'),
    search: () => go('search'),
  }
}

export function listenForCancel(cancel: () => void) {
  function keydown(event: KeyboardEvent) {
    if (event.key === 'Escape') cancel()
  }
  window.addEventListener('keydown', keydown)
  return () => window.removeEventListener('keydown', keydown)
}
