import type { PcbArtwork, PcbPad, PcbShape, PcbText, PcbVia } from './pcb'
import type { Vector } from './transform'
import { graphic, padProfile, polygonPath } from './kicadDrawings'
import {
  atom,
  atoms,
  children,
  enabled,
  forms,
  kind,
  layerOf,
  layersOf,
  num,
  part,
  parts,
  point,
  value,
  type Form,
} from './kicadForms'

type NetName = (index: number) => string | undefined
type Frame = Vector & { r: number }
type Art = {
  shapes: PcbShape[]
  pads: PcbPad[]
  texts: PcbText[]
  vias: PcbVia[]
}
const origin = { x: 0, y: 0 }

function turn({ x, y }: Vector, degrees: number): Vector {
  if (degrees === 0) return { x, y }
  const radians = (degrees * Math.PI) / 180
  const sin = Math.sin(radians)
  const cos = Math.cos(radians)
  return { x: x * cos - y * sin, y: x * sin + y * cos }
}

function project(frame: Frame, position: Vector) {
  const { x, y } = turn(position, frame.r)
  return { x: x + frame.x, y: y + frame.y }
}

function inverseFrame(position: Vector, r: number): Frame {
  const { x, y } = turn(position, r)
  return { x: -x, y: -y, r }
}

function transform(frame: Frame) {
  if (frame.x || frame.y || frame.r)
    return `translate(${frame.x} ${frame.y}) rotate(${frame.r})`
}

function placedShape(shape: PcbShape, frame: Frame): PcbShape {
  const placement = transform(frame)
  return placement ? { ...shape, transform: placement } : shape
}

function hole(form: Form) {
  const oval = atom(form, 1) === 'oval'
  const width = num(form, oval ? 2 : 1)
  const height = oval ? num(form, 3, width) : width
  return width ? { width, height, ...point(form, 'offset') } : undefined
}

function netName(form: Form, lookup?: NetName) {
  const net = part(form, 'net')
  const index = num(net, 1)
  return (
    atom(net, 2) ||
    value(form, 'net_name') ||
    (index > 0 ? lookup?.(index) : undefined)
  )
}

function primitives(form: Form) {
  const drawings = children(part(form, 'primitives')).flatMap(
    (item) => graphic(item, true) ?? [],
  )
  return drawings.length ? drawings : undefined
}

function pad(
  form: Form,
  frame: Frame,
  rotation: number,
  lookup?: NetName,
): PcbPad {
  const at = part(form, 'at')
  const size = part(form, 'size')
  const width = num(size, 1)
  const height = num(size, 2)
  const type = atom(form, 3)
  const rounded =
    ['oval', 'circle'].includes(type) ||
    value(part(form, 'options'), 'anchor') === 'circle'
  const radius =
    Math.min(width, height) *
    (rounded ? 0.5 : num(part(form, 'roundrect_rratio'), 1))
  const net = netName(form, lookup)
  return {
    ...project(frame, point(form, 'at')),
    r: frame.r + rotation - num(at, 3, rotation),
    width,
    height,
    radius,
    layers: layersOf(form),
    profile: padProfile(form, width, height),
    primitives: primitives(form),
    plated: atom(form, 2) !== 'np_thru_hole',
    number: atom(form, 1),
    ...(net === undefined ? {} : { net }),
    drill: hole(part(form, 'drill')),
  }
}

function boxCenter(form: Form): Vector {
  const start = point(form, 'start')
  const end = point(form, 'end')
  return { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 }
}

function textAnchor(justify: Form): PcbText['anchor'] {
  if (justify.includes('left')) return 'start'
  if (justify.includes('right')) return 'end'
}

function textBaseline(justify: Form): PcbText['baseline'] {
  if (justify.includes('top')) return 'hanging'
  if (justify.includes('bottom')) return 'text-after-edge'
}

function label(
  form: Form,
  frame: Frame,
  rotation: number,
  component: boolean,
): PcbText | undefined {
  const at = part(form, 'at')
  const meta = part(form, 'effects')
  if (enabled(form, 'hide') || enabled(meta, 'hide')) return
  const font = part(meta, 'font')
  const size = part(font, 'size')
  const justify = part(meta, 'justify')
  const box = kind(form).endsWith('_box')
  const ref = component && !box && ['property', 'fp_text'].includes(kind(form))
  return {
    ...project(frame, box ? boxCenter(form) : point(form, 'at')),
    r: frame.r + rotation - num(at, 3, rotation),
    size: num(size, 2, num(size, 1, 1)),
    value: atom(form, ref ? 2 : 1),
    layer: layerOf(form),
    mirrored: justify.includes('mirror'),
    anchor: textAnchor(justify),
    baseline: textBaseline(justify),
    bold: enabled(font, 'bold') || undefined,
    italic: enabled(font, 'italic') || undefined,
  }
}

function viaLayers(form: Form, copper: readonly string[]) {
  const layers = layersOf(form)
  const start = copper.indexOf(layers[0])
  const end = copper.indexOf(layers[1])
  return start >= 0 && end >= 0
    ? copper.slice(Math.min(start, end), Math.max(start, end) + 1)
    : layers
}

