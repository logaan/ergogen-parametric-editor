import {
  Focus,
  Grid3X3,
  Hand,
  Layers2,
  Magnet,
  Minus,
  MousePointer2,
  Plus,
  Settings2,
} from 'lucide-react'
import type { CanvasHandlers, Viewport } from '../controllers/canvas'
import type { gridHandlers } from '../controllers/grid'
import { editableKeys, type Board, type Key } from '../models/design'
import { minorSpacing, type Grid } from '../models/grid'
import {
  corners,
  keysFrame,
  padFrame,
  viewFrame,
  type Frame,
  type GeometryChange,
  type Vector,
} from '../models/transform'
import { depth, inside } from '../models/hierarchy'
import { pointSelectionKeys } from '../models/points'
import { relatedChange, selectedKeys } from '../models/selection'
import { rotate } from '../models/shapes'
import type { List } from 'immutable'
import type { Path } from '../models/tree'
import { GridControls } from './GridControls'
import './canvas.css'

type Props = Readonly<{
  capture?: React.SVGProps<SVGSVGElement>
  focus?: Path
  selection: List<Path>
  area?: string | number
  gridAngle: number
  gridOrigin: Vector
  grid: Grid
  gridControls: ReturnType<typeof gridHandlers>
  children?: React.ReactNode
  board: Board
  selected: Key | undefined
  viewport: Viewport
  handlers: CanvasHandlers
}>

type GroupBox = Frame & { minWidth: number; minHeight: number }

function KeyHandles({
  value,
  group,
}: Readonly<{ value: Key; group?: GroupBox }>) {
  const { x, y, width, height } = group ?? value
  const r = group ? 0 : value.r
  const left = -width / 2
  const top = -height / 2
  return (
    <g
      className="key-handles"
      data-handle-key={value.name}
      data-group-handles={group ? true : undefined}
      data-pivot-x={group?.x}
      data-pivot-y={group?.y}
      data-group-width={group?.width}
      data-group-height={group?.height}
      data-min-width={group?.minWidth}
      data-min-height={group?.minHeight}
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
        strokeDasharray={group ? '4 3' : undefined}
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
  grid,
  gridControls,
}: Pick<Props, 'board' | 'viewport' | 'handlers' | 'grid' | 'gridControls'>) {
  const outline = board.outlines.has(viewport.outline)
    ? viewport.outline
    : board.outlines.keySeq().first()
  return (
    <>
      <div className="canvas-tool-dock">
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
            aria-label="Grid settings"
            title="Grid settings"
            aria-expanded={grid.expanded}
            aria-controls={grid.expanded ? 'canvas-grid-settings' : undefined}
            onClick={gridControls.toggleControls}
          >
            <Settings2 />
          </button>
          {!grid.expanded && (
            <button
              type="button"
              aria-label="Snap to grid"
              title="Snap to grid (S)"
              aria-keyshortcuts="S"
              aria-pressed={grid.snap}
              onClick={gridControls.toggleSnap}
            >
              <Magnet />
            </button>
          )}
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

function groupBox(keys: List<Key>): GroupBox | undefined {
  const frame = keysFrame(keys)
  if (!frame) return
  return {
    ...frame,
    minWidth: Math.min(...keys.map((key) => key.width)),
    minHeight: Math.min(...keys.map((key) => key.height)),
  }
}

function lookingAt(
  key: Key,
  leader?: Key,
  preview?: GeometryChange,
  pivot?: Frame,
) {
  return leader && preview
    ? { ...key, ...relatedChange(key, leader, preview, pivot) }
    : key
}

function SelectionHandles({
  selected,
  keys,
  focus,
  leader,
  preview,
  pivot,
}: Readonly<{
  selected?: Key
  keys: List<Key>
  focus?: Path
  leader?: Key
  preview?: GeometryChange
  pivot?: Frame
}>) {
  if (!selected || !keys.some((key) => key.name === selected.name)) return null
  const active = lookingAt(selected, leader, preview, pivot)
  const group =
    depth(focus ?? []) < 7 || keys.size > 1
      ? groupBox(keys.map((key) => lookingAt(key, leader, preview, pivot)))
      : undefined
  return <KeyHandles value={active} group={group} />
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
  const drag = viewport.drag?.kind === 'pan' ? undefined : viewport.drag
  const picked = selectedKeys(board, selection)
  const pivot = keysFrame(picked)
  const editable = editableKeys(board.keys)
    .map((key) => key.name)
    .toSet()
  const leader = drag?.key ?? selected
  const points = !area || area === 'points'
  const limited = points && !!focus && focus.length >= 3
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
          limited && (displayOnly || (!chosen && !inside(key, focus)))
        const value = chosen
          ? lookingAt(key, leader, drag?.preview, pivot)
          : key
        return (
          <g key={key.name} opacity={dimmed ? 0.35 : 1}>
            <Keycap value={value} selected={chosen} displayOnly={displayOnly} />
          </g>
        )
      })}
      <SelectionHandles
        selected={selected}
        keys={picked}
        focus={focus}
        leader={leader}
        preview={drag?.preview}
        pivot={pivot}
      />
    </>
  )
}

