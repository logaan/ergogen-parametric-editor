import { beforeAll, describe, expect, it } from 'vitest'
import { List } from 'immutable'
import { generate, type Result } from '../src/controllers/engine'
import { read } from '../src/models/design'
import { appendPolygon, editOutline, place } from '../src/models/shapes'
import { caseGuides, caseLayers, editCase } from '../src/models/shapesCase'
import { editSelectedShapes } from '../src/models/shapesBulk'

const config = read(`
units:
  thickness: 3
points:
  zones:
    matrix:
      anchor: { shift: [23, 5], rotate: 20 }
      columns: { inner: {} }
      rows: { home: {} }
  mirror: 50
outlines:
  plate:
    rectangle:
      what: rectangle
      where: { ref: matrix_inner_home }
      asym: both
      size: [2u, 18]
      corner: 1
    polygon:
      what: polygon
      points:
        - { ref: matrix_inner_home }
        - { shift: [9, 0] }
        - { shift: [0, 7] }
cases:
  base:
    - { what: outline, name: plate, extrude: thickness, rotate: [8, 0, 13] }
  assembly:
    child: { what: case, name: base, shift: [3, 4, 1] }
`)

let board: Result
beforeAll(async () => {
  board = await generate(config.toJS())
})

describe('stock shape editing geometry', () => {
  it('serializes anchor frames and mirrors and keeps relative shifts in the selected frame', async () => {
    const part = board.shapes.outlines[0]
    expect(structuredClone(part)).toEqual(part)
    expect(part.instances).toHaveLength(2)
    const selected = part.instances[1]
    expect(selected.pose.mirrored).toBe(true)
    const moved = editOutline(
      config,
      part,
      selected,
      'move',
      0,
      selected.pose,
      { x: selected.pose.x + 4, y: selected.pose.y - 2 },
    )
    const next = (await generate(moved.toJS())).shapes.outlines[0].instances[1]
    expect(next.pose.x).toBeCloseTo(selected.pose.x + 4)
    expect(next.pose.y).toBeCloseTo(selected.pose.y - 2)
    expect(moved.getIn([...part.path, 'where', 'ref'])).toBe(
      'matrix_inner_home',
    )
  })

  it('moves a referenced polygon vertex while preserving subsequent positions', async () => {
    const part = board.shapes.outlines[1]
    const geometry = part.instances[0]
    const first = place(geometry.vertices[0], geometry.pose, part.scale)
    const changed = editOutline(config, part, geometry, 'vertex', 0, first, {
      x: first.x + 2,
      y: first.y + 1,
    })
    const actual = (await generate(changed.toJS())).shapes.outlines[1]
      .instances[0].vertices
    expect(actual[0].x).toBeCloseTo(first.x + 2)
    expect(actual[0].y).toBeCloseTo(first.y + 1)
    expect(actual[1].x).toBeCloseTo(geometry.vertices[1].x)
    expect(actual[2].y).toBeCloseTo(geometry.vertices[2].y)
    expect(changed.getIn([...part.path, 'points', 0, 0, 'ref'])).toBe(
      'matrix_inner_home',
    )
  })

  it('adds a drawable polygon using ordinary relative anchor shifts', async () => {
    const drawn = appendPolygon(config, 'drawn', [
      { x: 5, y: 2 },
      { x: 15, y: 2 },
      { x: 9, y: 12 },
    ])
    const result = (await generate(drawn.config.toJS())).shapes.outlines.find(
      (part) => part.path[1] === 'drawn',
    )
    expect(result?.instances[0].vertices.map(({ x, y }) => [x, y])).toEqual([
      [5, 2],
      [15, 2],
      [9, 12],
    ])
  })

  it('moves all selected outline parts in one config edit', async () => {
    const [rectangle, polygon] = board.shapes.outlines
    const geometry = rectangle.instances[0]
    const start = { x: geometry.pose.x, y: geometry.pose.y }
    const end = { x: start.x + 2, y: start.y + 3 }
    const change = editSelectedShapes(
      config,
      board.shapes,
      List([rectangle.path, polygon.path]),
      {
        kind: 'outline',
        part: rectangle,
        geometry,
        start,
        end,
        pointer: 1,
        instance: 0,
        vertex: 0,
        handle: 'move',
        screen: start,
      },
      end,
    )
    const next = (await generate(change.toJS())).shapes.outlines
    expect(next[0].instances[0].pose.x).toBeCloseTo(geometry.pose.x + 2)
    expect(next[1].instances[0].pose.y).toBeCloseTo(
      polygon.instances[0].pose.y + 3,
    )
  })

  it('retains expression-based case height and resolves nested case profiles', async () => {
    const [base, assembly] = board.shapes.cases
    expect(caseLayers(assembly, board.shapes.cases)[0].transforms).toEqual([
      base,
      assembly,
    ])
    const guide = caseGuides(base)
    const changed = editCase(config, base, 'height', guide.top, {
      x: guide.top.x + 2 * guide.unit.x,
      y: guide.top.y + 2 * guide.unit.y,
    })
    expect(changed.getIn([...base.path, 'extrude'])).toBe('(thickness) + (2)')
    const result = await generate(changed.toJS())
    expect(result.shapes.cases[0].extrude).toBe(5)
  })
})
