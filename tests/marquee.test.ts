import { List } from 'immutable'
import { describe, expect, it } from 'vitest'
import type { Key } from '../src/models/design'
import {
  bounds,
  overlaps,
  overlapsKey,
  reviseSelection,
} from '../src/models/marquee'

const rotated: Key = {
  name: 'one',
  zone: 'zone',
  column: 'column',
  row: 'row',
  mirrored: false,
  x: 0,
  y: 0,
  r: 45,
  width: 10,
  height: 10,
}

describe('marquee selection', () => {
  it('normalizes the bounding box for all drag directions', () => {
    expect(bounds({ x: 5, y: 4 }, { x: -3, y: -2 })).toEqual({
      left: -3,
      right: 5,
      top: -2,
      bottom: 4,
    })
  })

  it('tests intersection against the rotated key rather than its axis-aligned bounds', () => {
    const corner = bounds({ x: 6, y: 6 }, { x: 7, y: 7 })
    const cap = bounds({ x: -7.1, y: -7.1 }, { x: 7.1, y: 7.1 })
    expect(overlaps(corner, cap)).toBe(true)
    expect(overlapsKey(corner, rotated)).toBe(false)
    expect(overlapsKey(bounds({ x: -2, y: -2 }, { x: 2, y: 2 }), rotated)).toBe(
      true,
    )
  })

  it('deduplicates repeated graphical instances and distinguishes numeric paths', () => {
    const current = List([['outlines', 'plate', 0]])
    const named = ['outlines', 'plate', '0']
    const numbered = ['outlines', 'plate', 0]
    expect(
      reviseSelection(current, [numbered, named, named], 'add').toArray(),
    ).toEqual([numbered, named])
    expect(reviseSelection(current, [named], 'replace').toArray()).toEqual([
      named,
    ])
    expect(reviseSelection(current, [named], 'remove').toArray()).toEqual([
      numbered,
    ])
    expect(reviseSelection(current, [numbered], 'remove').isEmpty()).toBe(true)
  })
})
