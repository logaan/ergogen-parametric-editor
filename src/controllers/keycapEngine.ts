import anchor from 'ergogen/src/anchor.js'
import assert from 'ergogen/src/assert.js'
import filter from 'ergogen/src/filter.js'
import prepare from 'ergogen/src/prepare.js'
import type Point from 'ergogen/src/point.js'
import utils from 'ergogen/src/utils.js'
import { OrderedMap } from 'immutable'

type Size = Readonly<{ width?: number; height?: number }>
type Sizes = OrderedMap<string, Size>
type Units = Record<string, number>
type Dimensions = Readonly<{ keycap_width?: unknown; keycap_height?: unknown }>
type Footprint = Readonly<{
  what: string
  where?: unknown
  asym?: unknown
  adjust?: unknown
  params?: Dimensions & { mirror?: Dimensions }
}>
type DebugResult = Readonly<{
  canonical?: { pcbs?: Record<string, { footprints?: Record<string, Footprint> }> }
  points: Record<string, Point>
  units: Units
}>

const switches = new Set(['ceoloide/switch_choc_v1_v2', 'ceoloide/switch_mx'])

function dimension(raw: unknown, meta: Point['meta'], units: Units) {
  try {
    const value = typeof raw === 'string'
      ? assert.mathnum(utils.template(raw, meta))(units)
      : raw
    return typeof value === 'number' && Number.isFinite(value) && value > 0
      ? value
      : undefined
  } catch {
    return undefined
  }
}

function footprintSize(config: Footprint, point: Point, units: Units): Size {
  const params = config.params ?? {}
  const { keycap_width, keycap_height } = point.meta.mirrored
    ? prepare.extend(params, params.mirror)
    : params
  const width = dimension(keycap_width, point.meta, units)
  const height = dimension(keycap_height, point.meta, units)
  return {
    ...(width === undefined ? {} : { width }),
    ...(height === undefined ? {} : { height }),
  }
}

function hasDimensions(params?: Dimensions) {
  return params?.keycap_width !== undefined || params?.keycap_height !== undefined
}

function applyFootprint(
  sizes: Sizes,
  result: DebugResult,
  name: string,
  config: Footprint,
): Sizes {
  if (!switches.has(config.what)) return sizes
  if (!hasDimensions(config.params) && !hasDimensions(config.params?.mirror)) return sizes
  const { points, units } = result
  try {
    const asym = assert.asym(config.asym || 'source', name + '.asym')
    const matches = filter.parse(
      structuredClone(config.where),
      name + '.where',
      points,
      units,
      asym,
    )
    return matches.reduce((next, match) => {
      const target = match.meta.name
      if (typeof target !== 'string' || !Object.hasOwn(points, target)) return next
      const placement = anchor.parse(
        structuredClone(config.adjust ?? {}),
        name + '.adjust',
        points,
        match.clone(),
      )(units)
      const size = footprintSize(config, placement, units)
      if (size.width === undefined && size.height === undefined) return next
      return next.set(target, { ...size, ...next.get(target) })
    }, sizes)
  } catch {
    return sizes
  }
}

export function keycapSizes(debug: unknown): ReadonlyMap<string, Size> {
  const result = debug as DebugResult | undefined
  if (!result?.canonical?.pcbs) return new Map()
  const sizes = Object.entries(result.canonical.pcbs).reduce(
    (current, [board, config]) => Object.entries(config.footprints ?? {}).reduce(
      (next, [name, footprint]) => applyFootprint(next, result, `pcbs.${board}.footprints.${name}`, footprint),
      current,
    ),
    OrderedMap<string, Size>(),
  )
  return new Map(sizes.entries())
}
