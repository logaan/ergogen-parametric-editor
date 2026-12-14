import { List } from 'immutable'
import { describe, expect, it, vi } from 'vitest'
import { editorHandlers, initialEditor } from '../src/controllers/editor'
import { initialTree, treeHandlers } from '../src/controllers/layerTree'
import { read } from '../src/models/design'
import { editableLayer, renameLayer, reorderLayers } from '../src/models/layerEdits'
import { entries, type Path } from '../src/models/tree'

const config = read(`
points.zones:
  main:
    key: {}
    columns: {a: {}, b: {}, c: {}, d: {}}
    rows: {home: {}, top: {}}
  thumb: {}
outlines.plate: [{size: 1}, {size: 2}, {size: 3}]
`)
const zone = ['points', 'zones', 'main']
const columns = [...zone, 'columns']
const column = (name: string) => [...columns, name]
const part = (index: number) => ['outlines', 'plate', index]

describe('Layer edits', () => {
  it('moves selected siblings as one block in document order', () => {
    const moving = List([column('c'), column('a')])
    const result = reorderLayers(config, moving, column('d'), true)!
    expect(entries(result.config.getIn(columns)).map(([name]) => name)).toEqual(['b', 'd', 'a', 'c'])
    expect(result.selection).toEqual(moving)
    expect(reorderLayers(config, List([column('b')]), column('a'), true)).toBeUndefined()
  })

  it('remaps list indices after dropping before another part', () => {
    const result = reorderLayers(config, List([part(2), part(1)]), part(0), false)!
    expect(result.config.getIn(['outlines', 'plate'])).toEqual(List([
      config.getIn(part(1)), config.getIn(part(2)), config.getIn(part(0)),
    ]))
    expect(result.selection).toEqual(List([part(1), part(0)]))
  })

  it('protects generated keys and fixed fields and rejects incompatible drops', () => {
    expect(editableLayer(config, [...zone, 'key'])).toBe(false)
    expect(editableLayer(config, [...column('a'), 'rows', 'home'])).toBe(false)
    expect(reorderLayers(config, List([column('a')]), [...zone, 'rows', 'home'], true)).toBeUndefined()
    expect(reorderLayers(config, List([column('a'), zone]), column('b'), true)).toBeUndefined()
    expect(reorderLayers(config, List([column('a')]), column('a'), false)).toBeUndefined()
  })

  it('keeps column overrides attached when renaming a shared row', () => {
    const source = read('points.zones.main: {rows: {home: {}}, columns: {a.rows.home.skip: true, b.rows.extra: {}}}')
    const row = [...zone, 'rows', 'home']
    const renamed = renameLayer(source, row, 'base')
    expect(renamed.getIn([...column('a'), 'rows', 'base', 'skip'])).toBe(true)
    expect(renamed.hasIn([...column('a'), 'rows', 'home'])).toBe(false)
    expect(() => renameLayer(source, row, 'extra')).toThrow('already exists')
  })

  it('validates names inline, cancels on Escape and commits the new selection on Enter', () => {
    let tree = initialTree
    let state = initialEditor.set('current', { ...initialEditor.current, config })
    const editor = editorHandlers(state, action => {
      state = typeof action === 'function' ? action(state) : action
    }, () => {})
    const edit = () => treeHandlers(editor, tree, action => {
      tree = typeof action === 'function' ? action(tree) : action
    }).edit
    const dataset = { path: JSON.stringify(zone) }
    const begin = () => edit().begin({ currentTarget: { dataset } } as unknown as Parameters<ReturnType<typeof edit>['begin']>[0])
    const press = (key: string, value: string) => edit().keyDown({
      key, nativeEvent: {}, stopPropagation: vi.fn(),
      currentTarget: { dataset, value, defaultValue: 'main', focus: vi.fn() },
    } as unknown as Parameters<ReturnType<typeof edit>['keyDown']>[0])
    begin()
    expect(tree.edit.editing).toBe(dataset.path)
    press('Enter', 'thumb')
    expect(tree.edit.error).toContain('already exists')
    press('Escape', 'thumb')
    expect(tree.edit.editing).toBe('')
    expect(state.pending).toBeNull()
    begin()
    press('Enter', 'matrix')
    const renamed = ['points', 'zones', 'matrix']
    expect(state.pending?.config.getIn(renamed)).toEqual(config.getIn(zone))
    expect(state.pending?.next?.selection).toEqual(List([renamed]))
  })
})
