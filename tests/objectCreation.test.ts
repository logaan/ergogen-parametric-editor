import { List, OrderedMap } from 'immutable'
import { expect, it } from 'vitest'
import { createRequire } from 'node:module'
import ergogen from 'ergogen'
import { generate, type Result } from '../src/controllers/engine'
import { print, read, type Board, type Config } from '../src/models/design'
import { create, startOutline } from '../src/models/objects'
import { libraryOutlines, stockFootprints } from '../src/models/catalog'
import { renameNode, footprintFlags, controllerPins, labelAssignedPins, additional, editable, missing, options, polygonVertices, writeProperty } from '../src/models/fields'
import { footprintDefaults } from '../src/models/pcb'
import { startingBoard } from './startingBoard'
import { templates } from '../src/models/templates'

const require = createRequire(import.meta.url)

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
    const config = startingBoard(source)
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
  const config = startingBoard(templates.get('Empty YAML configuration')!)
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

it.each([
  ['kicad5', '20171130'],
  ['kicad8', '20240108'],
])('roundtrips all stock and Ceoloide footprints in a %s PCB', async (template, version) => {
  const config = startingBoard(templates.get('Empty YAML configuration')!)
  const layout = board(await roundtrip(config))
  const createdPcb = create(config, layout, ['pcbs'], 'new-pcb')
  const templatePath = [...createdPcb.path, 'template']
  expect(options(createdPcb.config, templatePath)).toEqual(['kicad5', 'kicad8'])
  const footprints = Object.keys(footprintDefaults).reduce((change, kind) =>
    create(change.config, layout, change.path, kind),
    { ...createdPcb, config: writeProperty(createdPcb.config, templatePath, template) },
  )
  const result = await roundtrip(footprints.config)
  expect(result.pcb[0].footprints.map(footprint => footprint.what))
    .toEqual(Object.keys(footprintDefaults))
  expect(result.pcb[0].footprints.every(footprint =>
    footprint.pads.length + footprint.shapes.length + footprint.texts.length > 0,
  )).toBe(true)
  const generated = await ergogen.process(read(print(footprints.config)).toJS(), { debug: true })
  expect(generated.pcbs[String(createdPcb.path[1])]).toContain(`(version ${version})`)
})

it('exposes the complete installed Ergogen outline and footprint libraries', async () => {
  expect(Object.keys(libraryOutlines)).toEqual(Object.keys(require('ergogen/src/outlines/index.js')))
  const installed = require('ergogen/src/footprints/index.js') as Record<string, { params: object }>
  const stock = Object.entries(installed).filter(([name]) => !name.includes('/'))
  expect(Object.keys(stockFootprints)).toEqual(stock.map(([name]) => name))
  const config = read('points.zones.matrix: {}')
  const layout = board(await roundtrip(config))
  const kinds = [...Object.keys(libraryOutlines), 'path', 'svg']
  const outlines = kinds.reduce((current, kind) => {
    const group = create(current, layout, ['outlines'], 'new-outline')
    return create(group.config, layout, group.path, kind).config
  }, config)
  const result = await roundtrip(outlines)
  expect(result.shapes.outlines.filter(part => part.path[2] === 1).map(part => part.kind))
    .toEqual(kinds)
  expect(result.shapes.outlines.every(part => part.instances.length === 1)).toBe(true)

  const pcb = create(config, layout, ['pcbs'], 'new-pcb')
  for (const [kind, footprint] of stock) {
    const part = create(pcb.config, layout, pcb.path, kind)
    const params = [...part.path, 'params']
    const suggestions = missing(part.config, params).map(([name]) => name)
    expect(Object.keys(footprint.params).every(name =>
      part.config.hasIn([...params, name]) || suggestions.includes(name),
    )).toBe(true)
    const mirror = [...params, 'mirror']
    expect(missing(part.config, mirror).map(([name]) => name)).toEqual(expect.arrayContaining(
      Object.keys(footprint.params),
    ))
    expect(additional(part.config, mirror, 'mirror', layout)).toBeUndefined()
  }
})

