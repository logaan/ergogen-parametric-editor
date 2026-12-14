import { List, OrderedMap } from 'immutable'
import type { IModel } from 'makerjs'
import type { Config } from './design'
import { entries, ordered, write, type Path } from './tree'
import type { Frame, Vector } from './transform'
import { pathControlSuffix, type PathControl, type PathSegment } from './outlinePath'

export type Pose = Readonly<Vector & { r: number; mirrored: boolean }>
export type OutlinePart = Readonly<{
  path: Path
  kind: string
  operation: string
  scale: number
  parameters: Readonly<Record<string, unknown>>
  instances: readonly OutlineInstance[]
}>
export type OutlineInstance = Readonly<{
  pose: Pose
  profile: string
  frame: Frame
  vertices: readonly Pose[]
  pathControls?: readonly PathControl[]
  pathSegments?: readonly PathSegment<Pose>[]
}>
export type Triplet = readonly [number, number, number]
export type CaseProfile = Readonly<{
  path: string
  frame: Frame
  loops: readonly (readonly Vector[])[]
}>
export type CasePart = Readonly<{
  path: Path
  kind: 'outline' | 'case'
  name: string
  operation: string
  extrude: number
  shift: Triplet
  rotate: Triplet
  frame: Frame
  parameters: Readonly<Record<string, unknown>>
  profile?: CaseProfile
}>
export type ShapeGeometry = Readonly<{
  outlines: readonly OutlinePart[]
  cases: readonly CasePart[]
  caseOutlines?: Readonly<Record<string, IModel>>
}>
export type Handle = 'move' | 'rotate' | 'scale' | 'vertex' | 'height'
type DragBase = Readonly<{
  pointer: number
  instance: number
  handle: Handle
  vertex: number
  start: Vector
  end: Vector
  screen: Vector
}>
export type ShapeDrag = DragBase &
  (
    | Readonly<{
        kind: 'outline'
        part: OutlinePart
        geometry: OutlineInstance
      }>
    | Readonly<{ kind: 'case'; part: CasePart }>
  )

export function shapeDrag(value: unknown): ShapeDrag | undefined {
  if (
    value &&
    typeof value === 'object' &&
    'kind' in value &&
    (value.kind === 'outline' || value.kind === 'case') &&
    'screen' in value
  )
    return value as ShapeDrag
}

export const angleFactor = Math.PI / 180
export const round = (value: number) => Math.round(value * 10000) / 10000

export function samePath(first: Path, second: Path) {
  return (
    first.length === second.length &&
    first.every((step, index) => step === second[index])
  )
}

export function add(first: Vector, second: Vector): Vector {
  return { x: first.x + second.x, y: first.y + second.y }
}

export function subtract(first: Vector, second: Vector): Vector {
  return { x: first.x - second.x, y: first.y - second.y }
}

export function multiply(vector: Vector, factor: number): Vector {
  return { x: vector.x * factor, y: vector.y * factor }
}

export function rotate(vector: Vector, angle: number): Vector {
  const radians = angle * angleFactor
  const sin = Math.sin(radians)
  const cos = Math.cos(radians)
  return {
    x: vector.x * cos - vector.y * sin,
    y: vector.x * sin + vector.y * cos,
  }
}

export function around(center: Vector, start: Vector, end: Vector) {
  const first = subtract(start, center)
  const second = subtract(end, center)
  const difference =
    (Math.atan2(second.y, second.x) - Math.atan2(first.y, first.x)) /
    angleFactor
  return ((difference + 540) % 360) - 180
}

export function radiusRatio(center: Vector, start: Vector, end: Vector) {
  const first = subtract(start, center)
  const second = subtract(end, center)
  return Math.max(
    0.02,
    Math.min(
      30,
      Math.hypot(second.x, second.y) /
        Math.max(0.01, Math.hypot(first.x, first.y)),
    ),
  )
}

export function place(vector: Vector, pose: Pose, scale: number): Vector {
  return multiply(add(pose, rotate(vector, pose.r)), scale)
}

function asSteps(value: unknown) {
  if (List.isList(value)) return value
  return value == null ? List() : List([value])
}

function step(shift: Vector, rotateBy = 0) {
  return OrderedMap({
    shift: List([round(shift.x), round(shift.y)]),
    rotate: round(rotateBy),
    resist: true,
  })
}

function replaceShorthand(
  config: Config,
  path: Path,
  kind: string,
  operation: string,
) {
  const value = config.getIn(path)
  if (typeof value !== 'string') return config
  const name = '+-~^'.includes(value[0]) ? value.slice(1) : value
  return write(config, path, { what: kind, operation, name })
}

function adjustOutline(
  config: Config,
  part: OutlinePart,
  pose: Pose,
  delta: Vector,
  deltaAngle: number,
) {
  const path = [...part.path, 'adjust']
  const local = rotate(multiply(delta, 1 / part.scale), -pose.r)
  const current = config.getIn(path) ?? ordered(part.parameters.adjust)
  return write(config, path, asSteps(current).push(step(local, deltaAngle)))
}

function resizeValue(value: unknown, factor: number): unknown {
  if (List.isList(value)) return value.map((item) => resizeValue(item, factor))
  if (typeof value === 'string' && Number.isNaN(Number(value)))
    return `(${value}) * ${round(factor)}`
  return round(Number(value) * factor)
}

