import type { FormEvent, KeyboardEvent, MouseEvent, PointerEvent } from 'react'
import {
  anchorPose, changeColumnField, createColumn, createPointZone, createRow, groupPivot, groupTransform,
  mirrorAt, placeAnchor, pointGroup, pointMetadata, referenceKeys, rotation,
  type ColumnField, type PointChange,
} from '../models/points'
import { rotateKey, type Vector } from '../models/transform'
import type { Tool, ToolProps } from './tools'

export const pointActions = ['zone', 'point', 'anchor', 'mirror', 'spread', 'stagger', 'splay', 'tags', 'bind'] as const
type Action = typeof pointActions[number]
type Handle = 'move' | 'rotate' | 'mirror' | ColumnField
type Drag = Readonly<{ kind: Handle, pointerId: number, start: Vector, end: Vector, pivot: Vector, scale: number }>

export function pointAction(tool: Tool) {
  return pointActions.find(action => tool.action === 'points-' + action)
}

export function pointDrag(tool: Tool) {
  const drag = tool.drag as Drag | undefined
  return drag
}

const dragModes = new Set<string>(['mirror', 'spread', 'stagger', 'splay'])

function pointer(event: PointerEvent<SVGElement>) {
  const matrix = event.currentTarget.ownerSVGElement?.getScreenCTM()
  if (!matrix) return
  const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse())
  return { position: { x: point.x, y: -point.y }, scale: Math.hypot(matrix.a, matrix.b) }
}

const difference = (start: Vector, end: Vector) => ({ x: end.x - start.x, y: end.y - start.y })

export function dragSpin(drag: Drag) {
  return rotateKey({ ...drag.pivot, r: 0 } as Parameters<typeof rotateKey>[0], drag.start, drag.end).r ?? 0
}

function fieldDelta(drag: Drag, angle: number) {
  if (drag.kind === 'splay') return dragSpin(drag)
  const aligned = rotation(difference(drag.start, drag.end), -angle)
  return drag.kind === 'spread' ? aligned.x : aligned.y
}

function dragCommit({ config, board, path }: ToolProps, drag: Drag): PointChange | undefined {
  if (drag.kind === 'mirror') return mirrorAt(config, board, path, drag.end)
  if (drag.kind === 'move') return groupTransform(config, board, path, drag.pivot, difference(drag.start, drag.end), 0)
  if (drag.kind === 'rotate') return groupTransform(config, board, path, drag.pivot, { x: 0, y: 0 }, dragSpin(drag))
  const zone = pointGroup(path).zone ?? ''
  const angle = anchorPose(board, zone)?.r ?? 0
  return changeColumnField(config, board, path, drag.kind, fieldDelta(drag, angle))
}

export function pointsHandlers(props: ToolProps) {
  const { config, board, path, tool, setTool, commit } = props
  const action = pointAction(tool)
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
    const requested = event.currentTarget.dataset.action as Action | undefined
    setTool(tool.merge({ action: requested && requested !== action ? 'points-' + requested : '', drag: undefined, error: '' }))
  }

  function begin(event: PointerEvent<SVGElement>, kind: Handle, position: Vector, scale: number) {
    const pivot = groupPivot(board, path) ?? position
    event.currentTarget.setPointerCapture(event.pointerId)
    setTool(tool.merge({ drag: { kind, pointerId: event.pointerId, start: position, end: position, pivot, scale }, error: '' }))
  }

  function place(position: Vector, name: string | undefined) {
    if (action === 'zone' || action === 'point')
      return createPointZone(config, board, position, action === 'point')
    if (action === 'anchor' && group.zone) {
      const key = name && referenceKeys(config, board, group.zone).find(key => key.name === name)
      return placeAnchor(config, board, group.zone, position, key || undefined)
    }
  }

  function onPointerDown(event: PointerEvent<SVGElement>) {
    if (event.button !== 0 || pointDrag(tool)) return
    const located = pointer(event)
    if (!located) return
    const { position, scale } = located
    const handle = event.currentTarget.dataset.pointsHandle as Handle | undefined
    event.stopPropagation()
    event.preventDefault()
    if (handle) return begin(event, handle, position, scale)
    if (action && dragModes.has(action)) return begin(event, action as Handle, position, scale)
    submit(() => place(position, event.currentTarget.dataset.pointsRef))
  }

  function onPointerMove(event: PointerEvent<SVGElement>) {
    const drag = pointDrag(tool)
    if (drag?.pointerId !== event.pointerId) return
    const position = pointer(event)?.position
    if (!position) return
    event.stopPropagation()
    setTool(tool.set('drag', { ...drag, end: position }))
  }

  function onPointerUp(event: PointerEvent<SVGElement>) {
    const drag = pointDrag(tool)
    if (drag?.pointerId !== event.pointerId) return
    event.stopPropagation()
    const end = pointer(event)?.position ?? drag.end
    const distance = difference(drag.start, end)
    if (Math.hypot(distance.x, distance.y) * drag.scale < 2 && action !== 'mirror') {
      setTool(tool.set('drag', undefined))
      return
    }
    submit(() => dragCommit(props, { ...drag, end }))
  }

  function onPointerCancel(event: PointerEvent<SVGElement>) {
    if (pointDrag(tool)?.pointerId !== event.pointerId) return
    event.stopPropagation()
    setTool(tool.set('drag', undefined))
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== 'Escape' || (!action && !pointDrag(tool))) return
    event.stopPropagation()
    event.preventDefault()
    setTool(tool.merge({ action: '', drag: undefined, error: '' }))
  }

  function onMetadata(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (action !== 'tags' && action !== 'bind') return
    const value = String(new FormData(event.currentTarget).get('metadata') ?? '').trim()
    submit(() => pointMetadata(config, path, action, value))
  }

  return {
    onAction, onKeyDown, onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onMetadata,
    addColumn: () => submit(() => createColumn(config, path)),
    addRow: () => submit(() => createRow(config, board, path)),
  }
}