it('edits library SVG transforms on stock outline geometry', async () => {
  const config = read('points.zones.matrix: {}')
  const layout = board(await roundtrip(config))
  const outline = create(config, layout, ['outlines'], 'new-outline')
  const debug = create(outline.config, layout, outline.path, 'debug')
  const keys = ['origin', 'accuracy', 'flip_horizontally', 'flip_vertically', 'resist']
  expect(missing(debug.config, debug.path).map(([name]) => name)).toEqual(expect.arrayContaining(keys))
  const transform = [
    ['origin', [2, 1]],
    ['accuracy', 0.1],
    ['flip_horizontally', true],
    ['flip_vertically', true],
    ['resist', true],
  ] as const
  const transformed = transform.reduce((current, [key, value]) =>
    writeProperty(current, [...debug.path, key], value), debug.config)
  const before = await roundtrip(debug.config)
  const after = await roundtrip(transformed)
  expect(after.shapes.outlines.at(-1)?.instances[0]?.profile).toBeTruthy()
  expect(after.shapes.outlines.at(-1)?.instances[0]?.profile)
    .not.toEqual(before.shapes.outlines.at(-1)?.instances[0]?.profile)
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

it('starts named outlines from polygons and references without placeholder rectangles', async () => {
  const config = read('points.zones.matrix: {}')
  const layout = board(await roundtrip(config))
  const poly = startOutline(config, layout, 'body', 'polygon')
  expect(polygonVertices(poly.config, [...poly.path, 'points'])).toBe(true)
  expect(poly.config.hasIn([...poly.path, 'where'])).toBe(false)
  const preview = startOutline(poly.config, layout, 'preview', 'outline')
  expect(preview.config.getIn([...preview.path, 'name'])).toBe('body')
  expect((await roundtrip(preview.config)).outlines).toHaveLength(2)
  expect(() => startOutline(poly.config, layout, 'body', 'circle')).toThrow()
})

it('labels only assigned controller pins and preserves existing labels', () => {
  const config = read('pcbs.main.footprints.mcu: {what: ceoloide/mcu_nice_nano, params: {P7: key1, P8: key2, P8_label: Esc}}')
  const path = ['pcbs', 'main', 'footprints', 'mcu']
  expect(controllerPins(config, path)).toContain('P7')
  const next = labelAssignedPins(config, path)
  expect(next.getIn([...path, 'params'])).toEqual(OrderedMap({ P7: 'key1', P8: 'key2', P8_label: 'Esc', P7_label: 'P7' }))
})


it('shows footprint switches with their library defaults, inherited and explicit values', () => {
  const config = read('pcbs.main.footprints.keys: {what: ceoloide/switch_choc_v1_v2, params: {hotswap: false}}')
  const path = ['pcbs', 'main', 'footprints', 'keys']
  const resolved = config.setIn([...path, 'params', 'reversible'], true)
  const flags = footprintFlags(config, path, resolved)
  expect(flags.find(flag => flag.name === 'hotswap')).toMatchObject({ value: false, fallback: true })
  expect(flags.find(flag => flag.name === 'reversible')).toMatchObject({ value: true, fallback: false })
  expect(flags.find(flag => flag.name === 'choc_v2_support')).toMatchObject({ value: true, fallback: true })
  expect(flags.some(flag => flag.name === 'keycap_width')).toBe(false)
})

it('names individual list parts while retaining geometry and order', async () => {
  const config = read('points.zones.matrix: {}\noutlines.plate: [{what: rectangle, size: 20}, {what: circle, radius: 3, operation: subtract}]')
  const next = renameNode(config, ['outlines', 'plate', 1], 'hole')
  expect((next.getIn(['outlines', 'plate']) as OrderedMap<string, unknown>).keySeq().toArray()).toEqual(['part1', 'hole'])
  expect((await roundtrip(next)).outlines).toEqual((await roundtrip(config)).outlines)
})
