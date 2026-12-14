import { drawingOutline } from '../models/outlinePath'
import type { Set } from 'immutable'
import { Check, PenTool, Upload, X } from 'lucide-react'
import type { ToolProps } from '../controllers/tools'
import type { shapeHandlers } from '../controllers/shapes'
import { isHidden } from '../models/visibility'
import { ShapesCase } from './ShapesCase'
import { ShapesOutline } from './ShapesOutline'
import { PathSketch, PathTools } from './OutlinePaths'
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

type SceneProps = Props & { hidden: Set<string>; faded?: Set<string>; outlined?: Set<string>; editing: boolean }

export function Shapes(props: SceneProps & { area: 'outlines' | 'cases'; handles?: boolean }) {
  const { handlers, area, handles, editing } = props
  if (handles && !editing) return null
  return (
    <g
      className="shape-canvas-layer"
      data-scene-layer={handles ? undefined : area}
      onPointerDown={handlers.onPointerDown}
      onPointerMove={handlers.onPointerMove}
      onPointerUp={handlers.onPointerUp}
      onPointerCancel={handlers.onPointerCancel}
      onLostPointerCapture={handlers.onPointerCancel}
      onKeyDown={handlers.onKeyDown}
    >
      {area === 'cases' ? <ShapesCase {...props} /> : <ShapesOutline {...props} />}
    </g>
  )
}

export function ShapeSketch({ handlers, hidden, editing, tool }: SceneProps) {
  if (!editing || !drawingOutline(tool) || isHidden(hidden, tool.path))
    return null
  return (
    <g
      className="shape-canvas-layer"
      data-drawing="true"
      onPointerDown={handlers.onPointerDown}
      onKeyDown={handlers.onKeyDown}
    >
      <rect
        className="shape-sketch-target"
        x={-1000000}
        y={-1000000}
        width={2000000}
        height={2000000}
      />
      {tool.pathDraft ? <PathSketch draft={tool.pathDraft} /> : <Sketch tool={tool} />}
    </g>
  )
}

export function SvgImport({ config, path, handlers }: Props) {
  const title = 'Import SVG paths into this outline'
  return (
    <label className="outline-svg-import" title={title}>
      <Upload />
      Import SVG
      <input
        key={JSON.stringify([config.hashCode(), path.slice(0, 2)])}
        type="file"
        accept=".svg,image/svg+xml"
        data-import-outline-svg=""
        title={title}
        aria-label="Import SVG"
        onChange={handlers.onImportSvg}
      />
    </label>
  )
}

export function ShapeTools(props: Props) {
  const { path, tool, handlers } = props
  if (tool.pathDraft) return <PathTools {...props} />
  if (tool.action === 'draw-polygon')
    return (
      <div className="shape-toolbar" onKeyDown={handlers.onKeyDown}>
        <button
          type="button"
          title="Finish polygon (Enter)"
          aria-keyshortcuts="Enter"
          onClick={handlers.onFinish}
          disabled={tool.vertices.size < 3}
        >
          <Check />
          Finish polygon
        </button>
        <button type="button" title="Cancel polygon (Escape)" aria-keyshortcuts="Escape" onClick={handlers.onCancel}>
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
    <>
      <button type="button" title="Draw polygon (D)" aria-keyshortcuts="D" onClick={handlers.onDraw}>
        <PenTool />
        Draw polygon
      </button>
      <PathTools {...props} />
    </>
  )
}
