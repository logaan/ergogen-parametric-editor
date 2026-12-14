import { expect, it } from 'vitest'
import { buildCasePreview } from '../src/controllers/caseEngine'
import { generate } from '../src/controllers/engine'
import { print, read } from '../src/models/design'
import { startingBoard } from './startingBoard'
import { templates } from '../src/models/templates'

it('includes all stable starting configurations', () =>
  expect(templates.size).toBe(14))

it('recognizes the tagged placement points in Corney Island', async () => {
  const { keys } = await generate(read(templates.get('Corney Island')!).toJS())
  expect(keys.filter((key) => key.helper).map((key) => key.name)).toEqual([
    'mcu',
    'display',
    'corne_screw_1',
    'corne_screw_2',
    'corne_screw_3',
    'corne_screw_4',
    'corne_screw_5',
  ])
})

it.each(templates.entrySeq().toArray())(
  'renders and exports %s',
  async (_, source) => {
    const config = startingBoard(source)
    const result = await generate(read(print(config)).toJS())
    expect(result.keys.length).toBeGreaterThan(0)
    if (config.get('pcbs')) expect(result.pcbs.length).toBeGreaterThan(0)
    if (config.get('cases')) expect(result.cases.length).toBeGreaterThan(0)
    for (const name of result.cases) {
      const { cases, caseOutlines } = result.shapes
      const { solid } = buildCasePreview(name, cases, caseOutlines!)
      expect(solid.error, name).toBeUndefined()
      expect(solid.mesh?.vertices.length, name).toBeGreaterThan(0)
    }
  },
)

import { transformKey } from '../src/models/edit'

it.each(templates.entrySeq().toArray())(
  'edits a key in %s',
  async (_, source) => {
    const config = startingBoard(source)
    const { keys } = await generate(config.toJS())
    const key = keys[0]
    const change = {
      x: key.x + 2,
      y: key.y - 3,
      r: key.r + 15,
      width: 17,
      height: 16,
    }
    const updated = transformKey(config, key, change)
    const output = await generate(read(print(updated)).toJS())
    const moved = output.keys.find((k) => k.name === key.name)!
    expect(output.keys).toHaveLength(keys.length)
    for (const field of Object.keys(change) as (keyof typeof change)[]) {
      expect(moved[field]).toBeCloseTo(change[field], 2)
    }
  },
)
