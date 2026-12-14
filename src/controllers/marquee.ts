import { List } from 'immutable'
import type { PointerEvent } from 'react'
import type { Viewport } from './canvas'
import type { Path, ToolProps } from './tools'
import { editableKeys, keyPath } from '../models/design'
import {
  bounds,
  marqueeDrag,
  overlaps,
  keyHits,
  reviseSelection,
  type MarqueeDrag,
  type SelectionMode,
} from '../models/marquee'
import { groupPath } from '../models/pcb'
import type { Vector } from '../models/transform'

type SvgPointer = PointerEvent<SVGSVGElement>
type Area = 'keys' | 'points' | 'outlines' | 'cases' | 'pcbs'
export type MarqueeSelect = (
  paths: List<Path>,
  modifier?: SelectionMode,
  hits?: List<Path>,
) => void

const candidates = {
  keys: '.board-key[data-key]:not([data-display-only])',
  points: '.board-key[data-key]:not([data-display-only])',
  outlines: '.shape-part[data-shape-index]',
  cases: '.case-part[data-shape-index]',
  pcbs: '.pcb-footprint[data-footprint-group], .pcb-outline[data-pcb-edge]',
}

const otherControls =
  '[data-points-handle], [data-handle-key], [data-choose-outline], [data-shape-handle], [data-rotate-footprint]'

function activeArea(path: Path): Area | undefined {
  const area = String(path[0] ?? 'keys')
  if (Object.hasOwn(candidates, area)) return area as Area
}

function worldPosition(event: SvgPointer): Vector | undefined {
  const matrix = event.currentTarget.getScreenCTM()
  if (!matrix) return
  const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(
    matrix.inverse(),
  )
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return
  return { x: point.x, y: -point.y }
}

function pcbPath(dataset: DOMStringMap, props: ToolProps): Path | undefined {
  const name = props.path[1]
  if (typeof name !== 'string') return
  if (dataset.footprintGroup !== undefined)
    return groupPath(props.config, name, dataset.footprintGroup)
  if (dataset.pcbEdge === undefined) return
  const parent = ['pcbs', name, 'outlines']
  const part = List.isList(props.config.getIn(parent))
    ? Number(dataset.pcbEdge)
    : dataset.pcbEdge
  return [...parent, part]
}

function objectPath(
  area: Area,
  dataset: DOMStringMap,
  props: ToolProps,
): Path | undefined {
  if (area === 'keys' || area === 'points') {
    const key = editableKeys(props.board.keys).find(
      (candidate) => candidate.name === dataset.key,
    )
    if (key) return area === 'keys' ? ['keys', key.name] : keyPath(key)
    return
  }
  if (area === 'pcbs') return pcbPath(dataset, props)
  return props.board.shapes[area][Number(dataset.shapeIndex)]?.path
}

function hitDataset(area: Area, target: Element) {
  if (area === 'outlines' || area === 'cases')
    return target.closest<SVGElement>('[data-shape-kind]')?.dataset
  if (area === 'pcbs')
    return target.closest<SVGElement>(candidates.pcbs)?.dataset
  return target.closest<SVGElement>(candidates[area])?.dataset
}

function pathsWithin(
  area: Area,
  props: ToolProps,
  event: SvgPointer,
  drag: MarqueeDrag,
  end: Vector,
) {
  if (area === 'keys' || area === 'points') {
    const world = bounds(drag.start, end)
    return keyHits(props.board.keys, world).map((key) =>
      area === 'keys' ? ['keys', key.name] : keyPath(key),
    )
  }
  const rectangle = bounds(drag.screen, { x: event.clientX, y: event.clientY })
  return Array.from(
    event.currentTarget.querySelectorAll<SVGElement>(candidates[area]),
  ).flatMap((element) => {
    const box = element.getBoundingClientRect()
    if ((!box.width && !box.height) || !overlaps(rectangle, box)) return []
    const path = objectPath(area, element.dataset, props)
    return path ? [path] : []
  })
}

function canStart(event: SvgPointer, viewport: Viewport, { tool }: ToolProps) {
  return (
    event.button === 0 &&
    viewport.mode !== 'pan' &&
    !viewport.drag &&
    !tool.action &&
    !tool.drag &&
    !tool.marquee
  )
}

function selectionMode(event: SvgPointer): SelectionMode {
  if (event.altKey) return 'remove'
  return event.shiftKey ? 'add' : 'replace'
}

export function marqueeHandlers(
  props: ToolProps,
  viewport: Viewport,
  select: MarqueeSelect,
) {
  const { path, tool, setTool } = props
  const area = activeArea(path)

  function selectPaths(paths: List<Path>, mode: SelectionMode) {
    select(reviseSelection(tool.selection, paths, mode), mode, paths)
  }

  function onPointerDownCapture(event: SvgPointer, outside = false) {
    if (!area || !canStart(event, viewport, props)) return
    const target = event.target as Element
    const picked = outside ? undefined : hitDataset(area, target)
    const hit = picked && objectPath(area, picked, props)
    const mode = selectionMode(event)
    if (hit) {
      if (mode === 'replace') return
      event.stopPropagation()
      selectPaths(List([hit]), mode)
      return
    }
    if (!outside && target.closest(otherControls)) return
    const start = worldPosition(event)
    if (!start) return
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    setTool(
      tool.set('marquee', {
        kind: 'marquee',
        pointer: event.pointerId,
        mode,
        start,
        end: start,
        screen: { x: event.clientX, y: event.clientY },
      } satisfies MarqueeDrag),
    )
  }

  function onPointerMoveCapture(event: SvgPointer) {
    const drag = marqueeDrag(tool.marquee)
    if (drag?.pointer !== event.pointerId) return
    event.stopPropagation()
    const end = worldPosition(event)
    if (end) setTool(tool.set('marquee', { ...drag, end }))
  }

  function onPointerUpCapture(event: SvgPointer) {
    const drag = marqueeDrag(tool.marquee)
    if (!area || drag?.pointer !== event.pointerId) return
    event.stopPropagation()
    setTool(tool.set('marquee', undefined))
    const end = worldPosition(event)
    const moved =
      Math.hypot(
        event.clientX - drag.screen.x,
        event.clientY - drag.screen.y,
      ) >= 3
    if (!moved || !end) {
      if (drag.mode === 'replace') select(List())
      return
    }
    selectPaths(List(pathsWithin(area, props, event, drag, end)), drag.mode)
  }

  function onPointerCancelCapture(event: SvgPointer) {
    if (marqueeDrag(tool.marquee)?.pointer !== event.pointerId) return
    event.stopPropagation()
    setTool(tool.set('marquee', undefined))
  }

  return {
    onPointerDownCapture,
    onPointerMoveCapture,
    onPointerUpCapture,
    onPointerCancelCapture,
  }
}
