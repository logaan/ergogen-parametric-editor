import { List, OrderedMap } from 'immutable'
import { describe, expect, it } from 'vitest'
import { generate } from '../src/controllers/engine'
import { read, keyPath, type Board } from '../src/models/design'
import {
  ascend,
  depth,
  groupSelection,
  inside,
  projectSelection,
} from '../src/models/hierarchy'
import { changeKeys, moveItems, applyFields } from '../src/models/selection'
import { increment } from '../src/models/nudge'
import { write, type Path } from '../src/models/tree'

const config = read(`
points:
  zones:
    matrix:
      columns:
        left:
        right:
      rows:
        bottom:
        home:
        top:
    thumb:
      anchor.shift: [19,-20]
`)
const layout = await generate(config.toJS())
const board: Board = {
  keys: List(layout.keys),
  outlines: OrderedMap(layout.outlines),
  units: OrderedMap(layout.units),
  anchors: OrderedMap(layout.anchors),
  mirrors: OrderedMap(layout.mirrors),
  rotations: OrderedMap(layout.rotations),
  shapes: layout.shapes,
  pcb: layout.pcb,
}
const first = layout.keys[0]
const column = keyPath(first).slice(0, 5)
const zone = column.slice(0, 3)
const group = groupSelection(board, first, [])

describe('selection levels', () => {
  it('selects a column by default, then its individual children', () => {
    expect(group.size).toBe(3)
    expect(group.last()).toEqual(['keys', first.name])
    expect(groupSelection(board, first, column).size).toBe(1)
    expect(inside(layout.keys[3], column)).toBe(false)
    expect(inside(layout.keys[3], ascend(column))).toBe(true)
    expect(ascend(zone)).toEqual(['points'])
    expect(depth(['points'])).toBe(3)
  })
  it('filters marquee hits and adds and removes complete sibling groups', () => {
    const hits = List<Path>([
      ['keys', layout.keys[3].name],
      ['keys', first.name],
    ])
    const all = projectSelection(board, true, [], group, hits, 'add')
    expect(all.size).toBe(6)
    expect(
      projectSelection(board, true, [], all, hits.take(1), 'remove').size,
    ).toBe(3)
    expect(
      projectSelection(board, true, column, group, hits, 'replace').size,
    ).toBe(1)
  })
  it.each([false, true])(
    'moves three keys together with Shift=%s',
    async (large) => {
      const delta = increment('ArrowLeft', large)
      const next = moveItems(config, board, group, 0, delta)
      const result = await generate(next.toJS())
      expect(delta.x).toBe(large ? -1 : -0.1)
      result.keys.forEach((item, index) =>
        expect(item.x - layout.keys[index].x).toBeCloseTo(
          index < 3 ? delta.x : 0,
          4,
        ),
      )
    },
  )
  it('rotates around a common center and resizes the whole group', async () => {
    const next = changeKeys(config, board, group, first, { r: 90, width: 16 })
    const { keys } = await generate(next.toJS())
    expect(keys[0].r).toBe(90)
    expect(keys[2].width).toBe(16)
    expect(keys[2].y).toBeCloseTo(keys[0].y)
    expect(keys[3]).toEqual(layout.keys[3])
  })
  it('propagates changes while preserving unrelated settings', () => {
    const right = keyPath(layout.keys[3]).slice(0, 5)
    const base = write(config, [...right, 'key', 'stagger'], 2)
    const edited = write(base, [...column, 'key', 'width'], 17)
    const next = applyFields(base, edited, column, List([column, right]))
    expect(next.getIn([...right, 'key', 'width'])).toBe(17)
    expect(next.getIn([...right, 'key', 'stagger'])).toBe(2)
  })
})
