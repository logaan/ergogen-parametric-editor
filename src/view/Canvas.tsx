import {
  Focus,
  Grid3X3,
  Hand,
  Layers2,
  Minus,
  MousePointer2,
  Plus,
} from 'lucide-react'
import type { CanvasHandlers, Viewport } from '../controllers/canvas'
import { editableKeys, type Board, type Key } from '../models/design'
import {
  corners,
  keysFrame,
  padFrame,
  viewFrame,
  type Frame,
} from '../models/transform'
import { inside } from '../models/hierarchy'
import { pointSelectionKeys } from '../models/points'
import { relatedChange, selectedKeys } from '../models/selection'
import type { List } from 'immutable'
import type { Path } from '../models/tree'
import './canvas.css'

type Props = Readonly<{
  capture?: React.SVGProps<SVGSVGElement>
  focus?: Path
  selection: List<Path>
  area?: string | number
  gridAngle: number
  children?: React.ReactNode
  board: Board
  selected: Key | undefined
  viewport: Viewport
  handlers: CanvasHandlers
}>

function KeyHandles({ x, y, r, width, height, name }: Key) {
  const left = -width / 2
  const top = -height / 2
  return (
    <g
      className="key-handles"
      data-handle-key={name}
      transform={`translate(${x},${-y}) rotate(${-r})`}
      aria-hidden="true"
    >
      <rect
        className="key-selection"
        x={left}
        y={top}
        width={width}
        height={height}
        rx={1.8}
      />
      <path className="key-selection" d={`M 0 ${top} v -5`} />
      <g data-handle="rotate" className="key-rotate">
        <circle className="key-handle-target" cx={0} cy={top - 5.5} r={3.2} />
        <circle className="key-handle" cx={0} cy={top - 5.5} r={1.1} />
      </g>
      {Object.entries(corners).map(([corner, point]) => (
        <g key={corner} data-handle={corner} className="key-resize">
          <circle
            className="key-handle-target"
            cx={(point.x * width) / 2}
            cy={(-point.y * height) / 2}
            r={2.7}
          />
          <circle
            className="key-handle"
            cx={(point.x * width) / 2}
            cy={(-point.y * height) / 2}
            r={0.85}
          />
        </g>
      ))}
    </g>
  )
}

function Keycap({
  value,
  selected,
  displayOnly,
}: Readonly<{ value: Key; selected: boolean; displayOnly: boolean }>) {
  const { name, x, y, r, width, height, column } = value
  const left = -width / 2
  const top = -height / 2
  const inset = Math.min(1.15, width / 7, height / 7)
  return (
    <g
      className="board-key"
      data-key={name}
      transform={`translate(${x},${-y}) rotate(${-r})`}
      data-display-only={displayOnly || undefined}
      role={displayOnly ? undefined : 'button'}
      aria-hidden={displayOnly || undefined}
      aria-label={displayOnly ? undefined : name}
      aria-pressed={displayOnly ? undefined : selected}
      tabIndex={displayOnly ? undefined : 0}
    >
      <rect
        className="key-shadow"
        x={left}
        y={top + 0.9}
        width={width}
        height={height}
        rx={1.9}
      />
      <rect
        className="key-shell"
        x={left}
        y={top}
        width={width}
        height={height}
        rx={1.8}
      />
      <rect
        className="key-surface"
        x={left + inset}
        y={top + inset}
        width={width - 2 * inset}
        height={height - 2.5 * inset}
        rx={1.25}
      />
      <text
        className="key-legend"
        x={0}
        y={-0.2}
        textAnchor="middle"
        dominantBaseline="central"
      >
        {column}
      </text>
    </g>
  )
}

