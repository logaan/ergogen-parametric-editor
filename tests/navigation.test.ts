import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SetStateAction } from 'react'
import { read } from '../src/models/design'
import { templateHash, templates } from '../src/models/templates'
import type { Action } from '../src/controllers/commands'
import {
  fromHash,
  navigation,
  openEditors,
  restore,
  startSession,
  syncPage,
  updateEditor,
  type Session,
} from '../src/controllers/navigation'

type HistoryEntry = { id: string; from?: string }

function browser(hash = '') {
  const location = { hash }
  const document = { title: '', querySelector: vi.fn() }
  const history = {
    state: undefined as HistoryEntry | undefined,
    pushState: vi.fn((state: HistoryEntry, _: string, hash: string) => {
      history.state = state
      location.hash = hash
    }),
    replaceState: vi.fn((state: HistoryEntry, _: string, hash: string) => {
      history.state = state
      location.hash = hash
    }),
    back: vi.fn(),
  }
  const window = {
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    scrollTo: vi.fn(),
  }
  vi.stubGlobal('location', location)
  vi.stubGlobal('document', document)
  vi.stubGlobal('history', history)
  vi.stubGlobal('window', window)
  return { location, document, history, window }
}

function open(current: Session, id: string, name: string) {
  const config = read(`meta.name: ${name}\npoints.zones.matrix: {}`)
  const pending = current.editor.set('pending', { config, name, opened: true })
  const loading = current.set('editor', pending)
  return updateEditor(
    loading,
    (editor) =>
      editor.merge({
        current: { ...editor.current, config, name },
        pending: null,
        draft: null,
      }),
    id,
  )
}

function app(initial: Session) {
  let current = initial
  const set = (action: SetStateAction<Session>) => {
    current = typeof action === 'function' ? action(current) : action
  }
  return {
    get current() { return current },
    get pages() { return navigation(current, set) },
    set,
  }
}

afterEach(() => vi.unstubAllGlobals())

