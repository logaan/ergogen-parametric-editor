import engine from 'ergogen'
import { List, OrderedMap } from 'immutable'
import { describe, expect, it } from 'vitest'
import { initialEditor } from '../src/controllers/editor'
import { pointAnchors, pointMirrors, pointRotations } from '../src/controllers/pointsEngine'
import { keyPath, read, type Board, type Config } from '../src/models/design'
import {
  anchorPose, bindingSides, changeColumnField, columnRows, onlyColumnRow, createColumn, createKey, createPointZone, createRow, createZone, groupTransform,
  mirrorAt, placeAnchor, pointMetadata, pointSelectionKeys, pointSelectionMetadata, pointSelectionPivot,
  pointSelectionTransform, referenceKeys, mirrorKeys,
} from '../src/models/points'
import { renameNode } from '../src/models/fields'
import { write } from '../src/models/tree'
import { templates } from '../src/models/templates'

async function build(config: Config): Promise<Board> {
  const output = await engine.process(config.toJS(), { debug: true })
  return {
    keys: List(Object.entries(output.points).map(([name, point]) => ({
      name, x: point.x, y: point.y, r: point.r,
      zone: point.meta.zone.name, column: point.meta.col.name, row: point.meta.row,
      mirrored: !!point.meta.mirrored, width: point.meta.width, height: point.meta.height,
    }))),
    anchors: OrderedMap(pointAnchors(output)),
    mirrors: OrderedMap(pointMirrors(output)),
    rotations: OrderedMap(pointRotations(output)),
    units: OrderedMap(Object.entries(output.units)),
    outlines: OrderedMap(),
    shapes: { outlines: [], cases: [] },
    pcb: [],
  }
}

const zonePath = ['points', 'zones', 'base']
const columnPath = [...zonePath, 'columns', 'next']
const source = read(`
units:
  pitch: 20
points:
  rotate: 15
  zones:
    base:
      anchor: {shift: [5, 7], rotate: 11}
      columns:
        first:
        next.key.spread: pitch
    thumb:
      anchor:
        - ref: base_next
          shift: [8, 4]
      rotate: 12
  mirror: {ref: base_next, distance: 2pitch}
`)

