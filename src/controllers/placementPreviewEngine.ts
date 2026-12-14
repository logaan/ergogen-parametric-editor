import assert from 'ergogen/src/assert.js'
import filters from 'ergogen/src/filter.js'
import outlines from 'ergogen/src/outlines.js'
import points from 'ergogen/src/points.js'
import prepare from 'ergogen/src/prepare.js'
import units from 'ergogen/src/units.js'
import type { Path } from '../models/tree'

export type PreviewInput = { config: object; path: Path }

function availableFields(value: unknown, prefix: string, depth: number): string[] {
  if (!depth || !value || typeof value !== 'object' || Array.isArray(value)) return []
  return Object.entries(value).flatMap(([key, child]) => {
    const field = prefix + '.' + key
    return [field, ...availableFields(child, field, depth - 1)]
  })
}

type OutlineSettings = {
  what?: string
  size?: unknown
  radius?: unknown
  corner?: unknown
  bevel?: unknown
}

export function shapeUnits(
  path: Path,
  part: OutlineSettings,
  resolved: ReturnType<typeof points.parse>,
  variables: ReturnType<typeof units.parse>,
) {
  if (path[0] !== 'outlines') return variables
  const { what, size, radius, corner, bevel } = part
  const label = path.join('.')
  if (what === 'rectangle')
    return outlines._whats.rectangle({ size, corner, bevel }, label, resolved, {}, variables)[1]
  if (what === 'circle')
    return outlines._whats.circle({ radius }, label, resolved, {}, variables)[1]
  return variables
}

export function previewPlacements({ config, path }: PreviewInput) {
  const canonical = prepare.concat(prepare.parameterize(prepare.inherit(prepare.unnest(config))))
  const variables = units.parse(canonical)
  const resolved = points.parse(canonical.points, variables)
  const part = path.reduce<unknown>((data, key) =>
    (data as Record<string | number, unknown> | undefined)?.[key], canonical)
  const fields = [...new Set(Object.values(resolved)
    .flatMap(({ meta }) => availableFields(meta, 'meta', 2)))].sort()
  const settings = (part as OutlineSettings & { where?: unknown; asym?: string }) ?? {}
  try {
    const parsed = assert.asym(settings.asym || 'source', path.join('.'))
    const local = shapeUnits(path, settings, resolved, variables)
    const positions = filters.parse(settings.where, path.join('.') + '.where', resolved, local, parsed)
      .map(({ x, y, r, meta }) => ({
        x, y, r,
        name: typeof meta.name === 'string' ? meta.name : undefined,
      }))
    return { positions, fields, error: '' }
  } catch (error) {
    return { positions: [], fields, error: error instanceof Error ? error.message : String(error) }
  }
}
