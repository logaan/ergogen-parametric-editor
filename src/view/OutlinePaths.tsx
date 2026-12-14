import { Check, CornerUpLeft, PenTool, X } from 'lucide-react'
import type { shapeHandlers } from '../controllers/shapes'
import type { ToolProps } from '../controllers/tools'
import {
  canFinishPath,
  pathDraftStatus,
  pathEnd,
  pathPens,
  pathPreview,
  type PathDraft,
} from '../models/outlinePath'
import { availablePathEdits, selectedPath } from '../models/pathEditing'

type Props = ToolProps & { handlers: ReturnType<typeof shapeHandlers> }

function coordinates(points: Iterable<{ x: number; y: number }>) {
  return Array.from(points, ({ x, y }) => `${x},${-y}`).join(' ')
}

export function PathSketch({ draft }: { draft: PathDraft }) {
  const { start, segments, pending } = draft
  if (!start) return null
  const end = pathEnd(draft)!
  const points = segments
    .flatMap((segment) => segment.points)
    .unshift(start)
    .concat(pending)
  return (
    <g className="shape-sketch" aria-hidden="true">
      <path className="path-preview" d={pathPreview(start, segments)} />
      {!draft.extending && segments.size > 0 && (
        <polyline
          className="path-closing-line"
          points={coordinates([end, start])}
        />
      )}
      {pending.size > 0 && (
        <polyline points={coordinates(pending.unshift(end))} />
      )}
      {points.map(({ x, y }, index) => (
        <circle key={index} cx={x} cy={-y} r={1.1} />
      ))}
    </g>
  )
}

function PathToolbar({ handlers, tool }: Props) {
  const draft = tool.pathDraft!
  return (
    <div className="shape-toolbar" onKeyDown={handlers.onKeyDown}>
      <select
        value={draft.pen}
        title="Choose the next path segment type"
        aria-label="Path segment type"
        onChange={handlers.onPathPen}
      >
        {Object.entries(pathPens).map(([pen, { label }]) => (
          <option key={pen} value={pen}>
            {label}
          </option>
        ))}
      </select>
      <button
        type="button"
        title="Undo the last path point (Backspace)"
        aria-keyshortcuts="Backspace"
        onClick={handlers.undoSketchPoint}
        disabled={!draft.start}
      >
        <CornerUpLeft />
        Undo point
      </button>
      <button
        type="button"
        title="Finish the path (Enter)"
        aria-keyshortcuts="Enter"
        onClick={handlers.onFinish}
        disabled={!canFinishPath(draft)}
      >
        <Check />
        Finish path
      </button>
      <button
        type="button"
        title="Cancel path editing (Escape)"
        aria-keyshortcuts="Escape"
        onClick={handlers.onCancel}
      >
        <X />
        Cancel
      </button>
    </div>
  )
}

function EditPathActions({ board, path, tool, handlers }: Props) {
  const selected = selectedPath(board.shapes.outlines, path, tool.instance)
  if (!selected) return null
  const edits = availablePathEdits(selected.instance, tool.pathPoint)
  return (
    <select
      value=""
      title="Edit path segments or select a canvas point to edit it"
      aria-label="Edit path"
      onChange={handlers.onPathEdit}
    >
      <option value="" disabled>
        Edit path
      </option>
      <option value="extend">Extend path</option>
      <option value="insert" disabled={!edits.insert}>
        Insert point
      </option>
      <option value="remove-point" disabled={!edits.remove}>
        Remove point
      </option>
      <option value="remove-segment" disabled={!edits.segment}>
        Remove segment
      </option>
    </select>
  )
}

export function PathTools(props: Props) {
  if (props.tool.pathDraft) return <PathToolbar {...props} />
  return (
    <>
      <button
        type="button"
        title="Draw a segmented path (Shift+D)"
        aria-keyshortcuts="Shift+D"
        onClick={props.handlers.onDrawPath}
      >
        <PenTool />
        Draw path
      </button>
      <EditPathActions {...props} />
    </>
  )
}

export function OutlineToolStatus({ tool }: Pick<Props, 'tool'>) {
  if (!tool.pathDraft && (!tool.error || tool.action === 'draw-polygon'))
    return null
  const message = tool.error || pathDraftStatus(tool.pathDraft!)
  return <output role={tool.error ? 'alert' : 'status'}>{message}</output>
}