describe('stock points edits', () => {
  it('adds a point at the requested coordinates with global rotation enabled', async () => {
    const board = await build(source)
    const result = createPointZone(source, board, { x: 70, y: 30 })
    const edited = await build(result.config)
    const point = edited.keys.find(key => key.name === 'point1')!
    expect(point.x).toBeCloseTo(70, 3)
    expect(point.y).toBeCloseTo(30, 3)
  })

  it('expands binding margins in Ergogen top, right, bottom, left order', () => {
    expect(bindingSides(3).toArray()).toEqual([3, 3, 3, 3])
    expect(bindingSides(List(['1cx', '2cy'])).toArray()).toEqual(['2cy', '1cx', '2cy', '1cx'])
    expect(bindingSides(List([1, 2, 3, 4])).toArray()).toEqual([1, 2, 3, 4])
  })

  it('builds a matrix by naming the zone, columns and shared rows in order', async () => {
    const config = read('points.zones: {}')
    const added = createZone(config, initialEditor.current.board)
    expect(added.path).toEqual(['points', 'zones', 'zone1'])
    expect((await build(added.config)).keys.first()).toMatchObject({ name: 'zone1', x: 0, y: 0 })
    const zone = renameNode(added.config, added.path, 'base')
    const first = createColumn(zone, zonePath)!
    const pinky = renameNode(first.config, first.path, 'pinky')
    const second = createColumn(pinky, [...zonePath, 'columns', 'pinky'])!
    const ring = [...zonePath, 'columns', 'ring']
    const columns = write(renameNode(second.config, second.path, 'ring'), [...ring, 'key', 'spread'], '1cx')
    const row = createRow(columns, ring)!
    expect(row.path).toEqual([...zonePath, 'rows', 'row1'])
    const home = write(renameNode(row.config, row.path, 'home'), [...zonePath, 'rows', 'home', 'padding'], '1U')
    const next = createRow(home, [...zonePath, 'rows', 'home'])!
    const top = renameNode(next.config, next.path, 'top')
    const rendered = await build(top)
    expect(rendered.keys.map(key => key.name).toArray()).toEqual([
      'base_pinky_home', 'base_pinky_top', 'base_ring_home', 'base_ring_top',
    ])
    expect(rendered.keys.get(2)?.x).toBeCloseTo(18)
    expect(rendered.keys.get(1)?.y).toBeCloseTo(19.05)
  })

  it('chooses the first unused zone name and places it independently beside existing keys', async () => {
    const config = read('points.zones: {zone1: {}, zone3: {anchor.shift: [30, 0]}}')
    const added = createZone(config, await build(config))
    expect(added.path.at(-1)).toBe('zone2')
    const board = await build(renameNode(added.config, ['points', 'zones', 'zone3'], 'thumb'))
    expect(board.keys.last()!.x).toBeGreaterThan(48)
  })

  it('creates a named helper point at the origin with multiple tags and no matrix', async () => {
    const fields = OrderedMap({ pointName: 'mount', pointTags: 'helper, screw', columns: 'ignored' })
    const change = createPointZone(read('points.zones: {}'), await build(source), undefined, fields)
    expect(change.config.getIn([...change.path, 'key', 'tags'])).toEqual(List(['helper', 'screw']))
    expect(change.config.hasIn([...change.path, 'columns'])).toBe(false)
    expect((await build(change.config)).keys.first()).toMatchObject({ name: 'mount', x: 0, y: 0 })
  })

  it('replaces implicit defaults with the first named column and row', async () => {
    const config = read('points.zones.base: {}')
    const column = createColumn(config, zonePath)!
    const row = createRow(column.config, column.path)!
    const result = await build(row.config)
    expect(result.keys.map(key => key.name).toArray()).toEqual(['base_column1_row1'])
    const zoneRow = createRow(column.config, zonePath)!
    expect((await build(zoneRow.config)).keys.toJS()).toEqual(result.keys.toJS())
    const more = createColumn(zoneRow.config, zonePath)!
    const added = createKey(more.config, more.path)!
    expect((await build(added.config)).keys.map(key => key.name).toArray()).toEqual([
      'base_column1_row1', 'base_column2_row1', 'base_column2_row2',
    ])
    expect(createKey(added.config, added.path)?.path.at(-1)).toBe('row3')
  })

  it('preserves explicitly configured defaults', async () => {
    const config = read('points.zones.base.columns.default.rows.default: {width: 17}')
    const key = createKey(config, zonePath)!
    expect((await build(key.config)).keys.map(k => k.width).sort().toArray()).toEqual([17, 18])
  })

  it('adds just the selected row in a new column', async () => {
    const config = read('points.zones.base: {columns: {a: {}}, rows: {top: {}, bottom: {}}}')
    const key = createKey(config, [...zonePath, 'rows', 'top'])!
    expect((await build(key.config)).keys.map(k => k.name).toArray()).toEqual([
      'base_a_top', 'base_a_bottom', 'base_column1_top',
    ])
  })

  it('keeps the other rows when adding a key to a row before naming any columns', async () => {
    const config = read('points.zones.base.rows: {top: {}, bottom: {}}')
    const key = createKey(config, [...zonePath, 'rows', 'top'])!
    expect((await build(key.config)).keys.map(k => k.name).toArray()).toEqual([
      'base_column1_top', 'base_column1_bottom', 'base_column2_top',
    ])
  })

  it('keeps one thumb key and lets an explicit new key override the column skip', async () => {
    const config = read(`
points.zones.base:
  columns:
    next:
      key.stagger: 10
      rows.top: {skip: false, width: 20}
  rows: {bottom: {}, home: {}, top: {}, num: {}}
`)
    const only = onlyColumnRow(config, columnPath, 'home')
    expect(only.getIn([...columnPath, 'rows', 'top', 'width'])).toBe(20)
    expect(columnRows(only, columnPath).map(row => row.skipped).toArray()).toEqual([true, false, true, true])
    expect((await build(only)).keys.map(key => key.name).toArray()).toEqual(['base_next_home'])
    const added = createKey(only, columnPath)!
    expect((await build(added.config)).keys.map(key => key.name).toArray()).toEqual(['base_next_home', 'base_next_row1'])
  })

  it('preserves parametric column spread when applying a drag', async () => {
    const board = await build(source)
    const changed = changeColumnField(source, board, columnPath, 'spread', 3)!
    expect(changed.config.getIn(changed.path)).toBe('(pitch) + (3)')
    const after = await build(changed.config)
    const beforeKey = board.keys.find(key => key.name === 'base_next')!
    const afterKey = after.keys.find(key => key.name === 'base_next')!
    expect(Math.hypot(afterKey.x - beforeKey.x, afterKey.y - beforeKey.y)).toBeCloseTo(3, 3)
  })

  it('moves a rotated zone through its existing anchor chain', async () => {
    const board = await build(source)
    const path = ['points', 'zones', 'thumb']
    const anchor = anchorPose(board, 'thumb')!
    const changed = groupTransform(source, board, path, anchor, { x: 2, y: -3 }, 25)
    const after = await build(changed.config)
    const beforeKey = board.keys.find(key => key.name === 'thumb')!
    const afterKey = after.keys.find(key => key.name === 'thumb')!
    expect(afterKey.x).toBeCloseTo(beforeKey.x + 2, 3)
    expect(afterKey.y).toBeCloseTo(beforeKey.y - 3, 3)
    expect(afterKey.r).toBeCloseTo(beforeKey.r + 25, 3)
  })

  it('includes current and earlier points but excludes later zones and global copies from zone mirrors', async () => {
    const board = await build(source)
    expect(mirrorKeys(source, board, 'base').map(key => key.name).toArray()).toEqual(['base_first', 'base_next'])
    expect(mirrorKeys(source, board, 'thumb').map(key => key.name).toArray()).toEqual(['base_first', 'base_next', 'thumb'])
  })

  it('links a zone to an earlier point while keeping its current position', async () => {
    const board = await build(source)
    const reference = referenceKeys(source, board, 'thumb').find(key => key.name === 'base_first')!
    const change = placeAnchor(source, board, 'thumb', reference, reference)
    const after = await build(change.config)
    expect(change.config.getIn([...change.path, 'ref'])).toBe('base_first')
    const beforeKey = board.keys.find(key => key.name === 'thumb')!
    const afterKey = after.keys.find(key => key.name === 'thumb')!
    expect(afterKey.x).toBeCloseTo(beforeKey.x, 3)
    expect(afterKey.y).toBeCloseTo(beforeKey.y, 3)
  })

  it('drags a reference mirror while preserving the distance expression', async () => {
    const board = await build(source)
    const target = board.mirrors.get('')! + 8
    const change = mirrorAt(source, board, ['points'], { x: target, y: 0 })
    const after = await build(change.config)
    expect(change.config.getIn([...change.path, 'distance'])).toBe('(2pitch) + (16)')
    expect(after.mirrors.get('')).toBeCloseTo(target, 4)
  })

  it('resolves the aggregate anchors in Corney Island', async () => {
    const { points, units } = read(templates.get('Corney Island')!).toJS()
    const result = await engine.process({ points, units }, { debug: true })
    expect(pointAnchors(result).map(([name]) => name)).toContain('corne_screw_1')
  })
})

