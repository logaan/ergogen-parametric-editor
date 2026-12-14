import { OrderedMap, type List } from 'immutable'
import { add, subtract, rotate } from './shapes'
import { mergeFrames, type Frame, type Vector } from './transform'

export type Placement = Readonly<{
  frame: Frame
  center: Vector
  home: Vector
  angle: number
}>
export type Layout = OrderedMap<string, Placement>

export function boardPose({ center, frame, angle }: Placement) {
  return { ...subtract(center, rotate(frame, angle)), r: angle }
}

export function toWorkspace(point: Vector, placement?: Placement) {
  if (!placement) return point
  return add(boardPose(placement), rotate(point, placement.angle))
}

function bounds({ frame, center, angle }: Placement): Frame {
  const x = rotate({ x: frame.width, y: 0 }, angle)
  const y = rotate({ x: 0, y: frame.height }, angle)
  return {
    ...center,
    width: Math.abs(x.x) + Math.abs(y.x),
    height: Math.abs(x.y) + Math.abs(y.y),
  }
}

export function workspaceFrame(layout: Layout) {
  return layout.reduce<Frame | undefined>((result, board) => {
    const box = bounds(board)
    return result ? mergeFrames(result, box) : box
  }, undefined)
}

function resizeFrame(slot: Placement, frame: Frame): Placement {
  const delta = subtract(frame, slot.frame)
  if (
    !delta.x &&
    !delta.y &&
    frame.width === slot.frame.width &&
    frame.height === slot.frame.height
  )
    return slot
  return {
    ...slot,
    frame,
    home: add(slot.home, delta),
    center: toWorkspace(frame, slot),
  }
}

export function arrangeBoards(
  previous: Layout,
  frames: OrderedMap<string, Frame>,
  ids: List<string>,
) {
  const kept = previous.filter((_, id) => ids.includes(id))
  const resized = kept.map((slot, id) =>
    resizeFrame(slot, frames.get(id, slot.frame)),
  )
  return ids.reduce((layout, id) => {
    const frame = frames.get(id)
    if (!frame || layout.has(id)) return layout
    const above = workspaceFrame(layout)
    const center = above
      ? { x: above.x, y: above.y - (above.height + frame.height) / 2 - 24 }
      : { x: frame.x, y: frame.y }
    return layout.set(id, { frame, center, home: center, angle: 0 })
  }, resized)
}
