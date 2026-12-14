import { List, OrderedMap } from 'immutable'
import type { ChangeEvent, KeyboardEvent, MouseEvent, PointerEvent } from 'react'
import {
  editFootprint, groupPath, isFootprintPath, pcbGroupChanges, pcbOutlinePath,
  placeFootprint, placeFootprintAction, type PcbFootprint, type PcbPose,
} from '../models/pcb'
import { snapDelta, snapPoint, type SnapGrid } from '../models/grid'
import { focused } from '../models/selection'
import { samePath } from '../models/shapes'
import { type Vector } from '../models/transform'
import type { Path, ToolProps } from './tools'

type PcbPointerEvent = PointerEvent<SVGGElement>
export type PcbDrag = Readonly<{
  mode: 'move' | 'rotate'
  footprint: PcbFootprint
  path: Path
  group: List<PcbFootprint>
  pointerId: number
  start: Vector
  scale: number
  preview?: OrderedMap<string, PcbPose>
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

export function pcbDragChange(drag: PcbDrag, point: Vector, settings?: SnapGrid): OrderedMap<string, PcbPose> | undefined {
  const x = point.x - drag.start.x
  const y = point.y - drag.start.y
  if (Math.hypot(x, y) * drag.scale < 3) return
  const delta = drag.mode === 'move' ? { ...snapDelta(drag.footprint, { x, y }, settings), r: 0 } : { x: 0, y: 0, r: angularChange(drag.footprint, drag.start, point) }
  return pcbGroupChanges(drag.group, drag.footprint, delta)
}

function footprintTarget(event: PcbPointerEvent | KeyboardEvent<SVGGElement>) {
  return (event.target as Element).closest<SVGElement>('[data-footprint-group]')?.dataset
}

function outlineTarget(event: PcbPointerEvent | KeyboardEvent<SVGGElement>) {
  return (event.target as Element).closest<SVGElement>('[data-pcb-edge]')?.dataset.pcbEdge
}

function boardTarget(event: PcbPointerEvent | KeyboardEvent<SVGGElement>) {
  return (event.target as Element).closest<SVGElement>('[data-pcb-name]')?.dataset.pcbName
}

export function canPlaceFootprint(config: ToolProps['config'], path: Path) {
  const group = path.slice(0, 4)
  if (!isFootprintPath(group) || !config.hasIn(group) || config.hasIn([...group, 'adjust'])) return false
  const where = config.getIn([...group, 'where'])
  if (where === undefined) return true
  if (!OrderedMap.isOrderedMap(where) || where.size !== 1) return false
  if (where.has('shift')) return true
  const asym = config.getIn([...group, 'asym'])
  return typeof where.get('ref') === 'string' && (asym === undefined || asym === 'source')
}

export function pcbHandlers(
  { config, board, path, tool, setTool, commit, choose, settings, freezeFrame }: ToolProps,
  flipped = false,
) {
  const name = String(path[1])
  const pcb = board.pcb.find(candidate => candidate.name === name)
  const selectedGroup = isFootprintPath(path) ? path.slice(0, 4) : undefined

  function selectFootprint(event: PcbPointerEvent | KeyboardEvent<SVGGElement>) {
    const target = footprintTarget(event)
    const name = boardTarget(event)
    if (!target || name === undefined) return
    const activeBoard = board.pcb.find(candidate => candidate.name === name)
    const footprint = activeBoard?.footprints.find(candidate => candidate.group === target.footprintGroup && candidate.index === Number(target.footprintIndex))
    if (!footprint) return
    const nextPath = groupPath(config, name, footprint.group)
    if (!config.hasIn(nextPath)) return
    return { footprint, nextPath }
  }

  function selectOutline(event: PcbPointerEvent | KeyboardEvent<SVGGElement>) {
    const key = outlineTarget(event)
    const name = boardTarget(event)
    if (key === undefined || name === undefined) return
    const nextPath = pcbOutlinePath(config, name, key)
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
    commit(placeFootprint(config, target, snapPoint(point, settings)), target)
  }

  function footprintsFor(primary: PcbFootprint, primaryPath: Path) {
    const name = String(primaryPath[1])
    const pcb = board.pcb.find(candidate => candidate.name === name)
    const paths = focused(tool.selection, primaryPath)
    const groups = paths
      .filter(path => isFootprintPath(path) && path[1] === name)
      .map(path => String(path[3]))
      .toOrderedSet()
    return groups.map(group => group === primary.group ? primary : pcb?.footprints.find(footprint => footprint.group === group))
      .filter((footprint): footprint is PcbFootprint => !!footprint)
      .toList()
  }

  function updateGroups(delta: OrderedMap<string, PcbPose>, destination: Path) {
    const name = String(destination[1])
    const next = delta.reduce((current, change, group) => editFootprint(current, groupPath(current, name, group), change), config)
    if (next !== config) commit(next, destination)
  }

  function onPointerDown(event: PcbPointerEvent) {
    if (event.button !== 0) return
    const origin = pointer(event)
    if (!origin) return
    if (tool.action === placeFootprintAction) {
      finishPlacement(event, origin.point)
      return
    }
    if (event.shiftKey || event.ctrlKey || event.metaKey) return
    const selected = selectFootprint(event)
    if (!selected) {
      selectOutline(event)
      return
    }
    event.stopPropagation()
    const { footprint, nextPath } = selected
    freezeFrame?.()
    if (!samePath(path, nextPath)) choose(nextPath)
    event.currentTarget.setPointerCapture(event.pointerId)
    const drag: PcbDrag = {
      mode: footprintTarget(event)?.rotateFootprint ? 'rotate' : 'move',
      footprint, path: nextPath, group: footprintsFor(footprint, nextPath),
      pointerId: event.pointerId, start: origin.point, scale: origin.scale,
    }
    setTool(tool.merge({ action: 'drag-footprint', path: nextPath, selection: focused(tool.selection, nextPath), instance: footprint.index, drag, error: '' }))
  }

  function onPointerMove(event: PcbPointerEvent) {
    const drag = pcbDrag(tool)
    if (!drag || drag.pointerId !== event.pointerId) return
    event.stopPropagation()
    const origin = pointer(event)
    if (!origin) return
    setTool(tool.set('drag', { ...drag, preview: pcbDragChange(drag, origin.point, settings) }))
  }

  function onPointerUp(event: PcbPointerEvent) {
    const drag = pcbDrag(tool)
    if (!drag || drag.pointerId !== event.pointerId) return
    event.stopPropagation()
    setTool(tool.merge({ action: '', drag: undefined }))
    const target = pointer(event)
    const delta = target && pcbDragChange(drag, target.point, settings)
    if (delta) updateGroups(delta, drag.path)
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
    if (!samePath(path, selected.nextPath)) choose(selected.nextPath)
    setTool(tool.merge({ instance: selected.footprint.index, path: selected.nextPath,
      selection: focused(tool.selection, selected.nextPath), action: '', drag: undefined }))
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

  function rotate(degrees: number) {
    if (!selectedGroup || !Number.isFinite(degrees)) return
    const group = pcb?.footprints.filter(footprint => footprint.group === String(selectedGroup[3]))
    const primary = group?.find(footprint => footprint.index === tool.instance) ?? group?.[0]
    if (!primary) return
    const placements = footprintsFor(primary, selectedGroup)
    const r = flipped ? -degrees : degrees
    updateGroups(pcbGroupChanges(placements, primary, { x: 0, y: 0, r }), selectedGroup)
  }

  function onRotate(event: MouseEvent<HTMLButtonElement>) {
    rotate(Number(event.currentTarget.dataset.pcbTurn))
  }

  return { onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onKeyDown, onLayer, onPlace, onCancel, onRotate, rotate }
}
