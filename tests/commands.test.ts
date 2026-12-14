import { pathDraft } from '../src/models/outlinePath'
import { List } from 'immutable'
import { describe, expect, it, vi } from 'vitest'
import {
  commandHandlers,
  initialCommands,
  searchActions,
  type Action,
} from '../src/controllers/commands'
import { actionsFor, keyboardAction, listen } from '../src/controllers/actions'
import { canvasHandlers, initialViewport } from '../src/controllers/canvas'
import { editorHandlers, initialEditor } from '../src/controllers/editor'
import { pointsHandlers } from '../src/controllers/points'
import { pcbHandlers } from '../src/controllers/pcb'
import type { Clip } from '../src/models/clipboard'
import { shapeHandlers } from '../src/controllers/shapes'
import { libraryOutlines, stockFootprints } from '../src/models/catalog'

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

function editorController(
  options: Partial<Parameters<typeof actionsFor>[0]> = {},
) {
  const state = options.state ?? initialEditor
  const handlers = editorHandlers(state, vi.fn(), vi.fn(), vi.fn())
  const { tools } = handlers
  return actionsFor({
    state,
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
    pages: { outputs: vi.fn(), search: vi.fn(), help: vi.fn(), onHome: vi.fn(), onOpen: vi.fn() },
    dirty: false,
    ...options,
  })
}

function editorActions(options?: Partial<Parameters<typeof actionsFor>[0]>) {
  return editorController(options).actions
}

it('registers every library outline and stock footprint as a unique search action', () => {
  const actions = editorActions()
  const ids = actions.map(({ id }) => id)
  expect(new Set(ids).size).toBe(ids.length)
  for (const kind of Object.keys(libraryOutlines))
    expect(actions).toContainEqual(expect.objectContaining({ id: 'outline-' + kind, group: 'Outlines' }))
  for (const kind of Object.keys(stockFootprints))
    expect(actions).toContainEqual(expect.objectContaining({ id: kind, group: 'PCBs' }))
  expect(searchActions(actions, 'mx outline')[0]?.id).toBe('outline-mx')
  expect(searchActions(actions, 'mx footprint')[0]?.id).toBe('mx')
})

