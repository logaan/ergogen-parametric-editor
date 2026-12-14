import { Check, PenTool, X } from 'lucide-react'
import type { ToolProps } from '../controllers/tools'
import type { shapeHandlers } from '../controllers/shapes'
import { ShapesCase } from './ShapesCase'
import { ShapesOutline } from './ShapesOutline'
import './shapes.css'

type Props = ToolProps &
  Readonly<{ handlers: ReturnType<typeof shapeHandlers> }>

function Sketch({ tool }: Pick<Props, 'tool'>) {
  return (
    <g className="shape-sketch">
      <polyline
        points={tool.vertices.map(({ x, y }) => `${x},${-y}`).join(' ')}
      />
      {tool.vertices.map((point, index) => (
        <circle
          key={index}
          cx={point.x}
          cy={-point.y}
          r={1.15}
          data-close-polygon={
            index === 0 && tool.vertices.size >= 3 ? 'true' : undefined
          }
        />
      ))}
    </g>
  )
}

export function Shapes(props: Props) {
  const { handlers, path, tool } = props
  const drawing = tool.action === 'draw-polygon'
  if (path[0] !== 'outlines' && path[0] !== 'cases' && !drawing) return null
  return (
    <g
      className="shape-canvas-layer"
      data-drawing={drawing}
      onPointerDown={handlers.onPointerDown}
      onPointerMove={handlers.onPointerMove}
      onPointerUp={handlers.onPointerUp}
      onPointerCancel={handlers.onPointerCancel}
      onLostPointerCapture={handlers.onPointerCancel}
      onKeyDown={handlers.onKeyDown}
    >
      <g data-tool-bounds="true">
        {path[0] === 'cases' ? (
          <ShapesCase {...props} />
        ) : (
          <ShapesOutline {...props} />
        )}
      </g>
      {drawing && (
        <>
          <rect
            className="shape-sketch-target"
            x={-1000000}
            y={-1000000}
            width={2000000}
            height={2000000}
          />
          <Sketch tool={tool} />
        </>
      )}
    </g>
  )
}

export function ShapeTools({ path, tool, handlers }: Props) {
  if (tool.action === 'draw-polygon')
    return (
      <div className="shape-toolbar" onKeyDown={handlers.onKeyDown}>
        <button
          type="button"
          onClick={handlers.onFinish}
          disabled={tool.vertices.size < 3}
        >
          <Check />
          Finish polygon
        </button>
        <button type="button" onClick={handlers.onCancel}>
          <X />
          Cancel
        </button>
        <output role="status">
          {tool.error ||
            `Click the canvas to place vertices (${tool.vertices.size})`}
        </output>
      </div>
    )
  if (path[0] !== 'outlines') return null
  return (
    <button type="button" onClick={handlers.onDraw}>
      <PenTool />
      Draw polygon
    </button>
  )
}
