import { List, OrderedMap } from 'immutable'
import type { Config } from './design'
import { stockFootprints } from './catalog'
import { write, type Path } from './tree'
import type { Vector } from './transform'

export type PcbPose = Readonly<Vector & { r: number }>
export type PcbShape = Readonly<{ d: string, layer: string, width: number, filled: boolean }>
export type PcbPad = Readonly<{
  x: number
  y: number
  r: number
  width: number
  height: number
  radius: number
  layers: readonly string[]
  plated: boolean
  number?: string
  net?: string
  drill?: Readonly<{ width: number, height: number, x: number, y: number }>
}>
export type PcbText = Readonly<{
  x: number
  y: number
  r: number
  size: number
  value: string
  layer: string
  mirrored: boolean
}>
export type PcbFootprint = Readonly<PcbPose & {
  group: string
  index: number
  what: string
  pointName?: string
  shapes: readonly PcbShape[]
  pads: readonly PcbPad[]
  texts: readonly PcbText[]
}>
export type Pcb = Readonly<{
  name: string
  outlines: readonly Readonly<{ name: string, d: string, layer: string }>[]
  footprints: readonly PcbFootprint[]
}>

export const placeFootprintAction = 'place-footprint'

export const addedFootprints = {
  'ceoloide/battery_connector_jst_ph_2': {},
  'ceoloide/diode_tht_sod123': { from: 'DIODE_FROM', to: 'DIODE_TO' },
  'ceoloide/display_nice_view': {},
  'ceoloide/mcu_nice_nano': {},
  'ceoloide/mcu_supermini_nrf52840': {},
  'ceoloide/mounting_hole_npth': {},
  'ceoloide/power_switch_smd_side': {},
  'ceoloide/reset_switch_tht_top': {},
  'ceoloide/switch_choc_v1_v2': { from: 'SWITCH_FROM', to: 'SWITCH_TO' },
  'ceoloide/switch_mx': { from: 'SWITCH_FROM', to: 'SWITCH_TO' },
  'ceoloide/trrs_pj320a': {},
  'ceoloide/utility_ergogen_logo': {},
  'ceoloide/utility_text': { text: 'Keyboard' },
}

export const footprintDefaults: Record<string, object> = {
  ...Object.fromEntries(Object.entries(stockFootprints).map(([kind, { params }]) => [kind, params])),
  ...addedFootprints,
}

export function addedFootprintLabel(kind: string) {
  return kind.slice('ceoloide/'.length).replaceAll('_', ' ')
}

export function groupPath(config: Config, pcb: string, group: string): Path {
  const parent = ['pcbs', pcb, 'footprints']
  const key = List.isList(config.getIn(parent)) ? Number(group) : group
  return [...parent, key]
}

export function pcbOutlinePath(config: Config, pcb: string, edge: string): Path {
  const parent = ['pcbs', pcb, 'outlines']
  const key = List.isList(config.getIn(parent)) ? Number(edge) : edge
  return [...parent, key]
}

export function isFootprintPath(path: Path) {
  return path[0] === 'pcbs' && path[2] === 'footprints' && path[3] !== undefined
}

function round(value: number) {
  return Math.round(value * 100000) / 100000
}

function rotate({ x, y }: Vector, degrees: number): Vector {
  const angle = degrees * Math.PI / 180
  const cosine = Math.cos(angle)
  const sine = Math.sin(angle)
  return { x: x * cosine - y * sine, y: x * sine + y * cosine }
}

export function localFootprintChange(pose: PcbPose, delta: PcbPose): PcbPose {
  const local = rotate(delta, -pose.r)
  return { x: round(local.x), y: round(local.y), r: round(delta.r) }
}

export function previewFootprint(pose: PcbPose, local?: PcbPose): PcbPose {
  if (!local) return pose
  const world = rotate(local, pose.r)
  return { x: pose.x + world.x, y: pose.y + world.y, r: pose.r + local.r }
}

export function pcbGroupChanges(
  footprints: Iterable<PcbFootprint>, pivot: Vector, movement: PcbPose,
): OrderedMap<string, PcbPose> {
  return OrderedMap(Array.from(footprints, footprint => {
    const from = { x: footprint.x - pivot.x, y: footprint.y - pivot.y }
    const to = rotate(from, movement.r)
    const delta = { x: to.x - from.x + movement.x, y: to.y - from.y + movement.y, r: movement.r }
    return [footprint.group, localFootprintChange(footprint, delta)] as const
  }))
}

export function editFootprint(config: Config, path: Path, local: PcbPose): Config {
  const position = [...path, 'adjust']
  const current = config.getIn(position)
  const steps = List.isList(current) ? current : List(current == null ? [] : [current])
  let change = OrderedMap<string, unknown>([['resist', true]])
  if (local.x || local.y) change = change.set('shift', List([local.x, local.y]))
  if (local.r) change = change.set('rotate', local.r)
  if (change.size === 1) return config
  return write(config, position, steps.isEmpty() ? change : steps.push(change))
}

export function placeFootprint(config: Config, path: Path, point: Vector): Config {
  return write(config, [...path, 'where'], OrderedMap({ shift: List([round(point.x), round(point.y)]) }))
}

export function visiblePcbLayer(layer: string, selected: string, flipped: boolean) {
  if (selected !== 'all') return !/^[FB]\./.test(layer) || layer.startsWith(`${selected}.`)
  return layer !== (flipped ? 'F.SilkS' : 'B.SilkS')
}
