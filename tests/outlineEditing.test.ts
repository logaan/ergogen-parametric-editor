import { List, OrderedMap } from 'immutable'
import { expect, it, vi } from 'vitest'
import { generate } from '../src/controllers/engine'
import { initialEditor } from '../src/controllers/editor'
import { readOutlineSvg, svgHandlers } from '../src/controllers/outlineSvg'
import { makeTool } from '../src/controllers/tools'
import { read, print, type Config } from '../src/models/design'
import { missing, writeProperty } from '../src/models/fields'
import {
  addPathPoint,
  canFinishPath,
  pathDraft,
  undoPathPoint,
  type PathDraft,
  type PathPen,
} from '../src/models/outlinePath'
import {
  extendPath,
  insertPathPoint,
  pathParts,
  removePathPoint,
  removePathSegment,
} from '../src/models/pathEditing'
import { editOutline, place } from '../src/models/shapes'
import { write } from '../src/models/tree'
import type { Vector } from '../src/models/transform'

const path = ['outlines', 'housing', 0]

function add(
  draft: PathDraft,
  pen: PathPen,
  ...points: readonly [number, number][]
) {
  return points.reduce(
    (next, [x, y]) => addPathPoint(next, { x, y }),
    draft.set('pen', pen),
  )
}

function drawing() {
  const first = add(pathDraft(), 'line', [0, 0], [8, 0], [15, 0])
  const rounded = add(first, 'arc', [20, 2], [22, 8])
  const sCurve = add(rounded, 's_curve', [28, 14])
  const cubic = add(sCurve, 'cubic', [30, 18], [20, 24], [12, 20])
  return add(cubic, 'quadratic', [3, 16], [0, 8])
}

const starter = read('points.zones.matrix: {}')
const drawn = write(starter, path, {
  what: 'path',
  segments: pathParts(drawing()),
})
const result = (config: Config) => generate(read(print(config)).toJS())

it('authors all stock segment types and shows their distinct vertex controls', async () => {
  const built = await result(drawn)
  const instance = built.shapes.outlines[0].instances[0]
  expect(built.outlines[0][1]).toMatch(/^M/i)
  expect(instance.pathSegments?.map(({ kind }) => kind)).toEqual([
    'line',
    'line',
    'arc',
    's_curve',
    'bezier',
    'bezier',
  ])
  expect(instance.pathControls?.map(({ handle }) => handle)).toEqual([
    'vertex',
    'vertex',
    'vertex',
    'arc point',
    'vertex',
    'vertex',
    'control point',
    'control point',
    'vertex',
    'control point',
    'vertex',
  ])
  const segment = [...path, 'segments', 4]
  expect(missing(drawn, segment)).toContainEqual(['accuracy', 0.1])
  expect(
    missing(drawn, [...path, 'segments', 2]).map(([field]) => field),
  ).not.toContain('accuracy')
  const precise = writeProperty(drawn, [...segment, 'accuracy'], 'u/100')
  expect(read(print(precise)).getIn([...segment, 'accuracy'])).toBe('u/100')
  expect((await result(precise)).shapes.outlines[0].instances).toHaveLength(1)
})

it('holds incomplete and collinear drafts and gives errors for invalid arc and S-curve points', () => {
  const line = add(pathDraft(), 'line', [0, 0], [10, 0], [12, 0])
  expect(canFinishPath(line)).toBe(false)
  const arc = add(line, 'arc', [13, 0])
  expect(canFinishPath(arc)).toBe(false)
  expect(() => add(arc, 'arc', [15, 0])).toThrow('off the line')
  expect(() => add(line, 's_curve', [15, 0])).toThrow('different X and Y')
  expect(undoPathPoint(arc).pending.isEmpty()).toBe(true)
  expect(canFinishPath(add(arc, 'arc', [15, 10]))).toBe(true)
})

const transformed = read(`
units: {offset: 4}
points:
  zones:
    matrix:
      anchor: {shift: [12, 6], rotate: 23}
  mirror: 65
outlines:
  housing:
    - what: path
      where: true
      asym: both
      adjust: {rotate: 16, shift: [3, -2]}
      scale: 1.4
      segments:
        - type: line
          points: [{ref: matrix}, {shift: [offset + 5, 0]}]
        - type: arc
          points: [{shift: [4, 3]}, {shift: [2, 6]}]
        - type: s_curve
          points: [{shift: [-4, 5]}]
        - type: bezier
          points: [{shift: [-3, 4]}, {shift: [-3, -2]}, {shift: [-7, -4]}]
`)

function closeTo(actual: Vector, expected: Vector) {
  expect(actual.x).toBeCloseTo(expected.x, 3)
  expect(actual.y).toBeCloseTo(expected.y, 3)
}

it.each([0, 1])(
  'drags transformed path anchors and controls in rendered instance %s',
  async (index) => {
    const { shapes } = await result(transformed)
    const part = shapes.outlines[0]
    const instance = part.instances[index]
    expect(instance.pose.mirrored).toBe(index === 1)
    expect(instance.pose.r).not.toBe(0)
    expect(part.scale).toBe(1.4)
    const vertices = instance.vertices.map((point) =>
      place(point, instance.pose, part.scale),
    )
    for (const point of [0, 1, 2, 5]) {
      const start = vertices[point]
      const end = { x: start.x + 2, y: start.y - 1.5 }
      const changed = editOutline(
        transformed,
        part,
        instance,
        'vertex',
        point,
        start,
        end,
      )
      const revised = (await result(changed)).shapes.outlines[0].instances[
        index
      ]
      const projected = revised.vertices.map((point) =>
        place(point, revised.pose, part.scale),
      )
      projected.forEach((position, id) =>
        closeTo(position, id === point ? end : vertices[id]),
      )
      expect(print(changed)).toContain('ref: matrix')
      expect(print(changed)).toContain('offset + 5')
    }
  },
)