function readableSpacing(spacing: Vector, minimum: number): Vector {
  return {
    x: spacing.x * Math.max(1, Math.ceil(minimum / spacing.x)),
    y: spacing.y * Math.max(1, Math.ceil(minimum / spacing.y)),
  }
}

function gridMarks(center: number, reach: number, spacing: number) {
  const start = Math.ceil((center - reach) / spacing)
  const count = Math.max(0, Math.floor((center + reach) / spacing) - start + 1)
  return Array.from({ length: count }, (_, index) => (start + index) * spacing)
}

function boardGridLines(
  center: Vector,
  reach: number,
  spacing: Partial<Vector>,
) {
  const { x, y } = spacing
  const vertical = x
    ? gridMarks(center.x, reach, x).map(
        (x) => `M${x} ${center.y - reach}v${reach * 2}`,
      )
    : []
  const horizontal = y
    ? gridMarks(center.y, reach, y).map(
        (y) => `M${center.x - reach} ${y}h${reach * 2}`,
      )
    : []
  return [...vertical, ...horizontal].join('')
}

function majorGridTile(spacing: Vector, maximum: number) {
  const largeX = spacing.x > maximum
  const largeY = spacing.y > maximum
  const width = largeX ? 1 : spacing.x
  const height = largeY ? 1 : spacing.y
  const vertical = largeX ? '' : `M0 0V${height}M${width} 0V${height}`
  const horizontal = largeY ? '' : `M0 0H${width}M0 ${height}H${width}`
  return { largeX, largeY, width, height, path: vertical + horizontal }
}

function MajorGrid({
  center,
  extent,
  transform,
  coverage,
  spacing,
}: Readonly<{
  center: Vector
  extent: number
  transform: string
  coverage: Frame
  spacing: Vector
}>) {
  const tile = majorGridTile(spacing, extent * 2)
  const sparse = {
    x: tile.largeX ? spacing.x : undefined,
    y: tile.largeY ? spacing.y : undefined,
  }
  return (
    <>
      {tile.path && (
        <>
          <defs>
            <pattern
              id="board-grid-major"
              patternUnits="userSpaceOnUse"
              width={tile.width}
              height={tile.height}
              patternTransform={transform}
            >
              <path className="board-grid-line" d={tile.path} />
            </pattern>
          </defs>
          <rect {...coverage} fill="url(#board-grid-major)" />
        </>
      )}
      {(sparse.x || sparse.y) && (
        <path
          className="board-grid-line"
          d={boardGridLines(center, extent * 6, sparse)}
          transform={transform}
        />
      )}
    </>
  )
}

function BoardGrid({
  frame,
  angle,
  origin,
  zoom,
  grid,
}: Readonly<{
  frame: Frame
  angle: number
  origin: Vector
  zoom: number
  grid: Grid
}>) {
  const extent = Math.max(frame.width, frame.height)
  const reach = extent * 32
  const major = readableSpacing({ x: grid.width, y: grid.height }, extent / 140)
  const minor = readableSpacing(minorSpacing(grid), extent / 380)
  const rect = {
    x: frame.x - reach,
    y: -frame.y - reach,
    width: reach * 2,
    height: reach * 2,
  }
  const transform = `translate(${origin.x} ${-origin.y}) rotate(${-angle})`
  const center = rotate({ x: frame.x - origin.x, y: origin.y - frame.y }, angle)
  const minorTile = Math.max(minor.x, minor.y) <= extent * 2
  return (
    <g className="board-grid" aria-hidden="true">
      <defs>
        {minorTile && (
          <pattern
            id="board-grid-dots"
            patternUnits="userSpaceOnUse"
            x={-minor.x / 2}
            y={-minor.y / 2}
            width={minor.x}
            height={minor.y}
            patternTransform={transform}
          >
            <circle
              cx={minor.x / 2}
              cy={minor.y / 2}
              r={Math.min(0.19 / zoom, minor.x / 5, minor.y / 5)}
            />
          </pattern>
        )}
      </defs>
      {minorTile && <rect {...rect} fill="url(#board-grid-dots)" />}
      <MajorGrid
        center={center}
        extent={extent}
        transform={transform}
        coverage={rect}
        spacing={major}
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
  gridOrigin,
  grid,
  gridControls,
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
      data-grid-settings={grid.expanded}
      data-mode={viewport.mode}
      data-drag={viewport.drag?.kind}
      aria-label="Board canvas"
    >
      <GridControls grid={grid} handlers={gridControls} />
      <div className="canvas-stage">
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
          onLostPointerCapture={handlers.onLostPointerCapture}
          onClick={handlers.onClick}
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
            <BoardGrid
              frame={frame}
              angle={gridAngle}
              origin={gridOrigin}
              zoom={viewport.zoom}
              grid={grid}
            />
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
        <CanvasTools
          board={board}
          viewport={viewport}
          handlers={handlers}
          grid={grid}
          gridControls={gridControls}
        />
      </div>
    </section>
  )
}
