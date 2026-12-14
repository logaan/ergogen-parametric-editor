import { Record as ImmutableRecord, type Set } from 'immutable'
import type { Dispatch, KeyboardEvent, PointerEvent, RefCallback, SetStateAction } from 'react'
import {
  axes,
  axisTip,
  caseGuides3D,
  caseProjection,
  changeAxis,
  defaultCaseCamera,
  dragCaseAxis,
  fitCase,
  orbitCase,
  rotate3,
  scale3,
  sum3,
  zoomCase,
  type Axis,
  type AxisGuide,
  type CaseFrame,
  type CaseTransform,
} from '../models/caseCamera'
import type { CasePreviewResult } from '../models/caseSolid'
import { round, samePath, subtract, type CasePart, type ShapeGeometry } from '../models/shapes'
import { editCaseAxis } from '../models/shapesCase'
import type { Vector } from '../models/transform'
import type { Path } from '../models/tree'
import { isHidden } from '../models/visibility'
import type { CaseDraw } from './caseRenderer'
import type { ToolProps } from './tools'

type CaseDrag = Readonly<{
  pointer: number
  start: Vector
  kind: 'orbit'
}> | Readonly<{
  pointer: number
  start: Vector
  delta: number
  kind: 'axis'
  guide: AxisGuide
  part: CasePart
  mode: CaseTransform
}>

type Preview = Readonly<{
  geometry: ShapeGeometry
  result: CasePreviewResult
}>

export const initialCaseViewer = ImmutableRecord({
  plan: false,
  owner: '',
  camera: defaultCaseCamera,
  mode: 'shift' as CaseTransform,
  frame: undefined as CaseFrame | undefined,
  drag: undefined as CaseDrag | undefined,
  preview: undefined as Preview | undefined,
})()

export type CaseViewer = typeof initialCaseViewer
type Update = Dispatch<SetStateAction<CaseViewer>>

function casePreviewName(geometry: ShapeGeometry, path: Path, hidden: Set<string>) {
  if (path[0] !== 'cases') return
  if (path.length >= 2) return isHidden(hidden, path.slice(0, 2)) ? undefined : String(path[1])
  return geometry.cases.find((part) => !isHidden(hidden, part.path.slice(0, 2)))?.path[1]?.toString()
}

export function loadCasePreview(name: string | undefined, geometry: ShapeGeometry, update: Update) {
  if (!name || !geometry.caseOutlines) return
  const worker = new Worker(new URL('./case.worker.ts', import.meta.url), { type: 'module' })
  function complete(result: CasePreviewResult) {
    worker.terminate()
    update((view) => view.set('preview', { geometry, result }))
  }

  worker.onmessage = ({ data }: MessageEvent<CasePreviewResult>) => complete(data)
  worker.onerror = (event) => complete({
    solid: { name: name!, error: event.message || 'Unable to render the case.' },
    operands: [],
  })
  worker.postMessage([name, geometry.cases, geometry.caseOutlines])
  return () => worker.terminate()
}

function gestureLocation(event: PointerEvent<HTMLDivElement>): Vector {
  const { left, top, width, height } = event.currentTarget.getBoundingClientRect()
  const scale = 2 / Math.max(1, Math.min(width, height))
  return {
    x: (event.clientX - left - width / 2) * scale,
    y: (event.clientY - top - height / 2) * scale,
  }
}

function eventAxis(target: EventTarget): Axis | undefined {
  const axis = (target as Element).closest<SVGGElement>('[data-case-axis]')?.dataset.caseAxis
  return axes.find((index) => String(index) === axis)
}

function pointerGuide(
  guides: readonly AxisGuide[],
  mode: CaseTransform,
  point: Vector,
  target: EventTarget,
) {
  const nearest = guides
    .map((guide) => {
      const delta = subtract(axisTip(guide, mode), point)
      return { guide, distance: Math.hypot(delta.x, delta.y) }
    })
    .sort((a, b) => a.distance - b.distance)[0]
  if (nearest?.distance <= 0.05) return nearest.guide
  const axis = (target as Element).matches('.case-axis-line') ? eventAxis(target) : undefined
  return guides.find((candidate) => candidate.axis === axis)
}

const steps: Record<string, Vector> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: 1 },
  ArrowDown: { x: 0, y: -1 },
}

