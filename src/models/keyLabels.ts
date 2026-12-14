import { List, Map, Set } from 'immutable'
import { isKeySwitch } from './keycapDimensions'
import type { Pcb, PcbFootprint } from './pcb'

type Owner = string | number
type NetUse = Readonly<{ name: string; owner: Owner }>

function labelNet(name?: string) {
  if (!name) return false
  const ground = /(?:^|[_. /-])(?:[adp]?gnd|gndref|ground)(?:$|[_. /-])/i
  const placeholder =
    /^(?:switch[-_ ]?(?:from|to)|nc|n\/c|unconnected|undefined|null)$/i
  return !ground.test(name) && !placeholder.test(name) && !name.includes('{{')
}

export function pointNetLabels(
  points: Readonly<Record<string, { meta: { key_net?: unknown } }>>,
) {
  const nets = Map(points).map(({ meta }) =>
    typeof meta.key_net === 'string' ? meta.key_net.trim() : '',
  )
  const counts = nets.countBy((net) => net)
  return nets.filter((net) => labelNet(net) && counts.get(net) === 1)
}

function switchNets(footprint: PcbFootprint) {
  return Set(
    footprint.pads
      .filter(
        ({ number }) =>
          number === undefined || number === '1' || number === '2',
      )
      .map(({ net }) => net?.trim())
      .filter((net): net is string => !!net && labelNet(net)),
  ).sort()
}

function byName(uses: List<NetUse>) {
  return uses
    .groupBy(({ name }) => name)
    .map((matches) => matches.map(({ owner }) => owner).toSet().size)
}

function labelsOnBoard(board: Pcb) {
  const switches = List(board.footprints)
    .filter(({ what }) => isKeySwitch(what))
    .map((footprint, index) => ({
      point: footprint.pointName,
      owner: footprint.pointName ?? index,
      nets: switchNets(footprint),
    }))
  const singles = byName(
    switches.flatMap(({ nets, owner }) =>
      nets.map((name) => ({ name, owner })),
    ),
  )
  const pairs = byName(
    switches.flatMap(({ nets, owner }) =>
      nets.size === 2 ? [{ name: JSON.stringify(nets.toArray()), owner }] : [],
    ),
  )
  return switches.flatMap(({ point, nets }) => {
    if (!point) return []
    const single = nets
      .filter((net) => singles.get(net) === 1)
      .minBy((net) => net.length)
    if (single) return [{ point, label: single }]
    if (pairs.get(JSON.stringify(nets.toArray())) !== 1) return []
    return [{ point, label: nets.join(' / ') }]
  })
}

export function keyLabels(pcbs: readonly Pcb[]): Map<string, string> {
  return List(pcbs)
    .flatMap(labelsOnBoard)
    .groupBy(({ point }) => point)
    .reduce((labels, candidates, point) => {
      const values = candidates.map(({ label }) => label).toSet()
      return values.size === 1 ? labels.set(point, values.first()!) : labels
    }, Map<string, string>())
}
