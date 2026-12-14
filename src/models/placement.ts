import { List, OrderedMap } from 'immutable'
import type { Config } from './design'
import { isFootprintPath } from './pcb'
import type { Path } from './tree'

export type Position = Readonly<{ x: number; y: number; r: number; name?: string }>
export type MatchPreview = Readonly<{
  path: Path
  positions: List<Position>
  fields: List<string>
  error: string
}>

export const filterFields = [
  'meta.name',
  'meta.tags',
  'meta.zone.name',
  'meta.col.name',
  'meta.row',
  'meta.mirrored',
  'meta.row_net',
  'meta.column_net',
  'meta.key_net',
  'x',
  'y',
  'r',
]

export function canPlace(path: Path) {
  if (path[0] === 'outlines') return path.length === 3
  return path.length === 4 && isFootprintPath(path)
}

export function placementField(path: Path) {
  return path.at(-1) === 'where' && canPlace(path.slice(0, -1))
}

export function anchorValue(value: unknown): boolean {
  if (OrderedMap.isOrderedMap(value)) return true
  return List.isList(value) && value.some(anchorValue)
}

export function placementKind(value: unknown) {
  if (value === undefined) return 'default'
  if (value === true) return 'all'
  if (value === false) return 'none'
  if (anchorValue(value)) return 'anchor'
  return List.isList(value) ? 'group' : 'rule'
}

export function initialPlacement(kind: string, first: string) {
  const choices: Record<string, unknown> = {
    all: true,
    none: false,
    rule: first,
    group: [first],
    anchor: {},
  }
  return Object.hasOwn(choices, kind) ? choices[kind] : undefined
}

export type Match = Readonly<{
  fields: string
  value: string
  negative: boolean
  regex: boolean
  flags: string
}>

export function matchFrom(expression: unknown): Match {
  const string = typeof expression === 'string' ? expression : ''
  const tokens = string.split(/\s+/)
  const explicit = tokens[1] === '~'
  const fields = explicit ? tokens[0] : ''
  const value = tokens[0] === '~' || explicit
    ? tokens.slice(explicit ? 2 : 1).join(' ')
    : string
  const negative = value.startsWith('-')
  const term = negative ? value.slice(1) : value
  const end = term.lastIndexOf('/')
  const regex = term.startsWith('/') && end > 0
  return { fields, negative, regex, value: regex ? term.slice(1, end) : term, flags: regex ? term.slice(end + 1) : '' }
}

export function matchText(match: Match) {
  const fields = match.fields.split(',').map((item) => item.trim()).filter(Boolean)
  const prefix = fields.length ? fields.join(',') + ' ~ ' : ''
  const value = match.regex ? '/' + match.value + '/' + match.flags : match.value
  return prefix + (match.negative ? '-' : '') + value
}

export function previewSource(path: Path, config: Config, enabled: boolean) {
  if (enabled && canPlace(path)) return { path, config }
  return null
}

export type PreviewSource = NonNullable<ReturnType<typeof previewSource>>
