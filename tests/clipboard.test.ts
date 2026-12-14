import { List, OrderedMap } from 'immutable'
import { describe, expect, it } from 'vitest'
import { generate } from '../src/controllers/engine'
import { copy, copyMany, cut, cutMany, paste, pasteMany } from '../src/models/clipboard'
import { read, type Board, type Config, type Key } from '../src/models/design'

const source = `
units:
  unit: 17
points:
  rotate: 8
  zones:
    matrix:
      anchor:
        shift: [20, 13]
      rotate: 17
      columns:
        left:
        right:
          key:
            stagger: 2
            splay: -5
      rows:
        top:
          width: unit
        bottom:
          padding: unit
outlines:
  body:
    - what: rectangle
      where: left
      size: 16
    - what: circle
      where: right
      radius: 4
`

async function board(config: Config): Promise<Board> {
  const result = await generate(config.toJS())
  return {
    anchors: OrderedMap(result.anchors),
    mirrors: OrderedMap(result.mirrors),
    rotations: OrderedMap(result.rotations),
    units: OrderedMap(result.units),
    keys: List(result.keys),
    outlines: OrderedMap(result.outlines),
    shapes: result.shapes,
    pcb: result.pcb,
  }
}

function samePose(pasted: Key, original: Key) {
  expect(pasted.x).toBeCloseTo(original.x, 5)
  expect(pasted.y).toBeCloseTo(original.y, 5)
  expect(pasted.r).toBeCloseTo(original.r, 5)
}

describe('design clipboard', () => {
  it('duplicates a key repeatedly at its original world position and retains inherited dimensions', async () => {
    const config = read(source)
    const layout = await board(config)
    const key = layout.keys.find(value => value.name === 'matrix_right_top')!
    const clip = copy(config, layout, [], key)
    const first = paste(config, clip)
    const withFirst = await board(first.config)
    const second = paste(first.config, clip, withFirst)
    const withSecond = await board(second.config)
    const copy1 = withSecond.keys.find(value => value.name === first.selected)!
    const copy2 = withSecond.keys.find(value => value.name === second.selected)!
    samePose(copy1, key)
    samePose(copy2, key)
    expect(copy1.width).toBe(key.width)
    expect(copy1.name).not.toBe(copy2.name)
  })

  it('keeps the cut key in its original layout slot and restores its exact configuration when pasted', async () => {
    const config = read(source)
    const layout = await board(config)
    const original = layout.keys.first()!
    const clip = copy(config, layout, [], original)
    const removed = cut(config, clip)
    expect(removed.config.getIn([...clip.path, 'skip'])).toBe(true)
    expect((await board(removed.config)).keys.some(key => key.name === original.name)).toBe(false)
    const pasted = paste(removed.config, clip)
    expect(pasted.config.equals(config)).toBe(true)
    expect(pasted.selected).toBe(original.name)
  })

  it.each([
    ['columns', 'right'],
    ['rows', 'top'],
  ])('keeps duplicate %s at the same world poses', async (group, name) => {
    const config = read(source)
    const layout = await board(config)
    const clip = copy(config, layout, ['points', 'zones', 'matrix', group, name])
    const pasted = paste(config, clip)
    const result = await board(pasted.config)
    for (const member of clip.members) {
      const key = result.keys.find(value => value.name === `${member.name}_${pasted.path.at(-1)}`)!
      samePose(key, member)
    }
  })

  it.each([
    ['default', ''],
    ['only', '      columns: {only: {rows: {home: {skip: false}}}}'],
  ])('cuts and restores the sole %s column without synthesizing another', async (column, columns) => {
    const config = read(`
points:
  mirror: 80
  zones:
    matrix:
      anchor.shift: [13, 7]
      rows: {home: {}}
${columns}
    keep: {}
`)
    const initial = await board(config)
    const path = ['points', 'zones', 'matrix', 'columns', column]
    const clips = copyMany(config, initial, List([path]))
    const removed = cutMany(config, clips)
    const after = await board(removed.config)
    expect(after.keys.some(key => key.zone === 'matrix')).toBe(false)
    expect(after.keys.some(key => key.zone === 'keep')).toBe(true)
    expect(paste(removed.config, clips.first()!, after).config.equals(config)).toBe(true)
    const pasted = pasteMany(removed.config, clips, after)
    expect(pasted.selection.toArray()).toEqual([path])
    expect(pasted.config.equals(config)).toBe(true)
    expect((await board(pasted.config)).keys).toEqual(initial.keys)
  })

  it('copies an implicit column into a distinct column without moving it', async () => {
    const config = read('points.zones.matrix.anchor.shift: [13, 7]')
    const initial = await board(config)
    const path = ['points', 'zones', 'matrix', 'columns', 'default']
    const pasted = paste(config, copy(config, initial, path))
    const result = await board(pasted.config)
    expect(result.keys.size).toBe(2)
    expect(pasted.path).not.toEqual(path)
    for (const key of result.keys) samePose(key, initial.keys.first()!)
  })

  it('cuts and pastes multiple list items in their original order', async () => {
    const config = read(source)
    const layout = await board(config)
    const selection = List([['outlines', 'body', 0], ['outlines', 'body', 1]])
    const clips = copyMany(config, layout, selection)
    const removed = cutMany(config, clips)
    expect(removed.config.getIn(['outlines', 'body'])).toEqual(List())
    const pasted = pasteMany(removed.config, clips, layout)
    expect(pasted.selection).toEqual(selection)
    expect(pasted.config.equals(config)).toBe(true)
  })

  it('restores multiple default-workspace keys, including the final key', async () => {
    const config = read(source)
    const layout = await board(config)
    const selection = layout.keys.map(key => ['keys', key.name])
    const clips = copyMany(config, layout, selection)
    const removed = cutMany(config, clips)
    expect(clips.every(clip => removed.config.getIn([...clip.path, 'skip']) === true)).toBe(true)
    const pasted = pasteMany(removed.config, clips, layout)
    expect(pasted.selection).toEqual(selection)
    expect(pasted.config.equals(config)).toBe(true)
  })
})

it('cuts and restores column defaults without skipping keys or duplicating the property', async () => {
  const config = read('points.zones.matrix.columns.key.key.width: 22')
  const layout = await board(config)
  const path = ['points', 'zones', 'matrix', 'columns', 'key', 'key']
  const clip = copy(config, layout, path)
  expect(paste(config, clip).config.equals(config)).toBe(true)
  const removed = cut(config, clip).config
  expect(removed.getIn(path.slice(0, -1))).toEqual(OrderedMap())
  expect(paste(removed, clip).config.equals(config)).toBe(true)
})
