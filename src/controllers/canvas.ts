import { selectionMode } from './selectionInput'
import { Record } from 'immutable'
import type {
  Dispatch,
  KeyboardEvent,
  MouseEvent,
  PointerEvent,
  SetStateAction,
} from 'react'
import { editableKeys, type Board, type Key } from '../models/design'
import { snapDelta, type SnapGrid } from '../models/grid'
import { add, rotate } from '../models/shapes'
import { boardMatrix, worldPoint, type ScreenInverse } from './canvasPosition'
import {
  corners,
  coverZoom,
  keysFrame,
  moveKey,
  padFrame,
  resizeKey,
  rotateKey,
  type Corner,
  type Frame,
  type GeometryChange,
  type Vector,
} from '../models/transform'

type PointerOrigin = Readonly<{
  screen: Vector
  world: Vector
  scale: number
  inverse: ScreenInverse
}>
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
  flipped: boolean
  mode: 'select' | 'pan'
  grid: boolean
  gestureScale?: number
  drag?: PanDrag | KeyDrag
  tap?: KeyTap
  lastTap?: LastTap
}

const zero = { x: 0, y: 0 }
const createViewport = Record<ViewportState>({
  frame: undefined,
  offset: zero,
  zoom: 1,
  flipped: false,
  mode: 'select',
  grid: true,
  gestureScale: undefined,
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
  matrix: DOMMatrix | null | undefined,
  clientX: number,
  clientY: number,
): PointerOrigin | undefined {
  if (!matrix) return
  const scale = Math.hypot(matrix.a, matrix.b)
  if (!scale) return
  const screen = { x: clientX, y: clientY }
  const inverse = matrix.inverse()
  const world = worldPoint(inverse, clientX, clientY)
  if (world) return { screen, world, scale, inverse }
}

function pointerDelta(
  event: PointerEvent<SVGSVGElement>,
  drag: PanDrag | KeyDrag,
  flipped: boolean,
): Vector {
  const { origin } = drag
  if (drag.kind !== 'pan') {
    const point = worldPoint(origin.inverse, event.clientX, event.clientY)
    if (!point) return zero
    return { x: point.x - origin.world.x, y: point.y - origin.world.y }
  }
  return {
    x: ((event.clientX - origin.screen.x) / origin.scale) * horizontalSign(flipped),
    y: (origin.screen.y - event.clientY) / origin.scale,
  }
}

function horizontalSign(flipped: boolean) {
  return flipped ? -1 : 1
}

function panOffset(drag: PanDrag, delta: Vector): Vector {
  return { x: drag.offset.x - delta.x, y: drag.offset.y - delta.y }
}

function isCorner(handle?: string): handle is Corner {
  return !!handle && Object.hasOwn(corners, handle)
}

function groupPivot(bounds: DOMStringMap): Vector {
  return { x: Number(bounds.pivotX), y: Number(bounds.pivotY) }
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
    return { ...drag, kind: 'rotate', pivot: bounds && groupPivot(bounds) }
  }
  if (isCorner(handle)) {
    const group = bounds && {
      ...groupPivot(bounds),
      width: Number(bounds.groupWidth),
      height: Number(bounds.groupHeight),
      minWidth: Number(bounds.minWidth),
      minHeight: Number(bounds.minHeight),
    }
    return { ...drag, kind: 'resize', corner: handle, group }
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
  requested: number,
  pivot?: Vector,
): Viewport {
  if (Number.isNaN(requested)) return viewport
  const maxZoom = Math.max(6, viewport.zoom)
  const zoom = Math.max(0.3, Math.min(maxZoom, requested))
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

function wheelPixels(event: WheelEvent, svg: SVGSVGElement): Vector {
  if (event.deltaMode === 2) {
    return { x: event.deltaX * svg.clientWidth, y: event.deltaY * svg.clientHeight }
  }
  const units = event.deltaMode === 1 ? 16 : 1
  return { x: event.deltaX * units, y: event.deltaY * units }
}

function wheelZoomFactor(event: WheelEvent, delta: number) {
  const pinch = event.ctrlKey && event.deltaMode === 0 && Math.abs(delta) < 80
  return Math.exp(-delta * (pinch ? 0.01 : 0.0015))
}

function scrollViewport(viewport: Viewport, pixels: Vector, scale: number) {
  return viewport.set('offset', {
    x: viewport.offset.x + (pixels.x / scale) * horizontalSign(viewport.flipped),
    y: viewport.offset.y - pixels.y / scale,
  })
}

function horizontalScroll(delta: Vector, shift: boolean): Vector {
  return shift && !delta.x ? { x: delta.y, y: 0 } : delta
}

type PinchEvent = Event & Readonly<{
  clientX: number
  clientY: number
  scale: number
}>

function sceneFrame(canvas: Element | null): Frame | undefined {
  const scene = canvas?.querySelector<SVGGraphicsElement>('[data-scene-bounds]')
  if (!scene) return
  const { x, y, width, height } = scene.getBBox()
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
  toolDragging = false,
) {
  const editable = editableKeys(board.keys)

  function onPointerDown(event: PointerEvent<SVGSVGElement>) {
    if (viewport.drag || event.button > 1) return
    const svg = event.currentTarget
    const pan = viewport.mode === 'pan' || event.button === 1
    const matrix = pan ? svg.getScreenCTM() : boardMatrix(svg)
    const origin = pointerOrigin(matrix, event.clientX, event.clientY)
    if (!origin) return
    const pointerId = event.pointerId
    if (pan) {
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
    beginKeyInteraction(event, origin)
  }

  function targetKey(event: PointerEvent<SVGSVGElement> | KeyboardEvent<SVGSVGElement>) {
    const name = canvasTarget(event)
    return editable.find((key) => key.name === name)
  }

  function beginKeyInteraction(event: PointerEvent<SVGSVGElement>, origin: PointerOrigin) {
    const { currentTarget: svg, pointerId } = event
    const key = targetKey(event)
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

  function activeDrag(event: PointerEvent<SVGSVGElement>) {
    const { drag } = viewport
    if (drag?.pointerId === event.pointerId) return drag
  }

  function onPointerMove(event: PointerEvent<SVGSVGElement>) {
    const drag = activeDrag(event)
    if (!drag) return
    const delta = pointerDelta(event, drag, viewport.flipped)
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
    const drag = activeDrag(event)
    if (!drag) return
    const delta = pointerDelta(event, drag, viewport.flipped)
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
    if (selectionMode(event) !== 'replace' || distance(tap.screen, screen) >= 3) {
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
    const key = targetKey(event)
    if (!key) return
    event.preventDefault()
    if (pick) pick(key)
    else select(key)
  }

  function wheelRef(svg: SVGSVGElement | null) {
    if (!svg) return
    const drawing = svg

    function onWheel(event: WheelEvent) {
      event.preventDefault()
      if (viewport.drag || toolDragging) return
      const zooming = event.ctrlKey || event.metaKey
      const delta = wheelPixels(event, drawing)
      const position = pointerOrigin(drawing.getScreenCTM(), event.clientX, event.clientY)
      if (!position) return
      const pixels = horizontalScroll(delta, event.shiftKey)
      setViewport((state) => {
        if (state.gestureScale) return state
        return zooming
          ? zoomViewport(state, board, state.zoom * wheelZoomFactor(event, delta.y), position.world)
          : scrollViewport(state, pixels, position.scale)
      })
    }

    function onGestureStart(event: Event) {
      event.preventDefault()
      setViewport((state) => state.set('gestureScale', 1))
    }

    function onGestureChange(event: Event) {
      event.preventDefault()
      if (viewport.drag || toolDragging) return
      const { clientX, clientY, scale } = event as PinchEvent
      if (!Number.isFinite(scale) || scale <= 0) return
      const position = pointerOrigin(drawing.getScreenCTM(), clientX, clientY)
      setViewport((state) =>
        zoomViewport(state, board, state.zoom * (scale / (state.gestureScale ?? 1)), position?.world)
          .set('gestureScale', scale),
      )
    }

    function onGestureEnd(event: Event) {
      event.preventDefault()
      setViewport((state) => state.set('gestureScale', undefined))
    }

    const options = { passive: false }
    drawing.addEventListener('wheel', onWheel, options)
    drawing.addEventListener('gesturestart', onGestureStart, options)
    drawing.addEventListener('gesturechange', onGestureChange, options)
    drawing.addEventListener('gestureend', onGestureEnd, options)
    return () => {
      drawing.removeEventListener('wheel', onWheel)
      drawing.removeEventListener('gesturestart', onGestureStart)
      drawing.removeEventListener('gesturechange', onGestureChange)
      drawing.removeEventListener('gestureend', onGestureEnd)
    }
  }

  function zoom(step: number) {
    setViewport((state) => zoomViewport(state, board, state.zoom + step))
  }

  function onZoom(event: MouseEvent<HTMLButtonElement>) {
    zoom(Number(event.currentTarget.dataset.factor))
  }

  function frameCanvas(target: Element, mode: 'fit' | 'fill') {
    const canvas = target.closest('.board-canvas')
    const bounds = sceneFrame(canvas)
    const frame = bounds && padFrame(bounds)
    const drawing = mode === 'fill' && canvas?.querySelector<SVGSVGElement>('svg.board-drawing')
    const zoom = drawing && frame && bounds
      ? coverZoom(frame, bounds, { width: drawing.clientWidth, height: drawing.clientHeight })
      : 1
    setViewport((state) => state.merge({ frame, offset: zero, zoom, drag: undefined }))
  }

  function onGrid() {
    setViewport((state) => state.set('grid', !state.grid))
  }

  function onFlip() {
    if (toolDragging) return
    setViewport((state) => state.drag ? state : state.set('flipped', !state.flipped))
  }

  function freezeFrame() {
    setViewport((state) =>
      state.frame ? state : state.set('frame', padFrame(keysFrame(board.keys))),
    )
  }

  return {
    settings,
    flipped: viewport.flipped,
    mode: (mode: 'select' | 'pan') =>
      setViewport((state) => state.merge({ mode, drag: undefined })),
    zoom,
    setZoom: (level: number) =>
      setViewport((state) => zoomViewport(state, board, level)),
    fit: (target: Element) => frameCanvas(target, 'fit'),
    fill: (target: Element) => frameCanvas(target, 'fill'),
    freezeFrame,
    wheelRef,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onClick,
    onPointerCancel,
    onLostPointerCapture,
    onKeyDown,
    onZoom,
    onFit: (event: MouseEvent<HTMLButtonElement>) => frameCanvas(event.currentTarget, 'fit'),
    onFill: (event: MouseEvent<HTMLButtonElement>) => frameCanvas(event.currentTarget, 'fill'),
    onGrid,
    onFlip,
  }
}

export type CanvasHandlers = ReturnType<typeof canvasHandlers> & {
  onMode: (event: MouseEvent<HTMLButtonElement>) => void
}
