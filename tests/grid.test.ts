import { gridHandlers } from '../src/controllers/grid'
import type { ChangeEvent, FocusEvent, KeyboardEvent } from 'react'
import { describe, expect, it } from 'vitest'
import {
  initialGrid,
  minorSpacing,
  setPreset,
  snapDelta,
  snapPoint,
} from '../src/models/grid'
import { add, rotate, subtract } from '../src/models/shapes'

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

  it('snaps to a rotated lattice translated away from world zero', () => {
    const settings = {
      grid: setPreset(initialGrid, 'choc1').merge({ divisions: 10, snap: true }),
      angle: 31,
      origin: { x: -13.3, y: 6.75 },
    }
    const target = add(settings.origin, rotate({ x: -5.1, y: 8.7 }, settings.angle))
    const expected = add(settings.origin, rotate({ x: -5.4, y: 8.5 }, settings.angle))
    const anchor = { x: 22.5, y: -5.1 }
    const world = snapPoint(target, settings)
    const viaDelta = add(anchor, snapDelta(anchor, subtract(target, anchor), settings))
    expect(snapPoint(settings.origin, settings)).toEqual(settings.origin)
    expect(world.x).toBeCloseTo(expected.x, 9)
    expect(world.y).toBeCloseTo(expected.y, 9)
    expect(viaDelta.x).toBeCloseTo(expected.x, 9)
    expect(viaDelta.y).toBeCloseTo(expected.y, 9)
  })
})

function controls() {
  let grid = initialGrid
  const handlers = () =>
    gridHandlers(grid, (action) => {
      grid = typeof action === 'function' ? action(grid) : action
    })
  function select(value: string) {
    return { currentTarget: { value } } as ChangeEvent<HTMLSelectElement>
  }
  const input = { dataset: { dimension: 'width' }, value: '' }
  return {
    current: () => grid,
    preset: (value: string) => handlers().onPreset(select(value)),
    fraction: (value: string) => handlers().onDivisions(select(value)),
    snap: () => handlers().toggleSnap(),
    type(value: string) {
      input.value = value
      handlers().onDimension({
        currentTarget: input,
      } as unknown as ChangeEvent<HTMLInputElement>)
    },
    blur: () =>
      handlers().onDimensionBlur({
        currentTarget: input,
      } as unknown as FocusEvent<HTMLInputElement>),
    press(key: string) {
      handlers().onDimensionKey({
        key,
        currentTarget: input,
        nativeEvent: {},
        preventDefault() {},
        stopPropagation() {},
      } as unknown as KeyboardEvent<HTMLInputElement>)
    },
  }
}

describe('grid controls', () => {
  it('locks preset dimensions and retains the visible pitch when choosing Custom', () => {
    const ui = controls()
    ui.preset('choc1')
    ui.type('13')
    ui.blur()
    expect(ui.current().width).toBe(18)
    ui.preset('custom')
    expect(ui.current().width).toBe(18)
    expect(ui.current().height).toBe(17)
    ui.type('19.25')
    ui.blur()
    ui.fraction('8')
    ui.snap()
    expect(minorSpacing(ui.current())).toEqual({ x: 19.25 / 8, y: 17 / 8 })
    expect(ui.current().snap).toBe(true)
    ui.preset('mx')
    ui.preset('custom')
    expect(ui.current().width).toBe(19.05)
    expect(ui.current().snap).toBe(true)
    expect(ui.current().divisions).toBe(8)
  })

  it('keeps invalid partial edits out of the active lattice', () => {
    const ui = controls()
    ui.preset('custom')
    ui.type('16.75')
    ui.press('Enter')
    for (const value of ['', '0', '-3', '1e999', 'not a number']) {
      ui.type(value)
      ui.blur()
      expect(ui.current().width).toBe(16.75)
      ui.press('Escape')
      expect(ui.current().widthDraft).toBeNull()
    }
  })
})
