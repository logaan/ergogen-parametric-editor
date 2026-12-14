import type { Key } from './design'

export function isKeySwitch(what: string) {
  return what === 'ceoloide/switch_choc_v1_v2' || what === 'ceoloide/switch_mx'
}

type Axis = 'width' | 'height'
type Dimensions = Readonly<Partial<Pick<Key, Axis>>>

function field(value: unknown, name: string): unknown {
  if (!value || typeof value !== 'object' || !Object.hasOwn(value, name)) return
  return (value as Record<string, unknown>)[name]
}

function pointScopes(canonical: unknown, key: Key) {
  const points = field(canonical, 'points')
  const zone = field(field(points, 'zones'), key.zone)
  const column = field(field(zone, 'columns'), key.column)
  return [
    field(points, 'key'),
    field(zone, 'key'),
    field(column, 'key'),
    field(field(zone, 'rows'), key.row),
    field(field(column, 'rows'), key.row),
  ]
}

function override(current: unknown, next: unknown) {
  return next === '$unset' ? undefined : (next ?? current)
}

function scopedValue(scopes: unknown[], name: string) {
  return scopes.reduce(
    (value, scope) => override(value, field(scope, name)),
    undefined,
  )
}

export function explicitKeyName(canonical: unknown, key: Key) {
  const scopes = pointScopes(canonical, key)
  return scopedValue(scopes, 'name') === undefined ? undefined : key.name
}

function mirrorValue(scopes: unknown[], axis: Axis) {
  return scopes.reduce((value, scope) => {
    const mirror = field(scope, 'mirror')
    if (mirror == null) return value
    if (typeof mirror !== 'object') return undefined
    return override(value, field(mirror, axis))
  }, undefined)
}

export function keycapDimensions(
  canonical: unknown,
  key: Key,
  footprint?: Dimensions,
): Pick<Key, Axis> {
  const scopes = pointScopes(canonical, key)
  const units = [field(canonical, 'units'), field(canonical, 'variables')]

  function dimension(axis: Axis) {
    const explicit = [
      scopedValue(scopes, axis),
      scopedValue(units, '$default_' + axis),
      key.mirrored ? mirrorValue(scopes, axis) : undefined,
    ].some((value) => value !== undefined)
    if (explicit) return key[axis]
    return footprint?.[axis] ?? key[axis]
  }

  return { width: dimension('width'), height: dimension('height') }
}
