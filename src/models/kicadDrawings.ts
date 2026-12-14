import {
  atom,
  children,
  coordinate,
  kind,
  layerOf,
  num,
  part,
  point,
  value,
  type Form,
} from './kicadForms'
import type { PcbShape } from './pcb'
import type { Vector } from './transform'

export function xy({ x, y }: Vector) {
  return `${x} ${y}`
}

function distance(from: Vector, to: Vector) {
  return Math.hypot(to.x - from.x, to.y - from.y)
}

function circle(from: Vector, to: Vector) {
  const r = distance(from, to)
  return `M ${from.x - r} ${from.y} a ${r} ${r} 0 1 0 ${2 * r} 0 a ${r} ${r} 0 1 0 ${-2 * r} 0 Z`
}

function arcTo(start: Vector, mid: Vector, end: Vector) {
  const ux = mid.x - start.x
  const uy = mid.y - start.y
  const vx = end.x - start.x
  const vy = end.y - start.y
  const cross = ux * vy - uy * vx
  if (Math.abs(cross) < 1e-8) return `L ${xy(mid)} ${xy(end)}`
  const radius =
    (Math.hypot(ux, uy) * Math.hypot(vx, vy) * distance(mid, end)) /
    (2 * Math.abs(cross))
  const dot =
    (start.x - mid.x) * (end.x - mid.x) + (start.y - mid.y) * (end.y - mid.y)
  return `A ${radius} ${radius} 0 ${Number(dot > 0)} ${Number(cross > 0)} ${xy(end)}`
}

function legacyArc(center: Vector, start: Vector, degrees: number) {
  if (Math.abs(degrees) >= 360) return circle(center, start)
  const r = distance(center, start)
  const angle =
    Math.atan2(start.y - center.y, start.x - center.x) +
    (degrees * Math.PI) / 180
  const end = {
    x: center.x + r * Math.cos(angle),
    y: center.y + r * Math.sin(angle),
  }
  return `M ${xy(start)} A ${r} ${r} 0 ${Number(Math.abs(degrees) > 180)} ${Number(degrees > 0)} ${xy(end)}`
}

export function polygonPath(form: Form) {
  const vertices = children(part(form, 'pts'))
  const output: string[] = []
  for (const vertex of vertices) {
    if (kind(vertex) === 'xy')
      output.push(`${output.length ? 'L' : 'M'} ${xy(coordinate(vertex))}`)
    if (kind(vertex) === 'arc') {
      const start = point(vertex, 'start')
      output.push(`${output.length ? 'L' : 'M'} ${xy(start)}`)
      output.push(arcTo(start, point(vertex, 'mid'), point(vertex, 'end')))
    }
  }
  return output.length >= 3 ? output.join(' ') + ' Z' : ''
}

export function linePath(start: Vector, end: Vector) {
  return `M ${xy(start)} L ${xy(end)}`
}

function curvePath(form: Form) {
  const points = children(part(form, 'pts')).map(coordinate)
  if (points.length !== 4) return ''
  return `M ${xy(points[0])} C ${points.slice(1).map(xy).join(' ')}`
}

function drawing(form: Form) {
  const start = point(form, 'start')
  const end = point(form, 'end')
  const category = kind(form).replace(/^(fp|gr)_/, '')
  switch (category) {
    case 'segment':
    case 'line':
      return linePath(start, end)
    case 'text_box':
    case 'rect':
      return `M ${xy(start)} H ${end.x} V ${end.y} H ${start.x} Z`
    case 'circle':
      return circle(point(form, 'center'), end)
    case 'arc':
      return part(form, 'mid').length
        ? `M ${xy(start)} ${arcTo(start, point(form, 'mid'), end)}`
        : legacyArc(start, end, num(part(form, 'angle'), 1))
    case 'poly':
      return polygonPath(form)
    case 'curve':
      return curvePath(form)
    default:
      return ''
  }
}

export function graphic(form: Form, custom = false): PcbShape | undefined {
  const d = drawing(form)
  if (!d) return
  const layer = layerOf(form)
  const stroke = part(form, 'stroke')
  const width = num(
    part(form, 'width'),
    1,
    num(part(stroke, 'width'), 1, custom ? 0 : 0.15),
  )
  const implicitFill = custom && kind(form) === 'gr_poly' && width === 0
  const filled = ['solid', 'yes'].includes(
    value(form, 'fill', implicitFill ? 'yes' : ''),
  )
  const style = atom(part(stroke, 'type'), 1)
  return {
    d,
    layer,
    width,
    filled,
    ...(style && style !== 'default' ? { style } : {}),
  }
}

export function padProfile(form: Form, width: number, height: number) {
  if (atom(form, 3) === 'trapezoid') return trapezoid(form, width, height)
  const ratio = value(form, 'chamfer_ratio')
  const corners = part(form, 'chamfer')
  if (ratio && corners.length > 1)
    return chamfered(width, height, num(['ratio', ratio], 1), corners)
}

function trapezoid(form: Form, width: number, height: number) {
  const delta = point(form, 'rect_delta')
  const x = width / 2
  const y = height / 2
  const dx = delta.x / 2
  const dy = delta.y / 2
  return `M ${-x + dy} ${-y - dx} L ${x - dy} ${-y + dx} ${x + dy} ${y - dx} ${-x - dy} ${y + dx} Z`
}

function chamfered(
  width: number,
  height: number,
  ratio: number,
  corners: Form,
) {
  const x = width / 2
  const y = height / 2
  const c = Math.min(0.5, ratio) * Math.min(width, height)
  const cut = (name: string) => (corners.includes(name) ? c : 0)
  const tl = cut('top_left')
  const tr = cut('top_right')
  const br = cut('bottom_right')
  const bl = cut('bottom_left')
  return `M ${-x + tl} ${-y} H ${x - tr} L ${x} ${-y + tr} V ${y - br} L ${x - br} ${y} H ${-x + bl} L ${-x} ${y - bl} V ${-y + tl} Z`
}
