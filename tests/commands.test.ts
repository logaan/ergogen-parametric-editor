import { List } from 'immutable'
import { describe, expect, it, vi } from 'vitest'
import {
  commandHandlers,
  initialCommands,
  searchActions,
  type Action,
} from '../src/controllers/commands'
import { actionsFor, keyboardAction } from '../src/controllers/actions'
import { canvasHandlers, initialViewport } from '../src/controllers/canvas'
import { editorHandlers, initialEditor } from '../src/controllers/editor'
import { pointsHandlers } from '../src/controllers/points'
import { pcbHandlers } from '../src/controllers/pcb'
import { shapeHandlers } from '../src/controllers/shapes'

const actions: Action[] = [
  {
    id: 'open',
    label: 'Open configuration',
    group: 'Files',
    shortcut: 'Mod+O',
  },
  { id: 'zone', label: 'Add zone', group: 'Points', shortcut: 'Z' },
  { id: 'zoom', label: 'Zoom in', group: 'View', shortcut: '+' },
  { id: 'view', label: 'Show points workspace', group: 'Workspaces' },
  { id: 'copy', label: 'Copy selection', group: 'Edit', disabled: true },
]

describe('command search', () => {
  it('keeps action order when the query is empty', () => {
    expect(searchActions(actions, ' ').map((action) => action.id)).toEqual(
      actions.map((action) => action.id),
    )
  })

  it('ranks matching labels ahead of group matches', () => {
    expect(searchActions(actions, 'POINTS').map((action) => action.id)).toEqual(
      ['view', 'zone'],
    )
  })

  it('matches non-contiguous characters and multiple words', () => {
    expect(searchActions(actions, 'az')[0]?.id).toBe('zone')
    expect(searchActions(actions, 'zone add')[0]?.id).toBe('zone')
    expect(searchActions(actions, 'zq3')).toEqual([])
  })

  it('shows disabled commands without selecting them', () => {
    const state = initialCommands.merge({ mode: 'search', query: 'copy' })
    const handlers = commandHandlers(
      state,
      () => {},
      actions,
      () => {},
      () => {},
    )
    expect(handlers.results).toEqual([actions[4]])
    expect(handlers.index).toBe(-1)
  })

  it('collects all labeled shortcuts by action group for help', () => {
    const handlers = commandHandlers(
      initialCommands.set('mode', 'help'),
      () => {},
      actions,
      () => {},
      () => {},
    )
    expect(handlers.groups.toJS()).toEqual({
      Files: [actions[0]],
      Points: [actions[1]],
      View: [actions[2]],
    })
  })

  it('runs enabled actions without changing page or search state itself', () => {
    const update = vi.fn()
    const execute = vi.fn()
    const back = vi.fn()
    const handlers = commandHandlers(
      initialCommands.set('mode', 'search'),
      update,
      actions,
      execute,
      back,
    )
    const choose = (action: string) =>
      handlers.onChoose({
        currentTarget: { dataset: { action } },
      } as unknown as Parameters<typeof handlers.onChoose>[0])
    choose('copy')
    choose('open')
    expect(execute.mock.calls).toEqual([['open']])
    expect(update).not.toHaveBeenCalled()
    expect(back).not.toHaveBeenCalled()
    handlers.onBack()
    expect(back).toHaveBeenCalledOnce()
  })

  it('moves past unavailable results and runs the highlighted action with Enter', () => {
    const update = vi.fn()
    const run = vi.fn()
    const results = [actions[0], actions[4], actions[1]]
    const state = initialCommands.set('mode', 'search')
    const handlers = commandHandlers(state, update, results, run, vi.fn())
    const key = (key: string) => ({
      key,
      nativeEvent: { isComposing: false },
      currentTarget: { closest: () => null },
      preventDefault: vi.fn(),
    })
    handlers.onSearchKey(
      key('ArrowDown') as unknown as Parameters<typeof handlers.onSearchKey>[0],
    )
    const next = update.mock.calls[0][0](state)
    const updated = commandHandlers(next, update, results, run, vi.fn())
    updated.onSearchKey(
      key('Enter') as unknown as Parameters<typeof updated.onSearchKey>[0],
    )
    expect(run.mock.calls).toEqual([['zone']])
  })
})

function editorActions() {
  const handlers = editorHandlers(initialEditor, vi.fn(), vi.fn(), vi.fn())
  const { tools } = handlers
  return actionsFor({
    state: initialEditor,
    handlers,
    canvas: canvasHandlers(
      tools.board,
      initialViewport,
      vi.fn(),
      vi.fn(),
      handlers.transform,
    ),
    points: pointsHandlers(tools),
    shapes: shapeHandlers(tools),
    pcb: pcbHandlers(tools),
    clips: List(),
    setClips: vi.fn(),
    toggleLayers: vi.fn(),
    pages: { search: vi.fn(), help: vi.fn(), onNew: vi.fn() },
    dirty: false,
  }).actions
}

describe('editor keyboard bindings', () => {
  const bindings = editorActions()
  const actionFor = (key: string, flags: Partial<KeyboardEvent> = {}) =>
    keyboardAction({ key, ...flags } as KeyboardEvent, bindings)?.id

  it('keeps one action per shortcut and assigns mnemonics to layers and configuration', () => {
    const shortcuts = bindings.flatMap((action) =>
      action.shortcut ? [action.shortcut] : [],
    )
    expect(new Set(shortcuts).size).toBe(shortcuts.length)
    expect(['p', 'o', 'b', 'c', 'u', 'm'].map((key) => actionFor(key))).toEqual(
      ['points', 'outlines', 'pcbs', 'cases', 'units', 'meta'],
    )
  })

  it('distinguishes shifted letters and treats uppercase Caps Lock letters consistently', () => {
    expect(actionFor('k')).toBe('keyboard')
    expect(actionFor('C')).toBe('cases')
    expect(actionFor('C', { shiftKey: true })).toBe('column')
    expect(actionFor('r', { shiftKey: true })).toBe('row')
    expect(actionFor('p', { shiftKey: true })).toBe('place')
    expect(actionFor('k', { shiftKey: true })).toBeUndefined()
    expect(actionFor('O', { metaKey: true })).toBe('open')
    expect(actionFor('o', { ctrlKey: true })).toBe('open')
    expect(actionFor('z', { metaKey: true, shiftKey: true })).toBe('redo')
  })

  it('uses the resulting punctuation and retains shifted nudges and zoom aliases', () => {
    expect(actionFor('?', { shiftKey: true })).toBe('help')
    expect(actionFor('+', { shiftKey: true })).toBe('zoom-in')
    expect(actionFor('=')).toBe('zoom-in')
    expect(actionFor('ArrowRight', { shiftKey: true })).toBe(
      'nudgeArrowRighttrue',
    )
    expect(actionFor('h')).toBe('pan')
    expect(actionFor('v')).toBe('select')
  })
})