function axisAmount(drag: Extract<CaseDrag, { kind: 'axis' }>, at: Vector, precise: boolean) {
  const value = dragCaseAxis(drag.guide, drag.mode, drag.start, at)
  if (precise) return round(value)
  const units = drag.mode === 'rotate' ? 1 : 10
  return Math.round(value * units) / units
}

function editedPart(part: CasePart | undefined, drag: CaseDrag | undefined) {
  if (drag?.kind !== 'axis' || part !== drag.part) return part
  const { mode, delta, guide } = drag
  return { ...part, [mode]: changeAxis(part[mode], guide.axis, delta) }
}

function selectedOperand(tools: ToolProps, hidden: Set<string>, result?: CasePreviewResult) {
  const { board, path } = tools
  const part = isHidden(hidden, path) ? undefined : board.shapes.cases.find((part) => samePath(path, part.path))
  const base = part && result?.operands.find(([path]) => samePath(path, part.path))?.[1]
  return { part, base }
}

function transformGuides(
  projection: ReturnType<typeof caseProjection>,
  base: ReturnType<typeof selectedOperand>['base'],
  part?: CasePart,
) {
  return base && part ? caseGuides3D(projection, sum3(base.pivot, part.shift), part.rotate) : []
}

function createDrawing(
  projection: ReturnType<typeof caseProjection>,
  mesh: CaseDraw['mesh'],
  live: CasePart | undefined,
  base: ReturnType<typeof selectedOperand>['base'],
  drag: CaseDrag | undefined,
): CaseDraw {
  const scene = { projection, mesh }
  if (!base || !live || drag?.kind !== 'axis') return scene
  return { ...scene, edit: { mesh: base.mesh, pivot: base.pivot, shift: live.shift, rotate: live.rotate } }
}

function activePreview(viewer: CaseViewer, geometry: ShapeGeometry, name: string) {
  const { preview } = viewer
  if (preview?.geometry === geometry && preview.result.solid.name === name) return preview.result
}

function sceneFrame(
  mesh?: CaseDraw['mesh'],
  base?: ReturnType<typeof selectedOperand>['base'],
  part?: CasePart,
) {
  if (mesh?.vertices.length) return fitCase(mesh.bounds)
  if (!base || !part) return fitCase()
  const { center, radius } = fitCase(base.mesh.bounds)
  const offset = sum3(center, scale3(base.pivot, -1))
  return {
    radius,
    center: sum3(sum3(base.pivot, part.shift), rotate3(offset, part.rotate)),
  }
}

export function caseViewerSession(
  screen: string,
  tools: ToolProps,
  hidden: Set<string>,
  viewer: CaseViewer,
  update: Update,
  boardId: string,
  attach: RefCallback<HTMLCanvasElement>,
) {
  const name = screen === 'editor' ? casePreviewName(tools.board.shapes, tools.path, hidden) : undefined
  if (!name) return {}
  const view = caseViewer(tools, hidden, viewer, update, name, boardId)
  return {
    canvas: { view, attach },
    drawing: view.drawing,
    openCase: viewer.plan || activePreview(viewer, tools.board.shapes, name) ? undefined : name,
  }
}

