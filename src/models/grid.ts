import { Record } from 'immutable'
import { rotate } from './shapes'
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
export type SnapGrid = Readonly<{ grid: Grid; angle: number }>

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

export function snapPoint(point: Vector, settings?: SnapGrid): Vector {
  if (!settings?.grid.snap) return point
  const local = rotate(point, -settings.angle)
  const spacing = minorSpacing(settings.grid)
  return rotate(
    { x: nearest(local.x, spacing.x), y: nearest(local.y, spacing.y) },
    settings.angle,
  )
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
