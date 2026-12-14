import points from 'ergogen/src/points.js'
import prepare from 'ergogen/src/prepare.js'
import units from 'ergogen/src/units.js'
import { keyPath, type Config, type Key } from '../models/design'
import { transformKey } from '../models/edit'
import { ordered, write } from '../models/tree'

type Target = Readonly<Pick<Key, 'name' | 'x' | 'y' | 'r'>>
type EffectivePoint = ReturnType<typeof points.parse>[string] & {
  meta: Pick<Key, 'row' | 'width' | 'height'> & { col: { name: string }, adjust?: unknown }
}

const tolerance = 0.0002

function evaluated(config: Config) {
  const prepared = prepare.concat(prepare.parameterize(prepare.inherit(prepare.unnest(config.toJS()))))
  return points.parse(prepared.points, units.parse(prepared)) as Record<string, EffectivePoint>
}

function currentKey(name: string, { x, y, r, meta }: EffectivePoint): Key {
  return {
    name, x, y, r,
    zone: meta.zone.name, column: meta.col.name, row: meta.row,
    width: meta.width, height: meta.height, mirrored: !!meta.mirrored,
  }
}

function measure(config: Config, targets: readonly Target[]) {
  const rendered = evaluated(config)
  return targets.map(target => {
    const point = Object.hasOwn(rendered, target.name) ? rendered[target.name] : undefined
    if (!point) throw Error(`Selected point "${target.name}" is no longer visible.`)
    return { target, key: currentKey(target.name, point), adjust: point.meta.adjust }
  })
}

function needsCorrection({ key, target }: ReturnType<typeof measure>[number]) {
  return Math.max(Math.abs(key.x - target.x), Math.abs(key.y - target.y), Math.abs(key.r - target.r)) > tolerance
}

function correct(config: Config, { key, target, adjust }: ReturnType<typeof measure>[number]) {
  const withAdjust = adjust === undefined ? config : write(config, [...keyPath(key), 'adjust'], adjust)
  return transformKey(withAdjust, key, target)
}

export async function constrain(config: object, targets: readonly Target[]): Promise<object> {
  if (!targets.length) return config
  if (targets.some(({ x, y, r }) => ![x, y, r].every(Number.isFinite)))
    throw Error('Selected point positions and rotations must be finite.')
  const original = ordered(prepare.unnest(config)) as Config
  let corrected = original
  const measured = measure(original, targets)
  const passes = new Set(measured.map(({ key }) => key.zone)).size + 1
  let pending = measured.filter(needsCorrection)
  for (let pass = 0; pending.length && pass < passes; pass++) {
    corrected = pending.reduce(correct, corrected)
    pending = measure(corrected, targets).filter(needsCorrection)
  }
  if (pending.length) throw Error(`Could not match the intended position and rotation of "${pending[0].key.name}".`)
  return corrected === original ? config : corrected.toJS()
}
