import { List, Set } from 'immutable'
import { describe, expect, it } from 'vitest'
import { initialEditor } from '../src/controllers/editor'
import { generate } from '../src/controllers/engine'
import { keyPath, read } from '../src/models/design'
import type { Path } from '../src/models/tree'
import { isHidden, keyHidden, visibleHits } from '../src/models/visibility'

const points = ['points']
const zone = [...points, 'zones', 'key']
const column = [...zone, 'columns', 'key']
const otherColumn = [...zone, 'columns', 'other']
const marker = [...points, 'zones', 'marker']
const config = read(`
points:
  key.width: 15
  mirror: 50
  zones:
    key:
      key.width: 16
      columns:
        key.key.width: 17
        other: {}
      rows:
        key: {}
    marker:
      anchor.shift: [22, 27]
`)

describe('Key default visibility', () => {
  it.each([
    [points, ['key_key_key', 'key_other_key', 'marker']],
    [zone, ['key_key_key', 'key_other_key']],
    [column, ['key_key_key']],
  ])('hides generated keys in the %j scope', async (parent, names) => {
    const keys = List((await generate(config.toJS())).keys)
    const board = { ...initialEditor.current.board, keys }
    const defaults = [...parent, 'key']
    const hidden = Set([JSON.stringify(defaults)])
    const originals = names.flatMap((name) => [name, 'mirror_' + name])
    expect(
      keys
        .filter((key) => keyHidden(hidden, key, board))
        .map((key) => key.name)
        .sort()
        .toArray(),
    ).toEqual(originals.sort())

    const generatedRows = keys.filterNot((key) => key.mirrored).map(keyPath)
    const unrelated: Path[] = [
      points,
      zone,
      column,
      otherColumn,
      marker,
      [...zone, 'rows', 'key'],
      [...points, 'mirror'],
      ['outlines', 'key'],
    ]
    expect(isHidden(hidden, defaults)).toBe(true)
    expect(
      visibleHits(
        board,
        List(unrelated).concat(generatedRows),
        hidden,
      ).toArray(),
    ).toEqual([
      ...unrelated,
      ...keys
        .filter((key) => !key.mirrored && !names.includes(key.name))
        .map(keyPath),
    ])
  })
})
