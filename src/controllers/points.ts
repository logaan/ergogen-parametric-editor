import type { ChangeEvent, FormEvent, KeyboardEvent, MouseEvent, PointerEvent } from 'react'
import {
  anchorPose, changeColumnField, createColumn, createKey, createPointZone, createRow, dragSpin,
  isMetadataField, mirrorAt, placeAnchor, pointAction, pointGroup, pointSelectionMetadata, pointSelectionPivot,
  pointSelectionTransform, referenceKeys, rotation, type PointAction, type PointChange,
  type PointDrag, type PointHandle,
} from '../models/points'
import { snapDelta, snapPoint, type SnapGrid } from '../models/grid'
import type { Vector } from '../models/transform'
import { boardPointer } from './canvasPosition'
import type { ToolProps } from './tools'

export { pointActions } from '../models/points'

const dragModes = new Set<string>(['mirror', 'spread', 'stagger', 'splay'])
type PointGesture = PointDrag & Readonly<{ anchor?: Vector }>

function pointer(event: PointerEvent<SVGElement>) {
  return boardPointer(event.currentTarget.ownerSVGElement, event.clientX, event.clientY)
}

const difference = (start: Vector, end: Vector) => ({ x: end.x - start.x, y: end.y - start.y })

function belowDragThreshold(drag: PointDrag, delta: Vector) {
  return Math.hypot(delta.x, delta.y) * drag.scale < 2
}

function unchangedMove({ kind, start }: PointDrag, end: Vector) {
  return kind === 'move' && Math.hypot(end.x - start.x, end.y - start.y) < 1e-8
}

export function pointDragEnd(drag: PointGesture, position: Vector, settings?: SnapGrid): Vector {
  if (drag.kind !== 'move') return position
  const delta = difference(drag.start, position)
  if (belowDragThreshold(drag, delta)) return drag.start
  const shift = snapDelta(drag.anchor ?? drag.pivot, delta, settings)
  return { x: drag.start.x + shift.x, y: drag.start.y + shift.y }
}

function fieldDelta(drag: PointDrag, angle: number) {
  if (drag.kind === 'splay') return dragSpin(drag)
  const aligned = rotation(difference(drag.start, drag.end), -angle)
  return drag.kind === 'spread' ? aligned.x : aligned.y
}

function dragCommit({ config, board, path, tool }: ToolProps, drag: PointDrag): PointChange | undefined {
  if (drag.kind === 'mirror') return mirrorAt(config, board, path, drag.end)
  if (drag.kind === 'move')
    return pointSelectionTransform(config, board, path, tool.selection, drag.pivot, difference(drag.start, drag.end), 0)
  if (drag.kind === 'rotate')
    return pointSelectionTransform(config, board, path, tool.selection, drag.pivot, { x: 0, y: 0 }, dragSpin(drag))
  const zone = pointGroup(path).zone ?? ''
  const angle = anchorPose(board, zone)?.r ?? 0
  return changeColumnField(config, board, path, drag.kind, fieldDelta(drag, angle))
}

export function pointsHandlers(props: ToolProps) {
  const { config, board, path, tool, setTool, commit, settings, freezeFrame } = props
  const action = pointAction(tool.action)
  const drag = tool.drag as PointGesture | undefined
  const group = pointGroup(path)

  function submit(create: () => PointChange | undefined) {
    try {
      const change = create()
      if (change) commit(change.config, change.path)
      else setTool(tool.set('drag', undefined))
    } catch (error) {
      setTool(tool.merge({ drag: undefined, error: error instanceof Error ? error.message : String(error) }))
    }
  }

  function onAction(event: MouseEvent<HTMLButtonElement>) {
    const requested = event.currentTarget.dataset.action as PointAction | undefined
    setTool(tool.merge({ action: requested && requested !== action ? 'points-' + requested : '', drag: undefined, error: '' }))
  }

  function begin(event: PointerEvent<SVGElement>, kind: PointHandle, position: Vector, scale: number) {
    const pivot = pointSelectionPivot(board, path, tool.selection) ?? position
    const anchor = settings?.pivot ?? pivot
    freezeFrame?.()
    event.currentTarget.setPointerCapture(event.pointerId)
    setTool(tool.merge({ drag: { kind, pointerId: event.pointerId, start: position, end: position, pivot, anchor, scale }, error: '' }))
  }

  function place(position: Vector, name: string | undefined) {
    if (action === 'zone')
      return createPointZone(config, board, snapPoint(position, settings), false, tool.zoneFields)
    if (action === 'point')
      return createPointZone(config, board, snapPoint(position, settings), true, tool.zoneFields)
    if (action === 'anchor' && group.zone) {
      const key = name && referenceKeys(config, board, group.zone).find(key => key.name === name)
      return placeAnchor(config, board, group.zone, snapPoint(position, settings), key || undefined)
    }
  }

  function onPointerDown(event: PointerEvent<SVGElement>) {
    if (event.button !== 0 || drag) return
    const located = pointer(event)
    if (!located) return
    const { position, scale } = located
    const handle = event.currentTarget.dataset.pointsHandle as PointHandle | undefined
    event.stopPropagation()
    event.preventDefault()
    if (handle) return begin(event, handle, position, scale)
    if (action && dragModes.has(action)) return begin(event, action as PointHandle, position, scale)
    submit(() => place(position, event.currentTarget.dataset.pointsRef))
  }

  function onPointerMove(event: PointerEvent<SVGElement>) {
    if (drag?.pointerId !== event.pointerId) return
    const position = pointer(event)?.position
    if (!position) return
    event.stopPropagation()
    setTool(tool.set('drag', { ...drag, end: pointDragEnd(drag, position, settings) }))
  }

  function completedDrag(drag: PointGesture, position?: Vector) {
    const end = position ? pointDragEnd(drag, position, settings) : drag.end
    const delta = difference(drag.start, position ?? end)
    if (belowDragThreshold(drag, delta) && action !== 'mirror') return
    if (!unchangedMove(drag, end)) return { ...drag, end }
  }

  function onPointerUp(event: PointerEvent<SVGElement>) {
    if (drag?.pointerId !== event.pointerId) return
    event.stopPropagation()
    const completed = completedDrag(drag, pointer(event)?.position)
    if (!completed) return setTool(tool.set('drag', undefined))
    submit(() => dragCommit(props, completed))
  }

  function onPointerCancel(event: PointerEvent<SVGElement>) {
    if (drag?.pointerId !== event.pointerId) return
    event.stopPropagation()
    setTool(tool.set('drag', undefined))
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== 'Escape' || (!action && !drag)) return
    event.stopPropagation()
    event.preventDefault()
    setTool(tool.merge({ action: '', drag: undefined, error: '' }))
  }

  function onMetadata(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!isMetadataField(action)) return
    const value = String(new FormData(event.currentTarget).get('metadata') ?? '').trim()
    submit(() => pointSelectionMetadata(config, path, tool.selection, action, value))
  }

  return {
    onAction, onKeyDown, onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onMetadata,
    onZoneField(event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) {
      const { name, value } = event.currentTarget
      setTool(tool.merge({ zoneFields: tool.zoneFields.set(name, value), error: '' }))
    },
    onZoneSubmit(event: FormEvent<HTMLFormElement>) {
      event.preventDefault()
      submit(() => createPointZone(config, board, undefined, action === 'point', tool.zoneFields))
    },
    addColumn: () => submit(() => createColumn(config, path)),
    addRow: () => submit(() => createRow(config, path)),
    addKey: () => submit(() => createKey(config, path)),
  }
}
