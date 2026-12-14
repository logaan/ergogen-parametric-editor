import { Set } from 'immutable'
import { isHidden } from '../models/visibility'
import type { ToolProps } from '../controllers/tools'
import {
  add,
  around,
  multiply,
  radiusRatio,
  rotate,
  samePath,
  shapeDrag,
  subtract,
  type OutlineInstance,
  type OutlinePart,
  type ShapeDrag,
} from '../models/shapes'
import { outlineGesture } from '../models/shapesBulk'
import { pathPreview } from '../models/outlinePath'
import type { Path } from '../models/tree'
import type { Vector } from '../models/transform'

type OutlineDrag = Extract<ShapeDrag, { kind: 'outline' }>

function svgPoint(point: Vector) {
  return `${point.x},${-point.y}`
}

function OutlineMarks({
  geometry,
  index,
  instance,
  path,
  pathPoint,
  drag,
}: Readonly<{
  geometry: OutlineInstance
  index: number
  instance: number
  path: Path
  pathPoint?: number
  drag?: OutlineDrag
}>) {
  const { width, height, x, y } = geometry.frame
  const offset = Math.max(4, Math.min(width, height) * 0.15)
  const top = y + height / 2
  const right = x + width / 2
  const edit = {
    'data-layer-path': JSON.stringify(path),
    'data-shape-kind': 'outline',
    'data-shape-index': index,
    'data-shape-instance': instance,
  }
  const vertices = geometry.vertices.map((point, vertex) => {
    if (drag?.handle !== 'vertex' || drag.vertex !== vertex) return point
    const delta = rotate(
      multiply(subtract(drag.end, drag.start), 1 / drag.part.scale),
      -geometry.pose.r,
    )
    return add(point, delta)
  })
  return (
    <>
      <rect
        className="shape-selection"
        x={x - width / 2}
        y={-top}
        width={width}
        height={height}
      />
      <path className="shape-selection" d={`M${x} ${-top} v${-offset}`} />
      <circle
        {...edit}
        cx={x}
        cy={-top - offset}
        r={1.25}
        data-shape-handle="rotate"
        className="shape-handle"
        aria-label="Rotate outline part"
      >
        <title>Rotate outline part</title>
      </circle>
      <circle
        {...edit}
        cx={right}
        cy={-y + height / 2}
        r={1.25}
        data-shape-handle="scale"
        className="shape-handle"
        aria-label="Scale outline part"
      >
        <title>Scale outline part</title>
      </circle>
      <VertexGuides geometry={geometry} vertices={vertices} dragging={drag?.handle === 'vertex'} />
      {vertices.map((point, vertex) => {
        const control = geometry.pathControls?.[vertex]
        const label = control
          ? `Move ${control.handle} ${control.index + 1} in segment ${control.segment + 1}`
          : `Move vertex ${vertex + 1}`
        return (
          <circle
            {...edit}
            key={vertex}
            cx={point.x}
            cy={-point.y}
            r={1.15}
            data-shape-handle="vertex"
            data-shape-vertex={vertex}
            data-path-control={control?.handle}
            data-active-control={control && pathPoint === vertex || undefined}
            className="shape-handle shape-vertex"
            aria-label={label}
          >
            <title>{label}</title>
          </circle>
        )
      })}
    </>
  )
}

function VertexGuides({ geometry, vertices, dragging }: {
  geometry: OutlineInstance
  vertices: readonly Vector[]
  dragging: boolean
}) {
  if (!vertices.length) return null
  if (!geometry.pathSegments) return (
    <polygon className="shape-vertices" points={vertices.map(svgPoint).join(' ')} />
  )
  let offset = 0
  const segments = geometry.pathSegments.map(({ kind, points }, index) => {
    const from = offset
    offset += points.length
    return { kind, points: vertices.slice(index === 0 ? from + 1 : from, offset), start: vertices[index === 0 ? 0 : from - 1] }
  })
  return (
    <>
      {dragging && (
        <path className="path-preview path-drag-preview" d={pathPreview(vertices[0], segments) + ' Z'} />
      )}
      {segments.map(({ kind, points, start }, index) =>
        (kind === 'arc' || kind === 'bezier') && (
          <polyline key={index} className="shape-vertices" points={[start, ...points].map(svgPoint).join(' ')} />
        ),
      )}
    </>
  )
}

function outlineTransform(
  part: OutlinePart,
  geometry: OutlineInstance,
  drag?: OutlineDrag,
) {
  const { pose } = geometry
  const base = `scale(${part.scale}) translate(${pose.x} ${-pose.y}) rotate(${-pose.r})`
  if (!drag) return base
  const center = multiply(pose, part.scale)
  const { start, end, handle } = drag
  if (handle === 'rotate')
    return `${base} rotate(${-around(center, start, end)})`
  if (handle === 'scale') {
    const scale = radiusRatio(center, start, end)
    if (
      part.kind === 'rectangle' ||
      part.kind === 'circle' ||
      geometry.vertices.length
    )
      return `${base} scale(${scale})`
    return `scale(${scale}) ${base}`
  }
  if (handle === 'move') {
    const delta = subtract(end, start)
    return `translate(${delta.x} ${-delta.y}) ${base}`
  }
  return base
}

