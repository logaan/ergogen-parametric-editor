import type { PcbPad, PcbShape, PcbText } from './pcb'
import type { Vector } from './transform'

type Expression = string | Expression[]
type Form = Expression[]
type Art = { shapes: PcbShape[], pads: PcbPad[], texts: PcbText[] }
type NetName = (index: number) => string | undefined

function forms(text: string): Form {
  const root: Form = []
  const stack = [root]
  for (const token of text.matchAll(/"(?:[^"\\]|\\.)*"|[()]|[^\s()"]+/g)) {
    const value = token[0]
    if (value === ')') {
      if (stack.length > 1) stack.pop()
      continue
    }
    const current = stack[stack.length - 1]
    if (value === '(') {
      const next: Form = []
      current.push(next)
      stack.push(next)
    } else {
      current.push(value.startsWith('"') ? value.slice(1, -1).replace(/\\(["\\])/g, '$1') : value)
    }
  }
  return root
}

function atom(form: Form, index: number, fallback = '') {
  const value = form[index]
  return typeof value === 'string' ? value : fallback
}

function part(form: Form, name: string): Form {
  return form.find((item): item is Form => Array.isArray(item) && item[0] === name) ?? []
}

function number(form: Form, index: number, fallback = 0) {
  const value = atom(form, index)
  return value && Number.isFinite(Number(value)) ? Number(value) : fallback
}

function point(form: Form, key: string): Vector {
  const data = part(form, key)
  return { x: number(data, 1), y: number(data, 2) }
}

function xy({ x, y }: Vector) {
  return `${x} ${y}`
}

function distance(from: Vector, to: Vector) {
  return Math.hypot(to.x - from.x, to.y - from.y)
}

function circle(from: Vector, to: Vector) {
  const r = distance(from, to)
  return `M ${from.x - r} ${from.y} a ${r} ${r} 0 1 0 ${2 * r} 0 a ${r} ${r} 0 1 0 ${-2 * r} 0 Z`
}

function arc(start: Vector, mid: Vector, end: Vector) {
  const ux = mid.x - start.x
  const uy = mid.y - start.y
  const vx = end.x - start.x
  const vy = end.y - start.y
  const cross = ux * vy - uy * vx
  if (Math.abs(cross) < 1e-8) return `M ${xy(start)} L ${xy(mid)} L ${xy(end)}`
  const u = ux * ux + uy * uy
  const v = vx * vx + vy * vy
  const radius = Math.hypot((u * vy - v * uy) / (2 * cross), (v * ux - u * vx) / (2 * cross))
  const dot = (start.x - mid.x) * (end.x - mid.x) + (start.y - mid.y) * (end.y - mid.y)
  return `M ${xy(start)} A ${radius} ${radius} 0 ${Number(dot > 0)} ${Number(cross > 0)} ${xy(end)}`
}

function legacyArc(center: Vector, start: Vector, degrees: number) {
  const r = distance(center, start)
  const angle = Math.atan2(start.y - center.y, start.x - center.x) - degrees * Math.PI / 180
  const end = { x: center.x + r * Math.cos(angle), y: center.y + r * Math.sin(angle) }
  return `M ${xy(start)} A ${r} ${r} 0 ${Number(Math.abs(degrees) > 180)} ${Number(degrees < 0)} ${xy(end)}`
}

function drawing(form: Form) {
  const start = point(form, 'start')
  const end = point(form, 'end')
  switch (atom(form, 0)) {
    case 'fp_line': return `M ${xy(start)} L ${xy(end)}`
    case 'fp_rect': return `M ${xy(start)} H ${end.x} V ${end.y} H ${start.x} Z`
    case 'fp_circle': return circle(point(form, 'center'), end)
    case 'fp_arc': return part(form, 'mid').length
      ? arc(start, point(form, 'mid'), end)
      : legacyArc(start, end, number(part(form, 'angle'), 1))
    case 'fp_poly': {
      const vertices = part(form, 'pts').filter(Array.isArray)
      return vertices.length ? `M ${vertices.map(vertex => vertex.slice(1, 3).join(' ')).join(' L ')} Z` : ''
    }
    default: return ''
  }
}

function shape(form: Form): PcbShape | undefined {
  const d = drawing(form)
  if (!d) return
  const layer = atom(part(form, 'layer'), 1)
  const width = number(part(form, 'width'), 1, number(part(part(form, 'stroke'), 'width'), 1, 0.15))
  const filled = ['solid', 'yes'].includes(atom(part(form, 'fill'), 1))
  return { d, layer, width, filled }
}

function hole(form: Form) {
  const oval = atom(form, 1) === 'oval'
  const width = number(form, oval ? 2 : 1)
  const height = oval ? number(form, 3, width) : width
  return width ? { width, height, ...point(form, 'offset') } : undefined
}

function padNet(form: Form, nameForNet?: NetName) {
  const net = part(form, 'net')
  const index = number(net, 1)
  return atom(net, 2) || (index > 0 ? nameForNet?.(index) : undefined)
}

function pad(form: Form, rotation: number, nameForNet?: NetName): PcbPad {
  const at = part(form, 'at')
  const size = part(form, 'size')
  const width = number(size, 1)
  const height = number(size, 2)
  const half = Math.min(width, height)
  const type = atom(form, 3)
  const radius = ['oval', 'circle'].includes(type) ? half / 2 : half * number(part(form, 'roundrect_rratio'), 1)
  const net = padNet(form, nameForNet)
  return {
    ...point(form, 'at'),
    r: rotation - number(at, 3, rotation),
    width,
    height,
    radius,
    layers: part(form, 'layers').slice(1).filter((layer): layer is string => typeof layer === 'string'),
    plated: atom(form, 2) !== 'np_thru_hole',
    number: atom(form, 1),
    ...(net === undefined ? {} : { net }),
    drill: hole(part(form, 'drill')),
  }
}

function label(form: Form, rotation: number, relative: boolean): PcbText | undefined {
  const position = part(form, 'at')
  const meta = part(form, 'effects')
  if (form.includes('hide') || meta.includes('hide') || atom(part(form, 'hide'), 1) === 'yes') return
  const height = number(part(part(meta, 'font'), 'size'), 1, 1)
  const value = atom(form, relative ? 2 : 1)
  const mirrored = part(meta, 'justify').includes('mirror')
  return {
    ...point(form, 'at'), r: rotation - number(position, 3, rotation), size: height,
    value, layer: atom(part(form, 'layer'), 1), mirrored,
  }
}

function addComponentArt(form: Form, art: Art, rotation: number, nameForNet?: NetName) {
  for (const child of form.filter(Array.isArray)) {
    const kind = atom(child, 0)
    if (kind === 'pad') {
      art.pads.push(pad(child, rotation, nameForNet))
    } else if (kind === 'fp_text' || kind === 'property') {
      const text = label(child, rotation, true)
      if (text) art.texts.push(text)
    } else {
      const path = shape(child)
      if (path) art.shapes.push(path)
    }
  }
}

function addArt(form: Form, art: Art, position: Vector, rotation: number, nameForNet?: NetName) {
  switch (atom(form, 0)) {
    case 'footprint':
    case 'module':
      addComponentArt(form, art, rotation, nameForNet)
      return
    case 'gr_text': {
      const text = label(form, rotation, false)
      if (text) art.texts.push({ ...text, x: text.x - position.x, y: text.y - position.y })
    }
  }
}

export function footprintArt(text: string, position: Vector, rotation: number, nameForNet?: NetName): Art {
  const art: Art = { shapes: [], pads: [], texts: [] }
  for (const form of forms(text).filter(Array.isArray)) addArt(form, art, position, rotation, nameForNet)
  return art
}