describe('multiple selected points', () => {
  const config = read(`
points:
  zones:
    base:
      columns:
        left:
        right:
        extra:
  mirror: 60
`)

  it('moves and rotates the complete group around its shared center', async () => {
    const board = await build(config)
    const picked = board.keys.filter(key => ['base_left', 'base_right'].includes(key.name))
    const selection = picked.map(keyPath)
    const path = selection.last()!
    const pivot = pointSelectionPivot(board, path, selection)!
    const result = pointSelectionTransform(config, board, path, selection, pivot, { x: 5, y: 4 }, 90)
    const after = await build(result.config)
    expect(result.path).toEqual(path)
    expect(pointSelectionKeys(board, path, selection).size).toBe(2)
    for (const before of picked) {
      const key = after.keys.find(key => key.name === before.name)!
      expect(key.x).toBeCloseTo(pivot.x + 5, 3)
      expect(key.y).toBeCloseTo(before.x - pivot.x + 4, 3)
      expect(key.r).toBeCloseTo(90, 3)
    }
    expect(after.keys.find(key => key.name === 'base_extra')?.x).toBeCloseTo(38, 3)
  })

  it('applies binding and tags to each selected point and retains the selection path', async () => {
    const board = await build(config)
    const selection = board.keys.filter(key => ['base_left', 'base_extra'].includes(key.name)).map(keyPath)
    const path = selection.last()!
    const tagged = pointSelectionMetadata(config, path, selection, 'tags', 'switch')
    const bound = pointSelectionMetadata(tagged.config, path, selection, 'bind', '1,2,3,4')
    expect(bound.path).toEqual(path)
    for (const target of selection) {
      expect(bound.config.getIn([...target, 'tags', 'switch'])).toBe(true)
      expect(bound.config.getIn([...target, 'bind'])).toEqual(List([1, 2, 3, 4]))
    }
    const untouched = keyPath(board.keys.find(key => key.name === 'base_right')!)
    expect(bound.config.getIn([...untouched, 'tags'])).toBeUndefined()
    expect((await build(bound.config)).keys.size).toBe(board.keys.size)
  })
})

describe('point metadata', () => {
  const path = ['points', 'zones', 'main']
  const config = read('points: { zones: { main: { key: { tags: switch } } } }')

  it('extends scalar tags without duplicates', () => {
    const first = pointMetadata(config, path, 'tags', 'outer')
    const again = pointMetadata(first.config, path, 'tags', 'outer')
    expect(again.config.getIn(again.path)).toEqual(List(['switch', 'outer']))
  })

  it('retains scalar and paired margins and rejects invalid counts', () => {
    const one = pointMetadata(config, path, 'bind', '2')
    const pair = pointMetadata(config, path, 'bind', '1 2')
    expect(one.config.getIn(one.path)).toBe(2)
    expect(pair.config.getIn(pair.path)).toEqual(List([1, 2]))
    expect(() => pointMetadata(config, path, 'bind', '1,2,3')).toThrow(/binding margins/)
  })
})
