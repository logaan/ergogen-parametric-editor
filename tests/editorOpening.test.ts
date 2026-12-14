import { List } from 'immutable'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { editorHandlers, initialEditor, inspection, renderBoard, type Editor } from '../src/controllers/editor'
import { renameNode } from '../src/models/fields'
import { generate } from '../src/controllers/engine'
import { read } from '../src/models/design'
import { archive } from '../src/models/imports'
import { templateHash, templates } from '../src/models/templates'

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

function editor(initial: Editor, confirm = true, adding = false) {
  let state = initial
  const confirmDiscard = vi.fn<(proceed: () => void) => void>()
  const resetView = vi.fn()
  const update: Parameters<typeof editorHandlers>[1] = (value) => {
    state = typeof value === 'function' ? value(state) : value
  }
  return {
    get state() { return state },
    get handlers() {
      return editorHandlers(state, update, resetView, confirm ? confirmDiscard : undefined, adding)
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
  it('intercepts only ordinary example link clicks and keeps dirty confirmation', () => {
    const app = editor(pendingEdit())
    const preventDefault = vi.fn()
    const currentTarget = { hash: templateHash('Corney Island') }
    type Click = Parameters<typeof app.handlers.onChoose>[0]
    const click = (properties: Partial<Click> = {}) => app.handlers.onChoose({
      preventDefault, currentTarget, button: 0, ...properties,
    } as unknown as Click)
    click({ metaKey: true })
    click({ ctrlKey: true })
    click({ shiftKey: true })
    click({ altKey: true })
    click({ button: 1 })
    click({ defaultPrevented: true })
    expect(preventDefault).not.toHaveBeenCalled()
    expect(app.confirmDiscard).not.toHaveBeenCalled()
    click()
    expect(preventDefault).toHaveBeenCalledOnce()
    expect(app.confirmDiscard).toHaveBeenCalledOnce()
    expect(app.state.pending).toBeNull()
    app.confirmDiscard.mock.calls[0][0]()
    expect(app.state.pending?.name).toBe('Corney Island')
  })

  it('opens the empty starter with no implicit key or undo history', () => {
    const app = editor(initialEditor)
    const name = 'Empty YAML configuration'
    app.handlers.open(name, templates.get(name)!)
    render(app, { error: 'Input does not contain any points!' })
    expect(app.state.current.name).toBe(name)
    expect(app.state.current.board.keys.size).toBe(0)
    expect(app.state.past.size).toBe(0)
  })

  it('keeps global point defaults editable before creating the first zone', () => {
    const app = editor(initialEditor)
    app.handlers.open('Empty', 'points.zones: {}')
    render(app, { error: 'Input does not contain any points!' })
    const config = read('points: {zones: {}, key: {width: 17}}')
    app.handlers.tools.commit(config, ['points', 'key'], 'fields')
    render(app, { error: 'Input does not contain any points!' })
    expect(app.state.tool.path).toEqual(['points', 'key'])
    expect(app.state.error).toBe('')
    expect(app.state.current.config).toEqual(config)
    expect(app.state.past.size).toBe(1)
  })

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

  it('loads an additional design without asking to discard an existing draft', () => {
    const app = editor(pendingEdit(), true, true)
    app.handlers.open('Additional', replacement)
    expect(app.confirmDiscard).not.toHaveBeenCalled()
    expect(app.state.pending?.opened).toBe(true)
    render(app, { error: 'Ergogen rejected the configuration' })
    expect(app.state.current).toBe(original)
    expect(app.state.draft).toBe(draft)
    expect(app.state.tool).toBe(tool)
    expect(app.state.error).toBe('Ergogen rejected the configuration')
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
    app.handlers.tools.choose(['points'])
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
  app.handlers.tools.commit(config, root, 'fields')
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

describe('selection YAML', () => {
  const config = read(`
points:
  mirror: 10
  zones.matrix: {}
outlines.plate:
  - what: rectangle
cases.shell:
  - extrude: 2
  - extrude: 4
`)
  function selected(path: (string | number)[]) {
    const app = editor(initialEditor.set('current', { ...original, config }))
    app.handlers.selectLayers(List([path]))
    return app
  }

  it('edits a case part without replacing its siblings or losing selection', () => {
    const path = ['cases', 'shell', 1]
    const app = selected(path)
    expect(inspection(app.state).source).toBe('extrude: 4\n')
    app.handlers.setDraft('extrude: 6')
    app.handlers.apply()
    expect(app.state.pending?.config.toJS().cases).toEqual({
      shell: [{ extrude: 2 }, { extrude: 6 }],
    })
    expect(app.state.pending?.next?.path).toEqual(path)
  })

  it('allows a list or scalar as the selected fragment', () => {
    const outline = selected(['outlines', 'plate'])
    expect(inspection(outline.state).source).toBe('- what: rectangle\n')
    outline.handlers.setDraft('- what: circle')
    outline.handlers.apply()
    expect(outline.state.pending?.config.getIn(['outlines', 'plate', 0, 'what'])).toBe('circle')
    const mirror = selected(['points', 'mirror'])
    expect(inspection(mirror.state).source).toBe('10\n')
    mirror.handlers.setDraft('12')
    mirror.handlers.apply()
    expect(mirror.state.pending?.config.getIn(['points', 'mirror'])).toBe(12)
  })

  it('shows the whole configuration for Keyboard and requires a mapping', () => {
    const app = selected(['keyboard'])
    expect(read(inspection(app.state).source)).toEqual(config)
    app.handlers.setDraft('12')
    app.handlers.apply()
    expect(app.state.error).toContain('Expected a YAML mapping')
    expect(app.state.pending).toBeNull()
  })
})

describe('direct file editing', () => {
  const disk = { handle: { name: 'linked.yml' } as FileSystemFileHandle, text: replacement }
  it('links only after successful rendering and unlinks when replaced by a copy', async () => {
    const app = editor(initialEditor)
    const result = await generate(read(replacement).toJS())
    app.handlers.open('linked', replacement, disk)
    expect(app.state.disk).toBeUndefined()
    render(app, result)
    expect(app.state.disk).toBe(disk)
    expect(app.state.savedConfig).toBe(app.state.current.config)
    app.handlers.open('invalid', replacement)
    render(app, { error: 'Invalid' })
    expect(app.state.disk).toBe(disk)
    app.handlers.open('copy', replacement)
    render(app, result)
    expect(app.state.disk).toBeUndefined()
    expect(app.state.savedConfig).toBeUndefined()
  })

  it('keeps each bundle on edited and restored snapshots and unlinks converted JSON', async () => {
    const bundle = archive({ extension: 'ekb' })
    const app = editor(initialEditor)
    const config = read(replacement)
    app.update((state) => state.set('pending', { config, name: 'Converted', opened: true, bundle }))
    render(app, await generate(config.toJS()))
    expect(app.state.current.bundle).toBe(bundle)

    app.handlers.change(original.config, [], List())
    render(app, await generate(original.config.toJS()))
    expect(app.state.current.bundle).toBe(bundle)
    app.handlers.undo()
    expect(app.state.current.bundle).toBe(bundle)
    app.handlers.redo()
    expect(app.state.current.bundle).toBe(bundle)

    const source = { handle: { name: 'layout.json' } as FileSystemFileHandle, text: '[["A"]]' }
    app.update((state) => state.set('pending', { config, name: 'Layout', opened: true, disk: source }))
    render(app, { ...await generate(config.toJS()), converted: true })
    expect(app.state.disk).toBeUndefined()
    expect(app.state.current.bundle).toBeUndefined()
  })

  it('keeps the last saved version independent of undo and redo', async () => {
    const write = vi.fn()
    const file = {
      ...disk,
      handle: {
        name: 'linked.yml',
        getFile: async () => ({ text: async () => replacement }),
        createWritable: async () => ({ write, close: async () => {} }),
      } as unknown as FileSystemFileHandle,
    }
    const app = editor(initialEditor)
    app.handlers.open('linked', replacement, file)
    render(app, await generate(read(replacement).toJS()))
    await app.handlers.onDownload()
    expect(write).not.toHaveBeenCalled()
    app.handlers.change(original.config, [], List())
    render(app, await generate(original.config.toJS()))
    const saving = app.handlers.onDownload()
    expect(app.state.saving).toBe(true)
    app.handlers.undo()
    await saving
    expect(write).toHaveBeenCalledTimes(1)
    expect(app.state.saving).toBe(false)
    expect(app.state.savedConfig).not.toBe(app.state.current.config)
    app.handlers.redo()
    expect(app.state.savedConfig).toBe(app.state.current.config)
    expect(app.state.disk?.handle).toBe(file.handle)
  })
})

it('keeps the last property change when naming a part before rendering finishes', () => {
  const config = read('points.zones.original: {}\noutlines.plate: [{what: rectangle, size: 18}]')
  const app = editor(initialEditor.set('current', { ...original, config }))
  const path = ['outlines', 'plate', 0]
  app.handlers.selectLayers(List([path]))
  const edited = config.setIn([...path, 'size'], 20)
  app.handlers.tools.setTool(app.state.tool.set('edits', edited))
  app.handlers.tools.commit(edited, path, 'fields')
  const tools = app.handlers.tools
  const renamed = renameNode(tools.pendingFields!, path, 'body')
  tools.commit(renamed, ['outlines', 'plate', 'body'], 'rename')
  expect(app.confirmDiscard).not.toHaveBeenCalled()
  expect(app.state.pending?.config.getIn(['outlines', 'plate', 'body', 'size'])).toBe(20)
  expect(app.state.tool.edits).toBeNull()
})
