import { Record } from 'immutable'
import type {
  ChangeEvent,
  Dispatch,
  KeyboardEvent,
  MouseEvent,
  PointerEvent,
  SetStateAction,
} from 'react'
import { editableKeys, type Board, type Key } from '../models/design'
import { snapDelta, type SnapGrid } from '../models/grid'
import { add, rotate } from '../models/shapes'
import {
  corners,
  keysFrame,
  mergeFrames,
  moveKey,
  padFrame,
  resizeKey,
  rotateKey,
  type Corner,
  type Frame,
  type GeometryChange,
  type Vector,
} from '../models/transform'

type PointerOrigin = Readonly<{ screen: Vector; world: Vector; scale: number }>
type Drag = Readonly<{ pointerId: number; origin: PointerOrigin }>
type PanDrag = Drag & Readonly<{ kind: 'pan'; offset: Vector }>
type ResizeGroup = Frame & Readonly<{ minWidth: number; minHeight: number }>
type KeyDrag = Drag &
  Readonly<{
    key: Key
    preview?: GeometryChange
    moving?: boolean
  }> &
  (
    | Readonly<{ kind: 'move' }>
    | Readonly<{ kind: 'rotate'; pivot?: Vector }>
    | Readonly<{
        kind: 'resize'
        corner: Corner
        group?: ResizeGroup
      }>
  )
type KeyTap = Readonly<{ key: Key; screen: Vector; pointerId: number }>
type LastTap = Readonly<{ name: string; screen: Vector; count: number }>
export type KeyIntent = 'select' | 'enter'
type ViewportState = {
  frame?: Frame
  offset: Vector
  zoom: number
  mode: 'select' | 'pan'
  grid: boolean
  showOutlines: boolean
  outline: string
  drag?: PanDrag | KeyDrag
  tap?: KeyTap
  lastTap?: LastTap
}

const zero = { x: 0, y: 0 }
const createViewport = Record<ViewportState>({
  frame: undefined,
  offset: zero,
  zoom: 1,
  mode: 'select',
  grid: true,
  showOutlines: false,
  outline: '',
  drag: undefined,
  tap: undefined,
  lastTap: undefined,
})

export type Viewport = ReturnType<typeof createViewport>
export const initialViewport: Viewport = createViewport()

function distance(first: Vector, second: Vector) {
  return Math.hypot(first.x - second.x, first.y - second.y)
}

function tapIntent(current: LastTap, last?: LastTap): KeyIntent | undefined {
  if (current.count === 1) return 'select'
  if (
    !last ||
    last.name !== current.name ||
    last.count + 1 !== current.count ||
    distance(last.screen, current.screen) >= 5
  )
    return
  return current.count % 2 === 0 ? 'enter' : 'select'
}

function canvasTarget(
  event: PointerEvent<SVGSVGElement> | KeyboardEvent<SVGSVGElement>,
) {
  const target = (event.target as Element).closest<SVGElement>(
    '[data-key], [data-handle-key]',
  )
  return target?.dataset.key ?? target?.dataset.handleKey
}

function pointerOrigin(
  svg: SVGSVGElement,
  clientX: number,
  clientY: number,
): PointerOrigin | undefined {
  const matrix = svg.getScreenCTM()
  if (!matrix) return
  const scale = Math.hypot(matrix.a, matrix.b)
  if (!scale) return
  const screen = { x: clientX, y: clientY }
  const point = new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse())
  return { screen, world: { x: point.x, y: -point.y }, scale }
}

function pointerDelta(
  event: PointerEvent<SVGSVGElement>,
  origin: PointerOrigin,
): Vector {
  return {
    x: (event.clientX - origin.screen.x) / origin.scale,
    y: (origin.screen.y - event.clientY) / origin.scale,
  }
}

function panOffset(drag: PanDrag, delta: Vector): Vector {
  return { x: drag.offset.x - delta.x, y: drag.offset.y - delta.y }
}

function keyDrag(
  event: PointerEvent<SVGSVGElement>,
  origin: PointerOrigin,
  key: Key,
): KeyDrag {
  const drag = { pointerId: event.pointerId, origin, key }
  const target = event.target as Element
  const handle = target.closest<SVGElement>('[data-handle]')?.dataset.handle
  const bounds = target.closest<SVGElement>('[data-group-handles]')?.dataset
  if (handle === 'rotate') {
    const pivot = bounds && {
      x: Number(bounds.pivotX),
      y: Number(bounds.pivotY),
    }
    return { ...drag, kind: 'rotate', pivot }
  }
  if (handle && Object.hasOwn(corners, handle)) {
    const group = bounds && {
      x: Number(bounds.pivotX),
      y: Number(bounds.pivotY),
      width: Number(bounds.groupWidth),
      height: Number(bounds.groupHeight),
      minWidth: Number(bounds.minWidth),
      minHeight: Number(bounds.minHeight),
    }
    return { ...drag, kind: 'resize', corner: handle as Corner, group }
  }
  return { ...drag, kind: 'move' }
}

