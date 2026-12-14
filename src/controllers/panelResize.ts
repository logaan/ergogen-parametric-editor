import { Record } from 'immutable'
import type {
  Dispatch,
  KeyboardEvent,
  PointerEvent,
  SetStateAction,
} from 'react'

type Side = 'layers' | 'details'

const dragRecord = Record({
  side: 'layers' as Side,
  pointerId: 0,
  startX: 0,
  lastX: 0,
  startWidth: 0,
})

const panelsRecord = Record({
  viewport: 0,
  layers: undefined as number | undefined,
  details: undefined as number | undefined,
  drag: undefined as ReturnType<typeof dragRecord> | undefined,
})

type Panels = ReturnType<typeof panelsRecord>
type SetPanels = Dispatch<SetStateAction<Panels>>
type SeparatorPointer = PointerEvent<HTMLDivElement>
type Range = { width: number; min: number; max: number }

const layerMinimum = 160
const detailsMinimum = 250
const canvasMinimum = 280
const step = 10

function clamp(width: number, min: number, max: number) {
  return Math.max(min, Math.min(width, max))
}

function defaultLayers(viewport: number, detailsVisible: boolean) {
  const responsive = Math.round(viewport * 0.22)
  if (!detailsVisible) return Math.min(242, responsive)
  return viewport >= 1060 ? 242 : clamp(responsive, layerMinimum, 230)
}

function defaultDetails(viewport: number, layersVisible: boolean) {
  if (!layersVisible) return viewport > 900 ? 344 : 292
  if (viewport >= 1060) return 344
  return clamp(Math.round(viewport * 0.29), detailsMinimum, 310)
}

function limits(
  panels: Panels,
  layersVisible: boolean,
  detailsVisible: boolean,
) {
  const { viewport } = panels
  const available = viewport - canvasMinimum
  const layersWidth = clamp(
    panels.layers ?? defaultLayers(viewport, detailsVisible),
    layerMinimum,
    available - (detailsVisible ? detailsMinimum : 0),
  )
  const detailsWidth = clamp(
    panels.details ?? defaultDetails(viewport, layersVisible),
    detailsMinimum,
    available - (layersVisible ? layersWidth : 0),
  )
  return {
    layers: {
      width: layersWidth,
      min: layerMinimum,
      max: Math.max(
        layerMinimum,
        available - (detailsVisible ? detailsWidth : 0),
      ),
    },
    details: {
      width: detailsWidth,
      min: detailsMinimum,
      max: Math.max(
        detailsMinimum,
        available - (layersVisible ? layersWidth : 0),
      ),
    },
  }
}

export function startPanels() {
  return panelsRecord({ viewport: window.innerWidth })
}

export function watchPanels(setPanels: SetPanels) {
  function resize() {
    const viewport = window.innerWidth
    setPanels((current) => current.set('viewport', viewport))
  }
  resize()
  window.addEventListener('resize', resize)
  return () => window.removeEventListener('resize', resize)
}

export function cancelPanelResize(setPanels: SetPanels) {
  setPanels((current) => current.set('drag', undefined))
}

function keyWidth(key: string, range: Range, direction: number) {
  switch (key) {
    case 'ArrowLeft':
      return range.width - direction * step
    case 'ArrowRight':
      return range.width + direction * step
    case 'Home':
      return range.min
    case 'End':
      return range.max
  }
}

export function panelResize(
  panels: Panels,
  setPanels: SetPanels,
  layersVisible: boolean,
  detailsVisible: boolean,
) {
  const ranges = limits(panels, layersVisible, detailsVisible)

  function resizeSide(side: Side, direction: number) {
    function onPointerDown(event: SeparatorPointer) {
      if (event.button !== 0 || !event.isPrimary) return
      const { clientX, pointerId } = event
      event.preventDefault()
      event.currentTarget.setPointerCapture(pointerId)
      const drag = dragRecord({
        side,
        pointerId,
        startX: clientX,
        lastX: clientX,
        startWidth: ranges[side].width,
      })
      setPanels((current) => current.set('drag', drag))
    }

    function onPointerMove(event: SeparatorPointer) {
      const { clientX, pointerId } = event
      if (!event.currentTarget.hasPointerCapture(pointerId)) return
      setPanels((current) => {
        const { drag } = current
        if (drag?.pointerId !== pointerId || drag.side !== side) return current
        if (drag.lastX === clientX) return current
        const { min, max, width } = limits(
          current,
          layersVisible,
          detailsVisible,
        )[side]
        const nextWidth = clamp(
          Math.round(drag.startWidth + direction * (clientX - drag.startX)),
          min,
          max,
        )
        const next = current.set('drag', drag.set('lastX', clientX))
        return nextWidth === width ? next : next.set(side, nextWidth)
      })
    }

    function finish(event: SeparatorPointer) {
      const { pointerId } = event
      setPanels((current) =>
        current.drag?.pointerId === pointerId && current.drag.side === side
          ? current.set('drag', undefined)
          : current,
      )
    }

    function onPointerUp(event: SeparatorPointer) {
      onPointerMove(event)
      finish(event)
    }

    function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
      const nextWidth = keyWidth(event.key, ranges[side], direction)
      if (nextWidth === undefined) return
      event.preventDefault()
      event.stopPropagation()
      setPanels((current) => {
        const range = limits(current, layersVisible, detailsVisible)[side]
        const width = clamp(
          keyWidth(event.key, range, direction)!,
          range.min,
          range.max,
        )
        return width === range.width ? current : current.set(side, width)
      })
    }

    function onDoubleClick() {
      setPanels((current) => current.set(side, undefined))
    }

    return {
      ...ranges[side],
      handlers: {
        onPointerDown,
        onPointerMove,
        onPointerUp,
        onPointerCancel: finish,
        onLostPointerCapture: finish,
        onKeyDown,
        onDoubleClick,
      },
    }
  }

  return {
    layers: resizeSide('layers', 1),
    details: resizeSide('details', -1),
  }
}

export type PanelResize = ReturnType<typeof panelResize>['layers']
