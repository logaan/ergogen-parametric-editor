import { describe, expect, it } from 'vitest'
import {
  initialGrid,
  minorSpacing,
  setPreset,
  snapDelta,
  snapPoint,
} from '../src/models/grid'
import { rotate } from '../src/models/shapes'

describe('grid dimensions and snapping', () => {
  it('starts with the MX quarter pitch and snapping disabled', () => {
    expect(initialGrid.preset).toBe('mx')
    expect(minorSpacing(initialGrid)).toEqual({ x: 4.7625, y: 4.7625 })
    const point = { x: 1.7, y: -3.3 }
    expect(snapPoint(point, { grid: initialGrid, angle: 90 })).toBe(point)
    expect(snapDelta(point, point)).toBe(point)
  })

  it('unlocks the last displayed pitch and resets drafts on preset changes', () => {
    const custom = setPreset(setPreset(initialGrid, 'choc1'), 'custom')
    expect([custom.width, custom.height]).toEqual([18, 17])
    const changed = custom.merge({ width: 20, height: 16, widthDraft: '21.' })
    expect(minorSpacing(changed.set('divisions', 8))).toEqual({ x: 2.5, y: 2 })
    const next = setPreset(changed, 'choc2')
    expect(next.widthDraft).toBeNull()
    expect([next.width, next.height]).toEqual([19.05, 19.05])
    expect(setPreset(next, 'custom').width).toBe(19.05)
  })

  it.each([0, 30, -75, 90, 180])(
    'aligns the final position with a %i degree rectangular grid',
    (angle) => {
      const grid = setPreset(initialGrid, 'choc1').merge({
        divisions: 10,
        snap: true,
      })
      const settings = { grid, angle }
      const end = rotate({ x: -5.1, y: 8.7 }, angle)
      const expected = rotate({ x: -5.4, y: 8.5 }, angle)
      const anchor = { x: 14.21, y: -12.2 }
      const delta = snapDelta(
        anchor,
        { x: end.x - anchor.x, y: end.y - anchor.y },
        settings,
      )
      expect(anchor.x + delta.x).toBeCloseTo(expected.x, 9)
      expect(anchor.y + delta.y).toBeCloseTo(expected.y, 9)
      const again = snapPoint(expected, settings)
      expect(again.x).toBeCloseTo(expected.x, 9)
      expect(again.y).toBeCloseTo(expected.y, 9)
    },
  )
})
