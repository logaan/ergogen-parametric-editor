import { List, OrderedMap } from 'immutable'
import { expect, it } from 'vitest'
import { generate, type Result } from '../src/controllers/engine'
import { print, read, type Board, type Config } from '../src/models/design'
import { create } from '../src/models/objects'
import { editable, missing, options, writeProperty } from '../src/models/fields'
import { footprintDefaults } from '../src/models/pcb'
import { templates } from '../src/models/templates'

function board(result: Result): Board {
  return {
    anchors: OrderedMap(result.anchors),
    keys: List(result.keys),
    mirrors: OrderedMap(result.mirrors),
    outlines: OrderedMap(result.outlines),
    pcb: result.pcb,
    rotations: OrderedMap(result.rotations),
    shapes: result.shapes,
    units: OrderedMap(result.units),
  }
}

function roundtrip(config: Config) {
  return generate(read(print(config)).toJS())
}

it.each(templates.entrySeq().toArray())(
  'creates every outline part, a case, and a PCB in %s',
  async (_, source) => {
    const config = read(source)
    const layout = board(await roundtrip(config))
    const first = create(config, layout, ['outlines'], 'new-outline')
    const second = create(first.config, layout, ['outlines'], 'new-outline')
    const kinds = ['rectangle', 'circle', 'polygon', 'hull', 'keycaps', 'outline']
    const outline = kinds.reduce((change, kind) => create(change.config, layout, change.path, kind), second)
    const createdCase = create(outline.config, layout, ['cases'], 'new-case')
    const extrude = create(createdCase.config, layout, createdCase.path, 'extrude')
    const createdPcb = create(extrude.config, layout, ['pcbs'], 'new-pcb')
    const footprint = create(createdPcb.config, layout, createdPcb.path, 'ceoloide/mounting_hole_npth')
    const edge = create(footprint.config, layout, footprint.path, 'edge')
    const result = await roundtrip(edge.config)

    const shapes = result.shapes.outlines.filter(part => part.path[1] === second.path[1])
    expect(shapes.map(part => part.kind)).toEqual(['rectangle', 'rectangle', 'circle', 'polygon', 'hull', 'rectangle', 'outline'])
    expect(shapes.every(part => part.instances.length > 0)).toBe(true)
    expect(result.cases).toContain(createdCase.path[1])
    expect(result.shapes.cases.filter(part => part.path[1] === createdCase.path[1])).toHaveLength(2)
    const pcb = result.pcb.find(pcb => pcb.name === createdPcb.path[1])
    expect(pcb?.footprints).toHaveLength(1)
    expect(pcb?.outlines[0]).toMatchObject({ layer: 'Edge.Cuts', d: expect.stringMatching(/^M/i) })
  },
  20_000,
)

it('creates a source outline when creating a case or an edge in the empty starter', async () => {
  const config = read(templates.get('Empty YAML configuration')!)
  const layout = board(await roundtrip(config))
  const createdCase = create(config, layout, ['cases'], 'new-case')
  const caseResult = await roundtrip(createdCase.config)
  expect(caseResult.outlines).toHaveLength(1)
  expect(caseResult.cases).toEqual([createdCase.path[1]])

  const createdPcb = create(config, layout, ['pcbs'], 'new-pcb')
  const createdEdge = create(createdPcb.config, layout, createdPcb.path, 'edge')
  const pcbResult = await roundtrip(createdEdge.config)
  expect(pcbResult.outlines).toHaveLength(1)
  expect(pcbResult.pcb[0].outlines).toHaveLength(1)
})

it('roundtrips all footprint types created from the empty starter', async () => {
  const config = read(templates.get('Empty YAML configuration')!)
  const layout = board(await roundtrip(config))
  const createdPcb = create(config, layout, ['pcbs'], 'new-pcb')
  const kinds = Object.keys(footprintDefaults)
  const footprints = kinds.reduce((change, kind) =>
    create(change.config, layout, change.path, kind), createdPcb)
  const result = await roundtrip(footprints.config)
  expect(result.pcb[0].footprints.map(footprint => footprint.what)).toEqual(kinds)
})

it('fits the default outline radius to narrow keys', async () => {
  const config = read('points.zones.matrix.key: {width: 1.2, height: 1.4}')
  const layout = board(await roundtrip(config))
  const change = create(config, layout, ['outlines'], 'new-outline')
  const result = await roundtrip(change.config)
  expect(result.outlines[0][1]).toMatch(/^M/i)
  expect(change.config.getIn([...change.path, 'corner'])).toBe(0.3)
})

it('resolves shorthand against earlier cases before matching outlines and preserves case operations', async () => {
  const config = read(`
points.zones.matrix: {}
outlines:
  base: [{what: rectangle, size: 20}]
  future: [{what: rectangle, size: 6}]
cases:
  base: [{name: base, extrude: 4}]
  middle: [base]
  top: [base, -base, ~middle, +future]
  future: [base]
`)
  const parts = ['cases', 'top']
  const layout = board(await roundtrip(config))
  const ref = (index: number) => editable(config, [...parts, index]).getIn([...parts, index])
  expect([ref(0), ref(1), ref(2), ref(3)].map(part => (part as Config).toJS())).toEqual([
    { what: 'case', name: 'base', operation: 'add' },
    { what: 'case', name: 'base', operation: 'subtract' },
    { what: 'case', name: 'middle', operation: 'intersect' },
    { what: 'outline', name: 'future', operation: 'add' },
  ])
  const shorthand = [...parts, 1]
  const editableCase = editable(config, shorthand)
  expect(missing(editableCase, shorthand).map(([name]) => name)).not.toContain('extrude')
  expect(options(editableCase, [...shorthand, 'name'])).toEqual(['base', 'middle'])
  const changed = writeProperty(editableCase, [...shorthand, 'name'], 'middle')
  const result = await roundtrip(changed)
  expect(result.shapes.cases.find(part => part.path.join('.') === shorthand.join('.')))
    .toMatchObject({ kind: 'case', name: 'middle', operation: 'subtract' })

  const reference = create(config, layout, parts, 'case-reference')
  expect(reference.config.getIn([...reference.path, 'name'])).toBe('middle')
  expect((await roundtrip(reference.config)).shapes.cases).toContainEqual(
    expect.objectContaining({ path: reference.path, kind: 'case', name: 'middle' }),
  )
  expect(() => create(config, layout, ['cases', 'base'], 'case-reference'))
    .toThrow('earlier case')
})

it('switches case source types with a valid name and removes outline-only extrusion', async () => {
  const config = read(`
points.zones.matrix: {}
outlines.plate: [{what: rectangle, size: 20}]
cases:
  base: [plate]
  top: [{name: plate, extrude: 3, operation: intersect, shift: [1, 0, 0]}]
`)
  const path = ['cases', 'top', 0]
  const source = editable(config, path)
  expect(options(source, [...path, 'what'])).toEqual(['outline', 'case'])
  const reference = writeProperty(source, [...path, 'what'], 'case')
  expect(reference.hasIn([...path, 'extrude'])).toBe(false)
  expect((await roundtrip(reference)).shapes.cases.at(-1)).toMatchObject({
    kind: 'case', name: 'base', operation: 'intersect', shift: [1, 0, 0],
  })
  const outlined = writeProperty(reference, [...path, 'what'], 'outline')
  expect((await roundtrip(outlined)).shapes.cases.at(-1)).toMatchObject({
    kind: 'outline', name: 'plate', operation: 'intersect', shift: [1, 0, 0],
  })
})
