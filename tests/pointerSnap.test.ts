import { List } from 'immutable'
import { describe, expect, it } from 'vitest'
import { pcbDragChange, type PcbDrag } from '../src/controllers/pcb'
import { pointDragEnd } from '../src/controllers/points'
import { shapeDragEnd } from '../src/controllers/shapes'
import { initialGrid, type SnapGrid } from '../src/models/grid'
import { previewFootprint, type PcbFootprint } from '../src/models/pcb'
import type { PointDrag } from '../src/models/points'
import {
  add,
  place,
  rotate,
  subtract,
  type CasePart,
  type OutlinePart,
  type ShapeDrag,
} from '../src/models/shapes'
import { caseGuides } from '../src/models/shapesCase'
import type { Vector } from '../src/models/transform'

const grid = initialGrid.merge({
  width: 20,
  height: 12,
  divisions: 4,
  snap: true,
})
const settings: SnapGrid = { grid, angle: 30 }
const mouse = rotate({ x: 4.2, y: 3.3 }, settings.angle)

function rotated(x: number, y: number): Vector {
  return rotate({ x, y }, settings.angle)
}

function close(actual: Vector, expected: Vector, accuracy = 5) {
  expect(actual.x).toBeCloseTo(expected.x, accuracy)
  expect(actual.y).toBeCloseTo(expected.y, accuracy)
}

const rectangle: OutlinePart = {
  path: ['outlines', 'main', 0],
  kind: 'polygon',
  operation: 'add',
  scale: 2,
  parameters: {},
  instances: [
    {
      pose: { ...rotated(1, 2), r: 20, mirrored: false },
      profile: '',
      frame: { x: 0, y: 0, width: 20, height: 16 },
      vertices: [{ x: 3, y: 4, r: 0, mirrored: false }],
    },
  ],
}

const start = rotated(9, 8)
const gesture = {
  start,
  end: start,
  screen: start,
  pointer: 1,
  instance: 0,
  vertex: 0,
}

describe('pointer grid snapping', () => {
  it('snaps the point group pivot without losing the pointer offset and ignores a simple click', () => {
    const pivot = rotated(2, 4)
    const drag: PointDrag = {
      kind: 'move',
      pointerId: 1,
      start,
      end: start,
      pivot,
      scale: 1,
    }
    const end = pointDragEnd(drag, add(start, mouse), settings)
    close(add(pivot, subtract(end, start)), rotated(5, 6))
    expect(pointDragEnd(drag, start, settings)).toEqual(start)
    expect(
      pointDragEnd(drag, add(start, { x: 0.2, y: 0.1 }), settings),
    ).toEqual(start)
    close(
      pointDragEnd({ ...drag, kind: 'rotate' }, add(start, mouse), settings),
      add(start, mouse),
    )
    close(
      pointDragEnd(drag, add(start, mouse), {
        ...settings,
        grid: grid.set('snap', false),
      }),
      add(start, mouse),
    )
  })

  it('uses the active layer anchor instead of the geometric group handle for translations', () => {
    const origin = { x: 23, y: -35 }
    const anchor = add(origin, rotated(2, 4))
    const pivot = add(origin, rotated(9, 11))
    const drag = {
      kind: 'move',
      pointerId: 1,
      start,
      end: start,
      pivot,
      anchor,
      scale: 1,
    } as const
    const end = pointDragEnd(drag, add(start, mouse), { ...settings, origin })
    close(add(anchor, subtract(end, start)), add(origin, rotated(5, 6)))
    close(add(pivot, subtract(end, start)), add(origin, rotated(12, 13)))
  })

  it('snaps the outline anchor and an individual vertex using their scaled world positions', () => {
    const geometry = rectangle.instances[0]
    const drag: ShapeDrag = {
      ...gesture,
      kind: 'outline',
      part: rectangle,
      geometry,
      handle: 'move',
    }
    const end = shapeDragEnd(drag, add(start, mouse), settings)
    close(add(rotated(2, 4), subtract(end, start)), rotated(5, 6))
    const vertex = place(geometry.vertices[0], geometry.pose, rectangle.scale)
    const target = rotated(10, 12)
    const moved = shapeDragEnd(
      { ...drag, handle: 'vertex' },
      add(start, subtract(add(target, { x: 0.5, y: 0.3 }), vertex)),
      settings,
    )
    close(add(vertex, subtract(moved, start)), target)
    close(
      shapeDragEnd({ ...drag, handle: 'rotate' }, add(start, mouse), settings),
      add(start, mouse),
    )
  })

  it('translates a case relative to its projected center without snapping height', () => {
    const center = rotated(2, 4)
    const part: CasePart = {
      path: ['cases', 'main', 0],
      kind: 'outline',
      name: 'main',
      operation: 'add',
      extrude: 2,
      shift: [0, 0, 0],
      rotate: [0, 0, 0],
      frame: { ...center, width: 20, height: 16 },
      parameters: {},
    }
    const drag: ShapeDrag = { ...gesture, kind: 'case', part, handle: 'move' }
    const end = shapeDragEnd(drag, add(start, mouse), settings)
    close(add(caseGuides(part).center, subtract(end, start)), rotated(5, 6))
    close(
      shapeDragEnd({ ...drag, handle: 'height' }, add(start, mouse), settings),
      add(start, mouse),
    )
  })

  it('snaps the primary footprint and preserves offsets within the selected group', () => {
    const primary: PcbFootprint = {
      ...rotated(2, 4),
      r: 37,
      group: 'primary',
      index: 0,
      what: 'ceoloide/mounting_hole_npth',
      shapes: [],
      pads: [],
      texts: [],
    }
    const second = { ...primary, ...rotated(12, 8), r: -24, group: 'second' }
    const drag: PcbDrag = {
      mode: 'move',
      footprint: primary,
      group: List([primary, second]),
      path: ['pcbs', 'board', 'footprints', 'primary'],
      pointerId: 1,
      start,
      scale: 1,
    }
    const changes = pcbDragChange(drag, add(start, mouse), settings)
    const firstPose = previewFootprint(primary, changes?.get('primary'))
    const secondPose = previewFootprint(second, changes?.get('second'))
    close(firstPose, rotated(5, 6), 4)
    close(subtract(secondPose, firstPose), subtract(second, primary), 4)
    expect(pcbDragChange(drag, start, settings)).toBeUndefined()
    const rotation = { ...drag, mode: 'rotate' } as const
    expect(pcbDragChange(rotation, add(start, mouse), settings)).toEqual(
      pcbDragChange(rotation, add(start, mouse)),
    )
  })
})
