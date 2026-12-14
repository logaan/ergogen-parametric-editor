import { List, OrderedMap, is } from 'immutable'
import type { Config } from './design'
import { entries, write, type Path } from './tree'

export const preprocessingFields = ['$extends', '$params', '$args', '$skip'] as const
const reserved = new Set<string>([
  'meta', 'units', 'variables', 'points', 'outlines', 'cases', 'pcbs', 'imports',
  ...preprocessingFields,
])

export const stockUnits = {
  U: 19.05,
  u: 19,
  cx: 18,
  cy: 17,
  $default_stagger: 0,
  $default_spread: 'u',
  $default_splay: 0,
  $default_height: 'u-1',
  $default_width: 'u-1',
  $default_padding: 'u',
  $default_autobind: 10,
} as const

export function hasPreprocessing(value: unknown): boolean {
  if (typeof value === 'string') return value === '$unset' || value.startsWith('$concat(')
  if (!value || typeof value !== 'object') return false
  return Object.entries(value).some(([key, field]) =>
    preprocessingFields.some((directive) => key === directive || key.endsWith('.' + directive))
    || hasPreprocessing(field),
  )
}

export function isDirective(value: unknown) {
  return preprocessingFields.includes(value as (typeof preprocessingFields)[number])
}

export function definitionRoots(config: Config) {
  return config.keySeq().filter((key) => !reserved.has(key)).toArray()
}

export function mappingPath(config: Config, field: Path) {
  const value = config.getIn(field)
  return field.length > 0 && (value == null || OrderedMap.isOrderedMap(value))
}

export function stringList(value: unknown): string[] {
  if (typeof value === 'string') return [value]
  if (!List.isList(value)) return []
  return value.filter((item): item is string => typeof item === 'string').toArray()
}

export function lookupReference(root: Config, ref: string): Path | undefined {
  const path: Path = []
  let value: unknown = root
  for (const part of ref.split('.')) {
    if (!part || part === '__proto__' || part === 'constructor') return
    const key = List.isList(value) ? Number(part) : part
    if (typeof key === 'number' && (!Number.isInteger(key) || String(key) !== part)) return
    path.push(key)
    value = root.getIn(path)
    if (value === undefined || value === null) return
  }
  return path
}

type Candidate = Readonly<{ name: string; value: unknown }>

function candidates(value: unknown, path: Path = []): Candidate[] {
  return entries(value).flatMap(([key, child]) => {
    if (isDirective(key)) return []
    const current = [...path, key]
    return [{ name: current.join('.'), value: child }, ...candidates(child, current)]
  })
}

export function propertyReferences(config: Config) {
  return candidates(config)
}

export function refScalar(value: unknown) {
  return ['string', 'number', 'boolean'].includes(typeof value)
}

export function inheritedSources(config: Config, field: Path) {
  return stringList(config.getIn([...field, '$extends']))
}

function origin(config: Config, path: Path, visited: ReadonlySet<string>): Path | undefined {
  const id = JSON.stringify(path)
  if (visited.has(id)) return
  const value = config.getIn(path)
  if (value != null) return path
  return inheritedOrigin(config, path, new Set([...visited, id]))
}

function inheritedOrigin(config: Config, path: Path, visited: ReadonlySet<string>): Path | undefined {
  for (let depth = path.length - 1; depth >= 0; depth--) {
    const sources = inheritedSources(config, path.slice(0, depth))
    for (const source of sources.reverse()) {
      const target = lookupReference(config, source)
      const id = JSON.stringify([path.slice(0, depth), source])
      if (!target || visited.has(id)) continue
      const found = origin(config, [...target, ...path.slice(depth)], new Set([...visited, id]))
      if (found) return found
    }
  }
}

type ResolvedProperty = Readonly<{
  field: Path
  value: unknown
  source?: Path
  inherited: boolean
}>

export function resolvedProperties(
  config: Config,
  resolved: Config | undefined,
  field: Path,
): ResolvedProperty[] {
  if (!resolved) return []
  return entries(resolved.getIn(field)).flatMap(([name, value]) => {
    if (isDirective(name)) return []
    const path = [...field, name]
    const local = config.getIn(path)
    if (local === '$unset' || is(local, value)) return []
    const source = inheritedOrigin(config, path, new Set())
    return [{ field: path, value, source, inherited: local == null && !!source }]
  })
}

function parameterLayers(config: Config, field: Path, visited: ReadonlySet<string>): unknown[] {
  const inherited = field.flatMap((_, index) => {
    const parent = field.slice(0, index + 1)
    return inheritedSources(config, parent).flatMap((source) => {
      const id = JSON.stringify([parent, source])
      const target = lookupReference(config, source)
      if (!target || visited.has(id)) return []
      return parameterLayers(config, [...target, ...field.slice(index + 1)], new Set([...visited, id]))
    })
  })
  return [...inherited, config.getIn([...field, '$params'])]
}

export function effectiveParameters(config: Config, field: Path): string[] {
  const layers = parameterLayers(config, field, new Set())
  return layers.reduce<List<string>>((previous, value) => {
    if (value === '$unset') return List()
    if (List.isList(value)) {
      return stringList(value).reduce((params, entry, index) => params.set(index, entry), previous)
    }
    return typeof value === 'string' ? List([value]) : previous
  }, List()).toArray()
}

export function setInheritance(config: Config, field: Path, sources: readonly string[]) {
  const path = [...field, '$extends']
  if (!sources.length) return config.deleteIn(path)
  return write(config, path, sources.length === 1 ? sources[0] : sources)
}

export function addInheritance(config: Config, field: Path, source: string) {
  const target = lookupReference(config, source)
  if (!target) throw Error('Choose an existing inheritance source')
  const existing = inheritedSources(config, field)
  if (existing.includes(source)) return config
  const name = field.join('.')
  if (source === name || name.startsWith(source + '.'))
    throw Error('Choose a source that does not contain this object')
  return setInheritance(config, field, [...existing, source])
}

export function adjustInheritance(config: Config, field: Path, index: number, step?: number) {
  const values = List(inheritedSources(config, field))
  const value = values.get(index)
  if (value === undefined) return config
  if (step == null) return setInheritance(config, field, values.delete(index).toArray())
  const next = index + step
  if (next < 0 || next >= values.size) return config
  return setInheritance(config, field, values.set(index, values.get(next)!).set(next, value).toArray())
}

export function addDefinition(config: Config, name: string, field?: Path) {
  if (!name || name.includes('.') || ['constructor', '__proto__'].includes(name))
    throw Error('Choose a definition name without dots')
  const root = config.get('templates')
  if (root != null && !OrderedMap.isOrderedMap(root))
    throw Error('The templates section needs to be a mapping')
  const path = ['templates', name]
  if (config.hasIn(path)) throw Error('A definition with that name already exists')
  const source = field ? config.getIn(field) : undefined
  return write(config, path, source ?? {})
}

export function concatOperand(kind: string, value: string) {
  if (kind === 'text') return JSON.stringify(value)
  const reference = value.trim()
  if (!reference || /[\s,()"']/.test(reference))
    throw Error('Choose a property path as the reference')
  return reference
}

export function concatExpression(first: string, second: string) {
  return `$concat(${first}, ${second})`
}
