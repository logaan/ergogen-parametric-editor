import {
  Focus,
  Hand,
  Minus,
  MousePointer2,
  Plus,
  Rotate3D,
  Settings2,
} from 'lucide-react'
import { flipShortcut } from '../controllers/actions'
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
import { List, type Set } from 'immutable'
import type { Path } from '../models/tree'
import { keyHidden } from '../models/visibility'
import { GridControls } from './GridControls'
import './canvas.css'

type BoardPose = Vector & Readonly<{ r?: number }>

export type Companion = Readonly<{
  id: string
  name: string
  board: Board
  orderedKeys: List<Key>
  hidden: Set<string>
  scene: React.ReactNode
  offset: BoardPose
  frame?: Frame
}>

type Props = Readonly<{
  capture?: React.SVGProps<SVGSVGElement>
  focus?: Path
  selection: List<Path>
  area?: string | number
  gridAngle: number
  gridOrigin: Vector
  grid: Grid
  gridControls: ReturnType<typeof gridHandlers>
  scene?: React.ReactNode
  crumbs?: React.ReactNode
  toolActive?: boolean
  children?: React.ReactNode
  hidden: Set<string>
  board: Board
  activeBoardId?: string
  pose?: BoardPose
  companions?: List<Companion>
  onActivate?: React.PointerEventHandler<SVGGElement>
  constructionOverlay?: React.ReactNode
  keyboardOverlay?: React.ReactNode
  orderedKeys?: List<Key>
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
        <title>Rotate selection</title>
        <circle className="key-handle-target" cx={0} cy={top - 5.5} r={3.2} />
        <circle className="key-handle" cx={0} cy={top - 5.5} r={1.1} />
      </g>
      {Object.entries(corners).map(([corner, point]) => (
        <g key={corner} data-handle={corner} className="key-resize">
          <title>Resize from {corner} corner</title>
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

function BoardPoint({
  value,
  selected,
  displayOnly,
}: Readonly<{ value: Key; selected: boolean; displayOnly: boolean }>) {
  const { name, x, y, r, helper } = value
  const label = helper ? `Helper point ${name}` : name
  const instructions = ' · Select (Enter or Space) · Move (arrows, Shift for larger steps)'
  const accessibility = displayOnly
    ? { 'aria-hidden': true }
    : { role: 'button', 'aria-label': label, 'aria-pressed': selected, tabIndex: 0 }
  return (
    <g
      className="board-key"
      data-key={name}
      data-helper-point={helper || undefined}
      transform={`translate(${x},${-y}) rotate(${-r})`}
      data-display-only={displayOnly || undefined}
      {...accessibility}
    >
      <title>{displayOnly ? label : label + instructions}</title>
      {helper ? <HelperPoint /> : <Keycap value={value} />}
    </g>
  )
}

function HelperPoint() {
  return (
    <>
      <circle className="helper-target" r={2.75} />
      <circle className="helper-mark" r={1.45} />
      <path className="helper-mark" d="M-2.75 0h2m1.5 0h2M0 -2.75v2m0 1.5v2" />
    </>
  )
}

function Keycap({ value }: Readonly<{ value: Key }>) {
  const { width, height, column } = value
  const left = -width / 2
  const top = -height / 2
  const inset = Math.min(1.15, width / 7, height / 7)
  return (
    <>
      <rect
        className="key-shadow"
        x={left}
        y={top + 0.2}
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
    </>
  )
}

function CanvasTools({
  viewport,
  handlers,
  grid,
  gridControls,
  toolActive,
  shared,
}: Pick<Props, 'viewport' | 'handlers' | 'grid' | 'gridControls' | 'toolActive'> & { shared: boolean }) {
  const fit = shared ? 'Fit all boards' : 'Fit board'
  return (
    <div className="canvas-tools" role="group" aria-label="Canvas controls">
      <button
        type="button"
        aria-label="Select and move objects"
        title="Select and move objects (V)"
        aria-keyshortcuts="V"
        aria-pressed={viewport.mode === 'select' && !toolActive}
        data-mode="select"
        onClick={handlers.onMode}
      >
        <MousePointer2 />
      </button>
      <button
        type="button"
        aria-label="Pan canvas"
        title="Pan canvas (H) · Scroll in either direction or Shift+wheel to pan horizontally"
        aria-keyshortcuts="H"
        aria-pressed={viewport.mode === 'pan'}
        data-mode="pan"
        onClick={handlers.onMode}
      >
        <Hand />
      </button>
      <button
        type="button"
        className="canvas-flip"
        aria-label="Flip board"
        title={`View ${viewport.flipped ? 'front' : 'back'} of board (${flipShortcut})`}
        aria-keyshortcuts={flipShortcut}
        aria-pressed={viewport.flipped}
        onClick={handlers.onFlip}
      >
        <Rotate3D />
        {viewport.flipped && <span>Back</span>}
      </button>
      <span className="canvas-tool-divider" aria-hidden="true" />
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
      <span className="canvas-tool-divider" aria-hidden="true" />
      <button
        type="button"
        aria-label={fit}
        title={`${fit} (F)`}
        aria-keyshortcuts="F"
        onClick={handlers.onFit}
      >
        <Focus />
      </button>
      <button
        type="button"
        aria-label="Zoom out"
        title="Zoom out (-) · Pinch in or Ctrl/⌘+wheel down"
        aria-keyshortcuts="-"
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
        title="Zoom in (+) · Pinch out or Ctrl/⌘+wheel up"
        aria-keyshortcuts="+"
        data-factor={1.2}
        onClick={handlers.onZoom}
      >
        <Plus />
      </button>
    </div>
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

function editableNames(board: Board, inactive?: boolean) {
  const keys = inactive ? List<Key>() : editableKeys(board.keys)
  return keys.map((key) => key.name).toSet()
}

function BoardKeys({
  board,
  orderedKeys,
  focus,
  selection,
  selected,
  viewport,
  area,
  hidden,
  scene,
  inactive,
}: Pick<
  Props,
  'area' | 'board' | 'focus' | 'selection' | 'selected' | 'viewport' | 'hidden' | 'scene'
> & { orderedKeys: List<Key>; inactive?: boolean }) {
  const drag = viewport.drag?.kind === 'pan' ? undefined : viewport.drag
  const keys = orderedKeys.filter((key) => !keyHidden(hidden, key, board))
  const picked = selectedKeys(board, selection).filter((key) => !keyHidden(hidden, key, board))
  const pivot = keysFrame(picked)
  const editable = editableNames(board, inactive)
  const leader = drag?.key ?? selected
  const points = !area || area === 'points'
  const limited = points && !!focus && focus.length >= 3
  const names =
    area === 'points'
      ? pointSelectionKeys(board, selection.last() ?? [], selection)
          .map((key) => key.name)
          .toSet()
      : selection.map((path) => path[1]).toSet()
  const sceneLayer = <g key="scene" className="canvas-scene">{scene}</g>
  const keyLayer = (
    <g key="keys" className="canvas-keys">
      {keys.map((key) => {
        const displayOnly = !editable.has(key.name)
        const chosen = !displayOnly && points && names.has(key.name)
        const dimmed =
          limited && (displayOnly || (!chosen && !inside(key, focus)))
        const value = chosen
          ? lookingAt(key, leader, drag?.preview, pivot)
          : key
        return (
          <g key={key.name} opacity={dimmed ? 0.35 : 1}>
            <BoardPoint value={value} selected={chosen} displayOnly={displayOnly} />
          </g>
        )
      })}
    </g>
  )
  return (
    <>
      {viewport.flipped ? [keyLayer, sceneLayer] : [sceneLayer, keyLayer]}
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

function emptyBoard(board: Board) {
  return board.keys.isEmpty() && board.outlines.isEmpty() && !board.pcb.length && !board.shapes.cases.length
}

function EmptyBoardMark({ x, y }: Vector) {
  return (
    <text className="canvas-empty-mark" x={x} y={-y} textAnchor="middle" dominantBaseline="central">
      No geometry in this configuration
    </text>
  )
}

function boardTransform(pose?: BoardPose) {
  if (!pose) return
  const { x, y, r } = pose
  const translate = `translate(${x},${-y})`
  return r ? `${translate} rotate(${-r})` : translate
}

const companionAccessibility = { inert: true, 'aria-hidden': true } as const

function CompanionBoard({ companion, viewport, onActivate }: Readonly<{
  companion: Companion
  viewport: Viewport
  onActivate: Props['onActivate']
}>) {
  const { id, name, board, orderedKeys, hidden, scene, offset, frame } = companion
  const { x, y, width, height } = frame ?? keysFrame(orderedKeys) ?? padFrame()
  return (
    <g className="canvas-board canvas-companion" data-board-id={id}
      transform={boardTransform(offset)} onPointerDown={onActivate}>
      <title>{`Edit ${name}`}</title>
      <rect className="canvas-companion-target" x={x - width / 2} y={-y - height / 2}
        width={Math.max(width, 1)} height={Math.max(height, 1)} />
      <g {...companionAccessibility} className="canvas-companion-content">
        <g data-board-content={id}>
          <BoardKeys board={board} orderedKeys={orderedKeys} hidden={hidden} scene={scene}
            viewport={viewport} selection={List()} selected={undefined} inactive />
        </g>
        {emptyBoard(board) && <EmptyBoardMark x={x} y={y} />}
      </g>
    </g>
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
  scene,
  crumbs,
  toolActive,
  children,
  hidden,
  board,
  activeBoardId,
  pose,
  companions,
  onActivate,
  constructionOverlay,
  keyboardOverlay,
  orderedKeys,
  selected,
  viewport,
  handlers,
}: Props) {
  const shared = !!companions?.size
  const empty = emptyBoard(board)
  const transform = boardTransform(pose)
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
      <div className="canvas-stage">
        <svg
          {...capture}
          className="board-drawing"
          data-flipped={viewport.flipped || undefined}
          aria-label="Board layout"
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
          <g data-scene-bounds="true">
            {companions?.map((companion) => (
              <CompanionBoard key={companion.id} companion={companion} viewport={viewport} onActivate={onActivate} />
            ))}
            <g className="canvas-board" data-board-id={activeBoardId} data-active-board="true" transform={transform}>
              <g data-board-content={activeBoardId}>
                <BoardKeys
                  scene={scene}
                  focus={focus}
                  area={area}
                  selection={selection}
                  board={board}
                  orderedKeys={orderedKeys ?? board.keys}
                  selected={selected}
                  viewport={viewport}
                  hidden={hidden}
                />
              </g>
              {shared && empty && <EmptyBoardMark x={0} y={0} />}
            </g>
          </g>
          <g className="overlay" transform={transform}>{children}</g>
          {constructionOverlay}
          {keyboardOverlay}
        </svg>
        {crumbs}
        {!shared && empty && (
          <p className="canvas-empty">No geometry in this configuration</p>
        )}
        <CanvasTools
          viewport={viewport}
          handlers={handlers}
          grid={grid}
          gridControls={gridControls}
          toolActive={toolActive}
          shared={shared}
        />
      </div>
      <GridControls
        grid={grid}
        handlers={gridControls}
        visible={viewport.grid}
        onGrid={handlers.onGrid}
      />
    </section>
  )
}
