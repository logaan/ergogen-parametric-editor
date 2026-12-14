import { List } from 'immutable'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { editorHandlers, initialEditor, renderBoard, type Editor } from '../src/controllers/editor'
import { generate } from '../src/controllers/engine'
import { read } from '../src/models/design'

const original = {
  ...initialEditor.current,
  config: read('points.zones.original: {}'),
  name: 'Original',
}
const draft = 'points.zones.edited: {}'
const replacement = 'points.zones.next: {}'
const tool = initialEditor.tool.merge({
  path: ['points', 'zones', 'original'],
  selection: List([['points', 'zones', 'original']]),
  edits: read(draft),
})

function editor(initial: Editor, confirm = true) {
  let state = initial
  const confirmDiscard = vi.fn<(proceed: () => void) => void>()
  const resetView = vi.fn()
  const update: Parameters<typeof editorHandlers>[1] = (value) => {
    state = typeof value === 'function' ? value(state) : value
  }
  return {
    get state() { return state },
    get handlers() {
      return editorHandlers(state, update, resetView, confirm ? confirmDiscard : undefined)
    },
    update,
    confirmDiscard,
    resetView,
  }
}

function pendingEdit() {
  return initialEditor.merge({ current: original, tool, draft, past: List([original]) })
}

function render(app: ReturnType<typeof editor>, data: unknown) {
  const worker = { onmessage: (_event: { data: unknown }) => {}, postMessage: vi.fn(), terminate: vi.fn() }
  vi.stubGlobal('Worker', class { constructor() { return worker } })
  const stop = renderBoard(app.state.pending, app.update)
  worker.onmessage({ data })
  stop?.()
}

afterEach(() => vi.unstubAllGlobals())

describe('opening a design', () => {
  it('starts without a board or a pending render', () => {
    expect(initialEditor.current.name).toBe('')
    expect(initialEditor.current.config.isEmpty()).toBe(true)
    expect(initialEditor.current.board.keys.isEmpty()).toBe(true)
    expect(initialEditor.pending).toBeNull()
    expect(initialEditor.tool.selection.isEmpty()).toBe(true)
  })

  it('keeps edits and selection when a selected upload cannot be parsed', async () => {
    const app = editor(pendingEdit())
    const input = { value: 'invalid.yaml', files: [{ name: 'invalid.yaml', text: async () => 'points: [' }] }
    type Event = Parameters<typeof app.handlers.onUpload>[0]
    await app.handlers.onUpload({ currentTarget: input } as unknown as Event)
    expect(input.value).toBe('')
    expect(app.confirmDiscard).not.toHaveBeenCalled()
    expect(app.state.current).toBe(original)
    expect(app.state.tool).toBe(tool)
    expect(app.state.draft).toBe(draft)
    expect(app.state.pending).toBeNull()
    expect(app.state.error).toBeTruthy()
  })

  it('preserves the original board and drafts when a confirmed opening fails to render', () => {
    const app = editor(pendingEdit())
    app.handlers.open('Replacement', replacement)
    expect(app.confirmDiscard).toHaveBeenCalledTimes(1)
    expect(app.state.pending).toBeNull()
    app.confirmDiscard.mock.calls[0][0]()
    expect(app.state.pending?.opened).toBe(true)
    expect(app.state.current).toBe(original)
    expect(app.state.tool).toBe(tool)
    expect(app.state.draft).toBe(draft)
    render(app, { error: 'Ergogen rejected the configuration' })
    expect(app.state.pending).toBeNull()
    expect(app.state.current).toBe(original)
    expect(app.state.tool).toBe(tool)
    expect(app.state.draft).toBe(draft)
    expect(app.state.error).toBe('Ergogen rejected the configuration')
    expect(app.resetView).not.toHaveBeenCalled()
  })

  it('replaces the original, selection, drafts, and history only after a successful render', async () => {
    const app = editor(pendingEdit())
    app.handlers.open('Replacement', replacement)
    app.confirmDiscard.mock.calls[0][0]()
    expect(app.state.current).toBe(original)
    render(app, await generate(read(replacement).toJS()))
    expect(app.state.current.name).toBe('Replacement')
    expect(app.state.current.board.keys.first()?.name).toBe('next')
    expect(app.state.tool).toEqual(initialEditor.tool)
    expect(app.state.draft).toBeNull()
    expect(app.state.past.isEmpty()).toBe(true)
    expect(app.state.selected).toBe('')
    expect(app.state.scope).toBe('config')
    expect(app.state.pending).toBeNull()
  })
})

describe('discard transitions', () => {
  it('leaves dirty state untouched until the continuation runs', () => {
    const app = editor(pendingEdit())
    app.handlers.tools.choose(['outlines'])
    expect(app.state.tool).toBe(tool)
    expect(app.state.draft).toBe(draft)
    expect(app.resetView).not.toHaveBeenCalled()
    app.confirmDiscard.mock.calls[0][0]()
    expect(app.state.tool.path).toEqual(['outlines'])
    expect(app.state.draft).toBeNull()
    expect(app.state.tool.edits).toBeNull()
    expect(app.resetView).not.toHaveBeenCalled()
  })

  it('does not discard when the caller has supplied no confirmation screen', () => {
    const app = editor(pendingEdit(), false)
    app.handlers.setScope('points')
    expect(app.state.scope).toBe('config')
    expect(app.state.tool.edits).toBe(tool.edits)
    expect(app.state.draft).toBe(draft)
  })
})


describe('pasting a point group in Keys', () => {
  it.each([
    [['points', 'zones', 'matrix'], [], 'zone'],
    [['points', 'zones', 'matrix', 'columns', 'pasted'], ['points', 'zones', 'matrix'], 'column'],
  ])('selects the rendered members of %j within the appropriate focus', async (layer, focus, scope) => {
    const app = editor(initialEditor.set('current', original))
    const fixed = read(`
points:
  zones:
    matrix:
      columns: {pasted: {}, keep: {}}
      rows: {home: {}, top: {}}
`)
    app.handlers.change(fixed, [], List([layer]))
    const generated = await generate(fixed.toJS())
    render(app, generated)
    expect(app.state.tool.path).toEqual([])
    expect(app.state.tool.focus).toEqual(focus)
    const expected = generated.keys.filter(key => scope === 'zone' || key.column === 'pasted').map(key => ['keys', key.name])
    expect(app.state.tool.selection.toArray()).toEqual(expected)
    expect(app.state.selected).toBe(expected.at(-1)?.[1])
    expect(app.state.scope).toBe(scope)
  })
})

it('keeps the Keyboard root selected through property edits, undo and redo', async () => {
  const app = editor(initialEditor.set('current', original))
  const root = ['keyboard']
  app.handlers.selectLayers(List([root]))
  const config = read('points.zones.original: {}\nmeta.name: Test\nunits.pitch: 19')
  app.handlers.tools.setTool(app.state.tool.set('edits', config))
  app.handlers.tools.commit(config, root)
  render(app, await generate(config.toJS()))
  expect(app.state.current.config).toEqual(config)
  expect(app.state.tool.selection.toArray()).toEqual([root])
  app.handlers.undo()
  expect(app.state.tool.path).toEqual(root)
  expect(app.state.current.config).toEqual(original.config)
  app.handlers.redo()
  expect(app.state.tool.selection.toArray()).toEqual([root])
  expect(app.state.current.config.has('keyboard')).toBe(false)
})
