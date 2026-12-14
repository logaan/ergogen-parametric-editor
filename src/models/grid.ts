import { boardPose, toWorkspace, type Placement } from './arrangement'
import { Record } from 'immutable'
import { add, rotate, subtract } from './shapes'
import type { Vector } from './transform'
import type { Board } from './design'
import { anchorPose, type Pose } from './points'
import type { Path } from './tree'

export type GridSize = Readonly<{
  width: number
  height: number
  contentWidth: number
  contentHeight: number
}>
export type Divisions = 4 | 8 | 10

export const initialGrid = Record({
  width: 19,
  height: 19,
  contentWidth: 18,
  contentHeight: 18,
  anchor: undefined as Pose | undefined,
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
  if (grid.anchor) return { grid, pivot, angle: grid.anchor.r, origin: grid.anchor }
  if (!placement) return { grid, pivot, angle: 0, origin: worldOrigin }
  const pose = boardPose(placement)
  const origin = rotate(subtract(worldOrigin, pose), -pose.r)
  return { grid, pivot, angle: -pose.r, origin }
}

export function focusedGrid(grid: Grid, board: Board, focus: Path, comparing = false) {
  const zone = !comparing && focus[1] === 'zones' ? String(focus[2]) : ''
  const anchor = zone ? anchorPose(board, zone) : undefined
  if (!board.gridSizes) return grid.set('anchor', anchor)
  return grid.merge(board.gridSizes.get(zone, board.gridSizes.get('', {})), { anchor })
}

export function gridPose(grid: Grid, placement?: Placement): Pose {
  if (!grid.anchor) return { x: 0, y: 0, r: 0 }
  return { ...toWorkspace(grid.anchor, placement), r: grid.anchor.r + (placement?.angle ?? 0) }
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
