import { List, Set } from 'immutable'
import { describe, expect, it } from 'vitest'
import { initialEditor } from '../src/controllers/editor'
import { read, type Key } from '../src/models/design'
import {
  constructionTargets,
  lineHeight,
  targetHeight,
  targetWidth,
} from '../src/models/constructionTargets'

function rowTargets(...args: Parameters<typeof constructionTargets>) {
  return constructionTargets(...args).filter((target) => target.kind === 'row')
}

const zone = ['points', 'zones', 'matrix']
const config = read(`
points.zones.matrix:
  rows:
    top: {}
    home: {}
    bottom: {}
    skipped.skip: true
  columns:
    first.rows.local: {}
    second: {}
`)
const point = (column: string, row: string, x: number, y: number): Key => ({
  name: column + '_' + row,
  zone: 'matrix',
  column,
  row,
  x,
  y,
  r: 0,
  width: 18,
  height: 14,
  mirrored: false,
})
const board = {
  ...initialEditor.current.board,
  keys: List([
    point('first', 'top', -12, 0),
    point('second', 'top', -22, 18),
    point('first', 'home', 6, 0),
    point('first', 'local', 24, 0),
    { ...point('first', 'bottom', -45, 0), mirrored: true },
  ]),
}
const workspace = { x: 20, y: 30, width: 100, height: 90 }

describe('Canvas row targets', () => {
  it('places declared rows outside the workspace and anchors them at visible originals', () => {
    const targets = rowTargets(board, config, Set(), zone, workspace)
    expect(targets.map(({ path }) => path).toArray()).toEqual([
      [...zone, 'rows', 'home'],
      [...zone, 'rows', 'top'],
    ])
    const top = targets.last()!
    expect(top.x).toBe(-40)
    expect(top.y).toBe(18)
    expect(top.end).toEqual({ x: -31, y: 18 })
  })

  it('uses workspace geometry for the left edge of a rotated board', () => {
    const frame = { x: 0, y: 0, width: 40, height: 70 }
    const center = { x: 10, y: 50 }
    const placement = { frame, center, home: center, angle: 90 }
    const targets = rowTargets(board, config, Set(), zone, workspace, placement)
    const top = targets.find(({ label }) => label === 'top')!
    expect(top.x).toBe(-40)
    expect(top.y).toBeCloseTo(28)
    expect(top.end.x).toBeCloseTo(-15)
    expect(top.end.y).toBeCloseTo(28)
  })

  it('only shows targets at zone focus and omits keys from hidden columns', () => {
    const second = [...zone, 'columns', 'second']
    const hidden = Set([JSON.stringify(second)])
    expect(
      rowTargets(board, config, hidden, ['points'], workspace).isEmpty(),
    ).toBe(true)
    expect(rowTargets(board, config, hidden, second, workspace).isEmpty()).toBe(
      true,
    )
    const top = rowTargets(board, config, hidden, zone, workspace).find(
      ({ label }) => label === 'top',
    )!
    expect(top.end).toEqual({ x: -21, y: 0 })
  })

  it('centers crowded labels around their rows and keeps their starts distinct', () => {
    const crowded = {
      ...board,
      keys: List([
        point('first', 'top', 0, 0),
        point('first', 'home', 0, 0),
        point('first', 'bottom', 0, 3),
      ]),
    }
    const targets = rowTargets(crowded, config, Set(), zone, workspace)
    expect(targets.map(({ y }) => y).toArray()).toEqual([-5.5, 1, 7.5])
    expect(targets.map(({ end }) => end.y).toArray()).toEqual([0, 0, 3])
  })
})