describe('page navigation', () => {
  it('opens a bundled configuration directly and replaces its history entry after rendering', () => {
    const name = 'Corney Island'
    const hash = templateHash(name)
    const mock = browser(hash)
    const session = app(startSession())
    expect(session.current.editor.pending).toMatchObject({
      name,
      config: read(templates.get(name)!),
      opened: true,
    })
    const cleanup = syncPage(session.current, session.set, vi.fn())
    expect(mock.location.hash).toBe(hash)
    expect(mock.history.replaceState).not.toHaveBeenCalled()
    cleanup?.()
    session.set(open(session.current, 'linked', name))
    syncPage(session.current, session.set, vi.fn())
    expect(mock.history.replaceState).toHaveBeenCalledExactlyOnceWith(
      { id: 'linked', from: undefined }, '', '#editor',
    )
    expect(mock.history.pushState).not.toHaveBeenCalled()
    expect(session.current.screen).toBe('editor')
    expect(startSession().editor.pending).toBeNull()
  })

  it('restarts a pending template on Forward and sends unknown template links Home', () => {
    const hash = templateHash('Empty YAML configuration')
    const mock = browser(hash)
    const session = app(startSession())
    session.set(restore(session.current, '#home', ''))
    expect(session.current.editor.pending).toBeNull()
    session.set(restore(session.current, hash, ''))
    expect(session.current.editor.pending?.name).toBe('Empty YAML configuration')

    mock.location.hash = '#template/missing%zz'
    const unknown = app(startSession())
    syncPage(unknown.current, unknown.set, vi.fn())?.()
    expect(unknown.current.editor.pending).toBeNull()
    expect(mock.location.hash).toBe('#home')
  })

  it('guards the editor route while allowing standalone search and shortcuts', () => {
    expect(fromHash('', false)).toBe('home')
    expect(fromHash('#invalid', true)).toBe('home')
    expect(fromHash('#new', true)).toBe('home')
    expect(fromHash('#editor', false)).toBe('home')
    expect(fromHash('#editor', true)).toBe('editor')
    expect(fromHash('#discard', false)).toBe('home')
    expect(fromHash('#search', false)).toBe('search')
    expect(fromHash('#shortcuts', false)).toBe('help')
  })

  it('keeps generated files in session and preserves work across Back and Forward', () => {
    const mock = browser('#outputs')
    const session = app(startSession())
    expect(session.current.screen).toBe('home')
    session.pages.outputs()
    expect(mock.history.pushState).not.toHaveBeenCalled()

    mock.location.hash = '#editor'
    const opened = open(session.current, 'board', 'Loaded')
    session.set(opened.merge({
      opened: false,
      screen: 'editor',
      editor: opened.editor.set('draft', 'meta.name: Preserved draft'),
    }))
    const board = session.current.editor
    session.pages.outputs()
    expect(session.current.screen).toBe('outputs')
    expect(mock.location.hash).toBe('#outputs')
    expect(mock.history.state).toEqual({ id: 'board', from: '#editor' })
    expect(session.current.editor).toBe(board)
    session.pages.back()
    expect(mock.history.back).toHaveBeenCalledOnce()
    session.set(restore(session.current, '#editor', 'board'))
    expect(session.current.screen).toBe('editor')
    session.set(restore(session.current, '#outputs', 'board'))
    expect(session.current.screen).toBe('outputs')
    expect(session.current.editor).toBe(board)
  })

  it('retains separate drafts and editor snapshots when traversing between boards', () => {
    browser()
    const first = open(startSession(), 'first', 'First')
    const draftedFirst = updateEditor(
      first,
      (editor) => editor.set('draft', 'meta.name: First draft'),
      first.id,
    )
    const second = open(draftedFirst, 'second', 'Second')
    const draftedSecond = updateEditor(
      second,
      (editor) => editor.set('draft', 'meta.name: Second draft'),
      second.id,
    )

    const back = restore(draftedSecond, '#editor', 'first')
    expect(back.editor.current.name).toBe('First')
    expect(back.editor.draft).toBe('meta.name: First draft')
    expect(back.editor.pending).toBeNull()
    const forward = restore(back, '#editor', 'second')
    expect(forward.editor.current.name).toBe('Second')
    expect(forward.editor.draft).toBe('meta.name: Second draft')
  })

  it('adds boards in order, preserving separate drafts and histories when switching', () => {
    const mock = browser('#editor')
    const first = open(startSession(), 'first', 'First').merge({ opened: false, screen: 'editor' })
    const session = app(first.set('editor', first.editor.merge({
      draft: 'meta.name: First draft',
      past: first.editor.past.push(first.editor.current),
    })))
    session.pages.addAnother()
    expect(session.current.screen).toBe('home')
    expect(session.current.adding).toBe(true)
    expect(mock.location.hash).toBe('#add-keyboard')
    expect(mock.history.state).toEqual({ id: 'first', from: '#editor' })
    session.set(open(session.current, 'second', 'Second'))
    const reset = vi.fn()
    syncPage(session.current, session.set, reset)
    expect(reset).not.toHaveBeenCalled()
    expect(session.current.adding).toBe(false)
    expect(openEditors(session.current).keySeq().toArray()).toEqual(['first', 'second'])
    expect(session.current.editor.current.name).toBe('Second')
    session.pages.activate('first')
    session.pages.updateBoard('first', (editor) => editor.set('selected', 'key'))
    expect(session.current.editor.draft).toBe('meta.name: First draft')
    expect(session.current.editor.past.size).toBe(1)
    expect(session.current.editor.selected).toBe('key')
    expect(openEditors(session.current).get('second')?.current.name).toBe('Second')
  })

  it('finishes writes on an inactive board without changing the active board or browser history', () => {
    const mock = browser('#editor')
    const first = open(startSession(), 'first', 'First').merge({ opened: false, screen: 'editor' })
    const session = app(first.set('editor', first.editor.set('saving', true)))
    const finish = session.pages.updateBoard
    session.pages.addAnother()
    session.set(open(session.current, 'second', 'Second').merge({ opened: false, screen: 'editor' }))
    const history = mock.history.state
    finish('first', (editor) => editor.merge({ saving: false, saveError: 'Write failed' }))
    expect(session.current.id).toBe('second')
    expect(session.current.editor.saveError).toBe('')
    expect(mock.history.state).toBe(history)
    expect(openEditors(session.current).get('first')).toMatchObject({
      saving: false,
      saveError: 'Write failed',
    })
    session.pages.activate('first')
    expect(session.current.editor.saveError).toBe('Write failed')
    session.pages.closeBoard('second')
    finish('second', (editor) => editor.set('error', 'Closed board'))
    expect(session.current.saved.has('second')).toBe(false)
  })

  it('keeps pending confirmation intact when the active board finishes a write', () => {
    browser('#editor')
    const first = open(startSession(), 'first', 'First').merge({ opened: false, screen: 'editor' })
    const session = app(first.set('editor', first.editor.set('saving', true)))
    const confirm = vi.fn()
    session.pages.requestDiscard(confirm)
    session.pages.updateBoard('first', (editor) => editor.set('saving', false))
    expect(session.current.proceed).toBe(confirm)
    expect(session.current.editor.saving).toBe(false)
  })

  it('uses the supported disk picker and otherwise opens the Home file upload', () => {
    const mock = browser('#editor')
    const first = open(startSession(), 'first', 'First').merge({ opened: false, screen: 'editor' })
    const session = app(first)
    const click = vi.fn()
    mock.document.querySelector.mockReturnValue({ click })
    session.pages.onOpen()
    expect(session.current.screen).toBe('home')
    expect(mock.document.querySelector).toHaveBeenLastCalledWith('.gallery-upload input')
    Object.assign(mock.window, { isSecureContext: true, showOpenFilePicker: vi.fn() })
    vi.stubGlobal('FileSystemFileHandle', class { createWritable() {} })
    session.pages.onOpen()
    expect(mock.document.querySelector).toHaveBeenLastCalledWith('.gallery-disk')
    expect(click).toHaveBeenCalledTimes(2)
  })

  it('cancels a pending addition on Back and restores the add route on Forward', () => {
    browser('#editor')
    const first = open(startSession(), 'first', 'First').merge({ opened: false, screen: 'editor' })
    const session = app(first)
    session.pages.addAnother()
    session.pages.update((editor) => editor.set('pending', {
      config: read('points.zones.matrix: {}'),
      name: 'Second',
      opened: true,
    }))
    const result = session.pages.update
    session.set(restore(session.current, '#editor', 'first'))
    result((editor) => editor.set('draft', 'stale upload'))
    expect(session.current.editor.pending).toBeNull()
    expect(session.current.editor.draft).toBeNull()
    expect(session.current.adding).toBe(false)
    session.set(restore(session.current, '#add-keyboard', 'first'))
    expect(session.current.adding).toBe(true)
    expect(session.current.ids.toArray()).toEqual(['first'])
  })

  it('replaces only the active board on ordinary Home and never restores a closed board', () => {
    browser('#editor')
    const first = open(startSession(), 'first', 'First').merge({ opened: false, screen: 'editor' })
    const session = app(first)
    session.pages.addAnother()
    session.set(open(session.current, 'second', 'Second').merge({ opened: false, screen: 'editor' }))
    session.pages.onHome()
    session.set(open(session.current, 'third', 'Third').merge({ opened: false, screen: 'editor' }))
    expect(session.current.ids.toArray()).toEqual(['first', 'third'])
    session.pages.closeBoard('third')
    expect(session.current.id).toBe('first')
    expect(session.current.saved.has('third')).toBe(false)
    session.set(restore(session.current, '#editor', 'third'))
    expect(session.current.id).toBe('first')
    session.pages.closeBoard('first')
    expect(session.current.ids.toArray()).toEqual(['first'])
  })

  it('stores only routing data in browser history and starts without a board on reload', () => {
    const mock = browser('#home')
    let current = open(startSession(), 'board', 'Loaded')
    const set = (action: SetStateAction<Session>) => {
      current = typeof action === 'function' ? action(current) : action
    }
    const reset = vi.fn()
    syncPage(current, set, reset)
    expect(reset).toHaveBeenCalledOnce()
    expect(mock.history.state).toStrictEqual({ id: 'board', from: '#home' })
    expect(mock.location.hash).toBe('#editor')
    expect(current.screen).toBe('editor')

    const reloaded = startSession()
    expect(reloaded.screen).toBe('home')
    expect(reloaded.id).toBe('')
    expect(reloaded.saved.isEmpty()).toBe(true)
    expect(reloaded.editor.current.config.isEmpty()).toBe(true)
  })

  it('normalizes the legacy new route to Home and retains editor work through Home navigation', () => {
    const mock = browser('#new')
    let current = startSession()
    const set = (action: SetStateAction<Session>) => {
      current = typeof action === 'function' ? action(current) : action
    }
    const reset = vi.fn()
    const cleanupHome = syncPage(current, set, reset)
    expect(mock.location.hash).toBe('#home')
    expect(mock.document.title).toBe('Home · Ergogen Studio')
    cleanupHome?.()
    current = open(current, 'board', 'Loaded')
    syncPage(current, set, reset)
    current = updateEditor(
      current,
      (editor) => editor.set('draft', 'meta.name: Preserved draft'),
      current.id,
    )
    const editorState = mock.history.state
    const cleanupEditor = syncPage(current, set, reset)
    const pop = mock.window.addEventListener.mock.calls.at(-1)![1]
    navigation(current, set).onHome()
    const homeState = mock.history.state
    expect(homeState).toEqual({ id: 'board', from: '#editor' })
    expect(current.screen).toBe('home')
    expect(mock.location.hash).toBe('#home')
    mock.history.state = editorState
    mock.location.hash = '#editor'
    pop()
    expect(current.screen).toBe('editor')
    expect(current.editor.draft).toBe('meta.name: Preserved draft')
    mock.history.state = homeState
    mock.location.hash = '#home'
    pop()
    expect(current.screen).toBe('home')
    expect(current.editor.draft).toBe('meta.name: Preserved draft')
    expect(reset).toHaveBeenCalledOnce()
    cleanupEditor?.()
  })

  it('routes search and help separately and filters search actions without a board', () => {
    const mock = browser('#home')
    let current = startSession()
    const set = (action: SetStateAction<Session>) => {
      current = typeof action === 'function' ? action(current) : action
    }
    const actions: Action[] = ['home', 'open', 'help', 'outline'].map((id) => ({
      id,
      label: id,
      group: 'Actions',
    }))
    navigation(current, set).search()
    expect(current.screen).toBe('search')
    expect(mock.location.hash).toBe('#search')
    expect(
      navigation(current, set)
        .available(actions)
        .map((action) => action.id),
    ).toEqual(['home', 'open', 'help'])
    navigation(current, set).help()
    expect(current.screen).toBe('help')
    expect(mock.location.hash).toBe('#shortcuts')
    expect(mock.history.state).toStrictEqual({ id: '', from: '#search' })
    navigation(current, set).back()
    expect(mock.history.back).toHaveBeenCalledOnce()
    expect(startSession().screen).toBe('help')
  })

  it('keeps confirmation inline and only continues when discarding is confirmed', () => {
    const mock = browser('#home')
    let current = startSession()
    const set = (action: SetStateAction<Session>) => {
      current = typeof action === 'function' ? action(current) : action
    }
    const proceed = vi.fn()
    navigation(current, set).requestDiscard(proceed)
    expect(current.proceed).toBe(proceed)
    expect(current.screen).toBe('home')
    expect(mock.location.hash).toBe('#home')
    expect(mock.history.pushState).not.toHaveBeenCalled()
    navigation(current, set).cancel()
    expect(current.proceed).toBeUndefined()
    expect(proceed).not.toHaveBeenCalled()
    navigation(current, set).requestDiscard(proceed)
    navigation(current, set).discard()
    expect(current.proceed).toBeUndefined()
    expect(proceed).toHaveBeenCalledOnce()
  })

  it('handles browser popstate and removes its listener on navigation cleanup', () => {
    const mock = browser('#search')
    let current = startSession()
    const set = (action: SetStateAction<Session>) => {
      current = typeof action === 'function' ? action(current) : action
    }
    const cleanup = syncPage(current, set, vi.fn())
    const pop = mock.window.addEventListener.mock.calls[0][1]
    expect(mock.document.title).toBe('Command search · Ergogen Studio')
    mock.location.hash = '#shortcuts'
    pop()
    expect(current.screen).toBe('help')
    cleanup?.()
    expect(mock.window.removeEventListener).toHaveBeenCalledWith(
      'popstate',
      pop,
    )
  })
})
