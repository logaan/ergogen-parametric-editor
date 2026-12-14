import type { SolidBounds } from './caseSolid'
import { add, angleFactor, round, subtract, type Triplet } from './shapes'
import type { Vector } from './transform'

export type Axis = 0 | 1 | 2
export type CaseTransform = 'shift' | 'rotate'

export const axes = [0, 1, 2] as const
export const axisNames = ['X', 'Y', 'Z'] as const
const basis: readonly Triplet[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]

export type CaseCamera = Readonly<{ yaw: number; pitch: number; zoom: number }>
export type CaseFrame = Readonly<{ center: Triplet; radius: number }>
export type Projection = Readonly<{
  right: Triplet
  up: Triplet
  depth: Triplet
  frame: CaseFrame
  scale: number
}>

export const defaultCaseCamera: CaseCamera = { yaw: -24, pitch: 37, zoom: 1 }

export function fitCase(bounds?: SolidBounds): CaseFrame {
  if (!bounds) return { center: [0, 0, 0], radius: 30 }
  const [[x, y, z], [right, top, back]] = bounds
  return {
    center: [(x + right) / 2, (y + top) / 2, (z + back) / 2],
    radius: Math.max(3, Math.hypot(right - x, top - y, back - z) * 0.58),
  }
}

export function orbitCase(camera: CaseCamera, x: number, y: number): CaseCamera {
  return {
    ...camera,
    yaw: (camera.yaw - x) % 360,
    pitch: Math.max(-89, Math.min(89, camera.pitch + y)),
  }
}

export function zoomCase(camera: CaseCamera, factor: number): CaseCamera {
  return { ...camera, zoom: Math.max(0.2, Math.min(12, camera.zoom * factor)) }
}

export function caseProjection(camera: CaseCamera, frame: CaseFrame): Projection {
  const yaw = camera.yaw * angleFactor
  const pitch = camera.pitch * angleFactor
  const sin = Math.sin(yaw)
  const cos = Math.cos(yaw)
  const elevation = Math.sin(pitch)
  const horizon = Math.cos(pitch)
  return {
    right: [cos, sin, 0],
    up: [-sin * elevation, cos * elevation, horizon],
    depth: [sin * horizon, -cos * horizon, elevation],
    frame,
    scale: camera.zoom / frame.radius,
  }
}

export function sum3([x, y, z]: Triplet, [a, b, c]: Triplet): Triplet {
  return [x + a, y + b, z + c]
}

export function scale3([x, y, z]: Triplet, scale: number): Triplet {
  return [x * scale, y * scale, z * scale]
}

function dot3([x, y, z]: Triplet, [a, b, c]: Triplet) {
  return x * a + y * b + z * c
}

export function changeAxis(values: Triplet, axis: Axis, delta: number): Triplet {
  const updated: [number, number, number] = [...values]
  updated[axis] = round(updated[axis] + delta)
  return updated
}

export function rotate3([x, y, z]: Triplet, angles: Triplet): Triplet {
  const [cx, cy, cz] = angles.map((angle) => Math.cos(angle * angleFactor))
  const [sx, sy, sz] = angles.map((angle) => Math.sin(angle * angleFactor))
  const yx = y * cx - z * sx
  const zx = y * sx + z * cx
  const xy = x * cy + zx * sy
  return [xy * cz - yx * sz, xy * sz + yx * cz, -x * sy + zx * cy]
}

export function projectVector(projection: Projection, delta: Triplet): Vector {
  return {
    x: projection.scale * dot3(projection.right, delta),
    y: -projection.scale * dot3(projection.up, delta),
  }
}

export function projectPoint(projection: Projection, point: Triplet): Vector {
  return projectVector(projection, sum3(point, scale3(projection.frame.center, -1)))
}

function vectorScale({ x, y }: Vector, scale: number): Vector {
  return { x: x * scale, y: y * scale }
}

export type AxisGuide = Readonly<{
  axis: Axis
  center: Vector
  tip: Vector
  ray: Vector
  right: Vector
  up: Vector
  ring: string
}>

export function ringPoint(guide: Pick<AxisGuide, 'center' | 'right' | 'up'>, angle: number) {
  const { center, right, up } = guide
  return add(center, add(vectorScale(right, Math.cos(angle)), vectorScale(up, Math.sin(angle))))
}

export function axisTip(guide: AxisGuide, mode: CaseTransform) {
  return mode === 'rotate'
    ? ringPoint(guide, (0.17 + 0.34 * guide.axis) * Math.PI)
    : guide.tip
}

function rotationBasis(axis: Axis, rotation: Triplet) {
  const [next, last] = axis === 0 ? [1, 2] : axis === 1 ? [2, 0] : [0, 1]
  const extrinsic: Triplet = [0, axis === 0 ? rotation[1] : 0, axis < 2 ? rotation[2] : 0]
  return [rotate3(basis[next], extrinsic), rotate3(basis[last], extrinsic)]
}

export function caseGuides3D(projection: Projection, pivot: Triplet, rotation: Triplet) {
  const center = projectPoint(projection, pivot)
  return axes.map((axis): AxisGuide => {
    const ray = projectVector(projection, basis[axis])
    const length = Math.hypot(ray.x, ray.y)
    const reach = 0.19 + axis * 0.052
    const tip = add(center, vectorScale(ray, reach / Math.max(projection.scale * 0.12, length)))
    const [one, two] = rotationBasis(axis, rotation)
    const radius = (0.15 + 0.075 * axis) / projection.scale
    const right = projectVector(projection, scale3(one, radius))
    const up = projectVector(projection, scale3(two, radius))
    const points = Array.from({ length: 48 }, (_, index) =>
      ringPoint({ center, right, up }, (index * Math.PI) / 24),
    )
    const ring = points.map(({ x, y }) => `${x},${y}`).join(' ')
    return { axis, center, tip, ray, right, up, ring }
  })
}

function rotationAngle(guide: AxisGuide, point: Vector, determinant: number) {
  const { x, y } = subtract(point, guide.center)
  const { right, up } = guide
  const sine = (right.x * y - right.y * x) / determinant
  const cosine = (x * up.y - y * up.x) / determinant
  return Math.atan2(sine, cosine) / angleFactor
}

export function dragCaseAxis(
  guide: AxisGuide,
  mode: CaseTransform,
  start: Vector,
  end: Vector,
) {
  const delta = subtract(end, start)
  if (mode === 'shift') {
    const { x, y } = guide.ray
    const size = x * x + y * y
    return size > 0 ? (delta.x * x + delta.y * y) / size : 0
  }
  const { right, up } = guide
  const determinant = right.x * up.y - right.y * up.x
  if (Math.abs(determinant) < 0.001)
    return (delta.x - delta.y) * 210
  const from = rotationAngle(guide, start, determinant)
  const to = rotationAngle(guide, end, determinant)
  return ((to - from + 540) % 360) - 180
}

export function axisOrientation(projection: Projection) {
  return axes.map((axis) => projectVector(
    projection,
    scale3(basis[axis], 1 / projection.scale),
  ))
}