describe('Canvas construction targets', () => {
  it('preserves complete identifiers, prefers separators, and balances long words', () => {
    const examples = [
      ['home', ['home']],
      ['corne_screw_1', ['corne_', 'screw_1']],
      ['north-east-plated', ['north-', 'east-', 'plated']],
      ['longLabel', ['long', 'Label']],
      ['abcdefghijklmnop', ['abcdef', 'ghijk', 'lmnop']],
    ] as const
    const layout = {
      ...board,
      keys: List(
        examples.map(([row], index) => point('first', row, 0, index * 14)),
      ),
    }
    const column = [...zone, 'columns', 'first']
    const labels = constructionTargets(layout, config, Set(), column, workspace)
    examples.forEach(([label, lines], index) => {
      const target = labels.get(index)!
      expect(target.lines.toArray()).toEqual(lines)
      expect(target.lines.join('')).toBe(label)
      expect(target.height).toBe(targetHeight + (lines.length - 1) * lineHeight)
    })
  })

  it('packs different label heights without moving the center of a crowded cluster', () => {
    const layout = {
      ...board,
      keys: List([
        point('first', 'top', 0, 0),
        point('first', 'corne_screw_1', 0, 0),
        point('first', 'abcdefghijklmnop', 0, 0),
      ]),
    }
    const column = [...zone, 'columns', 'first']
    const labels = constructionTargets(layout, config, Set(), column, workspace)
    expect(labels.map(({ height }) => height).toArray()).toEqual([5, 8.2, 11.4])
    expect(labels.reduce((sum, { y }) => sum + y, 0)).toBeCloseTo(0)
    labels.rest().forEach((target, index) => {
      const previous = labels.get(index)!
      expect(
        target.y - target.height / 2 - previous.y - previous.height / 2,
      ).toBeCloseTo(1.5)
    })
  })

  it('aligns column label bottoms even when one label wraps', () => {
    const layout = {
      ...board,
      keys: List([
        point('first', 'top', 0, 0),
        point('north-east-plated', 'top', 0, 5),
      ]),
    }
    const labels = constructionTargets(
      layout,
      config,
      Set(),
      zone,
      workspace,
    ).filter(({ kind }) => kind === 'column')
    expect(labels.map(({ y, height }) => y - height / 2).toArray()).toEqual([
      84, 84,
    ])
    expect(labels.last()!.x - labels.first()!.x).toBe(targetWidth + 1.5)
  })

  it('shows only the selectable labels at each construction depth', () => {
    const targets = (focus: (number | string)[]) =>
      constructionTargets(board, config, Set(), focus, workspace)
    expect(
      targets([])
        .map(({ kind, path }) => [kind, path])
        .toArray(),
    ).toEqual([['zone', zone]])
    expect(
      targets(zone)
        .map(({ kind, label }) => [kind, label])
        .toArray(),
    ).toEqual([
      ['row', 'home'],
      ['row', 'top'],
      ['column', 'second'],
      ['column', 'first'],
    ])
    const column = [...zone, 'columns', 'first']
    expect(
      targets(column)
        .map(({ kind, path }) => [kind, path])
        .toArray(),
    ).toEqual([
      ['point', [...column, 'rows', 'top']],
      ['point', [...column, 'rows', 'home']],
      ['point', [...column, 'rows', 'local']],
    ])
    expect(targets([...column, 'rows', 'top']).isEmpty()).toBe(true)
    expect(
      constructionTargets(
        board,
        config,
        Set([JSON.stringify(zone)]),
        [],
        workspace,
      ).isEmpty(),
    ).toBe(true)
  })

  it('connects to the marker of a helper point', () => {
    const helper = { ...point('first', 'home', 5, 10), helper: true }
    const layout = { ...board, keys: List<Key>([helper]) }
    for (const focus of [[], zone, [...zone, 'columns', 'first']]) {
      const targets = constructionTargets(
        layout,
        config,
        Set(),
        focus,
        workspace,
      )
      expect(targets.first()!.end).toEqual({ x: 5, y: 10 })
    }
  })

  it('packs column labels above the workspace and targets the top visible key edge', () => {
    const stacked = {
      ...board,
      keys: List([
        point('first', 'top', 0, 10),
        point('first', 'home', 0, 0),
        point('second', 'top', 0, 5),
      ]),
    }
    const labels = constructionTargets(
      stacked,
      config,
      Set(),
      zone,
      workspace,
    ).filter(({ kind }) => kind === 'column')
    expect(labels.map(({ y }) => y).toArray()).toEqual([86.5, 86.5])
    expect(labels.map(({ end }) => end).toArray()).toEqual([
      { x: 0, y: 17 },
      { x: 0, y: 12 },
    ])
    expect(labels.last()!.x - labels.first()!.x).toBe(targetWidth + 1.5)
  })
})
