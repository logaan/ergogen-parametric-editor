import { List, OrderedMap, Set } from 'immutable'
import { describe, expect, it } from 'vitest'
import { generate } from '../src/controllers/engine'
import { editorHandlers, initialEditor } from '../src/controllers/editor'
import {
  expandSelection,
  initialTree,
  openTree,
  treeHandlers,
} from '../src/controllers/layerTree'
import { keyPath, read, type Board } from '../src/models/design'
import {
  ancestorIds,
  keyboardId,
  keyboardPath,
  layerNavigation,
  layerPath,
  layerSelection,
  pointPaintOrder,
  treeChoice,
  treeRows,
} from '../src/models/layerTree'
import { templates } from '../src/models/templates'
import type { Path } from '../src/models/tree'
import { isHidden, keyHidden, visibleHits } from '../src/models/visibility'

const points = ['points']
const zone = ['points', 'zones', 'matrix']
const column = [...zone, 'columns', 'main']
const home = [...column, 'rows', 'home']
const top = [...column, 'rows', 'top']
const edge: Path = ['pcbs', 'main', 'outlines', 0]
const source = read(`
points:
  mirror: 50
  zones:
    matrix:
      columns:
        main.rows.home.width: 17
      rows:
        top:
        home:
        skipped.skip: true
    marker:
      anchor.shift: [22, 27]
outlines:
  sheet:
    - what: rectangle
      where: true
      size: 14
pcbs:
  main:
    outlines:
      - outline: sheet
    footprints:
      hole:
        what: ceoloide/mounting_hole_npth
cases:
  top:
    - what: outline
      name: sheet
      extrude: 1.6
`)

async function layout(): Promise<Board> {
  const result = await generate(source.toJS())
  return {
    keys: List(result.keys),
    pcb: result.pcb,
    shapes: result.shapes,
    anchors: OrderedMap(result.anchors),
    mirrors: OrderedMap(result.mirrors),
    rotations: OrderedMap(result.rotations),
    outlines: OrderedMap(result.outlines),
    units: OrderedMap(result.units),
  }
}

