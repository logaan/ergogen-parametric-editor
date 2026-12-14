import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { List, Set } from 'immutable'
import { expect, it, vi } from 'vitest'
import { initialEditor } from '../src/controllers/editor'
import { execute } from '../src/controllers/isolatedExecute'
import { pcbHandlers } from '../src/controllers/pcb'
import { pcbGeometry } from '../src/controllers/pcbEngine'
import { renderRequest } from '../src/controllers/engineRequests'
import engine from '../src/controllers/stockEngine'
import { makeTool } from '../src/controllers/tools'
import { read } from '../src/models/design'
import type { Asset } from '../src/models/imports'
import { kind } from '../src/models/kicadForms'
import { pcbOutput, renderKicadArt } from '../src/models/pcbKiCad'
import { templates } from '../src/models/templates'
import { Pcb, PcbTools } from '../src/view/Pcb'

const tracks = `
  (segment (start 30 -45) (end 39 -45) (width 0.25) (layer "F.Cu") (net 1))
  (arc (start 25 -32) (mid 27 -34) (end 29 -32) (width 0.2) (layer "In1.Cu") (net 1))
  (via (at 39 -45) (size 0.7) (drill 0.35) (layers "F.Cu" "B.Cu") (net 1))
`
const outline =
  '(polygon (pts (xy 20 -45) (xy 32 -45) (xy 32 -30) (xy 20 -30)))'
const zones = `
  (zone (net 1) (layer "In1.Cu") ${outline}
    (filled_polygon (layer "In1.Cu") (pts (xy 21 -44) (xy 31 -44) (xy 31 -31) (xy 21 -31))))
  (zone (net 0) (layers "F.Cu" "B.Cu") (keepout (tracks not_allowed)) ${outline})
  (zone (net 0) (layer "F.Cu") ${outline})
`
const graphics = `
  (gr_arc (start 40 3) (end 45 3) (angle -90) (layer "Edge.Cuts") (width 0.15))
  (gr_curve (pts (xy 0 0) (xy 2 8) (xy 4 12) (xy 8 2)) (stroke (width 0.3) (type dash)) (layer "Dwgs.User"))
  (gr_rect (start 0 -1) (end 3 1) (stroke (width 0.2) (type solid)) (fill solid) (layer "B.Cu"))
  (gr_text "Hello" (at 15 -8 -30) (layer "F.SilkS")
     (effects (font (size 1 2) (bold yes) (italic yes)) (justify left top)))
`
const boardMarkup = `(kicad_pcb
  (layers (0 "F.Cu" signal) (2 "In1.Cu" signal) (31 "B.Cu" signal) (44 "Edge.Cuts" user))
  (net 1 "SIGNAL")
  ${tracks} ${zones} ${graphics}
)`

it('parses committed artwork, copper layers, track nets, drills, curves, and real zone fills', () => {
  const source = pcbOutput(boardMarkup)
  const art = renderKicadArt(
    source.items,
    undefined,
    0,
    source.nameForNet,
    source.copper,
  )
  expect(art.shapes.filter((shape) => shape.kind === 'track')).toEqual([
    expect.objectContaining({
      d: 'M 30 -45 L 39 -45',
      layer: 'F.Cu',
      width: 0.25,
      net: 'SIGNAL',
    }),
    expect.objectContaining({
      d: expect.stringMatching(/^M 25 -32 A .* 29 -32$/),
      layer: 'In1.Cu',
      net: 'SIGNAL',
    }),
  ])
  expect(Number(art.shapes[1].d.split(' ')[4])).toBeCloseTo(2)
  expect(art.vias).toEqual([
    {
      x: 39,
      y: -45,
      drill: 0.35,
      size: 0.7,
      layers: ['F.Cu', 'In1.Cu', 'B.Cu'],
      net: 'SIGNAL',
    },
  ])
  expect(
    art.shapes.filter((shape) => shape.kind?.startsWith('zone')),
  ).toMatchObject([
    { layer: 'In1.Cu', kind: 'zone-boundary', filled: false },
    { layer: 'In1.Cu', kind: 'zone-fill', filled: true },
    { layer: 'F.Cu', kind: 'zone-boundary', filled: false },
  ])
  expect(art.shapes).toContainEqual(
    expect.objectContaining({
      layers: ['F.Cu', 'B.Cu'],
      kind: 'keepout',
      filled: false,
    }),
  )
  expect(art.shapes).toContainEqual(
    expect.objectContaining({
      layer: 'Edge.Cuts',
      d: 'M 45 3 A 5 5 0 0 0 40 -2',
    }),
  )
  expect(art.shapes).toContainEqual(
    expect.objectContaining({
      layer: 'Dwgs.User',
      d: 'M 0 0 C 2 8 4 12 8 2',
      style: 'dash',
    }),
  )
  expect(art.texts).toEqual([
    {
      x: 15,
      y: -8,
      layer: 'F.SilkS',
      r: 30,
      size: 2,
      value: 'Hello',
      anchor: 'start',
      baseline: 'hanging',
      bold: true,
      italic: true,
      mirrored: false,
    },
  ])
})

