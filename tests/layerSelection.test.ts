import { List, OrderedMap } from 'immutable'
import { describe, expect, it } from 'vitest'
import { editorHandlers, initialEditor, inspection } from '../src/controllers/editor'
import { pointTools, pointWorkspace } from '../src/controllers/pointWorkspace'
import { layerSelection } from '../src/models/layerTree'
import { generate } from '../src/controllers/engine'
import { propertiesHandlers } from '../src/controllers/properties'
import { keyPath, read, type Board, type Config } from '../src/models/design'
import { pointSelectionKeys } from '../src/models/points'
import { write, type Path } from '../src/models/tree'

const config = read(`
points:
  mirror: 60
  zones:
    matrix:
      columns:
        left:
        right:
      rows:
        home:
        top:
    thumb.anchor.shift: [40, -20]
`)

async function render(source: Config): Promise<Board> {
  const result = await generate(source.toJS())
  return {
    ...result,
    keys: List(result.keys),
    outlines: OrderedMap(result.outlines),
    anchors: OrderedMap(result.anchors),
    mirrors: OrderedMap(result.mirrors),
    rotations: OrderedMap(result.rotations),
    units: OrderedMap(result.units),
  }
}

const board = await render(config)
const home = keyPath(board.keys.find(key => key.name === 'matrix_left_home')!)
const row = ['points', 'zones', 'matrix', 'rows', 'home']
const thumb = keyPath(board.keys.find(key => key.name === 'thumb')!)

function editor(source = config, layout = board) {
  const original = { name: 'Layers fixture', config: source, board: layout }
  let state = initialEditor.merge({ current: original, pending: null, selected: '' })
  return {
    get state() { return state },
    get handlers() {
      return editorHandlers(state, update => {
        state = typeof update === 'function' ? update(state) : update
      }, () => {})
    },
    select(...paths: Path[]) { this.handlers.selectLayers(List(paths)) },
    replace(snapshot: { config: Config, board: Board }) {
      state = state.merge({ current: { ...original, ...snapshot }, pending: null, past: List([original]) })
    },
  }
}

