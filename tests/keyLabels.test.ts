import { describe, expect, it } from 'vitest'
import { generate } from '../src/controllers/engine'
import { read } from '../src/models/design'
import { keyLabels } from '../src/models/keyLabels'
import type { Pcb, PcbFootprint, PcbPad } from '../src/models/pcb'
import { templates } from '../src/models/templates'

const pad = (net: string, number = '1'): PcbPad => ({
  number,
  net,
  x: 0,
  y: 0,
  r: 0,
  width: 1,
  height: 1,
  radius: 0,
  plated: true,
  layers: ['F.Cu'],
})
const switchAt = (
  pointName: string | undefined,
  ...nets: string[]
): PcbFootprint => ({
  pointName,
  x: 0,
  y: 0,
  r: 0,
  group: 'switches',
  index: 0,
  what: 'ceoloide/switch_mx',
  pads: nets.map((net) => pad(net)),
  shapes: [],
  texts: [],
})
const pcb = (...footprints: PcbFootprint[]): Pcb => ({
  name: 'keyboard',
  footprints,
  outlines: [],
})

describe('Switch net labels', () => {
  it('ignores grounds, placeholders, reversible pad duplicates and accessory nets', () => {
    const first = switchAt('a', 'GND', 'P2', 'P2', 'SWITCH_FROM')
    const reset = {
      ...switchAt(undefined, 'P2'),
      what: 'ceoloide/reset_switch_tht_top',
    }
    expect(
      keyLabels([
        pcb(
          { ...first, pads: [...first.pads, pad('Accessory', '')] },
          switchAt('b', 'AGND', 'SWITCH_TO'),
          reset,
        ),
      ]).toObject(),
    ).toEqual({ a: 'P2' })
  })

  it('uses a pair when both nets are shared and rejects assignments shared by two switches', () => {
    expect(
      keyLabels([
        pcb(
          switchAt('a', 'R1', 'C1'),
          switchAt('b', 'R1', 'C2'),
          switchAt('c', 'R2', 'C1'),
          switchAt('d', 'R2', 'C2'),
          switchAt('e', 'C2', 'R2'),
        ),
      ]).toObject(),
    ).toEqual({ a: 'C1 / R1', b: 'C2 / R1', c: 'C1 / R2' })
  })

  it('counts switches without point names for ambiguity and omits conflicting PCB definitions', () => {
    expect(
      keyLabels([
        pcb(
          switchAt('a', 'P1'),
          switchAt('b', 'P2'),
          switchAt(undefined, 'P2'),
        ),
        pcb(switchAt('a', 'P3'), switchAt('c', 'P5')),
      ]).toObject(),
    ).toEqual({ c: 'P5' })
  })

  it.each([
    ['Tiny20', 'matrix_pinky_bottom', 'P21'],
    ['Plank', 'matrix_one_modrow', 'one_modrow'],
    ['Sweep-like', 'matrix_pinky_home', 'matrix_pinky_home'],
  ])('resolves %s from actual switch pads', async (example, name, label) => {
    const result = await generate(read(templates.get(example)!).toJS())
    expect(keyLabels(result.pcb).get(name)).toBe(label)
  })
})

it.each([
  ['Tiny20', 'matrix_pinky_bottom', 'P21'],
  ['Wubbo', 'alphas_pinky_home', 'P102'],
  ['Corney Island', 'thumbfan_c6_r0', 'c6_r0'],
  ['Absolem', 'matrix_index_home', 'index_home'],
  ['A. Dux', 'matrix_pinky_top', 'pinky_top'],
])(
  'automatically assigns the keycap legend for %s',
  async (example, name, legend) => {
    const { keys } = await generate(read(templates.get(example)!).toJS())
    expect(keys.find((key) => key.name === name)?.legend).toBe(legend)
    expect(keys.filter((key) => key.helper).every((key) => !key.legend)).toBe(
      true,
    )
  },
)

it('avoids shared or ground metadata as a label', async () => {
  const { keys } = await generate(
    read(`
points.zones.main.columns:
  one.key.key_net: GND
  two.key.key_net: shared
  three.key.key_net: shared
`).toJS(),
  )
  expect(keys.map((key) => key.legend)).toEqual(['one', 'two', 'three'])
})

it('shows an explicit key name ahead of inferred labels', async () => {
  const { keys } = await generate(read('points.zones.main.columns.left.rows.top: {name: Esc, key_net: P1}').toJS())
  expect(keys[0].legend).toBe('Esc')
})