function instanceDrag(
  drag: ShapeDrag | undefined,
  part: OutlinePart,
  geometry: OutlineInstance,
  entry: number,
  marked: boolean,
): OutlineDrag | undefined {
  if (!drag) return
  if (samePath(drag.part.path, part.path)) {
    if (drag.kind === 'outline' && entry === drag.instance) return drag
    return
  }
  if (!marked || entry !== 0) return
  const gesture = outlineGesture(drag, part, geometry, entry)
  return gesture && { ...drag, ...gesture, kind: 'outline', part, geometry }
}

function Instances({
  part,
  index,
  path,
  tool,
  drag,
  handles,
  faded,
  outlined,
}: Readonly<{
  part: OutlinePart
  index: number
  path: ToolProps['path']
  tool: ToolProps['tool']
  handles?: boolean
  drag?: ShapeDrag
  faded: boolean
  outlined: boolean
}>) {
  const marked = tool.selection.some((path) => samePath(path, part.path))
  return part.instances.map((geometry, entry) => {
    const selected =
      samePath(path, part.path) &&
      entry === Math.min(tool.instance, part.instances.length - 1)
    if (handles && !selected) return null
    const active = instanceDrag(drag, part, geometry, entry, marked)
    return (
      <g key={entry} transform={outlineTransform(part, geometry, active)}>
        {handles ? (
          <OutlineMarks
            geometry={geometry}
            index={index}
            instance={entry}
            path={part.path}
            pathPoint={tool.pathPoint}
            drag={active}
          />
        ) : (
          <path
            d={geometry.profile}
            className="shape-part"
            data-layer-path={JSON.stringify(part.path)}
            data-shape-kind="outline"
            data-shape-index={index}
            data-shape-instance={entry}
            data-selected={selected || marked}
            data-faded-shape={!outlined && faded || undefined}
            data-outlined-shape={outlined || undefined}
            data-operation={part.operation}
          >
            <title>{part.path[1]} · {part.kind} {part.path[2]} · Move with arrow keys</title>
          </path>
        )}
      </g>
    )
  })
}

type VisibilityProps = { hidden: Set<string>; faded?: Set<string>; outlined?: Set<string>; handles?: boolean }

function groupAppearance(group: Path, parts: readonly OutlinePart[], faded: Set<string>, outlined: Set<string>) {
  const outlineGroup = isHidden(outlined, group)
  const fadeComposite = !outlineGroup && isHidden(faded, group)
  const fadeGroup = fadeComposite && !parts.some(
    (part) => part.path[1] === group[1] && isHidden(outlined, part.path),
  )
  return { outlineGroup, fadeComposite, fadeGroup }
}

export function ShapesOutline({ board, path, tool, hidden, faded = Set<string>(), outlined = Set<string>(), handles }: ToolProps & VisibilityProps) {
  const drag = shapeDrag(tool.drag)
  const parts = board.shapes.outlines
  const groups = board.outlines.keySeq().toOrderedSet().union(parts.map((part) => String(part.path[1])))
  return groups.reverse().map((outline) => {
    const group = ['outlines', outline]
    if (isHidden(hidden, group)) return null
    const data = board.outlines.get(outline)
    const compositeVisible = !handles && data && !parts.some((part) => part.path[1] === outline && isHidden(hidden, part.path))
    const { outlineGroup, fadeComposite, fadeGroup } = groupAppearance(group, parts, faded, outlined)
    return (
      <g
        key={outline}
        data-faded-shape={!handles && fadeGroup || undefined}
        data-outlined-shape={!handles && outlineGroup || undefined}
      >
        {compositeVisible && (
          <path
            className="shape-composite"
            data-faded-shape={!fadeGroup && fadeComposite || undefined}
            data-choose-outline={outline}
            data-layer-path={JSON.stringify(group)}
            d={data}
          >
            <title>{outline}</title>
          </path>
        )}
        {parts.map((part, index) =>
          outline === part.path[1] && !isHidden(hidden, part.path) && (
            <Instances
              key={part.path.join('.')}
              part={part}
              index={index}
              path={path}
              tool={tool}
              drag={drag}
              handles={handles}
              faded={!fadeGroup && !outlineGroup && isHidden(faded, part.path)}
              outlined={!outlineGroup && isHidden(outlined, part.path)}
            />
          ),
        ).reverse()}
      </g>
    )
  })
}