export function caseViewer(
  tools: ToolProps,
  hidden: Set<string>,
  viewer: CaseViewer,
  update: Update,
  name: string,
  boardId: string,
) {
  const { board } = tools
  const owner = JSON.stringify([boardId, name])
  const focused = viewer.owner === owner
  const camera = focused ? viewer.camera : defaultCaseCamera
  const drag = focused ? viewer.drag : undefined
  const result = activePreview(viewer, board.shapes, name)
  const mesh = result?.solid.mesh
  const { part, base } = selectedOperand(tools, hidden, result)
  const fitted = sceneFrame(mesh, base, part)
  const frame = (focused ? viewer.frame : undefined) ?? fitted
  const projection = caseProjection(camera, frame)
  const live = editedPart(part, drag)
  const guides = transformGuides(projection, base, live)
  const drawing = createDrawing(projection, mesh, live, base, drag)

  function apply(camera: typeof defaultCaseCamera, drag?: CaseDrag) {
    update((previous) => previous.merge({ owner, frame, camera, drag }))
  }

  function commit(part: CasePart, mode: CaseTransform, axis: Axis, delta: number) {
    const next = editCaseAxis(tools.config, part, mode, axis, delta)
    if (next !== tools.config) tools.commit(next, part.path)
  }

  function wheelRef(stage: HTMLDivElement | null) {
    if (!stage) return
    function wheel(event: WheelEvent) {
      if (drag) return
      event.preventDefault()
      const scale = event.deltaMode === 1 ? 16 : 1
      apply(zoomCase(camera, Math.exp(-event.deltaY * scale * 0.0015)))
    }
    stage.addEventListener('wheel', wheel, { passive: false })
    return () => stage.removeEventListener('wheel', wheel)
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || drag) return
    const start = gestureLocation(event)
    const guide = pointerGuide(guides, viewer.mode, start, event.target)
    const pointer = event.pointerId
    const next: CaseDrag = part && guide
      ? { kind: 'axis', guide, part, mode: viewer.mode, start, pointer, delta: 0 }
      : { kind: 'orbit', start, pointer }
    const resolved = event.currentTarget.querySelector<SVGGElement>(
      `.case-axis[data-case-axis="${guide?.axis}"]`,
    )
    const focus = resolved ?? event.currentTarget
    focus.focus({ preventScroll: true })
    event.currentTarget.setPointerCapture(pointer)
    event.preventDefault()
    apply(camera, next)
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!drag || drag.pointer !== event.pointerId) return
    const end = gestureLocation(event)
    if (drag.kind === 'orbit') {
      const delta = subtract(end, drag.start)
      apply(orbitCase(camera, delta.x * 125, delta.y * 125), { ...drag, start: end })
    } else {
      apply(camera, { ...drag, delta: axisAmount(drag, end, event.shiftKey) })
    }
  }

  function onPointerCancel(event: PointerEvent<HTMLDivElement>) {
    if (drag?.pointer === event.pointerId) apply(camera)
  }

  function onPointerUp(event: PointerEvent<HTMLDivElement>) {
    if (!drag || drag.pointer !== event.pointerId) return
    apply(camera)
    if (drag.kind === 'axis')
      commit(drag.part, drag.mode, drag.guide.axis, axisAmount(drag, gestureLocation(event), event.shiftKey))
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const action = caseKeyAction(event, drag)
    if (!action) return
    event.preventDefault()
    event.stopPropagation()
    if (action === 'cancel') return apply(camera)
    if (action === 'zoomIn' || action === 'zoomOut')
      return apply(zoomCase(camera, action === 'zoomIn' ? 1.2 : 1 / 1.2))
    changeDirection(event)
  }

  function changeDirection(event: KeyboardEvent<HTMLDivElement>) {
    const axis = eventAxis(event.target)
    const delta = steps[event.key]
    const step = event.shiftKey ? 10 : 1
    if (part && axis !== undefined) commit(part, viewer.mode, axis, (delta.x + delta.y) * step)
    else apply(orbitCase(camera, delta.x * 5 * step, delta.y * 5 * step))
  }

  return {
    name,
    drawing,
    guides,
    part: live,
    mode: viewer.mode,
    drag,
    plan: viewer.plan,
    message: statusMessage(result, mesh),
    wheelRef,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
    onKeyDown,
    onChangeMode: (event: React.MouseEvent<HTMLButtonElement>) => {
      const mode = event.currentTarget.dataset.caseMode as CaseTransform
      update((previous) => previous.set('mode', mode))
    },
    onTogglePlan: () => update((previous) => previous.merge({ plan: !previous.plan, drag: undefined })),
    onFit: () => update((previous) => previous.merge({ owner, frame: fitted, camera: defaultCaseCamera, drag: undefined })),
    onZoomIn: () => apply(zoomCase(camera, 1.2)),
    onZoomOut: () => apply(zoomCase(camera, 1 / 1.2)),
  }
}

function statusMessage(result: CasePreviewResult | undefined, mesh: CaseDraw['mesh']) {
  if (!result) return 'Building case preview…'
  if (result.solid.error) return `Unable to render this case. ${result.solid.error}`
  if (!mesh?.vertices.length) return 'This case has no solid geometry.'
}

const keyActions = new Map([
  ['+', 'zoomIn'], ['=', 'zoomIn'], ['-', 'zoomOut'],
  ...Object.keys(steps).map((key) => [key, 'direction'] as const),
])

function caseKeyAction(event: KeyboardEvent<HTMLDivElement>, drag?: CaseDrag) {
  if ([event.metaKey, event.ctrlKey, event.altKey].some(Boolean)) return
  if (event.key === 'Escape' && drag) return 'cancel'
  return keyActions.get(event.key)
}
