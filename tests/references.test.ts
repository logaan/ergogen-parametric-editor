import { List, Set } from 'immutable'
import { expect, it } from 'vitest'
import { generate } from '../src/controllers/engine'
import { editorHandlers, initialEditor } from '../src/controllers/editor'
import { propertiesHandlers } from '../src/controllers/properties'
import { read } from '../src/models/design'
import { labelledSteps, visibleReferences } from '../src/models/references'
import { templates } from '../src/models/templates'

const source = read(`
points.zones:
  base.anchor.shift: [5, 7]
  target.anchor.shift: [15, 7]
  other:
    anchor:
      - ref: base
        orient: 90
        shift: [10, 0]
        rotate: -45
        resist: true
      - ref: target
        affect: x
`)

it('traces anchor sequences with the original paths, intermediate poses and axis filters', async () => {
  const { construction: steps, keys } = await generate(source.toJS())
  expect(steps.map(step => step.operation)).toEqual(['ref', 'resist', 'orient', 'shift', 'rotate', 'ref', 'affect'])
  const move = steps[3]
  expect(move.field).toEqual(['points', 'zones', 'other', 'anchor', 0])
  expect(move.start).toMatchObject({ x: 5, y: 7, r: 90 })
  expect(move.end.y).toBeCloseTo(17)
  expect(steps[4].end.r).toBeCloseTo(45)
  expect(steps[5].start).toEqual(steps[4].end)
  expect(steps[6].end).toMatchObject({ x: 15, y: 17, r: 45 })
  expect(keys.at(-1)).toMatchObject(steps[6].end)
})

it.each(['average', 'intersect'])('traces %s, nested ref and target angles through global rotation', async method => {
  const config = read(`
points:
  rotate: 20
  zones:
    first: {}
    second.anchor: {shift: [20, 12], rotate: 90}
    third:
      rotate: -12
      anchor:
        ref:
          aggregate:
            method: ${method}
            parts: [first, second]
        orient: {ref: first}
        shift: [0, cy]
        rotate: second
`)
  const { construction: steps, keys } = await generate(config.toJS())
  expect(steps.filter(step => step.operation === 'aggregate')).toHaveLength(2)
  expect(steps.find(step => step.operation === 'orient')?.toward).toMatchObject({ x: 0, y: 0 })
  expect(steps.find(step => step.operation === 'rotate')?.toward?.r).toBeCloseTo(110)
  const end = steps.at(-1)!.end
  for (const axis of ['x', 'y', 'r'] as const)
    expect(end[axis]).toBeCloseTo(keys.at(-1)![axis])
  const board = { ...initialEditor.current.board, keys: List(keys), references: List(steps) }
  const selection = List([['points', 'zones', 'third']])
  const shown = visibleReferences(board, Set(), selection)
  expect(labelledSteps(shown).size).toBe(steps.length - 1)
  expect(visibleReferences(board, Set(['["points","zones","third"]']), selection).size).toBe(0)
})

it('traces mirrored shifts, mirror distance and placement adjustments', async () => {
  const config = read(`
points.zones:
  base:
    mirror: {ref: base, distance: 50}
  thumb:
    anchor: {ref: mirror_base, shift: [10, 0]}
outlines.plate:
  - what: rectangle
    size: 20
    where: {ref: thumb}
    adjust.shift: [5, 2]
`)
  const { construction: steps } = await generate(config.toJS())
  expect(steps.find(step => step.operation === 'distance')?.end.x).toBe(25)
  expect(steps.find(step => step.operation === 'shift')?.end.x).toBe(40)
  expect(steps.at(-1)).toMatchObject({
    field: ['outlines', 'plate', 0, 'adjust'],
    start: { x: 40, y: 0 },
    end: { x: 45, y: 2 },
  })
})

it('edits only the clicked step, preserving the rest of the sequence', async () => {
  const result = await generate(source.toJS())
  const board = { ...initialEditor.current.board, keys: List(result.keys) }
  let state = initialEditor.set('current', { config: source, name: 'test', board })
  const handlers = () => editorHandlers(state, action => {
    state = typeof action === 'function' ? action(state) : action
  }, () => {})
  const shift = result.construction.find(step => step.operation === 'shift')!
  handlers().editReference(shift, () => {})
  expect(state.tool.reference?.field).toEqual(shift.field)
  const anchors = propertiesHandlers(handlers().tools).anchors
  const dataset = { path: JSON.stringify(shift.field), axis: '0' }
  anchors.onShift({ currentTarget: { dataset, value: 'cx' } } as unknown as Parameters<typeof anchors.onShift>[0])
  expect(state.pending?.config).toEqual(source.setIn([...shift.field, 'shift', 0], 'cx'))
})

it('keeps the starter reference expression and the exact thumb endpoint', async () => {
  const config = read(templates.get('Choc V1')!)
  const { construction: steps } = await generate(config.toJS())
  expect(steps[1]).toMatchObject({
    operation: 'shift', value: '0, -height1U',
    start: { x: 54, y: 0 }, end: { x: 54, y: -17 },
  })
})

it('shows the thumb anchor only when its owning zone is selected', async () => {
  const config = read(templates.get('Choc V1')!)
  const { construction, keys } = await generate(config.toJS())
  const board = { ...initialEditor.current.board, keys: List(keys), references: List(construction) }
  const fingers = ['points', 'zones', 'fingers']
  const thumb = ['points', 'zones', 'thumb']
  const shown = (...paths: string[][]) => visibleReferences(board, Set(), List(paths))
    .map(step => step.operation).toArray()
  expect(shown()).toEqual([])
  expect(shown(['points'])).toEqual([])
  expect(shown(fingers)).toEqual([])
  expect(shown([...thumb, 'columns', 'thumb'])).toEqual([])
  expect(shown(thumb)).toEqual(['ref', 'shift'])
  expect(shown(thumb, fingers)).toEqual(['ref', 'shift'])
})

it('retains the start point for a reference to a skipped construction key', async () => {
  const config = read(`
points.zones:
  guide:
    key.skip: true
    anchor.shift: [8, 9]
  main.anchor: {ref: guide, shift: [10, 0]}
`)
  const { construction, keys } = await generate(config.toJS())
  expect(keys).toHaveLength(1)
  expect(construction.at(-1)).toMatchObject({ start: { x: 8, y: 9 }, end: { x: 18, y: 9 } })
})

it('preserves the other inherited axis when changing a shift', async () => {
  const config = read(`
templates.offset: {ref: base, shift: [cx, -cy]}
points.zones:
  base: {}
  thumb.anchor.$extends: templates.offset
`)
  const result = await generate(config.toJS())
  const shift = result.construction.find(step => step.operation === 'shift')!
  const board = { ...initialEditor.current.board, keys: List(result.keys), resolved: read(JSON.stringify(result.canonical)) }
  let state = initialEditor.set('current', { config, name: 'inherited', board })
  const handlers = () => editorHandlers(state, action => {
    state = typeof action === 'function' ? action(state) : action
  }, () => {})
  handlers().editReference(shift, () => {})
  const anchors = propertiesHandlers(handlers().tools).anchors
  const dataset = { path: JSON.stringify(shift.field), axis: '0' }
  anchors.onShift({ currentTarget: { dataset, value: '2cx' } } as unknown as Parameters<typeof anchors.onShift>[0])
  expect(state.pending?.config.getIn(shift.field)).toEqual(
    config.setIn([...shift.field, 'shift'], List(['2cx', '-cy'])).getIn(shift.field))
})
