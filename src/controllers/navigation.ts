import { Map, Record } from 'immutable'
import type { Dispatch, MouseEvent, SetStateAction } from 'react'
import { flushSync } from 'react-dom'
import type { Action } from './commands'
import { pointWorkspace } from './pointWorkspace'
import { initialEditor, type Editor } from './editor'
import { selectionAxes } from '../models/axes'
import { layerSelection } from '../models/layerTree'
import { samePath } from '../models/shapes'

const titles = {
  home: 'Home',
  editor: 'Editor',
  help: 'Keyboard shortcuts',
  search: 'Command search',
}
export type Screen = keyof typeof titles
const hashes: { [K in Screen]: string } = {
  home: '#home',
  editor: '#editor',
  help: '#shortcuts',
  search: '#search',
}
type Proceed = () => void
const session = Record({
  screen: 'home' as Screen,
  editor: initialEditor,
  id: '',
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
  return session({ screen: fromHash(location.hash, false) })
}

function save(current: Session) {
  if (!current.id) return current.saved
  const editor = current.editor.merge({ pending: null, error: '' })
  return current.saved.set(current.id, editor)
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

export function updateEditor(
  current: Session,
  action: SetStateAction<Editor>,
  id: string,
) {
  const previous = current.editor
  const editor = anchorSelection(
    previous,
    pointWorkspace(typeof action === 'function' ? action(previous) : action),
  )
  if (!previous.pending?.opened || editor.current === previous.current)
    return current.merge({
      editor,
      proceed: editor === previous ? current.proceed : undefined,
    })
  return current.merge({
    editor,
    id,
    saved: save(current),
    opened: true,
    proceed: undefined,
  })
}

export function restore(current: Session, hash: string, id: string) {
  const previous = current.saved.get(id)
  const next =
    previous && id !== current.id
      ? current.merge({
          id,
          editor: previous,
          saved: save(current),
          proceed: undefined,
        })
      : current
  const screen = fromHash(hash, !!next.id)
  return next.merge({
    screen,
    proceed: undefined,
    opened: false,
    editor: next.editor.pending?.opened
      ? next.editor.set('pending', null)
      : next.editor,
  })
}

function write(screen: Screen, id: string, replace = false) {
  const from = replace ? undefined : location.hash
  history[replace ? 'replaceState' : 'pushState'](
    { id, from },
    '',
    hashes[screen],
  )
}

export function syncPage(current: Session, set: SetSession, reset: () => void) {
  const { screen, id } = current
  if (current.opened) {
    write('editor', id)
    window.scrollTo(0, 0)
    reset()
    set((value) => value.merge({ screen: 'editor', opened: false }))
    return
  }
  if (location.hash !== hashes[screen] || history.state?.id !== id)
    write(screen, id, true)
  document.title = titles[screen] + ' · Ergogen Studio'
  function pop() {
    const destination = history.state?.id
    if (destination !== id) reset()
    set((value) => restore(value, location.hash, destination))
  }
  window.addEventListener('popstate', pop)
  return () => window.removeEventListener('popstate', pop)
}

export function navigation(current: Session, set: SetSession) {
  const { id, screen, proceed } = current
  function go(target: Screen, replace = false) {
    if (target === screen) return
    write(target, id, replace)
    set((value) => value.merge({ screen: target, proceed: undefined }))
    window.scrollTo(0, 0)
  }
  function onHome(event?: MouseEvent<HTMLAnchorElement>) {
    if (event?.metaKey || event?.ctrlKey || event?.shiftKey || event?.altKey) return
    event?.preventDefault()
    go('home')
  }
  function onOpen() {
    flushSync(() => go('home'))
    document.querySelector<HTMLInputElement>('.gallery-upload input')?.click()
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
    set((value) => value.set('proceed', undefined))
  }
  function discard() {
    cancel()
    proceed?.()
  }
  function run(execute: (id: string) => void) {
    return (action: string) => {
      if (!['home', 'open', 'help', 'search'].includes(action))
        flushSync(() => go(id ? 'editor' : 'home'))
      execute(action)
    }
  }
  const update: Dispatch<SetStateAction<Editor>> = (action) => {
    const nextId = current.editor.pending?.opened ? crypto.randomUUID() : id
    set((value) => updateEditor(value, action, nextId))
  }
  return {
    update,
    resume,
    available,
    back,
    discard,
    run,
    cancel,
    requestDiscard: (resume: Proceed) =>
      set((value) => value.set('proceed', resume)),
    onHome,
    onOpen,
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
