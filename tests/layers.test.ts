import { List, OrderedMap, Set } from 'immutable'
import { describe, expect, it } from 'vitest'
import { generate } from '../src/controllers/engine'
import { expandSelection, initialTree } from '../src/controllers/layerTree'
import { read, type Board } from '../src/models/design'
import {
  ancestorIds,
  layerNavigation,
  layerSelection,
  treeChoice,
  treeRows,
} from '../src/models/layerTree'
import type { Path } from '../src/models/tree'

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
  it('lists inherited and skipped keys in row order with a single layer for mirror counterparts', async () => {
    const board = await layout()
    const selection = List<Path>([top])
    const rows = treeRows(source, board, selection, ancestorIds(selection))
    const keys = rows.filter((row) => row.depth === 3)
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
    })
    expect(keys.get(1)).toMatchObject({ path: home, inherited: false })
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
      Set([JSON.stringify(points)]),
    )
    expect(layerNavigation(expanded, points, 'ArrowUp')).toBeUndefined()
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
      path: points,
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
  })
})