function movedEnough(delta: Vector, origin: PointerOrigin) {
  return Math.hypot(delta.x, delta.y) * origin.scale >= 2
}

function resizeDrag(
  drag: Extract<KeyDrag, { kind: 'resize' }>,
  delta: Vector,
  settings?: SnapGrid,
) {
  const { key, corner, group } = drag
  const base = group
    ? { ...key, width: group.minWidth, height: group.minHeight, r: 0 }
    : key
  const frame = group ?? key
  const sign = corners[corner]
  const offset = rotate(
    { x: (sign.x * frame.width) / 2, y: (sign.y * frame.height) / 2 },
    base.r,
  )
  const movement = snappedMovement(add(frame, offset), delta, settings)
  if (!movement) return
  const change = resizeKey(base, movement, corner)
  return {
    ...change,
    width: key.width + change.width! - base.width,
    height: key.height + change.height! - base.height,
  }
}

function dragGeometry(
  drag: KeyDrag,
  delta: Vector,
  settings?: SnapGrid,
): GeometryChange | undefined {
  if (!movedEnough(delta, drag.origin)) return
  if (drag.kind === 'resize') return resizeDrag(drag, delta, settings)
  if (drag.kind === 'move') {
    const movement = snappedMovement(
      settings?.pivot ?? drag.key,
      delta,
      settings,
    )
    return movement && moveKey(drag.key, movement)
  }
  const start = drag.origin.world
  return rotateKey({ ...drag.key, ...drag.pivot }, start, {
    x: start.x + delta.x,
    y: start.y + delta.y,
  })
}

function snappedMovement(anchor: Vector, delta: Vector, settings?: SnapGrid) {
  const movement = snapDelta(anchor, delta, settings)
  if (!settings?.grid.snap || Math.hypot(movement.x, movement.y) >= 0.00005)
    return movement
}

function zoomViewport(
  viewport: Viewport,
  board: Board,
  factor: number,
  pivot?: Vector,
): Viewport {
  const zoom = Math.max(0.3, Math.min(6, viewport.zoom * factor))
  if (!pivot) return viewport.set('zoom', zoom)
  const frame = viewport.frame ?? padFrame(keysFrame(board.keys))
  const ratio = viewport.zoom / zoom
  return viewport.merge({
    zoom,
    offset: {
      x: viewport.offset.x * ratio + (pivot.x - frame.x) * (1 - ratio),
      y: viewport.offset.y * ratio + (pivot.y - frame.y) * (1 - ratio),
    },
  })
}

function outlineFrame(button: Element): Frame | undefined {
  const outline = button
    .closest('.board-canvas')
    ?.querySelector<SVGGraphicsElement>(
      '[data-tool-bounds], [data-board-outline]',
    )
  if (!outline) return
  const { x, y, width, height } = outline.getBBox()
  if (!width && !height) return
  return { x: x + width / 2, y: -y - height / 2, width, height }
}

