import { List, OrderedMap } from 'immutable'
import type { Path } from './tree'

export type AnchorKind = 'step' | 'sequence' | 'average' | 'intersect'

export function anchorField(path: Path) {
  return ['points', 'pcbs', 'outlines'].includes(String(path[0])) &&
    ['anchor', 'adjust'].includes(String(path.at(-1))) && !path.includes('params')
}

export function anchorStep(value: unknown): OrderedMap<string, unknown> {
  if (OrderedMap.isOrderedMap(value)) return value as OrderedMap<string, unknown>
  if (typeof value === 'string' || List.isList(value))
    return OrderedMap<string, unknown>().set('ref', value)
  return OrderedMap<string, unknown>()
}

export function anchorKind(value: unknown): AnchorKind {
  if (List.isList(value)) return 'sequence'
  const aggregate = anchorStep(value).get('aggregate')
  if (!OrderedMap.isOrderedMap(aggregate)) return 'step'
  return aggregate.get('method') === 'intersect' ? 'intersect' : 'average'
}

function defaultPart(name: string) {
  return name ? anchorStep(name) : anchorStep(undefined)
}

function aggregateParts(value: unknown, names: List<string>) {
  const step = anchorStep(value)
  const current = step.getIn(['aggregate', 'parts'])
  if (List.isList(current)) return current
  const ref = step.get('ref')
  const alternatives = names.filter((name) => name !== ref)
  const first = ref === undefined ? defaultPart(names.first() ?? '') : anchorStep(ref)
  return List([first, defaultPart(alternatives.get(ref === undefined ? 1 : 0) ?? '')])
}

export function withAnchorKind(value: unknown, kind: AnchorKind, names: List<string>) {
  const current = anchorKind(value)
  if (current === kind) return value
  if (kind === 'sequence') return List([anchorStep(value)])
  if (kind === 'step') return anchorStep(undefined).set('ref', value)
  const parts = aggregateParts(value, names)
  const applicable = kind === 'intersect'
    ? parts.concat(names.take(2).map(defaultPart), [anchorStep(undefined), anchorStep(undefined)]).take(2)
    : parts
  return anchorStep(value).delete('ref').set('aggregate', OrderedMap({ method: kind, parts: applicable }))
}

export function anchorParts(value: unknown): List<unknown> {
  return List.isList(value) ? value : List()
}

export function swapPart(parts: List<unknown>, from: number, offset: number) {
  const to = from + offset
  if (to < 0 || to >= parts.size) return parts
  return parts.set(from, parts.get(to)).set(to, parts.get(from))
}

export function anchorShift(value: unknown) {
  return List.isList(value) ? value : List([value ?? 0, value ?? 0])
}

export function affectedAxes(value: unknown) {
  const raw = anchorStep(value).get('affect')
  const axes = List.isList(raw) ? raw.join('') : String(raw ?? 'xyr')
  return ['x', 'y', 'r'].filter(axis => axes.includes(axis)).join('')
}

export function withAffectedAxes(value: unknown, axes: string) {
  const step = anchorStep(value)
  const selected = List([...new Set(axes)])
  return selected.size === 3 ? step.delete('affect') : step.set('affect', selected)
}
