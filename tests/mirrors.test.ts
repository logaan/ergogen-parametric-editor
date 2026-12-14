import { List, OrderedMap } from 'immutable'
import { describe, expect, it } from 'vitest'
import { generate } from '../src/controllers/engine'
import { editableKeys, keyPath, read, type Board } from '../src/models/design'
import { groupSelection, scopedHits } from '../src/models/hierarchy'
import { layerSelection } from '../src/models/layerTree'
import { keyHits } from '../src/models/marquee'
import { groupKeys } from '../src/models/points'
import { allItems, selectedKeys } from '../src/models/selection'
import type { Path } from '../src/models/tree'

const config = read(`
points:
  mirror: 80
  zones:
    paired: {}
    clone:
      anchor.shift: [25, 15]
      key.asym: clone
`)

async function fixture(): Promise<Board> {
  const result = await generate(config.toJS())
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

describe('editable points on mirrored boards', () => {
  it('uses a shared Ergogen key path to identify computed mirror copies with different names', async () => {
    const board = await fixture()
    const original = board.keys.find((key) => key.name === 'paired')!
    const renamed = { ...original, name: 'alternate label', mirrored: true }
    const solo = board.keys.find((key) => key.name === 'mirror_clone')!
    expect(
      editableKeys(List([original, renamed, solo]))
        .map((key) => key.name)
        .toArray(),
    ).toEqual(['paired', 'mirror_clone'])
  })

  it('keeps mirror-only keys selectable while excluding computed copies from groups and select all', async () => {
    const board = await fixture()
    const source = board.keys.find((key) => key.name === 'paired')!
    const copy = board.keys.find((key) => key.name === 'mirror_paired')!
    const solo = board.keys.find((key) => key.name === 'mirror_clone')!
    const names = List<Path>([
      ['keys', source.name],
      ['keys', copy.name],
      ['keys', solo.name],
    ])
    expect(groupSelection(board, copy, []).isEmpty()).toBe(true)
    expect(groupSelection(board, solo, []).toArray()).toEqual([
      ['keys', 'mirror_clone'],
    ])
    expect(allItems(config, board, []).toArray()).toEqual([
      ['keys', 'paired'],
      ['keys', 'mirror_clone'],
    ])
    expect(
      selectedKeys(board, names)
        .map((key) => key.name)
        .toArray(),
    ).toEqual(['paired', 'mirror_clone'])
    expect(scopedHits(board, true, [], names).toArray()).toEqual([
      ['keys', 'paired'],
      ['keys', 'mirror_clone'],
    ])
    expect(
      groupKeys(board, keyPath(copy))
        .map((key) => key.name)
        .toArray(),
    ).toEqual(['paired'])
    expect(
      groupKeys(board, keyPath(solo))
        .map((key) => key.name)
        .toArray(),
    ).toEqual(['mirror_clone'])
  })

  it('excludes computed copies from geometric marquee hits and from Layers selections', async () => {
    const board = await fixture()
    const mirror = board.keys.find((key) => key.name === 'mirror_paired')!
    const solo = board.keys.find((key) => key.name === 'mirror_clone')!
    const around = ({ x, y }: typeof solo) => ({
      left: x - 1,
      right: x + 1,
      top: y - 1,
      bottom: y + 1,
    })
    expect(keyHits(board.keys, around(mirror)).isEmpty()).toBe(true)
    expect(
      keyHits(board.keys, around(solo))
        .map((key) => key.name)
        .toArray(),
    ).toEqual([solo.name])
    const selected = layerSelection(
      board,
      List<Path>([
        ['keys', mirror.name],
        ['keys', solo.name],
      ]),
      [],
    )
    expect(selected.toArray()).toEqual([keyPath(solo).slice(0, 5)])
  })
})
