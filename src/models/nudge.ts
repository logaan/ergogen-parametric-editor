import type { Board, Config, Key } from './design'
import { transformKey } from './edit'
import { groupTransform } from './points'
import { editFootprint, localFootprintChange } from './pcb'
import { editOutline, samePath } from './shapes'
import { editCase } from './shapesCase'
import type { Vector } from './transform'
import type { Path } from './tree'

const zero = { x: 0, y: 0 }
export const directions: Record<string, Vector> = {
  ArrowUp: { x: 0, y: 1 },
  ArrowDown: { x: 0, y: -1 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
}

export function increment(key: string, large: boolean): Vector {
  const amount = large ? 1 : 0.1
  const { x, y } = directions[key]
  return { x: x * amount, y: y * amount }
}

function outlineMove(
  config: Config,
  board: Board,
  path: Path,
  index: number,
  delta: Vector,
) {
  const part = board.shapes.outlines.find((p) => samePath(p.path, path))
  if (!part) return config
  const instance = part.instances[index] ?? part.instances[0]
  return instance
    ? editOutline(config, part, instance, 'move', 0, zero, delta)
    : config
}

function pcbMove(
  config: Config,
  board: Board,
  path: Path,
  index: number,
  delta: Vector,
) {
  const parts = board.pcb
    .find((p) => p.name === path[1])
    ?.footprints.filter((p) => p.group === String(path[3]))
  const pose = parts?.find((p) => p.index === index) ?? parts?.[0]
  return pose
    ? editFootprint(
        config,
        path,
        localFootprintChange(pose, { ...delta, r: 0 }),
      )
    : config
}

export function nudge(
  config: Config,
  board: Board,
  path: Path,
  index: number,
  key: Key | undefined,
  delta: Vector,
) {
  if (!path.length && key)
    return transformKey(config, key, { x: key.x + delta.x, y: key.y + delta.y })
  if (path[0] === 'points')
    return groupTransform(config, board, path, zero, delta, 0).config
  if (path[0] === 'outlines')
    return outlineMove(config, board, path, index, delta)
  if (path[2] === 'footprints')
    return pcbMove(config, board, path, index, delta)
  const part = board.shapes.cases.find((p) => samePath(p.path, path))
  return part ? editCase(config, part, 'move', zero, delta) : config
}
