import { boardPose, type Placement } from './arrangement'
import { Record } from 'immutable'
import { add, rotate, subtract } from './shapes'
import type { Vector } from './transform'

export const presets = {
  mx: { label: 'Cherry MX', width: 19.05, height: 19.05 },
  choc1: { label: 'Choc v1', width: 18, height: 17 },
  choc2: { label: 'Choc v2', width: 19.05, height: 19.05 },
  custom: { label: 'Custom' },
} as const

export type Preset = keyof typeof presets
export type Divisions = 4 | 8 | 10

export const initialGrid = Record({
  preset: 'mx' as Preset,
  width: Number(presets.mx.width),
  height: Number(presets.mx.height),
  widthDraft: null as string | null,
  heightDraft: null as string | null,
  divisions: 4 as Divisions,
  snap: false,
  expanded: false,
})()

export type Grid = typeof initialGrid
export type SnapGrid = Readonly<{
  grid: Grid
  angle: number
  origin?: Vector
  pivot?: Vector
}>

const worldOrigin: Vector = { x: 0, y: 0 }

export function workspaceGrid(grid: Grid, pivot: Vector, placement?: Placement): SnapGrid {
  if (!placement) return { grid, pivot, angle: 0, origin: worldOrigin }
  const pose = boardPose(placement)
  const origin = rotate(subtract(worldOrigin, pose), -pose.r)
  return { grid, pivot, angle: -pose.r, origin }
}

export function setPreset(grid: Grid, preset: Preset): Grid {
  const { width, height } = preset === 'custom' ? grid : presets[preset]
  return grid.merge({
    preset,
    width,
    height,
    widthDraft: null,
    heightDraft: null,
  })
}

export function minorSpacing(grid: Grid): Vector {
  return { x: grid.width / grid.divisions, y: grid.height / grid.divisions }
}

function nearest(value: number, spacing: number) {
  return Math.round(value / spacing) * spacing
}

function gridCoordinates(point: Vector, { angle, origin = worldOrigin }: SnapGrid) {
  return rotate(subtract(point, origin), -angle)
}

export function snapPoint(point: Vector, settings?: SnapGrid): Vector {
  if (!settings?.grid.snap) return point
  const local = gridCoordinates(point, settings)
  const spacing = minorSpacing(settings.grid)
  const aligned = rotate(
    { x: nearest(local.x, spacing.x), y: nearest(local.y, spacing.y) },
    settings.angle,
  )
  return add(aligned, settings.origin ?? worldOrigin)
}

export function snapDelta(
  anchor: Vector,
  delta: Vector,
  settings?: SnapGrid,
): Vector {
  if (!settings?.grid.snap) return delta
  const end = snapPoint(
    { x: anchor.x + delta.x, y: anchor.y + delta.y },
    settings,
  )
  return { x: end.x - anchor.x, y: end.y - anchor.y }
}

function lineStep(value: number, spacing: number, direction: number) {
  const ratio = value / spacing
  const nearest = Math.round(ratio)
  const tolerance = Math.min(spacing / 4, 0.00025)
  const aligned = Math.abs(value - nearest * spacing) <= tolerance
  const next = aligned ? nearest + direction : direction > 0 ? Math.ceil(ratio) : Math.floor(ratio)
  return next * spacing - value
}

export function snappedStep(anchor: Vector, direction: Vector, major: boolean, settings: SnapGrid): Vector {
  const { grid, angle } = settings
  const local = gridCoordinates(anchor, settings)
  const spacing = major ? { x: grid.width, y: grid.height } : minorSpacing(grid)
  const axis = direction.x ? 'x' : 'y'
  const distance = lineStep(local[axis], spacing[axis], direction[axis])
  return rotate(axis === 'x' ? { x: distance, y: 0 } : { x: 0, y: distance }, angle)
}
