import { List } from 'immutable'
import type { Config } from './design'
import {
  add,
  around,
  round,
  subtract,
  type CasePart,
  type CaseProfile,
  type Handle,
  type Triplet,
} from './shapes'
import { ordered, write } from './tree'
import { mergeFrames, type Frame, type Vector } from './transform'

export type CaseLayer = Readonly<{
  profile: CaseProfile
  height: number
  operation: string
  transforms: readonly CasePart[]
}>

function rotate3D(point: Triplet, angles: Triplet): Triplet {
  const cos = angles.map((angle) => Math.cos((angle * Math.PI) / 180))
  const sin = angles.map((angle) => Math.sin((angle * Math.PI) / 180))
  const [x, y, z] = point
  const yy = y * cos[0] - z * sin[0]
  const zz = y * sin[0] + z * cos[0]
  const xx = x * cos[1] + zz * sin[1]
  return [
    xx * cos[2] - yy * sin[2],
    xx * sin[2] + yy * cos[2],
    -x * sin[1] + zz * cos[1],
  ]
}

function transform(point: Triplet, part: CasePart): Triplet {
  const { x, y } = part.frame
  const [dx, dy, z] = rotate3D(
    [point[0] - x, point[1] - y, point[2]],
    part.rotate,
  )
  return [x + dx + part.shift[0], y + dy + part.shift[1], z + part.shift[2]]
}

function transformLayer(layer: CaseLayer, point: Triplet) {
  return layer.transforms.reduce(transform, point)
}

function project([x, y, z]: Triplet): Vector {
  return { x: x - 0.42 * z, y: y + 0.7 * z }
}

export function projectLayer(layer: CaseLayer, point: Triplet): Vector {
  return project(transformLayer(layer, point))
}

export function faceMatrix(layer: CaseLayer, height: number) {
  const origin = projectLayer(layer, [0, 0, height])
  const x = subtract(projectLayer(layer, [1, 0, height]), origin)
  const y = subtract(projectLayer(layer, [0, -1, height]), origin)
  return `matrix(${x.x} ${-x.y} ${y.x} ${-y.y} ${origin.x} ${-origin.y})`
}

export function caseLayers(
  part: CasePart,
  parts: readonly CasePart[],
  ancestors: readonly CasePart[] = [],
): CaseLayer[] {
  if (ancestors.includes(part)) return []
  const transforms = [part, ...ancestors]
  if (part.profile)
    return [
      {
        profile: part.profile,
        height: part.extrude,
        operation: part.operation,
        transforms,
      },
    ]
  return parts
    .filter((child) => child.path[1] === part.name)
    .flatMap((child) => caseLayers(child, parts, transforms))
    .map((layer) => ({
      ...layer,
      operation: part.operation === 'add' ? layer.operation : part.operation,
    }))
}

function layerFrame(layer: CaseLayer) {
  const { x, y, width, height } = layer.profile.frame
  const loops = layer.profile.loops.length
    ? layer.profile.loops.flat()
    : [
        { x: x - width / 2, y: y - height / 2 },
        { x: x + width / 2, y: y - height / 2 },
        { x: x - width / 2, y: y + height / 2 },
        { x: x + width / 2, y: y + height / 2 },
      ]
  return loops.reduce<Frame | undefined>((frame, vertex) => {
    const start = transformLayer(layer, [vertex.x, vertex.y, 0])
    const end = transformLayer(layer, [vertex.x, vertex.y, layer.height])
    const bounds = {
      x: (start[0] + end[0]) / 2,
      y: (start[1] + end[1]) / 2,
      width: Math.abs(start[0] - end[0]),
      height: Math.abs(start[1] - end[1]),
    }
    return frame ? mergeFrames(frame, bounds) : bounds
  }, undefined)
}

export function caseFrame(name: string, parts: readonly CasePart[]) {
  return parts
    .filter((part) => part.path[1] === name)
    .flatMap((part) => caseLayers(part, parts))
    .filter((layer) => layer.operation !== 'subtract')
    .reduce<Frame | undefined>((result, layer) => {
      const frame = layerFrame(layer)
      if (!frame) return result
      return result ? mergeFrames(result, frame) : frame
    }, undefined)
}

export function caseGuides(part: CasePart) {
  const { x, y, width, height } = part.frame
  const center = project(transform([x, y, 0], part))
  const handle = [x + width / 2, y + height / 2] as const
  return {
    center,
    top: project(transform([...handle, part.extrude], part)),
    base: project(transform([...handle, 0], part)),
    unit: subtract(
      project(transform([...handle, 1], part)),
      project(transform([...handle, 0], part)),
    ),
    rotation: add(center, { x: 0, y: height / 2 + Math.max(5, part.extrude) }),
  }
}

export function changeCase(
  part: CasePart,
  handle: Handle,
  start: Vector,
  end: Vector,
): CasePart {
  const delta = subtract(end, start)
  const guides = caseGuides(part)
  if (handle === 'height') {
    const { x, y } = guides.unit
    const length = x * x + y * y
    if (length < 0.0001) return part
    const movement = (delta.x * x + delta.y * y) / length
    const extrude =
      part.extrude < 0
        ? Math.min(-0.1, part.extrude + movement)
        : Math.max(0.1, part.extrude + movement)
    return { ...part, extrude: round(extrude) }
  }
  if (handle === 'rotate') {
    return {
      ...part,
      rotate: [
        part.rotate[0],
        part.rotate[1],
        round(part.rotate[2] + around(guides.center, start, end)),
      ],
    }
  }
  return {
    ...part,
    shift: [
      round(part.shift[0] + delta.x),
      round(part.shift[1] + delta.y),
      part.shift[2],
    ],
  }
}

function plus(value: unknown, delta: number, evaluated: number) {
  if (!delta) return value ?? evaluated
  if (typeof value === 'string' && Number.isNaN(Number(value)))
    return `(${value}) + (${round(delta)})`
  return round(evaluated + delta)
}

export function editCase(
  config: Config,
  part: CasePart,
  handle: Handle,
  start: Vector,
  end: Vector,
) {
  const path = part.path
  const next = changeCase(part, handle, start, end)
  const normalized =
    typeof config.getIn(path) === 'string'
      ? write(config, path, {
          what: part.kind,
          name: part.name,
          operation: part.operation,
        })
      : config
  if (handle === 'height') {
    const raw =
      normalized.getIn([...path, 'extrude']) ?? part.parameters.extrude
    return write(
      normalized,
      [...path, 'extrude'],
      plus(raw, next.extrude - part.extrude, part.extrude),
    )
  }
  const name = handle === 'rotate' ? 'rotate' : 'shift'
  const raw =
    normalized.getIn([...path, name]) ?? ordered(part.parameters[name])
  const before = part[name]
  return write(
    normalized,
    [...path, name],
    List(
      next[name].map((value, index) =>
        plus(
          List.isList(raw) ? raw.get(index) : undefined,
          value - before[index],
          before[index],
        ),
      ),
    ),
  )
}

export function caseSide(layer: CaseLayer, a: Vector, b: Vector) {
  return [
    projectLayer(layer, [a.x, a.y, 0]),
    projectLayer(layer, [b.x, b.y, 0]),
    projectLayer(layer, [b.x, b.y, layer.height]),
    projectLayer(layer, [a.x, a.y, layer.height]),
  ]
}