it('extends the end of a mirrored and rotated path without rewriting prior segments', async () => {
  const { shapes } = await result(transformed)
  const part = shapes.outlines[0]
  const instance = part.instances[1]
  const start = place(instance.vertices.at(-1)!, instance.pose, part.scale)
  const draft = add(pathDraft({ start, extending: true }), 'line', [
    start.x - 4,
    start.y - 2,
  ])
  const extended = extendPath(transformed, part, instance, draft)
  const next = (await result(extended)).shapes.outlines[0].instances[1]
  expect(next.vertices.slice(0, -1)).toEqual(instance.vertices)
  closeTo(place(next.vertices.at(-1)!, next.pose, part.scale), {
    x: start.x - 4,
    y: start.y - 2,
  })
  expect(extended.getIn([...path, 'segments', 0])).toEqual(
    transformed.getIn([...path, 'segments', 0]),
  )
})

it('inserts a line vertex and a Bézier control and removes them and segments while retaining downstream anchors', async () => {
  const base = read(`
points.zones.matrix: {}
outlines.housing:
  - what: path
    segments:
      - type: line
        points: [{ref: matrix}, {shift: [8, 0]}, {shift: [8, 0]}]
      - type: bezier
        points: [{shift: [6, 6]}, {shift: [0, 10]}]
      - type: line
        points: [{shift: [-13, 0]}, {shift: [0, -12]}]
`)
  const part = (await result(base)).shapes.outlines[0]
  const instance = part.instances[0]
  const line = insertPathPoint(base, part, instance, 1)
  const inserted = (await result(line)).shapes.outlines[0]
  expect(inserted.instances[0].vertices[2]).toMatchObject({ x: 12, y: 0 })
  expect(inserted.instances[0].vertices.slice(3)).toEqual(
    instance.vertices.slice(2),
  )
  const returned = removePathPoint(line, inserted, inserted.instances[0], 2)
  expect(
    (await result(returned)).shapes.outlines[0].instances[0].vertices,
  ).toEqual(instance.vertices)

  const cubic = insertPathPoint(base, part, instance, 3)
  const next = (await result(cubic)).shapes.outlines[0]
  expect(next.instances[0].pathSegments?.[1].points).toHaveLength(3)
  expect(next.instances[0].vertices.slice(5)).toEqual(
    instance.vertices.slice(4),
  )
  const quadratic = removePathPoint(cubic, next, next.instances[0], 4)
  expect(
    (await result(quadratic)).shapes.outlines[0].instances[0].vertices.slice(4),
  ).toEqual(instance.vertices.slice(4))
  expect(
    (await result(removePathSegment(base, part, instance, 0))).shapes
      .outlines[0].instances[0].vertices,
  ).toEqual(instance.vertices.slice(2))
  const shortened = removePathSegment(base, part, instance, 3)
  expect(
    (await result(shortened)).shapes.outlines[0].instances[0].vertices,
  ).toEqual([...instance.vertices.slice(0, 3), ...instance.vertices.slice(5)])
  expect(print(shortened)).toContain('ref: matrix')
})

it('imports valid SVG as editable standard YAML and rejects unsupported or open paths', async () => {
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="10mm" height="8mm" viewBox="0 0 10 8"><path d="M 0 0 H 10 V 8 H 0 Z"/></svg>'
  const source = await readOutlineSvg(svg, 'plate.svg')
  expect(source).toEqual(['M 0 0 H 10 V 8 H 0 Z'])
  await expect(
    readOutlineSvg('<svg><rect width="10" height="8"/></svg>', 'rect.svg'),
  ).rejects.toThrow('only paths')
  await expect(
    readOutlineSvg('<svg><path d="M 0 0 H 5"/></svg>', 'open.svg'),
  ).rejects.toThrow('closed shapes')

  const commit = vi.fn()
  const props = {
    config: starter,
    board: initialEditor.current.board,
    path: ['outlines'],
    tool: makeTool(),
    commit,
    setTool: vi.fn(),
    choose: vi.fn(),
  }
  const handlers = svgHandlers(props)
  const file = { name: 'plate.svg', text: async () => svg }
  const input = { files: [file], isConnected: true, value: 'plate.svg' }
  const event = { currentTarget: input } as unknown as Parameters<
    typeof handlers.onImportSvg
  >[0]
  await handlers.onImportSvg(event)
  expect(commit).toHaveBeenCalledOnce()
  const [imported, importedPath] = commit.mock.calls[0]
  const authored = imported.getIn(importedPath)
  expect(OrderedMap.isOrderedMap(authored) && authored.get('what')).toBe('svg')
  expect(
    List.isList(authored.get('paths')) && authored.get('paths').toArray(),
  ).toEqual(source)
  const next = writeProperty(
    imported,
    [...importedPath, 'paths', 0],
    'M 0 0 H 20 V 11 H 0 Z',
  )
  const built = await result(next)
  expect(built.shapes.outlines[0].instances[0].frame).toMatchObject({
    width: 20,
    height: 11,
  })
  expect(input.value).toBe('')
})