describe('Layers', () => {
  it('paints the first zone, column and row last even when engine order differs', async () => {
    const config = read(`
points.key.width: 18
points.zones:
  first:
    key.height: 17
    columns:
      a.key.height: 19
      a.rows.lower: {}
      b: {}
    rows:
      upper: {}
      lower: {}
  other: {}
`)
    const result = await generate(config.toJS())
    const keys = List(result.keys).reverse()
    const board = { ...initialEditor.current.board, keys }
    const ordered = pointPaintOrder(config, board)
    expect(ordered.map((key) => key.name).toArray()).toEqual([
      'other',
      'first_b_lower',
      'first_b_upper',
      'first_a_lower',
      'first_a_upper',
    ])
    expect(board.keys).toBe(keys)
  })

  it('shows selectable YAML key defaults only where declared', async () => {
    const config = read(`
points:
  key:
    width: 18
  zones:
    matrix:
      key.height: 17
      columns:
        main.key.stagger: 2
        outer: {}
    marker: {}
`)
    const { keys } = await generate(config.toJS())
    const board = { ...initialEditor.current.board, keys: List(keys) }
    const defaults: Path[] = [
      [...points, 'key'],
      [...zone, 'key'],
      [...column, 'key'],
    ]
    const selection = layerSelection(
      board,
      List<Path>([
        [...defaults[0], 'width'],
        [...defaults[1], 'height'],
        [...defaults[2], 'stagger'],
      ]),
      [],
    )
    expect(selection.toArray()).toEqual(defaults)
    const expanded = ancestorIds(selection.concat(board.keys.map(keyPath)))
    const rows = treeRows(config, board, selection, expanded)
    const settings = rows.filter((row) => row.label === 'key')
    expect(settings.map((row) => row.path).toArray()).toEqual(defaults)
    expect(settings.map((row) => row.depth).toArray()).toEqual([2, 3, 4])
    for (const row of settings) {
      expect(row).toMatchObject({
        detail: 'Defaults',
        branch: false,
        inherited: false,
        selected: true,
      })
      expect(layerPath(row.path)).toEqual(row.path)
    }
    expect(settings.last()?.active).toBe(true)
  })

  it('lists helper points as helpers and keeps mirrors with their source layers', async () => {
    const board = await layout()
    const keys = board.keys.map((key) => ({
      ...key,
      helper: key.zone === 'marker',
    }))
    const ordered = pointPaintOrder(source, { ...board, keys })
    expect(ordered.map((key) => key.zone).toArray()).toEqual([
      'marker',
      'marker',
      'matrix',
      'matrix',
      'matrix',
      'matrix',
    ])
    const path = [
      'points',
      'zones',
      'marker',
      'columns',
      'default',
      'rows',
      'default',
    ]
    const rows = treeRows(
      source,
      { ...board, keys },
      List(),
      ancestorIds(List([path])),
    )
    expect(
      rows.find((row) => row.path.length === 7 && row.path[2] === 'marker')
        ?.detail,
    ).toBe('Helper')
  })

  it('lists inherited and skipped keys in row order with a single layer for mirror counterparts', async () => {
    const board = await layout()
    const selection = List<Path>([top])
    const rows = treeRows(source, board, selection, ancestorIds(selection))
    const keys = rows.filter((row) => row.depth === 4)
    expect(keys.map((row) => row.label).toArray()).toEqual([
      'top',
      'home',
      'skipped',
    ])
    expect(keys.first()).toMatchObject({
      path: top,
      inherited: true,
      active: true,
      selected: true,
      detail: 'Inherited key',
    })
    expect(keys.get(1)).toMatchObject({
      path: home,
      inherited: false,
      detail: 'Key',
    })
    expect(keys.last()).toMatchObject({ inherited: true, detail: 'Skipped' })
  })

  it('adds the implicit default column and row for a standalone point', async () => {
    const board = await layout()
    const path = [
      'points',
      'zones',
      'marker',
      'columns',
      'default',
      'rows',
      'default',
    ]
    const selection = List<Path>([path])
    const rows = treeRows(source, board, selection, ancestorIds(selection))
    expect(rows.find((row) => row.active)).toMatchObject({
      path,
      inherited: true,
      branch: false,
      detail: 'Generated',
    })
    expect(source.hasIn(path)).toBe(false)
  })

  it('represents a complete canvas group and directly selected semantic part layers', async () => {
    const board = await layout()
    const groupSelection = layerSelection(
      board,
      List<Path>([
        ['keys', 'matrix_main_top'],
        ['keys', 'matrix_main_home'],
      ]),
      zone,
    )
    expect(groupSelection.toArray()).toEqual([column])

    const selection = layerSelection(
      board,
      List<Path>([
        ['outlines', 'sheet', 0, 'size'],
        ['cases', 'top', 0, 'extrude'],
        [...edge, 'layer'],
      ]),
      [],
    )
    const rows = treeRows(source, board, selection, ancestorIds(selection))
    expect(
      rows
        .filter((row) => row.selected)
        .map((row) => row.path)
        .toArray(),
    ).toEqual([['outlines', 'sheet', 0], edge, ['cases', 'top', 0]])
    expect(rows.find((row) => row.active)?.path).toEqual(edge)
  })

  it('projects an unchanged canvas key set to the selected hierarchy level', async () => {
    const board = await layout()
    const keys = List<Path>([
      ['keys', 'matrix_main_top'],
      ['keys', 'matrix_main_home'],
    ])
    expect(layerSelection(board, keys, []).toArray()).toEqual([zone])
    expect(layerSelection(board, keys, zone).toArray()).toEqual([column])
    expect(layerSelection(board, keys, column).toArray()).toEqual([top, home])
    expect(layerSelection(board, List(), []).isEmpty()).toBe(true)
  })

  it('closes columns opened only to reveal key defaults and leaves manually opened ones alone', () => {
    const selected = List<Path>([[...column, 'key']])
    const id = JSON.stringify(column)
    const editing = expandSelection(initialTree, selected)
    expect(editing.expanded.has(id)).toBe(true)
    expect(expandSelection(editing, List<Path>([zone])).expanded.has(id)).toBe(false)
    const open = initialTree.set('expanded', initialTree.expanded.add(id))
    expect(expandSelection(expandSelection(open, selected), List<Path>([zone])).expanded.has(id)).toBe(true)
  })

  it('reveals columns when selecting a zone and respects an explicit collapse', () => {
    const selected = List<Path>([zone])
    const expanded = expandSelection(initialTree, selected)
    const id = JSON.stringify(zone)
    expect(expanded.expanded.has(id)).toBe(true)
    const collapsed = expanded.set('expanded', expanded.expanded.remove(id))
    expect(expandSelection(collapsed, selected).expanded.has(id)).toBe(false)
  })

  it('reveals a newly selected layer while preserving manual collapse until the selection changes', async () => {
    const board = await layout()
    const selected = List<Path>([top])
    const first = expandSelection(initialTree, selected)
    const columnId = JSON.stringify(column)
    expect(first.expanded.has(columnId)).toBe(true)
    const collapsed = first.set('expanded', first.expanded.remove(columnId))
    expect(expandSelection(collapsed, selected)).toBe(collapsed)
    expect(
      treeRows(source, board, selected, collapsed.expanded).some(
        (row) => row.active,
      ),
    ).toBe(false)
    const next = expandSelection(collapsed, List<Path>([home]))
    expect(
      treeRows(source, board, List<Path>([home]), next.expanded).find(
        (row) => row.active,
      )?.path,
    ).toEqual(home)
  })

  it('navigates visible semantic rows by direction and handles compact parents', async () => {
    const board = await layout()
    const selection = List<Path>([top])
    const expanded = treeRows(source, board, selection, ancestorIds(selection))
    const collapsed = treeRows(
      source,
      board,
      selection,
      Set([keyboardId, JSON.stringify(points)]),
    )
    expect(layerNavigation(expanded, keyboardPath, 'ArrowUp')).toBeUndefined()
    expect(layerNavigation(expanded, points, 'ArrowUp')).toEqual({
      action: 'focus',
      path: keyboardPath,
    })
    expect(layerNavigation(expanded, top, 'ArrowLeft')).toEqual({
      action: 'focus',
      path: column,
    })
    expect(layerNavigation(expanded, column, 'ArrowLeft')).toEqual({
      action: 'toggle',
      path: column,
    })
    expect(layerNavigation(expanded, column, 'ArrowRight')).toEqual({
      action: 'focus',
      path: top,
    })
    expect(layerNavigation(expanded, top, 'ArrowDown')).toEqual({
      action: 'focus',
      path: home,
    })
    expect(layerNavigation(collapsed, zone, 'ArrowRight')).toEqual({
      action: 'toggle',
      path: zone,
    })
    expect(layerNavigation(expanded, top, 'Home')).toEqual({
      action: 'focus',
      path: keyboardPath,
    })
    expect(layerNavigation(expanded, top, 'End')).toEqual({
      action: 'focus',
      path: ['cases'],
    })
  })

  it('replaces, adds, activates, and subtracts selection paths', () => {
    const start = List<Path>([home, top])
    expect(treeChoice(start, edge, 'replace').toArray()).toEqual([edge])
    expect(treeChoice(start, home, 'add').toArray()).toEqual([top, home])
    expect(treeChoice(start, top, 'remove').toArray()).toEqual([home])
    expect(treeChoice(start, keyboardPath, 'add').toArray()).toEqual([
      keyboardPath,
    ])
    expect(treeChoice(List([keyboardPath]), home, 'add').toArray()).toEqual([
      home,
    ])
  })
})

