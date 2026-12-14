import { List, OrderedMap, Set } from 'immutable'
import { describe, expect, it } from 'vitest'
import { initialEditor } from '../src/controllers/editor'
import { read, type Key } from '../src/models/design'
import { rowTargets } from '../src/models/rowTargets'

const zone = ['points', 'zones', 'matrix']
const config = read(`
points.zones.matrix:
  rows:
    top: {}
    home: {}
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
  r: 90,
  width: 18,
  height: 18,
  mirrored: false,
})
const board = {
  ...initialEditor.current.board,
  rotations: OrderedMap({ matrix: 90 }),
  keys: List([
    point('first', 'top', -12, 0),
    point('second', 'top', -22, 18),
    point('first', 'home', 6, 0),
    point('first', 'local', 24, 0),
  ]),
}

describe('Canvas row targets', () => {
  it('places declared rows at the left in the rotated zone and follows the key angle', () => {
    const targets = rowTargets(board, config, Set(), zone)
    expect(targets.map(({ path }) => path).toArray()).toEqual([
      [...zone, 'rows', 'top'],
      [...zone, 'rows', 'home'],
    ])
    const top = targets.first()!
    expect(top.x).toBeCloseTo(-12)
    expect(top.y).toBeCloseTo(-18)
    expect(top.r).toBe(90)
  })

  it('only shows targets at zone focus and uses a visible column if the first is hidden', () => {
    const first = [...zone, 'columns', 'first']
    const hidden = Set([JSON.stringify(first)])
    expect(rowTargets(board, config, hidden, ['points']).isEmpty()).toBe(true)
    expect(rowTargets(board, config, hidden, first).isEmpty()).toBe(true)
    const targets = rowTargets(board, config, hidden, zone)
    expect(targets.map((target) => target.label).toArray()).toEqual(['top'])
    expect(targets.first()!.x).toBeCloseTo(-22)
    expect(targets.first()!.y).toBeCloseTo(0)
  })

  it('moves a later handle farther along the local axis when handles overlap', () => {
    const coincident = {
      ...board,
      keys: List([point('first', 'top', 0, 0), point('first', 'home', 0, 0)]),
    }
    const [top, home] = rowTargets(coincident, config, Set(), zone).toArray()
    expect(home.y).toBeLessThan(top.y)
    expect(home.leader).toBeGreaterThan(top.leader)
  })
})
