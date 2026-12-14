import assertion from 'ergogen/src/assert.js'
import stock from 'ergogen/src/points.js'

type Pose = { x: number, y: number, r: number }
type KeySettings = { adjust?: unknown; spread?: unknown; padding?: unknown; width?: unknown; height?: unknown }
type Zone = { key?: KeySettings, anchor?: unknown, mirror?: unknown, rotate?: unknown } | null
type Points = NonNullable<Zone> & { zones?: Record<string, Zone> }

type RenderedPoint = Pose & {
  meta: { zone: { name: string }; mirrored?: boolean; name?: string }
}

export type StockPoint = RenderedPoint & {
  clone(): StockPoint
  position(model: import('makerjs').IModel): import('makerjs').IModel
  rotate(degrees: number, origin: [number, number], resist: boolean): StockPoint
}

type DebugResult = {
  canonical: Record<string, unknown>
  units: Record<string, number>
  points: Record<string, RenderedPoint>
}

function source(result: DebugResult) {
  return (result.canonical.points ?? {}) as Points
}

function groups(result: DebugResult): [string, Zone][] {
  const points = source(result)
  return [['', points], ...Object.entries(points.zones ?? {})]
}

export function pointRotations(result: DebugResult): [string, number][] {
  return groups(result).map(([name, zone]) => {
    const rotation = assertion.mathnum(zone?.rotate || 0)(result.units)
    return [name, typeof rotation === 'number' ? rotation : 0]
  })
}

function anchorProbe(name: string, zone: Zone, inheritedAdjust: unknown) {
  return {
    anchor: zone?.anchor,
    key: {
      name, stagger: 0, splay: 0, orient: 0, shift: [0, 0], rotate: 0,
      adjust: Array.isArray(inheritedAdjust) ? {} : [],
      width: 1, height: 1, skip: false, asym: 'source',
    },
  }
}

export function skippedReference(config: Record<string, unknown>, units: Record<string, number>, ref: string) {
  const points = config as Points
  const name = '__studio_reference_probe'
  const probe = anchorProbe(name, { anchor: { ref } }, points.key?.adjust)
  const zones = { ...points.zones, [name]: probe }
  return stock.parse(structuredClone({ zones, key: points.key }), units)[name]
}

export function pointAnchors(result: DebugResult): [string, Pose][] {
  const points = source(result)
  const zones = Object.entries(points.zones ?? {})
  const probes = zones.map(([name], index) => [name, '__studio_anchor_probe_' + index] as const)
  const augmented = zones.flatMap(([name, zone], index) => {
    const probe = probes[index][1]
    return [[probe, anchorProbe(probe, zone, points.key?.adjust)], [name, zone]]
  })
  try {
    const measured = stock.parse(structuredClone({ key: points.key, zones: Object.fromEntries(augmented) }), result.units)
    return probes.map(([zone, probe]) => {
      const { x, y, r } = measured[probe]
      return [zone, { x, y, r }]
    })
  } catch {
    return []
  }
}

function mirrorPair(points: Record<string, StockPoint>, zone: string) {
  return Object.entries(points).find(([name, point]) =>
    !point.meta.mirrored && (!zone || point.meta.zone.name === zone) && points['mirror_' + name],
  )
}

function mirrorAxis(
  raw: unknown,
  zone: string,
  points: Record<string, StockPoint>,
  units: Record<string, number>,
) {
  try {
    return stock._parse_axis(structuredClone(raw), 'points.mirror', points, units)
  } catch {
    const pair = mirrorPair(points, zone)
    if (pair) return (pair[1].x + points['mirror_' + pair[0]].x) / 2
  }
}

export function pointMirrors(result: DebugResult): [string, number][] {
  const points = result.points as Record<string, StockPoint>
  const global = pointRotations(result)[0][1]
  const beforeRotation = Object.fromEntries(Object.entries(points).map(([name, point]) =>
    [name, point.clone().rotate(point.meta.mirrored ? global : -global, [0, 0], true)],
  ))
  return groups(result).flatMap(([zone, config]) => {
    if (config?.mirror === undefined) return []
    const axis = mirrorAxis(config.mirror, zone, zone ? beforeRotation : points, result.units)
    return axis === undefined ? [] : [[zone, axis]]
  })
}

export function gridSizes(result: DebugResult): [string, import('../models/grid').GridSize][] {
  const { units } = result
  return groups(result).map(([zone, value]) => {
    const key = { ...source(result).key, ...value?.key }
    function dimension(name: keyof KeySettings, fallback: number) {
      const base = units['$default_' + name]
      const standard = base > 0 ? base : fallback
      try {
        const effective = assertion.mathnum(key[name] ?? standard)(units)
        return Number.isFinite(effective) && effective > 0 ? effective : standard
      } catch {
        return standard
      }
    }
    return [zone, {
      width: dimension('spread', 19), height: dimension('padding', 19),
      contentWidth: dimension('width', 18), contentHeight: dimension('height', 18),
    }]
  })
}