it('renders every generated track and via from the bundled A. Dux example once', async () => {
  const review = read(templates.get('A. Dux')!)
  const result = await engine.process(review.toJS(), { debug: true })
  const [pcb] = pcbGeometry(result)
  const source = pcbOutput(result.pcbs[pcb.name])
  const tracks = source.items.filter((form) => kind(form) === 'segment').length
  const vias = source.items.filter((form) => kind(form) === 'via').length
  const all = [pcb.artwork!, ...pcb.footprints]
  expect(tracks).toBeGreaterThan(200)
  expect(vias).toBeGreaterThan(20)
  expect(
    all.flatMap((art) => art.shapes).filter((shape) => shape.kind === 'track'),
  ).toHaveLength(tracks)
  expect(all.flatMap((art) => art.vias ?? [])).toHaveLength(vias)
  expect(
    pcb.footprints
      .flatMap((footprint) => footprint.pads)
      .flatMap((pad) => pad.primitives ?? []).length,
  ).toBeGreaterThan(0)
})

const templateConfig = read(`
points.zones.matrix.anchor: {shift: [12, 18], rotate: 30}
pcbs.preview:
  template: imported_board
  references: true
  footprints:
    custom: {what: fixture/placed, where: true}
`)
const assets: Asset[] = [
  {
    name: 'fixture/placed',
    kind: 'footprint',
    path: 'footprints/fixture/placed.js',
    text: `module.exports = {
      params: {designator: 'CUSTOM', to: {type: 'net', value: 'SIGNAL'}},
      body: p => '(footprint "Library:Part" ' + p.at +
        ' (layer "F.Cu") (property "Reference" "' + p.ref + '" (at 0 0 30) (layer "F.SilkS")) ' +
        ' (pad "1" smd custom (at 1 2 20) (size 1 1) (layers "F.Cu" "F.Mask") ' + p.to +
        ' (primitives (gr_poly (pts (xy 0 0) (xy 2 0) (xy 2 2) (xy 0 2)) (width 0) (fill yes)))))',
    }`,
  },
  {
    name: 'imported_board',
    kind: 'template',
    path: 'templates/imported_board.js',
    text: `module.exports = {
      body: p => ${JSON.stringify(boardMarkup.slice(0, -1))} +
      p.footprints[0].replace(/\\(at [^)]*\\)/, "(at 30 -45 75)") + ')',
    }`,
  },
]

