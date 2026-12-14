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
type KeyDrag = Drag &
  Readonly<{
    key: Key
    preview?: GeometryChange
  }> &
  (
    | Readonly<{ kind: 'move' | 'rotate' }>
    | Readonly<{ kind: 'resize'; corner: Corner }>
  )
type ViewportState = {
  frame?: Frame
  offset: Vector
  zoom: number
  mode: 'select' | 'pan'
  grid: boolean
  showOutlines: boolean
  outline: string
  drag?: PanDrag | KeyDrag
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
})

export type Viewport = ReturnType<typeof createViewport>
export const initialViewport: Viewport = createViewport()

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
  const handle = (event.target as Element).closest<SVGElement>('[data-handle]')
    ?.dataset.handle
  if (handle === 'rotate') return { ...drag, kind: 'rotate' }
  if (handle && Object.hasOwn(corners, handle))
    return { ...drag, kind: 'resize', corner: handle as Corner }
  return { ...drag, kind: 'move' }
}

function dragGeometry(
  drag: KeyDrag,
  delta: Vector,
  settings?: SnapGrid,
): GeometryChange | undefined {
  if (Math.hypot(delta.x, delta.y) * drag.origin.scale < 2) return
  if (drag.kind === 'resize') {
    const { key, corner } = drag
    const sign = corners[corner]
    const offset = rotate({ x: sign.x * key.width / 2, y: sign.y * key.height / 2 }, key.r)
    const movement = snappedMovement(add(key, offset), delta, settings)
    return movement && resizeKey(key, movement, corner)
  }
  if (drag.kind === 'move') {
    const movement = snappedMovement(settings?.pivot ?? drag.key, delta, settings)
    return movement && moveKey(drag.key, movement)
  }
  const start = drag.origin.world
  return rotateKey(drag.key, start, {
    x: start.x + delta.x,
    y: start.y + delta.y,
  })
}

function snappedMovement(anchor: Vector, delta: Vector, settings?: SnapGrid) {
  const movement = snapDelta(anchor, delta, settings)
  if (!settings?.grid.snap || Math.hypot(movement.x, movement.y) >= 0.00005) return movement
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
  select: (key: Key | undefined) => void,
  transform: (key: Key, change: GeometryChange) => void,
  pick?: (key: Key) => void,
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
        state.set('drag', {
          kind: 'pan',
          pointerId,
          origin,
          offset: state.offset,
        }),
      )
      return
    }
    const name = canvasTarget(event)
    const key = editable.find((key) => key.name === name)
    if (pick) {
      if (key) pick(key)
      return
    }
    select(key)
    if (!key) return
    svg.setPointerCapture(pointerId)
    const drag = keyDrag(event, origin, key)
    setViewport((state) =>
      state.merge({
        drag,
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
    const preview = dragGeometry(drag, delta, settings)
    setViewport((state) => state.set('drag', { ...drag, preview }))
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
    setViewport((state) => state.set('drag', undefined))
    const change = dragGeometry(drag, delta, settings)
    if (change) transform(drag.key, change)
  }

  function onPointerCancel(event: PointerEvent<SVGSVGElement>) {
    const pointerId = event.pointerId
    setViewport((state) =>
      state.drag?.pointerId === pointerId
        ? state.set('drag', undefined)
        : state,
    )
  }

  function onKeyDown(event: KeyboardEvent<SVGSVGElement>) {
    if (event.key === 'Escape') {
      setViewport((state) => state.set('drag', undefined))
      if (!viewport.drag && !pick) select(undefined)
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
    onPointerCancel,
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
