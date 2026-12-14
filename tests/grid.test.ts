import { OrderedMap } from 'immutable'
import { generate } from '../src/controllers/engine'
import { initialEditor } from '../src/controllers/editor'
import { read } from '../src/models/design'
import { gridHandlers } from '../src/controllers/grid'
import type { ChangeEvent } from 'react'
import { describe, expect, it } from 'vitest'
import {
  focusedGrid,
  gridPose,
  workspaceGrid,
  initialGrid,
  minorSpacing,
  snapDelta,
  snapPoint,
} from '../src/models/grid'
import { add, rotate, subtract } from '../src/models/shapes'

describe('grid dimensions and snapping', () => {
  it('starts with Ergogen quarter pitch and snapping disabled', () => {
    expect(minorSpacing(initialGrid)).toEqual({ x: 4.75, y: 4.75 })
    const point = { x: 1.7, y: -3.3 }
    expect(snapPoint(point, { grid: initialGrid, angle: 90 })).toBe(point)
    expect(snapDelta(point, point)).toBe(point)
  })

  it.each([0, 30, -75, 90, 180])(
    'aligns the final position with a %i degree rectangular grid',
    (angle) => {
      const grid = initialGrid.merge({
        width: 18, height: 17,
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
      grid: initialGrid.merge({ width: 18, height: 17, divisions: 10, snap: true }),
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

it('keeps controls independent of the zone dimensions', () => {
  let grid = initialGrid
  const handlers = gridHandlers(action => {
    grid = typeof action === 'function' ? action(grid) : action
  })
  function select(value: string) {
    return { currentTarget: { value } } as ChangeEvent<HTMLSelectElement>
  }
  handlers.onDivisions(select('8'))
  handlers.toggleSnap()
  expect(grid.snap).toBe(true)
  expect(grid.divisions).toBe(8)
})

it('uses inherited zone pitch and content dimensions at the rotated anchor even inside a column', async () => {
  const config = read(`
units:
  pitch: cx
templates.choc: {spread: pitch, padding: cy, width: pitch - 1, height: cy - 1}
points:
  key: {spread: 20}
  zones:
    base: {}
    thumb:
      anchor: {ref: base, shift: [12, -6], rotate: 30}
      key.$extends: templates.choc
      columns.outer.key: {width: 24, spread: 25}
`)
  const result = await generate(config.toJS())
  const board = {
    ...initialEditor.current.board,
    anchors: OrderedMap(result.anchors),
    gridSizes: OrderedMap(result.gridEntries),
  }
  const grid = focusedGrid(initialGrid.set('snap', true), board, ['points', 'zones', 'thumb', 'columns', 'outer'])
  expect(grid.width).toBe(18)
  expect(grid.height).toBe(17)
  expect(grid.contentWidth).toBe(17)
  expect(grid.contentHeight).toBe(16)
  const pose = gridPose(grid)!
  expect(pose).toMatchObject({ x: 12, y: -6, r: 30 })
  expect(snapPoint({ x: 12.2, y: -6.7 }, workspaceGrid(grid, pose))).toEqual({ x: 12, y: -6 })
  const overview = focusedGrid(initialGrid, board, [])
  expect(overview.width).toBe(20)
  expect(gridPose(overview)).toBeUndefined()
  expect(gridPose(focusedGrid(initialGrid, board, ['points', 'zones', 'base']))).toMatchObject({ x: 0, y: 0 })
  expect(gridPose(focusedGrid(initialGrid, board, ['points', 'zones', 'thumb'], true))).toBeUndefined()
})