describe('Layers selection', () => {
  it.each([
    { layer: ['points', 'key'], focus: [] },
    { layer: ['points', 'zones', 'matrix', 'key'], focus: ['points', 'zones', 'matrix'] },
    { layer: ['points', 'zones', 'matrix', 'columns', 'left', 'key'], focus: home.slice(0, 5) },
  ])('edits declared defaults at $layer without targeting parent geometry', async ({ layer, focus }) => {
    const base = write(config, layer, { width: 15 })
    const app = editor(base)
    app.select(layer)
    expect(app.state.tool.focus).toEqual(focus)
    expect(app.state.scope).toBe('config')
    expect(app.state.selected).toBe('')
    expect(inspection(app.state)).toMatchObject({ path: layer, source: 'width: 15\n' })
    app.handlers.move({ x: 1, y: 0 })
    expect(app.state.pending).toBeNull()

    const props = () => propertiesHandlers(app.handlers.tools)
    props().addField({
      currentTarget: { dataset: { path: JSON.stringify(layer) }, value: 'height' },
    } as unknown as Parameters<ReturnType<typeof props>['addField']>[0])
    expect(app.state.pending?.config).toEqual(write(base, [...layer, 'height'], 18))
    expect(app.state.pending?.next?.path).toEqual(layer)

    app.handlers.setDraft('width: 17')
    app.handlers.apply()
    expect(app.state.pending?.config).toEqual(write(base, [...layer, 'width'], 17))
    const updated = await render(app.state.pending!.config)
    expect(updated.keys.find(key => key.name === 'matrix_left_home')?.width).toBe(17)
  })

  it('creates a reference mirror directly from Points properties', () => {
    const app = editor(config.deleteIn(['points', 'mirror']))
    app.select(['points'])
    const handlers = propertiesHandlers(app.handlers.tools)
    handlers.mirrorReference({
      currentTarget: { value: 'matrix_right_top' },
    } as unknown as Parameters<typeof handlers.mirrorReference>[0])
    expect(app.state.pending?.config.getIn(['points', 'mirror'])).toEqual(
      OrderedMap({ ref: 'matrix_right_top', distance: 20 }),
    )
  })

  it('opens column defaults after an in-flight origin edit and preserves the other inherited axis', () => {
    const column = home.slice(0, 5)
    const defaults = [...column, 'key']
    const base = write(config, [...column.slice(0, 3), 'key', 'origin'], [5, -7])
    const app = editor(base)
    app.select(column)
    const props = propertiesHandlers(app.handlers.tools)
    props.originValue({
      currentTarget: { dataset: { path: JSON.stringify([...defaults, 'origin']), axis: '0' }, value: '-1U' },
    } as unknown as Parameters<typeof props.originValue>[0])
    app.handlers.tools.choose(defaults)
    expect(app.state.pending?.next?.path).toEqual(defaults)
    expect(app.state.pending?.config.getIn([...defaults, 'origin'])).toEqual(List(['-1U', -7]))
  })

  it('inspects a zone row at row scope and keeps an explicit empty column row empty', () => {
    const base = write(write(config, row, { width: 16 }), home, {})
    const app = editor(base)
    app.select(row)
    expect(app.state.scope).toBe('row')
    expect(app.state.tool.focus).toEqual(row.slice(0, 3))
    expect(inspection(app.state)).toMatchObject({ path: row, source: 'width: 16\n' })
    app.select(home)
    expect(inspection(app.state)).toMatchObject({ path: home, source: '{}\n' })
  })

  it('deletes a column defaults block and returns to the containing column', () => {
    const column = home.slice(0, 5)
    const block = [...column, 'key']
    const base = write(config, block, { width: 15 })
    const app = editor(base)
    app.select(block)
    const props = propertiesHandlers(app.handlers.tools)
    props.removeObject({
      currentTarget: { dataset: { path: JSON.stringify(block) } },
    } as unknown as Parameters<typeof props.removeObject>[0])
    expect(app.state.pending?.config).toEqual(base.deleteIn(block))
    expect(app.state.pending?.next?.path).toEqual(column)
  })

  it('opens a generated point directly and can write its first override', async () => {
    const app = editor()
    expect(config.hasIn(home)).toBe(false)
    app.select(home)
    expect(app.state.tool.path).toEqual(home)
    expect(app.state.tool.focus).toEqual(home.slice(0, 5))
    expect(app.state.selected).toBe('matrix_left_home')
    app.handlers.tools.commit(write(config, [...home, 'width'], 16), home)
    const modified = await render(app.state.pending!.config)
    expect(modified.keys.find(key => key.name === 'matrix_left_home')?.width).toBe(16)
  })

  it('preserves selection when switching Layers-selected points back to Keys', () => {
    const app = editor()
    app.select(home, thumb)
    expect(app.state.tool.focus).toEqual([])
    app.handlers.tools.choose([])
    expect(app.state.tool.selection.toArray()).toEqual([['keys', 'matrix_left_home'], ['keys', 'thumb']])
    expect(app.state.selected).toBe('thumb')
    expect(app.state.scope).toBe('key')
  })

  it('keeps the explicit key level when switching back to Keys', () => {
    const app = editor()
    app.select(home)
    app.handlers.tools.choose([])
    expect(app.state.tool.focus).toEqual(home.slice(0, 5))
    expect(app.state.tool.selection.toArray()).toEqual([['keys', 'matrix_left_home']])
    expect(app.state.scope).toBe('key')
  })

  it('matches row membership and nudges overlapping selections only once', async () => {
    const app = editor()
    app.select(row, home)
    expect(app.state.tool.focus).toEqual(['points', 'zones', 'matrix'])
    expect(pointSelectionKeys(board, home, app.state.tool.selection).map(key => key.name).toArray())
      .toEqual(['matrix_left_home', 'matrix_right_home'])
    app.handlers.move({ x: 1, y: -1 })
    const updated = await render(app.state.pending!.config)
    for (const old of board.keys.filter(key => !key.mirrored)) {
      const moved = updated.keys.find(key => key.name === old.name)!
      const selected = old.zone === 'matrix' && old.row === 'home'
      expect(moved.x - old.x).toBeCloseTo(selected ? 1 : 0, 4)
      expect(moved.y - old.y).toBeCloseTo(selected ? -1 : 0, 4)
    }
  })

  it('keeps generated selections after undo removes their first override', async () => {
    const app = editor()
    app.select(home)
    app.handlers.move({ x: 1, y: 0 })
    const moved = app.state.pending!.config
    expect(moved.hasIn(home)).toBe(true)
    app.replace({ config: moved, board: await render(moved) })
    app.handlers.undo()
    expect(app.state.current.config.hasIn(home)).toBe(false)
    expect(app.state.tool.path).toEqual(home)
    expect(app.state.tool.selection.toArray()).toEqual([home])
  })

  it('clears the point selection without turning arrow keys into edits', () => {
    const app = editor()
    app.select(home)
    app.select()
    expect(app.state.tool.path).toEqual(['points'])
    expect(app.state.tool.selection.isEmpty()).toBe(true)
    expect(app.state.selected).toBe('')
    app.handlers.move({ x: 1, y: 0 })
    expect(app.state.pending).toBeNull()
    app.handlers.tools.choose([])
    expect(app.state.tool.selection.isEmpty()).toBe(true)
  })

  it('keeps a selected point movable when the Points container is active', () => {
    const app = editor()
    app.select(home, ['points'])
    app.handlers.move({ x: 1, y: 0 })
    expect(app.state.pending?.targets?.map(key => key.name).toArray()).toEqual(['matrix_left_home'])
  })

  it('reports incompatible staged edits before changing any selected layers', () => {
    const pcb = ['pcbs', 'main']
    const base = write(config, pcb, { template: 'kicad8' })
    const app = editor(base)
    app.select(home, pcb)
    const edits = write(base, [...pcb, 'params'], { references: false })
    app.handlers.tools.setTool(app.state.tool.set('edits', edits))
    app.handlers.tools.commit(edits, pcb, 'fields')
    expect(app.state.tool.error).toMatch(/matching properties/)
    expect(app.state.tool.edits).toBe(edits)
    expect(app.state.pending).toBeNull()
    expect(app.state.current.config).toBe(base)
  })

  it('nudges mixed point and outline layers regardless of selection order', async () => {
    const outline = ['outlines', 'plate', 0]
    const base = write(config, outline, { what: 'rectangle', where: 'thumb', size: [18, 18] })
    const layout = await render(base)
    const outputs = [[home, outline], [outline, home]].map(paths => {
      const app = editor(base, layout)
      app.select(...paths)
      app.handlers.move({ x: 1, y: -1 })
      expect(app.state.pending?.targets?.map(key => key.name).toArray()).toEqual(['matrix_left_home'])
      return app.state.pending!.config
    })
    expect(outputs[0]).toEqual(outputs[1])
    const updated = await render(outputs[0])
    expect(updated.keys.find(key => key.name === 'matrix_left_home')?.x).toBeCloseTo(1, 4)
    expect(updated.outlines.get('plate')).not.toBe(layout.outlines.get('plate'))
  })
})

describe('Unified point tools', () => {
  it.each([
    { layer: home.slice(0, 3), scope: 'zone', size: 4 },
    { layer: home.slice(0, 5), scope: 'column', size: 2 },
    { layer: home, scope: 'key', size: 1 },
  ])('shares a $scope between geometry and point tools', ({ layer, scope, size }) => {
    const app = editor()
    app.select(layer)
    const state = pointWorkspace(app.state)
    expect(state.scope).toBe(scope)
    expect(state.tool.selection.size).toBe(size)
    expect(state.tool.selection.every(path => path[0] === 'keys')).toBe(true)
    const layers = layerSelection(board, state.tool.selection, state.tool.focus)
    const handlers = editorHandlers(state, () => {}, () => {})
    const tools = pointTools(handlers.tools, layers)
    expect(tools.path).toEqual(layer)
    expect(tools.tool.selection.toArray()).toEqual([layer])
  })

  it('retains row, mirror, and mixed selections as distinct layers', () => {
    const app = editor()
    for (const paths of [[row], [['points', 'mirror']], [row, home], [thumb, home]]) {
      app.select(...paths)
      expect(pointWorkspace(app.state)).toBe(app.state)
    }
  })
})
