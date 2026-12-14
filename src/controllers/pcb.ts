import { OrderedMap } from 'immutable'
import type { ChangeEvent, KeyboardEvent, MouseEvent, PointerEvent } from 'react'
import {
  editFootprint, groupPath, isFootprintPath, localFootprintChange,
  placeFootprint, placeFootprintAction, type PcbFootprint, type PcbPose,
} from '../models/pcb'
import { type Vector } from '../models/transform'
import type { Path, ToolProps } from './tools'

type PcbPointerEvent = PointerEvent<SVGGElement>
type PcbDrag = Readonly<{
  mode: 'move' | 'rotate'
  footprint: PcbFootprint
  path: Path
  pointerId: number
  start: Vector
  scale: number
  preview?: PcbPose
}>

export function pcbDrag(tool: ToolProps['tool']): PcbDrag | undefined {
  return tool.action === 'drag-footprint' ? tool.drag as PcbDrag | undefined : undefined
}

function pointer(event: PcbPointerEvent) {
  const matrix = event.currentTarget.ownerSVGElement?.getScreenCTM()
  if (!matrix) return
  const scale = Math.hypot(matrix.a, matrix.b)
  if (!scale) return
  const position = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse())
  return { scale, point: { x: position.x, y: -position.y } }
}

function angularChange(center: Vector, start: Vector, end: Vector) {
  const from = Math.atan2(start.y - center.y, start.x - center.x)
  const to = Math.atan2(end.y - center.y, end.x - center.x)
  return ((to - from) * 180 / Math.PI + 540) % 360 - 180
}

function dragChange(drag: PcbDrag, point: Vector): PcbPose | undefined {
  const x = point.x - drag.start.x
  const y = point.y - drag.start.y
  if (Math.hypot(x, y) * drag.scale < 3) return
  const delta = drag.mode === 'move' ? { x, y, r: 0 } : { x: 0, y: 0, r: angularChange(drag.footprint, drag.start, point) }
  return localFootprintChange(drag.footprint, delta)
}

function footprintTarget(event: PcbPointerEvent | KeyboardEvent<SVGGElement>) {
  return (event.target as Element).closest<SVGElement>('[data-footprint-group]')?.dataset
}

function outlineTarget(event: PcbPointerEvent | KeyboardEvent<SVGGElement>) {
  return (event.target as Element).closest<SVGElement>('[data-pcb-edge]')?.dataset.pcbEdge
}

export function canPlaceFootprint(config: ToolProps['config'], path: Path) {
  const group = path.slice(0, 4)
  if (!isFootprintPath(group) || !config.hasIn(group) || config.hasIn([...group, 'adjust'])) return false
  const where = config.getIn([...group, 'where'])
  return where === undefined || (OrderedMap.isOrderedMap(where) && where.size === 1 && where.has('shift'))
}

export function pcbHandlers({ config, board, path, tool, setTool, commit, choose }: ToolProps) {
  const name = String(path[1])
  const pcb = board.pcb.find(candidate => candidate.name === name)
  const selectedGroup = isFootprintPath(path) ? path.slice(0, 4) : undefined

  function selectFootprint(event: PcbPointerEvent | KeyboardEvent<SVGGElement>) {
    const target = footprintTarget(event)
    const footprint = pcb?.footprints.find(candidate => candidate.group === target?.footprintGroup && candidate.index === Number(target.footprintIndex))
    if (!footprint) return
    const nextPath = groupPath(config, name, footprint.group)
    if (!config.hasIn(nextPath)) return
    return { footprint, nextPath }
  }

  function selectOutline(event: PcbPointerEvent | KeyboardEvent<SVGGElement>) {
    const key = outlineTarget(event)
    if (key === undefined) return
    const parent = ['pcbs', name, 'outlines']
    const index = OrderedMap.isOrderedMap(config.getIn(parent)) ? key : Number(key)
    const nextPath = [...parent, index]
    if (!config.hasIn(nextPath)) return
    event.stopPropagation()
    choose(nextPath)
  }

  function finishPlacement(event: PcbPointerEvent, point: Vector) {
    event.stopPropagation()
    event.preventDefault()
    const target = tool.path
    if (!canPlaceFootprint(config, target)) return
    setTool(tool.merge({ action: '', error: '' }))
    commit(placeFootprint(config, target, point), target)
  }

  function onPointerDown(event: PcbPointerEvent) {
    if (event.button !== 0) return
    const origin = pointer(event)
    if (!origin) return
    if (tool.action === placeFootprintAction) {
      finishPlacement(event, origin.point)
      return
    }
    const selected = selectFootprint(event)
    if (!selected) {
      selectOutline(event)
      return
    }
    event.stopPropagation()
    const { footprint, nextPath } = selected
    choose(nextPath)
    event.currentTarget.setPointerCapture(event.pointerId)
    const drag: PcbDrag = {
      mode: footprintTarget(event)?.rotateFootprint ? 'rotate' : 'move',
      footprint, path: nextPath, pointerId: event.pointerId, start: origin.point, scale: origin.scale,
    }
    setTool(tool.merge({ action: 'drag-footprint', path: nextPath, instance: footprint.index, drag, error: '' }))
  }

  function onPointerMove(event: PcbPointerEvent) {
    const drag = pcbDrag(tool)
    if (!drag || drag.pointerId !== event.pointerId) return
    event.stopPropagation()
    const origin = pointer(event)
    if (!origin) return
    setTool(tool.set('drag', { ...drag, preview: dragChange(drag, origin.point) }))
  }

  function onPointerUp(event: PcbPointerEvent) {
    const drag = pcbDrag(tool)
    if (!drag || drag.pointerId !== event.pointerId) return
    event.stopPropagation()
    setTool(tool.merge({ action: '', drag: undefined }))
    const target = pointer(event)
    const delta = target && dragChange(drag, target.point)
    if (delta) commit(editFootprint(config, drag.path, delta), drag.path)
  }

  function onPointerCancel(event: PcbPointerEvent) {
    const drag = pcbDrag(tool)
    if (drag?.pointerId !== event.pointerId) return
    event.stopPropagation()
    setTool(tool.merge({ action: '', drag: undefined }))
  }

  function onKeyDown(event: KeyboardEvent<SVGGElement>) {
    if (event.key !== 'Enter' && event.key !== ' ') return
    const selected = selectFootprint(event)
    if (!selected) {
      selectOutline(event)
      return
    }
    event.preventDefault()
    event.stopPropagation()
    choose(selected.nextPath)
    setTool(tool.merge({ instance: selected.footprint.index, path: selected.nextPath, action: '', drag: undefined }))
  }

  function onLayer(event: ChangeEvent<HTMLSelectElement>) {
    setTool(tool.set('pcbLayer', event.currentTarget.value))
  }

  function onPlace() {
    if (selectedGroup && canPlaceFootprint(config, selectedGroup))
      setTool(tool.merge({ action: placeFootprintAction, path: selectedGroup, drag: undefined, error: '' }))
  }

  function onCancel() {
    setTool(tool.merge({ action: '', drag: undefined, error: '' }))
  }

  function onRotate(event: MouseEvent<HTMLButtonElement>) {
    if (!selectedGroup) return
    const r = Number(event.currentTarget.dataset.pcbTurn)
    commit(editFootprint(config, selectedGroup, { x: 0, y: 0, r }), selectedGroup)
  }

  return { onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onKeyDown, onLayer, onPlace, onCancel, onRotate }
}
