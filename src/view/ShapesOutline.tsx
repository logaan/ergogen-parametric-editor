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
import type { Vector } from '../models/transform'

type OutlineDrag = Extract<ShapeDrag, { kind: 'outline' }>

function svgPoint(point: Vector) {
  return `${point.x},${-point.y}`
}

function OutlineMarks({
  geometry,
  index,
  instance,
  drag,
}: Readonly<{
  geometry: OutlineInstance
  index: number
  instance: number
  drag?: OutlineDrag
}>) {
  const { width, height, x, y } = geometry.frame
  const offset = Math.max(4, Math.min(width, height) * 0.15)
  const top = y + height / 2
  const right = x + width / 2
  const edit = {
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
      {vertices.length > 0 && (
        <polygon
          className="shape-vertices"
          points={vertices.map(svgPoint).join(' ')}
        />
      )}
      {vertices.map((point, vertex) => (
        <circle
          {...edit}
          key={vertex}
          cx={point.x}
          cy={-point.y}
          r={1.15}
          data-shape-handle="vertex"
          data-shape-vertex={vertex}
          className="shape-handle shape-vertex"
          aria-label={`Move vertex ${vertex + 1}`}
        >
          <title>Move vertex {vertex + 1}</title>
        </circle>
      ))}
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
}: Readonly<{
  part: OutlinePart
  index: number
  path: ToolProps['path']
  tool: ToolProps['tool']
  drag?: ShapeDrag
}>) {
  const marked = tool.selection.some((path) => samePath(path, part.path))
  return part.instances.map((geometry, entry) => {
    const selected =
      samePath(path, part.path) &&
      entry === Math.min(tool.instance, part.instances.length - 1)
    const active = instanceDrag(drag, part, geometry, entry, marked)
    return (
      <g key={entry} transform={outlineTransform(part, geometry, active)}>
        <path
          d={geometry.profile}
          className="shape-part"
          data-shape-kind="outline"
          data-shape-index={index}
          data-shape-instance={entry}
          data-selected={selected || marked}
          data-operation={part.operation}
        >
          <title>{String(part.path[2])}</title>
        </path>
        {selected && (
          <OutlineMarks
            geometry={geometry}
            index={index}
            instance={entry}
            drag={active}
          />
        )}
      </g>
    )
  })
}

export function ShapesOutline({ board, path, tool }: ToolProps) {
  const name = path[1]
  const drag = shapeDrag(tool.drag)
  const parts = board.shapes.outlines
  return (
    <>
      {board.outlines.entrySeq().map(
        ([outline, data]) =>
          (!name || name === outline) && (
            <path
              key={outline}
              className="shape-composite"
              data-choose-outline={outline}
              d={data}
            >
              <title>{outline}</title>
            </path>
          ),
      )}
      {parts.map(
        (part, index) =>
          (!name ||
            name === part.path[1] ||
            tool.selection.some((path) => samePath(path, part.path))) && (
            <Instances
              key={part.path.join('.')}
              part={part}
              index={index}
              path={path}
              tool={tool}
              drag={drag}
            />
          ),
      )}
    </>
  )
}
