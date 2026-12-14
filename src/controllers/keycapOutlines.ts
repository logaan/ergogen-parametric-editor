import anchors from 'ergogen/src/anchor.js'
import assertions from 'ergogen/src/assert.js'
import filters from 'ergogen/src/filter.js'
import stockOutlines from 'ergogen/src/outlines.js'
import type Point from 'ergogen/src/point.js'

type Data = Record<string, unknown>
type Units = Record<string, number>
type Points = Record<string, Point>
type Size = Readonly<{ width: number; height: number }>
type DebugResult = {
  canonical?: { outlines?: Record<string, unknown> }
  units?: Units
  points?: Points
}

function keycapGroup(name: string, part: Data) {
  if (part.size == null) return false
  if (/^_*key[-_ ]?caps?$/i.test(name)) return true
  return /^_*keys$/i.test(name) && /keycap/i.test(String(part.size))
}

function unalteredRectangle(raw: Data, units: Units) {
  const { what, operation = 'add', expand, scale } = raw
  return (
    what === 'rectangle' &&
    ['add', 'stack'].includes(String(operation)) &&
    assertions.mathnum(expand || 0)(units) === 0 &&
    assertions.mathnum(scale || 1)(units) === 1
  )
}

function rectangleSizes(raw: Data, name: string, points: Points, units: Units) {
  const { size, corner, bevel, where, adjust, asym } = raw
  try {
    if (raw.bound || !unalteredRectangle(raw, units)) return []
    const [, shapeUnits] = stockOutlines._whats.rectangle(
      { size, corner, bevel },
      name,
      points,
      {},
      units,
    )
    const { sx: width, sy: height } = shapeUnits
    if (![width, height].every((value) => Number.isFinite(value) && value > 0))
      return []
    const symmetry = assertions.asym(asym || 'source', name + '.asym')
    const positions = filters.parse(
      where,
      name + '.where',
      points,
      shapeUnits,
      symmetry,
    )
    return positions.flatMap((start) => {
      const key = start.meta.name
      if (typeof key !== 'string' || !Object.hasOwn(points, key)) return []
      const original = points[key]
      const pose = anchors.parse(
        adjust || {},
        name + '.adjust',
        points,
        start.clone(),
      )(shapeUnits)
      if (
        pose.x !== original.x ||
        pose.y !== original.y ||
        (pose.r - original.r) % 360 !== 0
      )
        return []
      return [[key, { width, height }] as const]
    })
  } catch {
    return []
  }
}

export function outlineSizes(debug: unknown): ReadonlyMap<string, Size> {
  const { canonical, points = {}, units = {} } = (debug ?? {}) as DebugResult
  const groups = Object.entries(canonical?.outlines ?? {})
  return new Map(
    groups.flatMap(([group, parts]) =>
      Object.entries((parts ?? {}) as Data)
        .filter(([, raw]) => keycapGroup(group, (raw ?? {}) as Data))
        .flatMap(([part, raw]) =>
          rectangleSizes(
            (raw ?? {}) as Data,
            `outlines.${group}.${part}`,
            points,
            units,
          ),
        ),
    ),
  )
}
