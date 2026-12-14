import { OrderedMap, Record, type List } from 'immutable'
import type {
  Dispatch,
  FocusEvent,
  KeyboardEvent,
  PointerEvent,
  SetStateAction,
} from 'react'
import {
  arrangeBoards,
  workspaceFrame,
  type Placement,
} from '../models/arrangement'
import { add, around, subtract } from '../models/shapes'
import {
  mergeFrames,
  padFrame,
  type Frame,
  type Vector,
} from '../models/transform'
import { snapPoint, type Grid } from '../models/grid'
import type { Viewport } from './canvas'

type Drag = Readonly<{
  id: string
  pointer: number
  start: Vector
  initial: Placement
  turning: boolean
}>

export const initialArrangement = Record({
  layout: OrderedMap<string, Placement>(),
  drag: undefined as Drag | undefined,
})()
type Arrangement = typeof initialArrangement
type Update<T> = Dispatch<SetStateAction<T>>

function measure(node: SVGGraphicsElement): Frame {
  const geometry = node.querySelectorAll<SVGGraphicsElement>(
    ':scope > .canvas-scene, :scope > .canvas-keys',
  )
  const frames = Array.from(geometry, (group) => group.getBBox())
    .filter((box) => box.width || box.height)
    .map(({ x, y, width, height }) => ({
      x: x + width / 2,
      y: -y - height / 2,
      width,
      height,
    }))
  return frames.length ? frames.reduce(mergeFrames) : padFrame()
}

export function syncArrangement(
  ids: List<string>,
  state: Arrangement,
  update: Update<Arrangement>,
  view: Update<Viewport>,
) {
  const nodes = document.querySelectorAll<SVGGraphicsElement>(
    '[data-board-content]',
  )
  if (!nodes.length) return
  const frames = OrderedMap(
    Array.from(
      nodes,
      (node) => [node.dataset.boardContent!, measure(node)] as const,
    ),
  )
  const layout = arrangeBoards(state.layout, frames, ids)
  const changed =
    layout.size !== state.layout.size || ids.some((id) => !state.layout.has(id))
  update((prev) => prev.merge({ layout, drag: undefined }))
  if (changed && (layout.size > 1 || state.layout.size > 1)) {
    view((prev) =>
      prev.merge({
        frame: padFrame(workspaceFrame(layout)),
        zoom: 1,
        offset: { x: 0, y: 0 },
        drag: undefined,
        tap: undefined,
        lastTap: undefined,
      }),
    )
  }
}

type Pointer = PointerEvent<SVGGElement>
function position(event: Pointer) {
  const matrix = event.currentTarget.ownerSVGElement?.getScreenCTM()
  if (!matrix) return
  const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(
    matrix.inverse(),
  )
  return { x: point.x, y: -point.y }
}

export function placementHandlers(
  id: string,
  state: Arrangement,
  update: Update<Arrangement>,
  grid: Grid,
  freeze: () => void,
) {
  function change(apply: (slot: Placement) => Placement) {
    freeze()
    update((prev) =>
      prev.update('layout', (layout) =>
        layout.update(id, (slot) => slot && apply(slot)),
      ),
    )
  }
  function move(delta: Vector) {
    change((slot) => ({ ...slot, center: add(slot.center, delta) }))
  }
  function rotate(degrees: number) {
    change((slot) => ({ ...slot, angle: slot.angle + degrees }))
  }
  function onPointerDown(event: Pointer) {
    if (event.button !== 0) return
    const start = position(event)
    const initial = state.layout.get(id)
    if (!start || !initial) return
    event.stopPropagation()
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    const turning =
      (event.target as Element).closest('[data-keyboard-handle="rotate"]') !==
      null
    const drag = { id, start, initial, turning, pointer: event.pointerId }
    freeze()
    update((prev) => prev.set('drag', drag))
  }
  function onPointerMove(event: Pointer) {
    const drag = state.drag
    if (!drag || drag.id !== id || drag.pointer !== event.pointerId) return
    const end = position(event)
    if (!end) return
    event.stopPropagation()
    const { initial, start, turning } = drag
    const rotation = initial.angle + around(initial.center, start, end)
    const angle = event.shiftKey ? Math.round(rotation / 15) * 15 : rotation
    const center = snapPoint(add(initial.center, subtract(end, start)), {
      grid,
      angle: 0,
    })
    const slot = turning ? { ...initial, angle } : { ...initial, center }
    update((prev) => prev.set('layout', prev.layout.set(id, slot)))
  }
  function finish(event: Pointer) {
    const pointer = event.pointerId
    update((prev) =>
      prev.drag?.pointer === pointer ? prev.set('drag', undefined) : prev,
    )
  }
  function onBlur(event: FocusEvent<HTMLInputElement>) {
    const input = event.currentTarget
    const value = input.valueAsNumber
    if (!Number.isFinite(value) || value === Number(input.defaultValue)) {
      input.value = input.defaultValue
      return
    }
    const field = input.name
    change((slot) =>
      field === 'angle'
        ? { ...slot, angle: value }
        : { ...slot, center: { ...slot.center, [field]: value } },
    )
  }
  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape')
      event.currentTarget.value = event.currentTarget.defaultValue
    if (event.key === 'Escape' || event.key === 'Enter') {
      event.preventDefault()
      event.currentTarget.blur()
    }
  }
  return {
    pointer: {
      onPointerDown,
      onPointerMove,
      onPointerUp: finish,
      onPointerCancel: finish,
      onLostPointerCapture: finish,
    },
    onBlur,
    onKeyDown,
    move,
    rotate,
    reset: () => change((slot) => ({ ...slot, center: slot.home, angle: 0 })),
  }
}
