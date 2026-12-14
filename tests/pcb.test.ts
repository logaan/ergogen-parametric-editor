import { describe, expect, it } from 'vitest'
import { OrderedMap } from 'immutable'
import engine from 'ergogen'
import { pcbGeometry } from '../src/controllers/pcbEngine'
import { read } from '../src/models/design'
import { editFootprint, footprintDefaults, groupPath, localFootprintChange, placeFootprint, previewFootprint } from '../src/models/pcb'
import { templates } from '../src/models/templates'

const parts = import.meta.glob('../vendor/ceoloide/*.js', { eager: true, import: 'default' })
for (const [path, part] of Object.entries(parts)) {
  engine.inject('footprint', path.slice(path.indexOf('ceoloide/'), -3), part)
}

const board = `
units:
  offset: 4
points:
  zones:
    matrix:
      anchor:
        shift: [20, 35]
        rotate: 30
      columns:
        first:
          key.tags: installed
        second:
      rows:
        top:
  mirror: 70
outlines:
  board:
    - what: rectangle
      where: true
      size: 18
pcbs:
  example:
    template: kicad8
    outlines:
      - outline: board
    footprints:
      - what: ceoloide/mounting_hole_npth
        where: /installed/
        asym: both
        adjust:
          shift: [offset, 0]
`

async function preview(config: ReturnType<typeof read>) {
  return pcbGeometry(await engine.process(config.toJS(), { debug: true }))
}

describe('PCB geometry', () => {
  it('maps outlines, filtered footprints, and mirrored placements to their configuration groups', async () => {
    const [pcb] = await preview(read(board))
    expect(pcb.outlines).toEqual([{ name: '0', layer: 'Edge.Cuts', d: expect.stringMatching(/^M/i) }])
    expect(pcb.footprints).toHaveLength(2)
    expect(pcb.footprints.every(footprint => footprint.group === '0')).toBe(true)
    expect(pcb.footprints.map(footprint => footprint.r)).toEqual([30, -30])
    expect(pcb.footprints[0].pads[0]).toMatchObject({ plated: false, drill: { width: 2.2, height: 2.2 } })
    expect(structuredClone(pcb)).toEqual(pcb)
  })

  it('preserves existing filter and offset expressions during a graphical move and rotation', async () => {
    const config = read(board)
    const [original] = await preview(config)
    const path = groupPath(config, 'example', '0')
    const change = localFootprintChange(original.footprints[0], { x: 5, y: -2, r: 25 })
    const edited = editFootprint(config, path, change)
    const [result] = await preview(edited)
    expect(path).toEqual(['pcbs', 'example', 'footprints', 0])
    expect(edited.getIn([...path, 'where'])).toBe('/installed/')
    expect(edited.getIn([...path, 'adjust', 0, 'shift', 0])).toBe('offset')
    result.footprints.forEach((footprint, index) => {
      const projected = previewFootprint(original.footprints[index], change)
      expect(footprint.x).toBeCloseTo(projected.x, 6)
      expect(footprint.y).toBeCloseTo(projected.y, 6)
      expect(footprint.r).toBeCloseTo(projected.r, 6)
    })
  })

  it('places a new footprint at a world position using a standard Ergogen anchor', async () => {
    const config = read(board)
    const path = groupPath(config, 'example', '0')
    const placed = placeFootprint(config, path, { x: 12.3456, y: -45.6789 })
    expect(placed.getIn([...path, 'where', 'shift', 0])).toBe(12.346)
    expect(placed.getIn([...path, 'where', 'shift', 1])).toBe(-45.679)
  })

  it('renders every available footprint preset through the stock PCB generator', async () => {
    const config = read(`points.zones.matrix: {}\npcbs.example.template: kicad8`)
    const input = config.toJS() as { pcbs: { example: { footprints?: object } } }
    input.pcbs.example.footprints = Object.entries(footprintDefaults).map(([what, params]) => ({ what, params }))
    const [pcb] = pcbGeometry(await engine.process(input, { debug: true }))
    expect(pcb.footprints).toHaveLength(13)
    expect(pcb.footprints.every(placement => placement.pads.length + placement.shapes.length + placement.texts.length > 0)).toBe(true)
  })

  it.each(templates.entrySeq().toArray().filter(([, source]) => {
    const pcbs = read(source).get('pcbs')
    return OrderedMap.isOrderedMap(pcbs) && !pcbs.isEmpty()
  }))(
    'renders PCB placements from %s',
    async (_, source) => {
      const pcbs = await preview(read(source))
      expect(pcbs.flatMap(pcb => pcb.footprints)).not.toHaveLength(0)
      expect(pcbs.flatMap(pcb => pcb.footprints).every(placement =>
        placement.pads.length + placement.shapes.length + placement.texts.length > 0)).toBe(true)
    },
  )
})
