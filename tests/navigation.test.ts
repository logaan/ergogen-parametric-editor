import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SetStateAction } from 'react'
import { read } from '../src/models/design'
import type { Action } from '../src/controllers/commands'
import {
  fromHash,
  navigation,
  restore,
  startSession,
  syncPage,
  updateEditor,
  type Session,
} from '../src/controllers/navigation'

type HistoryEntry = { id: string; from?: string }

function browser(hash = '') {
  const location = { hash }
  const document = { title: '' }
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

afterEach(() => vi.unstubAllGlobals())

describe('page navigation', () => {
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