describe('Layer visibility', () => {
  it('toggles construction outlines without touching normal outlines or helper points', () => {
    const config = read('points.zones._guide: {}\noutlines: {_circle: [], _base: [], plate: []}')
    const state = initialEditor.set('current', { ...initialEditor.current, config })
    const editor = editorHandlers(state, () => {}, () => {})
    let tree = initialTree
    const handlers = () => treeHandlers(editor, tree, next => {
      tree = typeof next === 'function' ? next(tree) : next
    })
    handlers().construction!.toggle()
    expect(tree.hidden).toEqual(Set(['_circle', '_base'].map(name => JSON.stringify(['outlines', name]))))
    expect(handlers().construction!.show).toBe(true)
    handlers().construction!.toggle()
    expect(tree.hidden.isEmpty()).toBe(true)
  })

  it('hides underscore-prefixed outlines in A. Dux without hiding outlines that reference them', () => {
    const config = read(templates.get('A. Dux')!)
    const { board } = initialEditor.current
    const previous = initialTree.merge({
      visible: false,
      hidden: Set([JSON.stringify(['points'])]),
    })
    const tree = openTree(previous, config, board)
    const raw = ['outlines', '_raw']
    const expanded = ancestorIds(List<Path>([[...raw, 0]]))
    const rows = treeRows(config, board, List(), expanded, tree.hidden)

    expect(tree.visible).toBe(false)
    expect(isHidden(tree.hidden, ['points'])).toBe(false)
    expect(rows.find((row) => row.label === '_raw')).toMatchObject({
      hiddenHere: true,
      branch: true,
    })
    expect(isHidden(tree.hidden, [...raw, 0])).toBe(true)
    expect(isHidden(tree.hidden, ['outlines', 'bottom', 0])).toBe(false)
  })

  it('hides nested underscore-prefixed layers while allowing their visibility to be toggled', () => {
    const config = read(`
points:
  zones:
    matrix:
      columns:
        _column:
          rows:
            normal:
            _row:
pcbs:
  main:
    footprints:
      _test:
        what: ceoloide/mounting_hole_npth
`)
    const { board } = initialEditor.current
    const branch = [...zone, 'columns', '_column']
    const leaf = [...branch, 'rows', '_row']
    const footprint = ['pcbs', 'main', 'footprints', '_test']
    let tree = openTree(initialTree, config, board)
    expect(tree.hidden).toEqual(
      Set([branch, leaf, footprint].map((p) => JSON.stringify(p))),
    )

    const state = initialEditor.set('current', {
      ...initialEditor.current,
      config,
    })
    const editor = editorHandlers(
      state,
      () => {},
      () => {},
    )
    const handlers = treeHandlers(editor, tree, (next) => {
      tree = typeof next === 'function' ? next(tree) : next
    })
    handlers.toggleVisibility({
      detail: 2,
      currentTarget: { dataset: { path: JSON.stringify(branch) } },
    } as unknown as Parameters<typeof handlers.toggleVisibility>[0])
    expect(isHidden(tree.hidden, [...branch, 'rows', 'normal'])).toBe(false)
    expect(isHidden(tree.hidden, leaf)).toBe(true)
  })

  it('keeps all canvas workspaces available on an empty board', () => {
    const rows = treeRows(
      OrderedMap(),
      initialEditor.current.board,
      List(),
      initialTree.expanded,
    )
    expect(rows.map((row) => [row.label, row.branch]).toArray()).toEqual([
      ['Keyboard', true],
      ['Points', false],
      ['Outlines', false],
      ['PCBs', false],
      ['Cases', false],
    ])
  })

  it('retains child visibility settings when showing a hidden parent again', async () => {
    const board = await layout()
    const selection = List<Path>([top, home])
    const expanded = ancestorIds(selection)
    const child = JSON.stringify(home)
    const parent = JSON.stringify(zone)
    const hidden = Set([child, parent])
    const rows = treeRows(source, board, List(), expanded, hidden)
    expect(rows.find((row) => row.label === 'top')).toMatchObject({
      hidden: true,
      hiddenHere: false,
    })
    expect(isHidden(hidden.remove(parent), top)).toBe(false)
    expect(isHidden(hidden.remove(parent), home)).toBe(true)
  })

  it('hides semantic rows across columns and hides only mirrored copies via a mirror layer', async () => {
    const board = await layout()
    const row = Set([JSON.stringify([...zone, 'rows', 'home'])])
    const mirror = Set([JSON.stringify([...points, 'mirror'])])
    const original = board.keys.find((key) => key.name === 'matrix_main_home')!
    const reflected = board.keys.find(
      (key) => key.name === 'mirror_matrix_main_home',
    )!
    expect(keyHidden(row, original, board)).toBe(true)
    expect(keyHidden(row, reflected, board)).toBe(true)
    expect(keyHidden(mirror, original, board)).toBe(false)
    expect(keyHidden(mirror, reflected, board)).toBe(true)
    expect(
      keyHidden(mirror, reflected, {
        ...board,
        mirrors: board.mirrors.set('matrix', 50),
      }),
    ).toBe(false)
    expect(
      visibleHits(
        board,
        List<Path>([home, top, ['keys', reflected.name]]),
        row,
      ).toArray(),
    ).toEqual([top])
  })

  it('clears a hidden selection and keeps its workspace active', async () => {
    const board = await layout()
    const selection = List<Path>([top, home])
    let state = initialEditor.merge({
      current: { ...initialEditor.current, config: source, board },
      tool: initialEditor.tool.merge({ path: home, selection }),
    })
    let tree = initialTree
    const editor = editorHandlers(
      state,
      (next) => {
        state = typeof next === 'function' ? next(state) : next
      },
      () => {},
    )
    const handlers = treeHandlers(editor, tree, (next) => {
      tree = typeof next === 'function' ? next(tree) : next
    })
    handlers.toggleVisibility({
      detail: 2,
      currentTarget: { dataset: { path: JSON.stringify(zone) } },
    } as unknown as Parameters<typeof handlers.toggleVisibility>[0])
    expect(state.tool.selection.isEmpty()).toBe(true)
    expect(state.tool.path).toEqual(points)
    expect(tree.hidden.toArray()).toEqual([JSON.stringify(zone)])
    expect(initialTree.hidden.isEmpty()).toBe(true)
  })

  it('leaves a hidden drill-down scope even when the canvas selection is empty', async () => {
    const board = await layout()
    let state = initialEditor.merge({
      current: { ...initialEditor.current, config: source, board },
      tool: initialEditor.tool.set('focus', column),
    })
    const editor = editorHandlers(
      state,
      (next) => {
        state = typeof next === 'function' ? next(state) : next
      },
      () => {},
    )
    const handlers = treeHandlers(editor, initialTree, () => {})
    handlers.toggleVisibility({
      detail: 2,
      currentTarget: { dataset: { path: JSON.stringify(zone) } },
    } as unknown as Parameters<typeof handlers.toggleVisibility>[0])
    expect(state.tool.focus).toEqual([])
    expect(state.tool.selection.isEmpty()).toBe(true)
  })

  it('preserves complete semantic groups and clears one when a member is hidden', async () => {
    const board = await layout()
    const marker = board.keys.find((key) => key.zone === 'marker')!
    const markerSelection = ['keys', marker.name]
    const selection = List<Path>([
      ['keys', 'matrix_main_top'],
      ['keys', 'matrix_main_home'],
      markerSelection,
    ])
    let state = initialEditor.merge({
      current: { ...initialEditor.current, config: source, board },
      tool: initialEditor.tool.set('selection', selection),
    })
    const editor = editorHandlers(
      state,
      (next) => {
        state = typeof next === 'function' ? next(state) : next
      },
      () => {},
    )
    const partlyHidden = initialTree.set('hidden', Set([JSON.stringify(home)]))
    expect(
      treeHandlers(editor, partlyHidden, () => {}).selection.toArray(),
    ).toEqual([zone, ['points', 'zones', 'marker']])
    const handlers = treeHandlers(editor, initialTree, () => {})
    handlers.toggleVisibility({
      detail: 2,
      currentTarget: { dataset: { path: JSON.stringify(home) } },
    } as unknown as Parameters<typeof handlers.toggleVisibility>[0])
    expect(state.tool.selection.toArray()).toEqual([markerSelection])
  })
})
