import { List, OrderedMap, Set } from 'immutable'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import engine from 'ergogen'
import { canPlaceFootprint, pcbHandlers } from '../src/controllers/pcb'
import { makeTool, type Path } from '../src/controllers/tools'
import { pcbGeometry } from '../src/controllers/pcbEngine'
import { read, type Board, type Config } from '../src/models/design'
import { editFootprint, footprintDefaults, groupPath, localFootprintChange, pcbGroupChanges, placeFootprint, previewFootprint } from '../src/models/pcb'
import { footprintArt } from '../src/models/pcbKiCad'
import { templates } from '../src/models/templates'
import { Pcb } from '../src/view/Pcb'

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
    expect(pcb.outlines).toMatchObject([{ name: '0', layer: 'Edge.Cuts', d: expect.stringMatching(/^M/i) }])
    expect(pcb.outlines[0].shapes?.every(shape => shape.width === 0.15 && !shape.filled)).toBe(true)
    expect(pcb.artwork?.shapes).toEqual([])
    expect(pcb.footprints).toHaveLength(2)
    expect(pcb.footprints.every(footprint => footprint.group === '0')).toBe(true)
    expect(pcb.footprints.map(footprint => footprint.r)).toEqual([30, -30])
    expect(pcb.footprints.map(footprint => footprint.pointName))
      .toEqual(['matrix_first_top', 'mirror_matrix_first_top'])
    expect(pcb.footprints[0].pads[0]).toMatchObject({ plated: false, drill: { width: 2.2, height: 2.2 } })
    expect(pcb.footprints[0].pads[0]).not.toHaveProperty('net')
    expect(structuredClone(pcb)).toEqual(pcb)
  })

  it('parses named, indexed, and unconnected KiCad pad nets', () => {
    const { pads } = footprintArt(`
(footprint "switch"
  (pad "1" smd rect (at 0 0) (size 1 1) (layers "F.Cu") (net 1 "Matrix/Row (1)"))
  (pad "2" smd rect (at 0 1) (size 1 1) (layers "F.Cu") (net 2))
  (pad "" np_thru_hole circle (at 0 2) (size 1 1) (drill 1) (layers "*.Cu") (net 0 ""))
  (pad "3" smd rect (at 0 3) (size 1 1) (layers "F.Cu")))
`, { x: 0, y: 0 }, 0, (index) => ['Internal', 'Other', 'Column 2'][index])
    expect(pads.map(({ number, net }) => [number, net])).toEqual([
      ['1', 'Matrix/Row (1)'],
      ['2', 'Column 2'],
      ['', undefined],
      ['3', undefined],
    ])
  })

  it('retains the source point when an adjustment refers to a different point', async () => {
    const [pcb] = await preview(read(`
points.zones:
  source: {key: {signal: FromSource}}
  target: {anchor: {shift: [15, 4]}, key: {signal: FromTarget}}
pcbs.example:
  template: kicad8
  footprints:
    switch:
      what: ceoloide/switch_choc_v1_v2
      where: {ref: source}
      adjust: {ref: target}
      params: {from: "{{signal}}", to: GND}
    anonymous:
      what: ceoloide/mounting_hole_npth
      where: {shift: [3, 4]}
`))
    const [footprint, anonymous] = pcb.footprints
    expect(footprint).toMatchObject({ pointName: 'source', x: 15, y: 4 })
    expect(Set(footprint.pads.flatMap(({ net }) => net ? [net] : [])))
      .toEqual(Set(['FromTarget', 'GND']))
    expect(anonymous).not.toHaveProperty('pointName')
  })

  it('associates mirrored switch nets with the generated mirror point', async () => {
    const [pcb] = await preview(read(`
points:
  mirror: 50
  zones: {switch: {}}
pcbs.example:
  template: kicad8
  footprints:
    switches:
      what: ceoloide/switch_mx
      where: switch
      asym: both
      params:
        from: Source
        to: Common
        mirror: {from: Mirrored}
`))
    expect(pcb.footprints.map(({ pointName, pads }) => [
      pointName, Set(pads.flatMap(({ net }) => net ? [net] : [])),
    ])).toEqual([
      ['switch', Set(['Source', 'Common'])],
      ['mirror_switch', Set(['Mirrored', 'Common'])],
    ])
  })

  it('renders the facing silkscreen for reversible footprints and applies KiCad text mirroring', async () => {
    const config = read(`
points.zones.matrix: {}
pcbs.example:
  template: kicad8
  footprints:
    reset:
      what: ceoloide/reset_switch_tht_top
      params: {reversible: true}
    label:
      what: ceoloide/utility_text
      params: {reversible: true, text: Keyboard}
    backOnly:
      what: ceoloide/utility_text
      params: {side: B, mirrored: true, text: Back only}
`)
    const board: Board = {
      pcb: await preview(config), keys: List(), anchors: OrderedMap(), mirrors: OrderedMap(),
      rotations: OrderedMap(), units: OrderedMap(), outlines: OrderedMap(), shapes: { outlines: [], cases: [] },
    }
    const render = (flipped: boolean, pcbLayer = 'all') => {
      const path = ['pcbs', 'example']
      const tool = makeTool({ path, pcbLayer })
      const props = {
        config, board, tool, path, setTool() {}, choose() {}, commit() {},
      }
      const handlers = pcbHandlers(props)
      return renderToStaticMarkup(createElement(Pcb, {
        ...props, handlers, flipped, hidden: Set<string>(), editing: true,
      }))
    }
    const front = render(false)
    expect(front).not.toContain('data-layer="B.SilkS"')
    expect(front).not.toContain('data-footprint-group="backOnly"')
    expect(front).toMatch(/class="pcb-print"[^>]+data-layer="F\.SilkS"/)
    expect(front).toMatch(/data-layer="F\.SilkS" transform="[^"]+scale\(1 1\)"[^>]*>Keyboard<\/text>/)
    const back = render(true)
    expect(back).not.toContain('data-layer="F.SilkS"')
    expect(back).toContain('data-footprint-group="backOnly"')
    expect(back).toMatch(/class="pcb-print"[^>]+data-layer="B\.SilkS"/)
    expect(back).toMatch(/data-layer="B\.SilkS" transform="[^"]+scale\(-1 1\)"[^>]*>Keyboard<\/text>/)
    expect(render(false, 'B')).toContain('data-layer="B.SilkS"')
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

  it('translates selected footprint groups by the same world delta with different anchor angles', async () => {
    const [pcb] = await preview(read(`
points.zones.matrix: {}
pcbs.example.footprints:
  left:
    what: ceoloide/mounting_hole_npth
    where: {shift: [20, 40], rotate: 65}
  right:
    what: ceoloide/mounting_hole_npth
    where: {shift: [30, 40], rotate: -50}
`))
    const changes = pcbGroupChanges(pcb.footprints, pcb.footprints[0], { x: 8, y: -1, r: 0 })
    for (const footprint of pcb.footprints) {
      const pose = previewFootprint(footprint, changes.get(footprint.group))
      expect(pose.x).toBeCloseTo(footprint.x + 8, 3)
      expect(pose.y).toBeCloseTo(footprint.y - 1, 3)
      expect(pose.r).toBe(footprint.r)
    }
  })

  it('rotates every selected footprint about the primary instance in one commit', async () => {
    const config = read(`
points.zones.matrix: {}
pcbs.example.footprints:
  left:
    what: ceoloide/mounting_hole_npth
    where: {shift: [20, 40], rotate: 30}
  right:
    what: ceoloide/mounting_hole_npth
    where: {shift: [30, 40], rotate: -20}
  other:
    what: ceoloide/mounting_hole_npth
    where: {shift: [80, 40]}
`)
    const board: Board = {
      pcb: await preview(config), keys: List(), anchors: OrderedMap(), mirrors: OrderedMap(),
      rotations: OrderedMap(), units: OrderedMap(), outlines: OrderedMap(), shapes: { outlines: [], cases: [] },
    }
    const left = groupPath(config, 'example', 'left')
    const right = groupPath(config, 'example', 'right')
    const selection = List<Path>([left, right])
    const commits: Config[] = []
    const handlers = pcbHandlers({
      config, board, tool: makeTool({ path: left, selection }), path: left,
      setTool() {}, choose() {}, commit(next) { commits.push(next) },
    })
    handlers.rotate(90)
    expect(commits).toHaveLength(1)
    const [pcb] = await preview(commits[0])
    expect(pcb.footprints[0]).toMatchObject({ x: 20, y: 40, r: 120 })
    expect(pcb.footprints[1].x).toBeCloseTo(20, 3)
    expect(pcb.footprints[1].y).toBeCloseTo(50, 3)
    expect(pcb.footprints[1].r).toBe(70)
    expect(pcb.footprints[2]).toMatchObject({ x: 80, y: 40, r: 0 })
  })

  it('places a new footprint at a world position using a standard Ergogen anchor', async () => {
    const config = read(board)
    const path = groupPath(config, 'example', '0')
    const placed = placeFootprint(config, path, { x: 12.3456, y: -45.6789 })
    expect(placed.getIn([...path, 'where', 'shift', 0])).toBe(12.3456)
    expect(placed.getIn([...path, 'where', 'shift', 1])).toBe(-45.6789)
  })

  it('offers placement for single anchors while preserving filtered groups', () => {
    const config = read(`
pcbs.example.footprints:
  preset:
    what: ceoloide/mounting_hole_npth
    where: {ref: matrix}
  switches:
    what: ceoloide/switch_mx
    where: /matrix/
`)
    expect(canPlaceFootprint(config, groupPath(config, 'example', 'preset'))).toBe(true)
    expect(canPlaceFootprint(config, groupPath(config, 'example', 'switches'))).toBe(false)
  })

  it('renders every available footprint preset through the stock PCB generator', async () => {
    const config = read(`points.zones.matrix: {}\npcbs.example.template: kicad8`)
    const input = config.toJS() as { pcbs: { example: { footprints?: object } } }
    input.pcbs.example.footprints = Object.entries(footprintDefaults).map(([what, params]) => ({ what, params }))
    const [pcb] = pcbGeometry(await engine.process(input, { debug: true }))
    expect(pcb.footprints).toHaveLength(Object.keys(footprintDefaults).length)
    expect(pcb.footprints.every(placement => placement.pads.length + placement.shapes.length + placement.texts.length > 0)).toBe(true)
  })

  it.each(templates.entrySeq().toArray().filter(([, source]) => {
    const pcbs = read(source).get('pcbs')
    return OrderedMap.isOrderedMap(pcbs) && !pcbs.isEmpty()
  }))(
    'renders PCB placements from %s',
    async (_, source) => {
      const result = await engine.process(read(source).toJS(), { debug: true })
      const footprints = pcbGeometry(result).flatMap(pcb => pcb.footprints)
      expect(footprints).not.toHaveLength(0)
      expect(footprints.every(placement =>
        placement.pads.length + placement.shapes.length + placement.texts.length > 0)).toBe(true)
      const switches = footprints.filter(({ what }) =>
        ['ceoloide/switch_choc_v1_v2', 'ceoloide/switch_mx'].includes(what),
      )
      for (const footprint of switches) {
        expect(Object.hasOwn(result.points, footprint.pointName ?? '')).toBe(true)
        expect(footprint.pads.some(({ number, net }) => number && net)).toBe(true)
      }
    },
  )
})
