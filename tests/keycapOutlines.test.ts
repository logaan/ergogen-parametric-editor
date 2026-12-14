import engine from 'ergogen'
import { describe, expect, it } from 'vitest'
import { outlineSizes } from '../src/controllers/keycapOutlines'
import { read } from '../src/models/design'

async function sizes(config: string) {
  return outlineSizes(
    await engine.process(read(config).toJS(), { debug: true }),
  )
}

describe('Keycap outline dimensions', () => {
  it('resolves tagged rectangles, units, and mirror-only rectangles with Ergogen', async () => {
    const caps = await sizes(`
units:
  cap: 16
points:
  mirror: 80
  zones:
    Alpha:
      key.tags: alpha
      rows.home: {}
    Thumb:
      anchor.shift: [25, -25]
      key.tags: thumb
      rows.home: {}
outlines:
  _keycaps:
    - what: rectangle
      where: [alpha]
      size: cap
      fillet: 2
      asym: both
    - what: rectangle
      where: [thumb]
      size: [1.5 cap, cap]
      asym: source
    - what: rectangle
      where: [thumb]
      size: [cap, 1.5 cap]
      asym: clone
`)
    expect(caps).toEqual(
      new Map([
        ['Alpha_default_home', { width: 16, height: 16 }],
        ['mirror_Alpha_default_home', { width: 16, height: 16 }],
        ['Thumb_default_home', { width: 24, height: 16 }],
        ['mirror_Thumb_default_home', { width: 16, height: 24 }],
      ]),
    )
  })

  it('uses dedicated key rectangles and ignores plate, shifted, and subtractive rectangles', async () => {
    const caps = await sizes(`
units.keycap: 18
points.zones.keyzone: {}
outlines:
  keys:
    cap:
      what: rectangle
      where: true
      size: [keycap, 17]
  _keycaps:
    shifted:
      what: rectangle
      where: true
      adjust.shift: [1, 2]
      size: 12
    hole:
      what: rectangle
      operation: subtract
      where: true
      size: 6
  plate:
    - what: rectangle
      where: true
      size: 30
`)
    expect(caps).toEqual(new Map([['keyzone', { width: 18, height: 17 }]]))
  })
})