export function moveOutlineVertex(
  config: Config,
  part: OutlinePart,
  instance: OutlineInstance,
  index: number,
  localDelta: Vector,
) {
  const vertex = instance.vertices[index]
  if (!vertex) return config
  const { current, next, state } = vertexPaths(config, part, instance, index)
  const local = rotate(localDelta, -vertex.r)
  const updated = write(state, current, asSteps(state.getIn(current)).push(step(local)))
  return next
    ? write(updated, next, asSteps(state.getIn(next)).unshift(step(multiply(local, -1))))
    : updated
}

function vertexPaths(config: Config, part: OutlinePart, instance: OutlineInstance, index: number) {
  const controls = instance.pathControls
  if (controls) {
    const next = controls[index + 1]
    return {
      current: [...part.path, ...pathControlSuffix(controls[index])],
      next: next && [...part.path, ...pathControlSuffix(next)],
      state: pathSource(config, part, 'segments'),
    }
  }
  return {
    current: [...part.path, 'points', index],
    next: index + 1 < instance.vertices.length ? [...part.path, 'points', index + 1] : undefined,
    state: pathSource(config, part, 'points'),
  }
}

function pathSource(config: Config, part: OutlinePart, key: 'segments' | 'points') {
  const path = [...part.path, key]
  return config.hasIn(path) ? config : write(config, path, part.parameters[key])
}

export function insertOutlineVertex(
  config: Config,
  part: OutlinePart,
  instance: OutlineInstance,
  index: number,
  delta: Vector,
) {
  const control = instance.pathControls?.[index]
  if (!control) return config
  const pointsPath = [...part.path, 'segments', control.segment, 'points']
  const normal = pathSource(config, part, 'segments')
  const points = normal.getIn(pointsPath)
  if (!List.isList(points)) return config
  const nextIndex = control.index + 1
  const local = rotate(delta, -instance.vertices[index].r)
  const next = asSteps(points.get(nextIndex)).unshift(step(multiply(local, -1)))
  return write(normal, pointsPath, points.set(nextIndex, next).insert(nextIndex, step(local)))
}

export function sizeOutline(
  config: Config,
  part: OutlinePart,
  instance: OutlineInstance,
  factor: number,
) {
  if (part.kind === 'rectangle' || part.kind === 'circle') {
    const fields =
      part.kind === 'rectangle' ? ['size', 'corner', 'bevel'] : ['radius']
    return fields.reduce((resized, field) => {
      const path = [...part.path, field]
      const value = config.getIn(path) ?? ordered(part.parameters[field])
      return value == null
        ? resized
        : write(resized, path, resizeValue(value, factor))
    }, config)
  }
  if (instance.vertices.length) {
    return instance.vertices.reduceRight(
      (next, vertex, index) =>
        moveOutlineVertex(next, part, instance, index, multiply(vertex, factor - 1)),
      config,
    )
  }
  const path = [...part.path, 'scale']
  return write(
    config,
    path,
    resizeValue(config.getIn(path) ?? part.parameters.scale ?? 1, factor),
  )
}

export function editOutline(
  config: Config,
  part: OutlinePart,
  instance: OutlineInstance,
  handle: Handle,
  index: number,
  start: Vector,
  end: Vector,
) {
  const normalized = replaceShorthand(
    config,
    part.path,
    part.kind,
    part.operation,
  )
  const delta = subtract(end, start)
  const center = multiply(instance.pose, part.scale)
  if (handle === 'vertex')
    return moveOutlineVertex(
      normalized,
      part,
      instance,
      index,
      rotate(multiply(delta, 1 / part.scale), -instance.pose.r),
    )
  if (handle === 'scale')
    return sizeOutline(
      normalized,
      part,
      instance,
      radiusRatio(center, start, end),
    )
  if (handle === 'rotate')
    return adjustOutline(
      normalized,
      part,
      instance.pose,
      { x: 0, y: 0 },
      around(center, start, end),
    )
  return adjustOutline(normalized, part, instance.pose, delta, 0)
}

export function appendPolygon(
  config: Config,
  name: string,
  vertices: readonly Vector[],
) {
  if (
    new Set(vertices.map((point) => `${round(point.x)},${round(point.y)}`))
      .size < 3
  )
    throw Error('Place at least three distinct vertices')
  const area = vertices.reduce((area, point, index) => {
    const next = vertices[(index + 1) % vertices.length]
    return area + point.x * next.y - point.y * next.x
  }, 0)
  if (Math.abs(area) < 0.001) throw Error('The polygon must enclose an area')
  const path = ['outlines', name]
  const group = config.getIn(path)
  const used = new Set(entries(group).map(([key]) => key))
  const key = List.isList(group)
    ? group.size
    : Array.from({ length: used.size + 1 }, (_, i) => `polygon${i + 1}`).find(
        (key) => !used.has(key),
      )!
  const points = vertices.map((point, index) => {
    const previous = vertices[index - 1] ?? { x: 0, y: 0 }
    return { shift: [round(point.x - previous.x), round(point.y - previous.y)] }
  })
  const part = [...path, key]
  return {
    path: part,
    config: write(config, part, { what: 'polygon', points }),
  }
}
