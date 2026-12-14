import { OrderedMap } from 'immutable'
import type { Config } from './design'
import { normalize, score } from './fuzzy'
import { stockUnits } from './preprocess'
import { entries, type Path } from './tree'

const measurements = new Set([
  'width', 'height', 'spread', 'padding', 'stagger', 'splay', 'autobind', 'bind',
  'shift', 'origin', 'orient', 'rotate', 'distance', 'mirror', 'size', 'corner',
  'bevel', 'radius', 'concavity', 'fillet', 'expand', 'scale', 'joints', 'accuracy', 'extrude',
])

export function expressionField(field: Path, value: unknown) {
  if (field[0] === 'meta') return false
  if (field[0] === 'units' || field[0] === 'variables') return true
  const key = typeof field.at(-1) === 'number' ? field.at(-2) : field.at(-1)
  return typeof value === 'number' || measurements.has(String(key))
}

export function expressionNames(config: Config, units: OrderedMap<string, number>, query: string) {
  const definitions = [...entries(config.get('units')), ...entries(config.get('variables'))]
  const names = OrderedMap<string, unknown>(definitions.map(([key, value]) => [String(key), value]))
    .merge(OrderedMap(stockUnits)).merge(units)
  const needle = normalize(query)
  return names.entrySeq().toList()
    .map(([name, value]) => ({ name, value: String(value), rank: name === query ? -1 : score(needle, normalize(name)) }))
    .filter(item => Number.isFinite(item.rank))
    .sortBy(item => item.rank)
}

export function expressionQuery(value: string, caret: number) {
  const match = /@([\p{L}\p{N}_$]*)$/u.exec(value.slice(0, caret))
  if (match) return { start: match.index, end: caret, query: match[1] }
}
