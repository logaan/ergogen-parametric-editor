import { expect, it } from 'vitest'
import ergogen from 'ergogen'
import '../src/controllers/engine'
import { keycapSizes } from '../src/controllers/keycapEngine'
import { read } from '../src/models/design'
import { templates } from '../src/models/templates'

async function keycaps(source: string) {
  const result = await ergogen.process(read(source).toJS(), { debug: true })
  return keycapSizes(result)
}

it.each(['Tiny20', 'Plank', 'A. Dux'])('uses the switch footprint keycap dimensions in %s', async (name) => {
  const sizes = await keycaps(templates.get(name)!)
  expect(sizes.size).toBeGreaterThan(0)
  expect([...sizes.values()]).toEqual(Array.from(sizes, () => ({ width: 17.5, height: 16.5 })))
})

it('resolves dimensions with point metadata, units and mirror overrides', async () => {
  const sizes = await keycaps(`
units:
  cap: 16.5
points:
  mirror: 50
  zones:
    fitted:
      key:
        tags: [fitted]
        cap_gain: 1
    unused:
      anchor.shift: [20, 0]
pcbs:
  test:
    template: kicad8
    footprints:
      fitted:
        what: ceoloide/switch_choc_v1_v2
        where: fitted
        asym: both
        params:
          keycap_width: "{{cap_gain}} + cap"
          keycap_height: cap
          from: GND
          to: GND
          mirror:
            keycap_height: cap - 0.5
`)
  expect([...sizes]).toEqual([
    ['fitted', { width: 17.5, height: 16.5 }],
    ['mirror_fitted', { width: 17.5, height: 16 }],
  ])
})

it('ignores unassigned footprints and omitted dimensions', async () => {
  const sizes = await keycaps(`
points:
  zones:
    fitted: {}
    unused:
      anchor.shift: [20, 0]
pcbs:
  test:
    template: kicad8
    footprints:
      anonymous:
        what: ceoloide/switch_choc_v1_v2
        params: {keycap_width: 10, keycap_height: 12, from: GND, to: GND}
      fitted:
        what: ceoloide/switch_mx
        where: {ref: fitted}
        params: {keycap_width: 17, from: GND, to: GND}
      unused:
        what: ceoloide/switch_mx
        where: unused
        params: {from: GND, to: GND}
`)
  expect([...sizes]).toEqual([['fitted', { width: 17 }]])
})
