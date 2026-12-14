import { List } from 'immutable'
import { describe, expect, it } from 'vitest'
import type { Key } from '../src/models/design'
import { keyFrame, keysFrame, moveKey, resizeKey, rotateKey, viewFrame } from '../src/models/transform'

const key: Key = {
  name: 'matrix_inner_home', zone: 'matrix', column: 'inner', row: 'home', mirrored: false,
  x: 8, y: -5, r: 0, width: 18, height: 16,
}

describe('canvas geometry', () => {
  it('moves in board coordinates', () => {
    expect(moveKey(key, { x: -3, y: 4 })).toEqual({ x: 5, y: -1 })
  })

  it('chooses the short angle when the pointer crosses the angular boundary', () => {
    const rotated = { ...key, r: -20 }
    const rotation = rotateKey(rotated, { x: 7, y: -4.9 }, { x: 7, y: -5.1 })
    expect(rotation.r).toBeCloseTo(-8.5788)
  })

  it('keeps the opposite resize corner fixed on a rotated key', () => {
    const change = resizeKey({ ...key, r: 90 }, { x: 3, y: 4 }, 'southeast')
    expect(change).toEqual({ x: 9.5, y: -3, width: 22, height: 19 })
  })

  it('keeps the opposite corner fixed when resizing reaches the minimum size', () => {
    const change = resizeKey(key, { x: -30, y: 30 }, 'southeast')
    expect(change).toEqual({ x: 0, y: 2, width: 2, height: 2 })
  })

  it('fits the rotated geometry of every key', () => {
    const rotated = { ...key, x: 30, y: 15, r: 90 }
    const frame = keyFrame(rotated)
    expect(frame.width).toBeCloseTo(16)
    expect(frame.height).toBeCloseTo(18)
    const board = keysFrame(List([key, rotated]))
    expect(board).toEqual({ x: 18.5, y: 5.5, width: 39, height: 37 })
  })

  it('pans in board coordinates independently of zoom', () => {
    expect(viewFrame({ x: 4, y: -5, width: 60, height: 80 }, { x: -3, y: 10 }, 2))
      .toEqual({ x: 1, y: 5, width: 30, height: 40 })
  })
})