function via(
  form: Form,
  frame: Frame,
  copper: readonly string[],
  lookup?: NetName,
): PcbVia {
  return {
    ...project(frame, point(form, 'at')),
    size: num(part(form, 'size'), 1),
    drill: num(part(form, 'drill'), 1),
    layers: viaLayers(form, copper),
    net: netName(form, lookup),
  }
}

function zone(form: Form, frame: Frame, lookup?: NetName) {
  const layers = layersOf(form)
  const layer = layers[0] ?? ''
  const keepout = !!part(form, 'keepout').length
  const net = netName(form, lookup)
  const boundary = parts(form, 'polygon').map(polygonPath).filter(Boolean)
  const filled = keepout ? [] : parts(form, 'filled_polygon')
  return [
    ...boundary.map((d): PcbShape => ({
      d,
      layer,
      layers,
      width: 0.12,
      filled: false,
      kind: keepout ? 'keepout' : 'zone-boundary',
      net,
    })),
    ...filled.map((polygon): PcbShape => ({
      d: polygonPath(polygon),
      layer: layerOf(polygon) || layer,
      width: 0,
      filled: true,
      kind: 'zone-fill',
      net,
    })),
  ]
    .filter(({ d }) => d)
    .map((shape) => placedShape(shape, frame))
}

function componentArt(
  form: Form,
  art: Art,
  frame: Frame,
  copper: readonly string[],
  lookup?: NetName,
) {
  const rotation = num(part(form, 'at'), 3)
  const local = { ...project(frame, point(form, 'at')), r: frame.r - rotation }
  for (const item of children(form)) {
    if (kind(item) === 'pad') art.pads.push(pad(item, local, rotation, lookup))
    else addArt(item, art, local, copper, lookup, rotation)
  }
}

const textKinds = new Set([
  'fp_text',
  'fp_text_box',
  'gr_text',
  'gr_text_box',
  'property',
])

function drawGraphic(form: Form, art: Art, frame: Frame, lookup?: NetName) {
  const shape = graphic(form)
  if (!shape) return
  const track = kind(form) === 'segment' || kind(form) === 'arc'
  art.shapes.push(
    placedShape(
      track ? { ...shape, kind: 'track', net: netName(form, lookup) } : shape,
      frame,
    ),
  )
}

function drawText(form: Form, art: Art, frame: Frame, rotation?: number) {
  const text = label(form, frame, rotation ?? 0, rotation !== undefined)
  if (text?.value) art.texts.push(text)
  if (kind(form).endsWith('_box') && part(form, 'stroke').length)
    drawGraphic(form, art, frame)
}

function addArt(
  form: Form,
  art: Art,
  frame: Frame,
  copper: readonly string[],
  lookup?: NetName,
  rotation?: number,
) {
  const category = kind(form)
  if (category === 'footprint' || category === 'module') {
    componentArt(form, art, frame, copper, lookup)
  } else if (category === 'via') {
    art.vias.push(via(form, frame, copper, lookup))
  } else if (category === 'zone') {
    art.shapes.push(...zone(form, frame, lookup))
  } else if (textKinds.has(category)) {
    drawText(form, art, frame, rotation)
  } else {
    drawGraphic(form, art, frame, lookup)
  }
}

export function renderKicadArt(
  items: readonly Form[],
  placement = origin,
  rotation = 0,
  nameForNet?: NetName,
  copper: readonly string[] = [],
): PcbArtwork {
  const frame = inverseFrame(placement, rotation)
  const art: Art = { shapes: [], pads: [], texts: [], vias: [] }
  for (const form of items) addArt(form, art, frame, copper, nameForNet)
  return art
}

export function footprintArt(
  text: string,
  position: Vector,
  rotation: number,
  nameForNet?: NetName,
) {
  return renderKicadArt(forms(text), position, rotation, nameForNet)
}

const artwork =
  /^(?:footprint|module|segment|arc|via|zone|gr_(?:line|rect|circle|arc|poly|curve|text|text_box))$/

export function pcbArtworkForms(items: readonly Form[]) {
  return items.filter((form) => artwork.test(kind(form)))
}

export function pcbOutput(text: string) {
  const tree = forms(text).find((form) => kind(form) === 'kicad_pcb') ?? []
  const layers = children(part(tree, 'layers'))
    .map((layer) => atom(layer, 1))
    .filter(Boolean)
  const copper = layers.filter((layer) => layer.endsWith('.Cu'))
  const nets = new Map(
    parts(tree, 'net').map((form) => [num(form, 1), atom(form, 2)]),
  )
  return {
    items: pcbArtworkForms(children(tree)),
    copper,
    nameForNet: (index: number) => nets.get(index),
  }
}

export function artworkLayers(art: PcbArtwork) {
  return [
    ...art.shapes.flatMap((shape) => shape.layers ?? [shape.layer]),
    ...art.pads.flatMap((pad) => pad.layers),
    ...art.texts.map((text) => text.layer),
    ...(art.vias ?? []).flatMap((via) => via.layers),
  ]
}
