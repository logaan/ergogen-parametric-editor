import { Set } from 'immutable'
import { isHidden } from '../models/visibility'
import type { ToolProps } from '../controllers/tools'
import { samePath, shapeDrag, type CasePart } from '../models/shapes'
import type { Path } from '../models/tree'
import { caseGesture } from '../models/shapesBulk'
import {
  caseGuides,
  caseLayers,
  changeCase,
  faceMatrix,
  type CaseLayer,
} from '../models/shapesCase'

function CaseFace({ layer }: Readonly<{ layer: CaseLayer }>) {
  return (
    <path
      className="case-face"
      data-operation={layer.operation}
      d={layer.profile.path}
      transform={faceMatrix(layer)}
    />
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

function caseAppearance(path: Path, faded: Set<string>, outlined: Set<string>) {
  const outline = isHidden(outlined, path)
  return {
    'data-outlined-shape': outline || undefined,
    'data-faded-shape': !outline && isHidden(faded, path) || undefined,
  }
}

export function ShapesCase({ board, path, tool, hidden, faded = Set<string>(), outlined = Set<string>(), handles }: ToolProps & { hidden: Set<string>; faded?: Set<string>; outlined?: Set<string>; handles?: boolean }) {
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
            {...caseAppearance(part.path, faded, outlined)}
          >
            <title>{`${String(part.path[2])}: ${part.name}`}</title>
            {caseLayers(preview, parts).map((layer, index) => (
              <CaseFace key={index} layer={layer} />
            ))}
          </g>
        )}
      </g>
    )
  }).reverse()
}