it('uses the final custom template artwork while keeping translated modules associated with their config group', async () => {
  const result = await renderRequest(
    { config: templateConfig.toJS(), targets: [], assets },
    execute,
  )
  const [pcb] = result.pcb
  expect(
    pcb.artwork?.shapes.filter((shape) => shape.kind === 'track'),
  ).toHaveLength(2)
  expect(pcb.artwork?.pads).toHaveLength(0)
  const [footprint] = pcb.footprints
  expect(footprint).toMatchObject({
    group: 'custom',
    index: 0,
    x: 12,
    y: 18,
    r: 30,
  })
  expect(footprint.pads[0]).toMatchObject({
    number: '1',
    net: 'SIGNAL',
    r: 10,
    primitives: [
      expect.objectContaining({ d: 'M 0 0 L 2 0 L 2 2 L 0 2 Z', filled: true }),
    ],
  })
  const pad = footprint.pads[0]
  const angle = Math.PI / 6
  expect(
    footprint.x + pad.x * Math.cos(angle) + pad.y * Math.sin(angle),
  ).toBeCloseTo(
    30 + Math.cos((75 * Math.PI) / 180) + 2 * Math.sin((75 * Math.PI) / 180),
  )
  expect(
    -footprint.y - pad.x * Math.sin(angle) + pad.y * Math.cos(angle),
  ).toBeCloseTo(
    -45 - Math.sin((75 * Math.PI) / 180) + 2 * Math.cos((75 * Math.PI) / 180),
  )

  const render = (pcbLayer: string) => {
    const tool = makeTool({ path: ['pcbs', 'preview'], pcbLayer })
    const props = {
      config: templateConfig,
      tool,
      path: tool.path,
      board: {
        ...initialEditor.current.board,
        pcb: result.pcb,
        keys: List(result.keys),
      },
      setTool: vi.fn(),
      commit: vi.fn(),
      choose: vi.fn(),
    }
    const handlers = pcbHandlers(props)
    return {
      scene: renderToStaticMarkup(
        createElement(Pcb, {
          ...props,
          handlers,
          flipped: false,
          editing: true,
          hidden: Set<string>(),
        }),
      ),
      toolbar: renderToStaticMarkup(
        createElement(PcbTools, { ...props, handlers }),
      ),
    }
  }
  const front = render('F.Cu')
  expect(front.scene).toContain('data-footprint-group="custom"')
  expect(front.scene).toContain('class="pcb-pad-primitive"')
  expect(front.scene).toContain('data-pcb-feature="track"')
  expect(front.scene).toContain('data-pcb-feature="via"')
  expect(front.scene).toContain('data-pcb-feature="zone-boundary"')
  expect(front.scene).not.toContain('data-pcb-feature="zone-fill"')
  expect(front.scene).not.toContain('data-layer="In1.Cu"')
  const inner = render('In1.Cu')
  expect(inner.scene).toContain('data-pcb-feature="zone-fill"')
  expect(inner.scene).toContain('data-pcb-feature="via"')
  expect(inner.scene).not.toContain('data-layer="F.Cu"')
  expect(inner.toolbar).toContain('<option selected="">In1.Cu</option>')
})

it('keeps earlier placements and standalone artwork when a later custom footprint cannot be replayed', async () => {
  let runs = 0
  engine.inject('footprint', 'fixture/sometimes_replayed', {
    params: { designator: 'FIXTURE' },
    body: (p: { at: string; ref: string }) => {
      if (++runs === 4) throw Error('Replay failed.')
      return `(footprint "Fixture" ${p.at}
        (fp_text reference "${p.ref}" (at 0 0) (layer "F.SilkS"))
        (fp_line (start 0 0) (end 3 0) (layer "F.SilkS") (width 0.2)))`
    },
  })
  const config = read(`
points.zones.matrix.columns: {first: {}, second: {}}
pcbs.custom:
  template: kicad8
  footprints:
    both: {what: fixture/sometimes_replayed, where: true}
`)
  const result = await engine.process(config.toJS(), { debug: true })
  const [pcb] = pcbGeometry(result)
  expect(pcb.footprints[0]).toMatchObject({
    group: 'both',
    index: 0,
    shapes: [{ d: 'M 0 0 L 3 0' }],
  })
  expect(pcb.footprints[1]).toMatchObject({
    group: 'both',
    index: 1,
    shapes: [],
  })
  expect(pcb.artwork?.shapes).toHaveLength(1)
  expect(pcb.artwork?.texts[0]?.value).toBe('FIXTURE2')
})
