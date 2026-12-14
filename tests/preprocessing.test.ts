import { expect, it } from 'vitest'
import { generate } from '../src/controllers/engine'
import { print, read, type Config } from '../src/models/design'
import {
  addDefinition,
  addInheritance,
  adjustInheritance,
  concatExpression,
  concatOperand,
  effectiveParameters,
  resolvedProperties,
  stockUnits,
} from '../src/models/preprocess'
import { ordered, write } from '../src/models/tree'

const setup = read(`
points:
  zones:
    matrix:
variables:
  edge: 4
  margin: edge / 2
templates:
  footprint:
    $params: [EDGE_TOKEN]
    what: rectangle
    size: [EDGE_TOKEN, 5]
    scale: 2
  taller:
    size: [EDGE_TOKEN, 8]
    scale: 3
  cut:
    what: circle
    radius: edge
outlines:
  plate:
    primary:
      $args: [edge]
    cut:
      $extends: templates.cut
      $skip: true
`)
const part = ['outlines', 'plate', 'primary']

it('authors standard YAML inheritance, parameters, unset and skipped objects', async () => {
  const initial = addInheritance(setup, part, 'templates.footprint')
  const layered = addInheritance(initial, part, 'templates.taller')
  const modified = write(layered, [...part, 'scale'], '$unset')
  const draft = read(print(modified))
  expect(effectiveParameters(draft, part)).toEqual(['EDGE_TOKEN'])
  const result = await generate(draft.toJS())
  const canonical = ordered(result.canonical) as Config
  expect(canonical.getIn([...part, 'size', 0])).toBe('edge')
  expect(canonical.getIn([...part, 'size', 1])).toBe(8)
  expect(canonical.hasIn([...part, 'scale'])).toBe(false)
  expect(canonical.hasIn(['outlines', 'plate', 'cut'])).toBe(false)
  const resolved = resolvedProperties(draft, canonical, part)
  expect(resolved).toContainEqual(expect.objectContaining({
    field: [...part, 'what'],
    value: 'rectangle',
    source: ['templates', 'footprint', 'what'],
    inherited: true,
  }))
  expect(resolved).toContainEqual(expect.objectContaining({
    field: [...part, 'size'],
    source: ['templates', 'taller', 'size'],
  }))
  const reordered = adjustInheritance(draft, part, 1, -1)
  const next = ordered((await generate(reordered.toJS())).canonical) as Config
  expect(next.getIn([...part, 'size', 1])).toBe(5)
})

it('copies shared definitions and constructs concat expressions that reference other values', async () => {
  const inherited = addInheritance(setup, part, 'templates.footprint')
  const copied = addDefinition(inherited, 'copy', ['templates', 'footprint'])
  expect(copied.getIn(['templates', 'copy'])).toBe(copied.getIn(['templates', 'footprint']))
  const label = concatExpression(concatOperand('text', 'Plate, '), concatOperand('reference', 'variables.edge'))
  const updated = write(copied, ['meta', 'name'], label)
  const result = await generate(read(print(updated)).toJS())
  expect(result.canonical?.meta).toEqual({ name: 'Plate, 4' })
  expect(result.units.margin).toBe(2)
  expect(result.units.$default_width).toBe(18)
  const override = write(updated, ['units', '$default_width'], stockUnits.$default_width + '+2')
  expect((await generate(override.toJS())).units.$default_width).toBe(20)
})

it('omits the extra canonical snapshot for ordinary configurations', async () => {
  expect((await generate(read('points.zones.matrix: {}').toJS())).canonical).toBeUndefined()
})
