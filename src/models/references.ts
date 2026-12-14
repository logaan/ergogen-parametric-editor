import { List, OrderedMap, type Set } from 'immutable'
import type { Board, Config } from './design'
import type { Pose } from './points'
import { write, type Path } from './tree'
import { isHidden, keyHidden } from './visibility'

export type Operation = 'ref' | 'aggregate' | 'orient' | 'shift' | 'rotate' | 'affect' | 'resist' | 'distance' | 'zone rotation'
export type ReferenceTarget = Readonly<{ owner: Path; field: Path; operation: Operation }>
export type ReferenceStep = ReferenceTarget & Readonly<{
  start: Pose
  end: Pose
  toward?: Pose
  value: string
}>

export function referenceValue(config: Config, field: Path, resolved?: Config) {
  const raw = config.getIn(field)
  const inherited = resolved?.getIn(field)
  return OrderedMap.isOrderedMap(raw) && OrderedMap.isOrderedMap(inherited)
    ? inherited.merge(raw) : raw ?? inherited
}

export function referenceSource(config: Config, resolved?: Config, target?: ReferenceTarget) {
  if (!target || !resolved) return config
  const { field } = target
  return field.reduce((source, _, index) => {
    const path = field.slice(0, index + 1)
    const inherited = resolved.getIn(path)
    if (source.hasIn(path) || inherited === undefined) return source
    return List.isList(inherited) || path.length === field.length ? write(source, path, inherited) : source
  }, config)
}

export function visibleReferences(board: Board, hidden: Set<string>, selection: List<Path>) {
  const steps = board.references ?? List<ReferenceStep>()
  if (selection.isEmpty() || steps.isEmpty()) return List<ReferenceStep>()
  const owners = selection.map(path => JSON.stringify(path)).toSet()
  const selected = steps.filter(step => owners.has(JSON.stringify(step.owner)))
  const invisible = board.keys.filter(key => keyHidden(hidden, key, board)).map(key => key.name).toSet()
  const hiddenSources = selected.filter(step => step.operation === 'ref' && invisible.has(step.value))
    .map(step => JSON.stringify(step.owner)).toSet()
  return selected.filter(step =>
    !isHidden(hidden, step.field) && !hiddenSources.has(JSON.stringify(step.owner)),
  )
}

export function badgeText(item: ReferenceStep) {
  return item.operation === 'aggregate' || item.operation === 'ref' ? item.value : item.operation
}

export function labelledSteps(steps: List<ReferenceStep>) {
  return steps.groupBy(item => JSON.stringify([item.field, item.operation]))
    .valueSeq().map(group => group.first()!).toList()
}
