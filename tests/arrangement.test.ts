import { List, OrderedMap } from 'immutable'
import { describe, expect, it } from 'vitest'
import { arrangeBoards, boardPose, toWorkspace, workspaceFrame, type Layout } from '../src/models/arrangement'
import type { Frame, Vector } from '../src/models/transform'

const first: Frame = { x: 18, y: -12, width: 60, height: 20 }
const second: Frame = { x: -5, y: 6, width: 40, height: 30 }
const third: Frame = { x: 0, y: 0, width: 18, height: 10 }
const frames = OrderedMap({ first, second, third })

function initialLayout() {
  return arrangeBoards(OrderedMap() as Layout, frames, List(['first']))
}

function movedLayout() {
  return initialLayout().update('first', (board) => ({
    ...board!,
    center: { x: 120, y: -60 },
    angle: 90,
  }))
}

function expectPoint(point: Vector, expected: Vector) {
  expect(point.x).toBeCloseTo(expected.x)
  expect(point.y).toBeCloseTo(expected.y)
}

describe('arranging keyboards on a shared canvas', () => {
  it('places a new keyboard south of the current rotated and moved bounds', () => {
    const layout = movedLayout()
    const added = arrangeBoards(layout, frames, List(['first', 'second']))
    const bounds = workspaceFrame(layout)!
    const placed = added.get('second')!
    expectPoint(placed.center, { x: 120, y: -129 })
    expect(placed.center.y + second.height / 2).toBeCloseTo(bounds.y - bounds.height / 2 - 24)
    expect(placed.angle).toBe(0)
    expect(added.get('first')).toBe(layout.get('first'))
  })

  it('places each new keyboard below every existing keyboard without overlap', () => {
    const layout = arrangeBoards(movedLayout(), frames, List(['first', 'second']))
    const added = arrangeBoards(layout, frames, List(['first', 'second', 'third']))
    const bounds = workspaceFrame(layout)!
    const placed = added.get('third')!
    expect(placed.center.y + third.height / 2).toBeLessThan(bounds.y - bounds.height / 2)
    expect(added.keySeq().toArray()).toEqual(['first', 'second', 'third'])
  })

  it('keeps the board pose stable when re-measuring shifted local geometry', () => {
    const layout = movedLayout()
    const previous = layout.get('first')!
    const frame = { ...first, x: first.x + 7, y: first.y - 2, width: 71, height: 24 }
    const measured = arrangeBoards(layout, frames.set('first', frame), List(['first']))
    const placement = measured.get('first')!
    const probe = { x: 4, y: 9 }
    expect(placement.frame).toEqual(frame)
    expect(placement.angle).toBe(previous.angle)
    expectPoint(boardPose(placement), boardPose(previous))
    expectPoint(toWorkspace(probe, placement), toWorkspace(probe, previous))
    expectPoint(placement.home, { x: previous.home.x + 7, y: previous.home.y - 2 })
  })

  it('leaves surviving keyboards in place when a keyboard is removed', () => {
    const layout = arrangeBoards(movedLayout(), frames, List(['first', 'second', 'third']))
    const remaining = arrangeBoards(layout, frames, List(['first', 'third']))
    expect(remaining.keySeq().toArray()).toEqual(['first', 'third'])
    expect(remaining.get('first')).toBe(layout.get('first'))
    expect(remaining.get('third')).toBe(layout.get('third'))
  })
})
