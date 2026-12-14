import { drawingOutline } from '../models/outlinePath'
import { List } from 'immutable'
import type { KeyboardEvent, PointerEvent } from 'react'
import {
  add,
  appendPolygon,
  multiply,
  place,
  samePath,
  shapeDrag,
  subtract,
  type Handle,
  type ShapeDrag,
} from '../models/shapes'
import { snapDelta, snapPoint, type SnapGrid } from '../models/grid'
import { caseGuides } from '../models/shapesCase'
import { editSelectedShapes } from '../models/shapesBulk'
import { outlineLocation, pathHandlers } from './outlinePaths'
import { svgHandlers } from './outlineSvg'
import type { Vector } from '../models/transform'
import { boardPointer } from './canvasPosition'
import type { Tool, ToolProps } from './tools'

export { shapeDrag } from '../models/shapes'

function location(event: PointerEvent<SVGGElement>): Vector | undefined {
  return boardPointer(event.currentTarget.ownerSVGElement, event.clientX, event.clientY)?.position
}

function grip(target: SVGElement): Handle {
  const handle = target.dataset.shapeHandle
  if (
    handle === 'rotate' ||
    handle === 'scale' ||
    handle === 'vertex' ||
    handle === 'height'
  )
    return handle
  return 'move'
}

function clickedShape(
  event: PointerEvent<SVGGElement>,
  props: ToolProps,
  start: Vector,
): ShapeDrag | undefined {
  const target = (event.target as Element).closest<SVGElement>(
    '[data-shape-kind]',
  )
  if (!target) return
  const index = Number(target.dataset.shapeIndex)
  const instance = Number(target.dataset.shapeInstance ?? 0)
  const drag = {
    pointer: event.pointerId,
    instance,
    handle: grip(target),
    vertex: Number(target.dataset.shapeVertex ?? 0),
    start,
    end: start,
    screen: { x: event.clientX, y: event.clientY },
  }
  if (target.dataset.shapeKind === 'case') {
    const part = props.board.shapes.cases[index]
    return part && { ...drag, kind: 'case', part }
  }
  const part = props.board.shapes.outlines[index]
  const geometry = part?.instances[instance]
  return geometry && { ...drag, kind: 'outline', part, geometry }
}

function shapeAnchor(drag: ShapeDrag) {
  if (drag.kind === 'case') return caseGuides(drag.part).center
  const { geometry, part } = drag
  const vertex =
    drag.handle === 'vertex' ? geometry.vertices[drag.vertex] : undefined
  return vertex
    ? place(vertex, geometry.pose, part.scale)
    : multiply(geometry.pose, part.scale)
}

export function shapeDragEnd(
  drag: ShapeDrag,
  position: Vector,
  settings?: SnapGrid,
): Vector {
  if (drag.handle !== 'move' && drag.handle !== 'vertex') return position
  return add(
    drag.start,
    snapDelta(shapeAnchor(drag), subtract(position, drag.start), settings),
  )
}

function movedPointer(event: PointerEvent<SVGGElement>, drag: ShapeDrag) {
  return (
    Math.hypot(event.clientX - drag.screen.x, event.clientY - drag.screen.y) >=
    2
  )
}

function cleared(tool: Tool) {
  return tool.merge({
    action: '',
    drag: undefined,
    vertices: List<Vector>(),
    pathDraft: undefined,
    error: '',
  })
}