function CanvasTools({
  board,
  viewport,
  handlers,
}: Pick<Props, 'board' | 'viewport' | 'handlers'>) {
  const outline = board.outlines.has(viewport.outline)
    ? viewport.outline
    : board.outlines.keySeq().first()
  return (
    <>
      <div className="canvas-tools" role="toolbar" aria-label="Canvas tools">
        <button
          type="button"
          aria-label="Select and move keys"
          title="Select and move keys"
          aria-pressed={viewport.mode === 'select'}
          data-mode="select"
          onClick={handlers.onMode}
        >
          <MousePointer2 />
        </button>
        <button
          type="button"
          aria-label="Pan canvas"
          title="Pan canvas"
          aria-pressed={viewport.mode === 'pan'}
          data-mode="pan"
          onClick={handlers.onMode}
        >
          <Hand />
        </button>
        <span className="canvas-tool-divider" />
        <button
          type="button"
          aria-label="Fit board"
          title="Fit board"
          onClick={handlers.onFit}
        >
          <Focus />
        </button>
        <button
          type="button"
          aria-label="Show grid"
          title="Show grid"
          aria-pressed={viewport.grid}
          onClick={handlers.onGrid}
        >
          <Grid3X3 />
        </button>
        <button
          type="button"
          aria-label="Show outlines"
          title="Show outlines"
          aria-pressed={viewport.showOutlines}
          onClick={handlers.onOutlines}
        >
          <Layers2 />
        </button>
      </div>
      {viewport.showOutlines && (
        <div className="canvas-layer">
          <Layers2 size={15} aria-hidden="true" />
          <select
            aria-label="Board outline"
            value={outline ?? ''}
            onChange={handlers.onOutline}
            disabled={board.outlines.isEmpty()}
          >
            {board.outlines.isEmpty() && <option value="">No outlines</option>}
            {board.outlines.keySeq().map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="canvas-zoom" role="toolbar" aria-label="Canvas zoom">
        <button
          type="button"
          aria-label="Zoom out"
          title="Zoom out"
          data-factor={1 / 1.2}
          onClick={handlers.onZoom}
        >
          <Minus />
        </button>
        <output aria-label="Zoom level">
          {Math.round(viewport.zoom * 100)}%
        </output>
        <button
          type="button"
          aria-label="Zoom in"
          title="Zoom in"
          data-factor={1.2}
          onClick={handlers.onZoom}
        >
          <Plus />
        </button>
      </div>
    </>
  )
}

function Outline({
  board,
  viewport,
}: Readonly<{ board: Board; viewport: Viewport }>) {
  if (!viewport.showOutlines) return null
  const path = board.outlines.get(viewport.outline) ?? board.outlines.first()
  return (
    path && (
      <path data-board-outline="true" className="board-outline" d={path} />
    )
  )
}

function BoardKeys({
  board,
  focus,
  selection,
  selected,
  viewport,
  area,
}: Pick<
  Props,
  'area' | 'board' | 'focus' | 'selection' | 'selected' | 'viewport'
>) {
  const drag = viewport.drag
  const preview = drag && drag.kind !== 'pan' ? drag.preview : undefined
  const pivot = keysFrame(selectedKeys(board, selection))
  const editable = editableKeys(board.keys)
    .map((key) => key.name)
    .toSet()
  const active = selected &&
    editable.has(selected.name) && {
      ...selected,
      ...(preview ? relatedChange(selected, selected, preview, pivot) : {}),
    }
  const points = !area || area === 'points'
  const names =
    area === 'points'
      ? pointSelectionKeys(board, selection.last() ?? [], selection)
          .map((key) => key.name)
          .toSet()
      : selection.map((path) => path[1]).toSet()
  return (
    <>
      {board.keys.map((key) => {
        const displayOnly = !editable.has(key.name)
        const chosen = !displayOnly && points && names.has(key.name)
        const dimmed =
          !!focus &&
          focus.length >= 3 &&
          points &&
          (displayOnly || (!chosen && !inside(key, focus)))
        const value =
          chosen && selected && preview
            ? { ...key, ...relatedChange(key, selected, preview, pivot) }
            : key
        return (
          <g key={key.name} opacity={dimmed ? 0.35 : 1}>
            <Keycap value={value} selected={chosen} displayOnly={displayOnly} />
          </g>
        )
      })}
      {active && <KeyHandles {...active} />}
    </>
  )
}

function BoardGrid({
  frame,
  angle,
  zoom,
}: Readonly<{ frame: Frame; angle: number; zoom: number }>) {
  const interval = 5
  const reach = Math.max(frame.width, frame.height) * 32
  return (
    <g className="board-grid" aria-hidden="true">
      <defs>
        <pattern
          id="board-grid-dots"
          patternUnits="userSpaceOnUse"
          x={-interval / 2}
          y={-interval / 2}
          width={interval}
          height={interval}
          patternTransform={`rotate(${-angle})`}
        >
          <circle cx={interval / 2} cy={interval / 2} r={0.19 / zoom} />
        </pattern>
      </defs>
      <rect
        x={frame.x - reach}
        y={-frame.y - reach}
        width={reach * 2}
        height={reach * 2}
        fill="url(#board-grid-dots)"
      />
    </g>
  )
}

export function Canvas({
  focus,
  capture,
  selection,
  area,
  gridAngle,
  children,
  board,
  selected,
  viewport,
  handlers,
}: Props) {
  const frame = viewFrame(
    viewport.frame ?? padFrame(keysFrame(board.keys)),
    viewport.offset,
    viewport.zoom,
  )
  const viewBox = `${frame.x - frame.width / 2} ${-frame.y - frame.height / 2} ${frame.width} ${frame.height}`
  return (
    <section
      data-area={area}
      className="board-canvas"
      data-grid={viewport.grid}
      data-mode={viewport.mode}
      data-drag={viewport.drag?.kind}
      aria-label="Board canvas"
    >
      <svg
        {...capture}
        className="board-drawing"
        aria-label="Keyboard layout"
        role="group"
        viewBox={viewBox}
        ref={handlers.wheelRef}
        onPointerDown={handlers.onPointerDown}
        onPointerMove={handlers.onPointerMove}
        onPointerUp={handlers.onPointerUp}
        onPointerCancel={handlers.onPointerCancel}
        onLostPointerCapture={handlers.onPointerCancel}
        onKeyDown={handlers.onKeyDown}
      >
        <defs>
          <linearGradient id="key-shell-tone" x2="0" y2="1">
            <stop stopColor="#fffefa" />
            <stop offset="1" stopColor="#dcd8cf" />
          </linearGradient>
          <linearGradient id="key-surface-tone" x2="0" y2="1">
            <stop stopColor="#fffefa" />
            <stop offset="1" stopColor="#f3f0ea" />
          </linearGradient>
        </defs>
        {viewport.grid && (
          <BoardGrid frame={frame} angle={gridAngle} zoom={viewport.zoom} />
        )}
        <Outline board={board} viewport={viewport} />
        <BoardKeys
          focus={focus}
          area={area}
          selection={selection}
          board={board}
          selected={area ? undefined : selected}
          viewport={viewport}
        />
        <g className="overlay">{children}</g>
      </svg>
      {board.keys.isEmpty() && board.outlines.isEmpty() && (
        <p className="canvas-empty">No keys in this configuration</p>
      )}
      <CanvasTools board={board} viewport={viewport} handlers={handlers} />
    </section>
  )
}
