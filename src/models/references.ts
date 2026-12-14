import { List, Map, OrderedMap, type Set } from 'immutable'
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

export function visibleReferences(board: Board, hidden: Set<string>, path: Path) {
  const steps = board.references ?? List<ReferenceStep>()
  const area = path[0] ?? 'points'
  const invisible = board.keys.filter(key => keyHidden(hidden, key, board)).map(key => key.name).toSet()
  const hiddenSources = steps.filter(step => step.operation === 'ref' && invisible.has(step.value))
    .map(step => JSON.stringify(step.owner)).toSet()
  return steps.filter(step => {
    if (area !== step.owner[0] || isHidden(hidden, step.field)) return false
    if (hiddenSources.has(JSON.stringify(step.owner))) return false
    return area === 'points' || path.every((name, index) => step.owner[index] === name)
  })
}

type Badge = Readonly<{ x: number; y: number; width: number }>

function overlaps(a: Badge, b: Badge) {
  return Math.abs(a.x - b.x) < (a.width + b.width) / 2 + 0.6 && Math.abs(a.y - b.y) < 4.3
}

function placeBadge(item: ReferenceStep, width: number, taken: List<Badge>) {
  const x = (item.start.x + item.end.x) / 2
  const y = (item.start.y + item.end.y) / 2
  const options = [2, 8, 15].flatMap(offset =>
    [0, 5.5, -5.5, 10, -10, 14.5, -14.5].flatMap(dy =>
      [1, -1].map(sign => ({ x: x + sign * (width / 2 + offset), y: y + dy, width }))))
  return options.find(candidate => !taken.some(box => overlaps(candidate, box))) ?? options[0]
}

export function badgeText(item: ReferenceStep) {
  return item.operation === 'aggregate' ? item.value : item.operation
}

export function referenceBadges(board: Board, steps: List<ReferenceStep>) {
  const keys = board.keys.map(key => ({ x: key.x, y: key.y, width: key.width * 0.8 }))
  const groups = steps.groupBy(item => JSON.stringify([item.field, item.operation]))
  return groups.reduce((badges, group) => {
    const item = group.first()!
    const width = 2 + badgeText(item).length * 1.24
    const position = placeBadge(item, width, keys.concat(badges.valueSeq()))
    return badges.set(item, position)
  }, Map<ReferenceStep, Badge>())
}
