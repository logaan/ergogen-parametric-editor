import assert from 'ergogen/src/assert.js'
import filters from 'ergogen/src/filter.js'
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

export function previewPlacements({ config, path }: PreviewInput) {
  const canonical = prepare.concat(prepare.parameterize(prepare.inherit(prepare.unnest(config))))
  const variables = units.parse(canonical)
  const resolved = points.parse(canonical.points, variables)
  const part = path.reduce<unknown>((data, key) =>
    (data as Record<string | number, unknown> | undefined)?.[key], canonical)
  const fields = [...new Set(Object.values(resolved)
    .flatMap(({ meta }) => availableFields(meta, 'meta', 2)))].sort()
  const { where, asym = 'source' } = (part as { where?: unknown; asym?: string }) ?? {}
  try {
    const parsed = assert.asym(asym, path.join('.'))
    const positions = filters.parse(where, path.join('.') + '.where', resolved, variables, parsed)
      .map(({ x, y, r, meta }) => ({
        x, y, r,
        name: typeof meta.name === 'string' ? meta.name : undefined,
      }))
    return { positions, fields, error: '' }
  } catch (error) {
    return { positions: [], fields, error: error instanceof Error ? error.message : String(error) }
  }
}

