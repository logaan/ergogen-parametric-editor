import type { Set } from 'immutable'
import { isHidden } from '../models/visibility'
import type { ToolProps } from '../controllers/tools'
import { samePath, shapeDrag, type CasePart } from '../models/shapes'
import { caseGesture } from '../models/shapesBulk'
import {
  caseGuides,
  caseLayers,
  caseSide,
  changeCase,
  faceMatrix,
  type CaseLayer,
} from '../models/shapesCase'
import type { Vector } from '../models/transform'

function point({ x, y }: Vector) {
  return `${x},${-y}`
}

function walls(layer: CaseLayer) {
  return layer.profile.loops
    .flatMap((loop) =>
      loop.map((start, index) => {
        const end = loop[(index + 1) % loop.length]
        return `M${caseSide(layer, start, end).map(point).join('L')}Z`
      }),
    )
    .join('')
}

function CaseSolid({ layer }: Readonly<{ layer: CaseLayer }>) {
  const { path } = layer.profile
  return (
    <g className="case-solid" data-operation={layer.operation}>
      <path className="case-base" d={path} transform={faceMatrix(layer, 0)} />
      <path className="case-wall" d={walls(layer)} />
      <path
        className="case-top"
        d={path}
        transform={faceMatrix(layer, layer.height)}
      />
    </g>
  )
}

function CaseMarks({
  part,
  index,
}: Readonly<{ part: CasePart; index: number }>) {
  const { center, rotation, base, top } = caseGuides(part)
  const data = {
    'data-layer-path': JSON.stringify(part.path),
    'data-shape-kind': 'case',
    'data-shape-index': index,
  }
  return (
    <>
      <line
        className="shape-selection"
        x1={center.x}
        y1={-center.y}
        x2={rotation.x}
        y2={-rotation.y}
      />
      <circle
        {...data}
        cx={rotation.x}
        cy={-rotation.y}
        r={1.25}
        data-shape-handle="rotate"
        className="shape-handle"
        aria-label="Rotate case part"
      >
        <title>Rotate case part</title>
      </circle>
      {part.kind === 'outline' && (
        <>
          <line
            className="shape-selection"
            x1={base.x}
            y1={-base.y}
            x2={top.x}
            y2={-top.y}
          />
          <circle
            {...data}
            cx={top.x}
            cy={-top.y}
            r={1.3}
            data-shape-handle="height"
            className="shape-handle"
            aria-label="Change extrusion height"
          >
            <title>Change extrusion height</title>
          </circle>
        </>
      )}
    </>
  )
}

export function ShapesCase({ board, path, tool, hidden, handles }: ToolProps & { hidden: Set<string>; handles?: boolean }) {
  const parts = board.shapes.cases
  const drag = shapeDrag(tool.drag)
  return parts.map((part, index) => {
    const marked = tool.selection.some((path) => samePath(path, part.path))
    if (isHidden(hidden, part.path)) return null
    const selected = samePath(part.path, path)
    if (handles && !selected) return null
    const gesture =
      drag && (selected || marked) ? caseGesture(drag, part) : undefined
    const preview =
      gesture && drag
        ? changeCase(part, drag.handle, gesture.start, gesture.end)
        : part
    return (
      <g key={part.path.join('.')}>
        {handles ? (
          <CaseMarks part={preview} index={index} />
        ) : (
          <g
            className="case-part"
            data-layer-path={JSON.stringify(part.path)}
            data-shape-kind="case"
            data-shape-index={index}
            data-selected={selected || marked}
          >
            <title>{`${String(part.path[2])}: ${part.name}`}</title>
            {caseLayers(preview, parts).map((layer, index) => (
              <CaseSolid key={index} layer={layer} />
            ))}
          </g>
        )}
      </g>
    )
  }).reverse()
}