export function canvasHandlers(
  board: Board,
  viewport: Viewport,
  setViewport: Dispatch<SetStateAction<Viewport>>,
  select: (key: Key | undefined, intent?: KeyIntent) => void,
  transform: (key: Key, change: GeometryChange) => void,
  pick?: (key: Key, intent?: KeyIntent) => void,
  settings?: SnapGrid,
) {
  const editable = editableKeys(board.keys)

  function onPointerDown(event: PointerEvent<SVGSVGElement>) {
    if (viewport.drag || event.button > 1) return
    const svg = event.currentTarget
    const origin = pointerOrigin(svg, event.clientX, event.clientY)
    if (!origin) return
    const pointerId = event.pointerId
    if (viewport.mode === 'pan' || event.button === 1) {
      event.preventDefault()
      svg.setPointerCapture(pointerId)
      setViewport((state) =>
        state.merge({
          tap: undefined,
          lastTap: undefined,
          drag: {
            kind: 'pan',
            pointerId,
            origin,
            offset: state.offset,
          },
        }),
      )
      return
    }
    const name = canvasTarget(event)
    const key = editable.find((key) => key.name === name)
    if (!key) return
    const tap = { key, screen: origin.screen, pointerId }
    if (pick) {
      setViewport((state) => state.set('tap', tap))
      return
    }
    svg.setPointerCapture(pointerId)
    const drag = keyDrag(event, origin, key)
    setViewport((state) =>
      state.merge({
        drag,
        tap: drag.kind === 'move' ? tap : undefined,
        frame: state.frame ?? padFrame(keysFrame(board.keys)),
      }),
    )
  }

  function onPointerMove(event: PointerEvent<SVGSVGElement>) {
    const drag = viewport.drag
    if (!drag || event.pointerId !== drag.pointerId) return
    const delta = pointerDelta(event, drag.origin)
    if (drag.kind === 'pan') {
      setViewport((state) => state.set('offset', panOffset(drag, delta)))
      return
    }
    if (!drag.moving && !movedEnough(delta, drag.origin)) return
    if (!drag.moving && drag.kind === 'move') select(drag.key)
    const preview = dragGeometry(drag, delta, settings)
    setViewport((state) =>
      state.merge({
        drag: { ...drag, moving: true, preview },
        tap: undefined,
        lastTap: undefined,
      }),
    )
  }

  function onPointerUp(event: PointerEvent<SVGSVGElement>) {
    const drag = viewport.drag
    if (!drag || event.pointerId !== drag.pointerId) return
    const delta = pointerDelta(event, drag.origin)
    if (drag.kind === 'pan') {
      setViewport((state) =>
        state.merge({ drag: undefined, offset: panOffset(drag, delta) }),
      )
      return
    }
    const moving = drag.moving || movedEnough(delta, drag.origin)
    setViewport((state) =>
      moving
        ? state.merge({ drag: undefined, tap: undefined, lastTap: undefined })
        : state.set('drag', undefined),
    )
    const change = drag.moving && dragGeometry(drag, delta, settings)
    if (change) transform(drag.key, change)
  }

  function onClick(event: MouseEvent<SVGSVGElement>) {
    const tap = viewport.tap
    if (!tap) return
    const screen = { x: event.clientX, y: event.clientY }
    if (event.altKey || event.shiftKey || distance(tap.screen, screen) >= 3) {
      setViewport((state) =>
        state.merge({ tap: undefined, lastTap: undefined }),
      )
      return
    }
    const current = { name: tap.key.name, count: event.detail || 1, screen }
    setViewport((state) => state.merge({ tap: undefined, lastTap: current }))
    const activate = pick ?? select
    const intent = tapIntent(current, viewport.lastTap)
    if (intent) activate(tap.key, intent)
  }

  function onPointerCancel(event: PointerEvent<SVGSVGElement>) {
    const pointerId = event.pointerId
    setViewport((state) =>
      state.drag?.pointerId === pointerId || state.tap?.pointerId === pointerId
        ? state.merge({ drag: undefined, tap: undefined, lastTap: undefined })
        : state,
    )
  }

  function onLostPointerCapture(event: PointerEvent<SVGSVGElement>) {
    if (viewport.drag?.pointerId === event.pointerId) onPointerCancel(event)
  }

  function onKeyDown(event: KeyboardEvent<SVGSVGElement>) {
    if (event.key === 'Escape' && viewport.drag) {
      event.preventDefault()
      setViewport((state) =>
        state.merge({ drag: undefined, tap: undefined, lastTap: undefined }),
      )
      return
    }
    if (event.key !== 'Enter' && event.key !== ' ') return
    const name = canvasTarget(event)
    const key = editable.find((key) => key.name === name)
    if (!key) return
    event.preventDefault()
    if (pick) pick(key)
    else select(key)
  }

  function wheelRef(svg: SVGSVGElement | null) {
    if (!svg) return
    function onWheel(event: WheelEvent) {
      event.preventDefault()
      if (viewport.drag || !svg) return
      const position = pointerOrigin(svg, event.clientX, event.clientY)
      const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY
      setViewport((state) =>
        zoomViewport(state, board, Math.exp(-delta * 0.0015), position?.world),
      )
    }
    svg.addEventListener('wheel', onWheel, { passive: false })
    return () => svg.removeEventListener('wheel', onWheel)
  }

  function onMode(event: MouseEvent<HTMLButtonElement>) {
    const mode = event.currentTarget.dataset.mode === 'pan' ? 'pan' : 'select'
    setViewport((state) => state.merge({ mode, drag: undefined }))
  }

  function onZoom(event: MouseEvent<HTMLButtonElement>) {
    const factor = Number(event.currentTarget.dataset.factor)
    setViewport((state) => zoomViewport(state, board, factor))
  }

  function fit(button: Element) {
    const keys = keysFrame(board.keys)
    const outline = outlineFrame(button)
    const frame = outline
      ? padFrame(keys ? mergeFrames(keys, outline) : outline)
      : undefined
    setViewport((state) =>
      state.merge({ frame, offset: zero, zoom: 1, drag: undefined }),
    )
  }

  function onFit(event: MouseEvent<HTMLButtonElement>) {
    fit(event.currentTarget)
  }
  function onGrid() {
    setViewport((state) => state.set('grid', !state.grid))
  }

  function onOutlines() {
    setViewport((state) => state.set('showOutlines', !state.showOutlines))
  }

  function onOutline(event: ChangeEvent<HTMLSelectElement>) {
    const outline = event.currentTarget.value
    setViewport((state) => state.set('outline', outline))
  }

  function freezeFrame() {
    setViewport((state) =>
      state.frame ? state : state.set('frame', padFrame(keysFrame(board.keys))),
    )
  }

  return {
    settings,
    mode: (mode: 'select' | 'pan') =>
      setViewport((state) => state.set('mode', mode)),
    zoom: (factor: number) =>
      setViewport((state) => zoomViewport(state, board, factor)),
    fit,
    freezeFrame,
    wheelRef,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onClick,
    onPointerCancel,
    onLostPointerCapture,
    onKeyDown,
    onMode,
    onZoom,
    onFit,
    onGrid,
    onOutlines,
    onOutline,
  }
}

export type CanvasHandlers = ReturnType<typeof canvasHandlers>