it('reserves Backspace and disables SVG import while sketching either kind of outline', () => {
  const idle = initialEditor.tool.set('path', ['outlines'])
  for (const tool of [idle, idle.set('action', 'draw-polygon'), idle.set('pathDraft', pathDraft())]) {
    const actions = editorActions({ state: initialEditor.set('tool', tool) })
    const drawing = tool !== idle
    const backspace = keyboardAction({ key: 'Backspace' } as KeyboardEvent, actions)
    expect(backspace?.id).toBe(drawing ? 'undo-sketch-point' : 'delete')
    expect(actions.find(action => action.id === 'finish')?.disabled).toBe(!drawing)
    expect(actions.find(action => action.id === 'import-outline-svg')?.disabled).toBe(drawing)
  }
})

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
    expect(actionFor('Home')).toBe('home')
    expect(actionFor('n')).toBeUndefined()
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

  it.each([{ metaKey: true }, { ctrlKey: true }])(
    'maps modified zoom shortcuts and all their punctuation aliases with %j',
    (modifier) => {
      expect(
        ['0', '1', '2', '3', '9', '+', '=', '-', '_'].map((key) =>
          actionFor(key, { ...modifier, shiftKey: key === '+' || key === '_' }),
        ),
      ).toEqual([
        'fit',
        'zoom-100',
        'zoom-200',
        'zoom-300',
        'fill',
        'zoom-in',
        'zoom-in',
        'zoom-out',
        'zoom-out',
      ])
      expect(['0', '1', '2', '3', '9'].map((key) => actionFor(key))).toEqual(
        Array(5).fill(undefined),
      )
      expect(actionFor('f')).toBe('fit')
      expect(actionFor('-')).toBe('zoom-out')
    },
  )

  it('passes absolute zoom percentages and signed steps to the canvas', () => {
    const zoom = vi.fn()
    const setZoom = vi.fn()
    const canvas = canvasHandlers(
      initialEditor.current.board,
      initialViewport,
      vi.fn(),
      vi.fn(),
      vi.fn(),
    )
    const controller = editorController({
      canvas: { ...canvas, zoom, setZoom },
    })
    for (const id of [
      'zoom-100',
      'zoom-200',
      'zoom-300',
      'zoom-in',
      'zoom-out',
    ])
      controller.execute(id)
    expect(setZoom.mock.calls).toEqual([[1], [2], [3]])
    expect(zoom.mock.calls).toEqual([[0.2], [-0.2]])
  })

  it('passes the current canvas to fit and fill commands', () => {
    const fit = vi.fn()
    const fill = vi.fn()
    const element = {}
    const querySelector = vi.fn(() => element)
    const canvas = canvasHandlers(initialEditor.current.board, initialViewport, vi.fn(), vi.fn(), vi.fn())
    vi.stubGlobal('document', { querySelector })
    try {
      const controller = editorController({ canvas: { ...canvas, fit, fill } })
      controller.execute('fit')
      controller.execute('fill')
      expect(querySelector.mock.calls).toEqual([['.board-canvas'], ['.board-canvas']])
      expect(fit).toHaveBeenCalledWith(element)
      expect(fill).toHaveBeenCalledWith(element)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('nudges the whole keyboard in screen directions and offers unique rotation shortcuts', () => {
    const keyboard = { move: vi.fn(), rotate: vi.fn(), reset: vi.fn() }
    const canvas = canvasHandlers(initialEditor.current.board, initialViewport.set('flipped', true), vi.fn(), vi.fn(), vi.fn())
    const controller = editorController({ keyboard, canvas })
    const bindings = controller.actions.flatMap(({ shortcut }) => shortcut ? [shortcut] : [])
    expect(new Set(bindings).size).toBe(bindings.length)
    function press(key: string, shiftKey = false) {
      const id = keyboardAction({ key, shiftKey } as KeyboardEvent, controller.actions)?.id
      if (id) controller.execute(id)
    }
    press('ArrowRight')
    press('ArrowUp', true)
    expect(keyboard.move.mock.calls).toEqual([[{ x: -0.1, y: 0 }], [{ x: 0, y: 1 }]])
    press('[')
    press(']')
    press('{', true)
    press(']', true)
    expect(keyboard.rotate.mock.calls).toEqual([[-1], [1], [-15], [15]])
    const reset = searchActions(controller.actions, 'reset keyboard')[0]
    controller.execute(reset.id)
    expect(keyboard.reset).toHaveBeenCalledOnce()
  })

  it('opens and closes selection visibility options from canvas shortcuts', () => {
    const toggleVisibilityDrawer = vi.fn()
    const closeVisibilityDrawer = vi.fn()
    const controller = editorController({
      toggleVisibilityDrawer,
      closeVisibilityDrawer,
    })
    const shortcut = { key: 'T', shiftKey: true } as KeyboardEvent
    expect(keyboardAction(shortcut, controller.actions)?.id).toBe('visibility')
    const action = searchActions(controller.actions, 'visibility')[0]
    controller.execute(action.id)
    expect(action.label).toBe('Selection visibility options')
    expect(toggleVisibilityDrawer).toHaveBeenCalledOnce()
    controller.execute('cancel')
    expect(closeVisibilityDrawer).toHaveBeenCalledOnce()
    expect(
      editorActions().find((item) => item.id === 'visibility')?.disabled,
    ).toBe(true)
  })

  it('protects the keyboard root from clipboard and deletion actions', () => {
    const keyboard = { move: vi.fn(), rotate: vi.fn(), reset: vi.fn() }
    const state = initialEditor.set('tool', initialEditor.tool.merge({
      path: ['keyboard'],
      selection: List([['keyboard']]),
    }))
    const controller = editorController({ keyboard, state, clips: List<Clip>([{} as Clip]) })
    expect(controller.actions.filter(({ id }) => ['copy', 'cut', 'paste', 'delete'].includes(id))
      .every(({ disabled }) => disabled)).toBe(true)
  })

  it('leaves native clipboard shortcuts available without an object selection', () => {
    const clips = List<Clip>([{} as Clip])
    const clipboard = editorActions({ clips })
    for (const key of ['c', 'x', 'v']) {
      expect(
        keyboardAction({ key, metaKey: true } as KeyboardEvent, clipboard),
      ).toBeUndefined()
    }
    expect(clipboard.find(({ id }) => id === 'paste')?.disabled).toBe(true)
  })

  it('lets people copy selected text even while objects are selected', () => {
    const clips = List<Clip>([{} as Clip])
    const state = initialEditor.set(
      'tool',
      initialEditor.tool.merge({
        path: ['points', 'zones', 'matrix'],
        selection: List([['points', 'zones', 'matrix']]),
      }),
    )
    const clipboard = editorActions({ clips, state })
    const shortcut = (key: string) =>
      keyboardAction({ key, metaKey: true } as KeyboardEvent, clipboard)?.id
    expect(['c', 'x', 'v'].map(shortcut)).toEqual(['copy', 'cut', 'paste'])
    vi.stubGlobal('document', { getSelection: () => ({ isCollapsed: false }) })
    try {
      expect(['c', 'x', 'v'].map(shortcut)).toEqual([
        undefined,
        undefined,
        undefined,
      ])
      expect(clipboard.find(({ id }) => id === 'copy')?.disabled).toBe(false)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('labels the panel actions according to their visibility', () => {
    const visible = editorActions({
      layersVisible: true,
      toggleDetails: vi.fn(),
      detailsVisible: false,
    })
    expect(keyboardAction({ key: 'l' } as KeyboardEvent, visible)?.label).toBe(
      'Hide layers',
    )
    expect(
      keyboardAction({ key: 'L', shiftKey: true } as KeyboardEvent, visible)
        ?.label,
    ).toBe('Show details')
  })

  it('keeps native text field bindings while allowing Mod+Enter', () => {
    class TextField {
      closest() {
        return this
      }
    }
    vi.stubGlobal('Element', TextField)
    try {
      const target = new TextField() as unknown as EventTarget
      expect(actionFor('a', { target, ctrlKey: true })).toBeUndefined()
      expect(actionFor('Home', { target })).toBeUndefined()
      expect(actionFor('Enter', { target, ctrlKey: true })).toBe('apply')
      expect(actionFor('o', { target, ctrlKey: true })).toBe('open')
      expect(actionFor('s', { target, ctrlKey: true })).toBe('save')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('labels and runs the file-opening command across supported browsers and upload fallback', () => {
    const onOpen = vi.fn()
    const pages = { outputs: vi.fn(), search: vi.fn(), help: vi.fn(), onHome: vi.fn(), onOpen }
    const upload = editorController({ pages })
    expect(searchActions(upload.actions, 'upload configuration')[0]?.id).toBe('open')
    upload.execute('open')
    const addEventListener = vi.fn()
    vi.stubGlobal('window', { addEventListener, isSecureContext: true, showOpenFilePicker: vi.fn() })
    vi.stubGlobal('FileSystemFileHandle', class { createWritable() {} })
    try {
      const direct = editorController({ pages })
      expect(searchActions(direct.actions, 'open configuration')[0]?.id).toBe('open')
      listen('help', vi.fn(), direct)
      const preventDefault = vi.fn()
      addEventListener.mock.calls[0][1]({ key: 'o', metaKey: true, preventDefault })
      expect(preventDefault).toHaveBeenCalledOnce()
      expect(onOpen).toHaveBeenCalledTimes(2)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('labels linked saves and disables them while saving or rendering', () => {
    const key = {
      name: 'matrix', zone: 'matrix', column: 'default', row: 'default',
      x: 0, y: 0, r: 0, width: 18, height: 18, mirrored: false,
    }
    const current = {
      ...initialEditor.current,
      board: { ...initialEditor.current.board, keys: List([key]) },
    }
    const standalone = initialEditor.set('current', current)
    const linked = standalone.set('disk', {} as NonNullable<typeof standalone.disk>)
    const onDownload = vi.fn()
    function save(state: typeof linked) {
      const handlers = { ...editorHandlers(state, vi.fn(), vi.fn()), onDownload }
      const controller = editorController({ state, handlers })
      const action = keyboardAction({ key: 's', metaKey: true } as KeyboardEvent, controller.actions)
      controller.execute('save')
      return action
    }
    expect(save(standalone)).toMatchObject({ label: 'Download configuration', disabled: false })
    expect(save(linked)).toMatchObject({ label: 'Save configuration', disabled: false })
    expect(save(linked.set('saving', true))?.disabled).toBe(true)
    expect(save(linked.set('pending', { config: current.config, name: current.name }))?.disabled).toBe(true)
    expect(onDownload).toHaveBeenCalledTimes(2)
  })
})