export function shapeHandlers(props: ToolProps) {
  const { config, path, tool, setTool, choose, commit, settings, freezeFrame } = props

  const paths = pathHandlers(props)

  function onDraw() {
    setTool(
      cleared(tool).merge({ path: outlineLocation(props), action: 'draw-polygon' }),
    )
  }

  function onFinish() {
    if (tool.pathDraft) return paths.finishPath()
    try {
      const result = appendPolygon(
        config,
        String(tool.path[1]),
        tool.vertices.toArray(),
      )
      setTool(cleared(tool))
      commit(result.config, result.path)
    } catch (error) {
      setTool(
        tool.set(
          'error',
          error instanceof Error ? error.message : String(error),
        ),
      )
    }
  }

  function onCancel() {
    setTool(cleared(tool))
  }

  function addVertex(event: PointerEvent<SVGGElement>, position: Vector) {
    const target = event.target as SVGElement
    if (target.dataset.closePolygon && tool.vertices.size >= 3)
      return onFinish()
    const point = sketchPosition(event, position)
    const last = tool.vertices.last()
    if (last && Math.hypot(last.x - point.x, last.y - point.y) < 0.005) return
    setTool(tool.merge({ vertices: tool.vertices.push(point), error: '' }))
  }

  function sketchPosition(event: PointerEvent<SVGGElement>, position: Vector) {
    return event.shiftKey && !settings?.grid.snap
      ? { x: Math.round(position.x), y: Math.round(position.y) }
      : snapPoint(position, settings)
  }

  function selectDrag(drag: ShapeDrag) {
    const selected = samePath(path, drag.part.path)
    const isPoint = drag.kind === 'outline' && !!drag.geometry.pathControls && drag.handle === 'vertex'
    if (!selected) choose(drag.part.path)
    setTool(cleared(tool).merge({
      path: drag.part.path,
      instance: drag.instance,
      pathPoint: isPoint ? drag.vertex : selected ? tool.pathPoint : undefined,
      drag,
    }))
  }

  function onPointerDown(event: PointerEvent<SVGGElement>) {
    if (event.button !== 0) return
    const position = location(event)
    if (!position) return
    if (tool.pathDraft) {
      event.stopPropagation()
      paths.addDraftPoint(sketchPosition(event, position))
      return
    }
    if (tool.action === 'draw-polygon') {
      event.stopPropagation()
      addVertex(event, position)
      return
    }
    const drag = clickedShape(event, props, position)
    if (!drag) {
      const name = (event.target as SVGElement).dataset.chooseOutline
      if (name) {
        event.stopPropagation()
        choose(['outlines', name])
      }
      return
    }
    event.stopPropagation()
    freezeFrame?.()
    event.currentTarget.setPointerCapture(event.pointerId)
    selectDrag(drag)
  }

  function onPointerMove(event: PointerEvent<SVGGElement>) {
    const drag = shapeDrag(tool.drag)
    if (!drag || drag.pointer !== event.pointerId) return
    event.stopPropagation()
    const end = location(event)
    if (end)
      setTool(
        tool.set('drag', {
          ...drag,
          end: movedPointer(event, drag)
            ? shapeDragEnd(drag, end, settings)
            : drag.start,
        }),
      )
  }

  function onPointerUp(event: PointerEvent<SVGGElement>) {
    const drag = shapeDrag(tool.drag)
    if (!drag || drag.pointer !== event.pointerId) return
    event.stopPropagation()
    const position = location(event)
    setTool(tool.set('drag', undefined))
    if (!position || !movedPointer(event, drag)) return
    const end = shapeDragEnd(drag, position, settings)
    if (Math.hypot(end.x - drag.start.x, end.y - drag.start.y) < 1e-8) return
    try {
      commit(
        editSelectedShapes(
          config,
          props.board.shapes,
          tool.selection,
          drag,
          end,
        ),
        drag.part.path,
      )
    } catch (error) {
      setTool(
        cleared(tool).set(
          'error',
          error instanceof Error ? error.message : String(error),
        ),
      )
    }
  }

  function onPointerCancel(event: PointerEvent<SVGGElement>) {
    if (shapeDrag(tool.drag)?.pointer !== event.pointerId) return
    event.stopPropagation()
    setTool(tool.set('drag', undefined))
  }

  function undoSketchPoint() {
    if (tool.pathDraft) paths.undoDraftPoint()
    else setTool(tool.merge({ vertices: tool.vertices.pop(), error: '' }))
  }

  function onKeyDown(event: KeyboardEvent) {
    const drawing = drawingOutline(tool)
    if (event.key === 'Escape' && (drawing || tool.drag)) {
      event.preventDefault()
      event.stopPropagation()
      onCancel()
    }
    if (event.key === 'Backspace' && drawing) {
      event.preventDefault()
      event.stopPropagation()
      undoSketchPoint()
    }
  }

  return {
    ...paths,
    ...svgHandlers(props),
    onDraw,
    undoSketchPoint,
    onFinish,
    onCancel,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
    onKeyDown,
  }
}
