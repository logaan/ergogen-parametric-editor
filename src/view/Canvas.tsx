import { rotate } from '../models/shapes'
import {
  Focus,
  Hand,
  Minus,
  MousePointer2,
  Plus,
  Rotate3D,
  Settings2,
} from 'lucide-react'
import { flipShortcut, transparencyShortcut } from '../controllers/actions'
import type { CanvasHandlers, Viewport } from '../controllers/canvas'
import type { gridHandlers } from '../controllers/grid'
import { editableKeys, keyLegend, type Board, type Key } from '../models/design'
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
import { List, type Set } from 'immutable'
import type { Path } from '../models/tree'
import { keyHidden, type Visibility } from '../models/visibility'
import { keyboardId } from '../models/layerTree'
import { wrapLabel } from '../models/wrapLabel'
import { CasePlanButton, CaseView, type CaseViewProps } from './CaseView'
import { GridControls } from './GridControls'
import { VisibilityDrawer, visibilityIcon } from './VisibilityDrawer'
import './canvas.css'

type BoardPose = Vector & Readonly<{ r?: number }>
type PointVisibility = 'outline' | 'transparent'

export type Companion = Readonly<{
  id: string
  name: string
  board: Board
  orderedKeys: List<Key>
  hidden: Set<string>
  faded?: Set<string>
  outlined?: Set<string>
  scene: React.ReactNode
  offset: BoardPose
  frame?: Frame
}>

type Props = Readonly<{
  capture?: React.SVGProps<SVGSVGElement>
  caseView?: CaseViewProps
  focus?: Path
  selection: List<Path>
  area?: string | number
  grid: Grid
  gridPose?: BoardPose
  gridControls: ReturnType<typeof gridHandlers>
  scene?: React.ReactNode
  crumbs?: React.ReactNode
  toolActive?: boolean
  children?: React.ReactNode
  hidden: Set<string>
  faded?: Set<string>
  outlined?: Set<string>
  visibility?: Readonly<{
    state: Visibility
    expanded: boolean
    toggle: React.MouseEventHandler<HTMLButtonElement>
    choose: React.MouseEventHandler<HTMLButtonElement>
  }>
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
  visibility,
}: Readonly<{ value: Key; selected: boolean; displayOnly: boolean; visibility?: PointVisibility }>) {
  const { name, x, y, r, helper } = value
  const legend = helper ? undefined : keyLegend(value)
  const label = keyLabel(name, legend)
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
      data-point-visibility={visibility}
      {...accessibility}
    >
      <title>{displayOnly ? label : label + instructions}</title>
      {legend === undefined ? (
        <HelperPoint />
      ) : (
        <Keycap value={value} legend={legend} />
      )}
    </g>
  )
}

function keyLabel(name: string, legend?: string) {
  if (legend === undefined) return `Helper point ${name}`
  return legend && legend !== name ? `${name} · ${legend}` : name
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

const legendFontSize = 2.6
const legendLeading = 1.15

function KeyLegend({
  label,
  width,
  height,
  center,
}: Readonly<{ label: string; width: number; height: number; center: number }>) {
  const length = Array.from(label).length
  if (!length || width <= 0 || height <= 0) return null
  const letterWidth = /^[\p{ASCII}\p{Script=Latin}]+$/u.test(label) ? 0.65 : 1
  const size = Math.min(
    legendFontSize,
    width / letterWidth,
    Math.sqrt((width * height) / (length * letterWidth * legendLeading)),
  )
  const lineWidth = Math.min(
    length,
    Math.max(1, Math.floor(width / (size * letterWidth))),
  )
  const lines = wrapLabel(label, lineWidth)
  const fontSize = Math.min(size, height / (lines.size * legendLeading))
  const step = fontSize * legendLeading
  const first = center - ((lines.size - 1) * step) / 2
  return (
    <text
      className="key-legend"
      fontSize={fontSize}
      textAnchor="middle"
      dominantBaseline="central"
    >
      {lines.map((line, index) => (
        <tspan key={index} x={0} y={first + index * step}>
          {line}
        </tspan>
      ))}
    </text>
  )
}

function Keycap({ value, legend }: Readonly<{ value: Key; legend: string }>) {
  const { width, height } = value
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
      <KeyLegend
        label={legend}
        width={(width - 2 * inset) * 0.86}
        height={(height - 2.5 * inset) * 0.84}
        center={-inset / 4}
      />
    </>
  )
}

function SelectionVisibility({ visibility }: Pick<Props, 'visibility'>) {
  const state = visibility?.state ?? 'visible'
  const tooltip = visibility
    ? `Selection visibility (${transparencyShortcut}) · Double-click to ${state === 'hidden' ? 'show' : 'hide'}`
    : 'Select a layer to change visibility'
  return (
    <button
      type="button"
      aria-label="Selection visibility"
      aria-description={visibility && `Selection is ${state}`}
      title={tooltip}
      aria-keyshortcuts={visibility && transparencyShortcut}
      aria-expanded={visibility?.expanded}
      aria-controls={visibility?.expanded ? 'canvas-visibility-drawer' : undefined}
      data-selection-visibility={visibility?.state}
      disabled={!visibility}
      onClick={visibility?.toggle}
    >
      {visibilityIcon(state)}
    </button>
  )
}

function CanvasTools({
  viewport,
  handlers,
  grid,
  gridControls,
  toolActive,
  visibility,
  shared,
}: Pick<Props, 'viewport' | 'handlers' | 'grid' | 'gridControls' | 'toolActive' | 'visibility'> & { shared: boolean }) {
  const fit = shared ? 'Fit all boards' : 'Fit board'
  return (
    <>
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
        <span className="canvas-tool-divider" aria-hidden="true" />
        <SelectionVisibility visibility={visibility} />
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
          title={`${fit} (Mod+0 or F)`}
          aria-keyshortcuts="Control+0 Meta+0 F"
          onClick={handlers.onFit}
        >
          <Focus />
        </button>
        <button
          type="button"
          aria-label="Zoom out"
          title="Zoom out (Mod+- or Mod+_ or -) · Pinch in or Ctrl/⌘+wheel down"
          aria-keyshortcuts="Control+- Meta+- Control+Shift+- Meta+Shift+- -"
          data-factor={-0.2}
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
          title="Zoom in (Mod++ or Mod+= or + or =) · Pinch out or Ctrl/⌘+wheel up"
          aria-keyshortcuts="Control+Plus Meta+Plus Control+Shift+= Meta+Shift+= Control+= Meta+= Plus Shift+= ="
          data-factor={0.2}
          onClick={handlers.onZoom}
        >
          <Plus />
        </button>
      </div>
      {visibility?.expanded && (
        <VisibilityDrawer state={visibility.state} onChoose={visibility.choose} />
      )}
    </>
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

function pointVisibility(board: Board, key: Key, outlined?: Set<string>, faded?: Set<string>): PointVisibility | undefined {
  if (outlined && keyHidden(outlined, key, board)) return 'outline'
  if (faded && keyHidden(faded, key, board)) return 'transparent'
}

function pointOpacity(visibility: PointVisibility | undefined, dimmed: boolean) {
  if (visibility === 'transparent') return 0.5
  if (visibility === 'outline') return 1
  return dimmed ? 0.35 : 1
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
  faded,
  outlined,
  scene,
  inactive,
}: Pick<
  Props,
  'area' | 'board' | 'focus' | 'selection' | 'selected' | 'viewport' | 'hidden' | 'faded' | 'outlined' | 'scene'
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
        const visibility = pointVisibility(board, key, outlined, faded)
        const value = chosen
          ? lookingAt(key, leader, drag?.preview, pivot)
          : key
        return (
          <g key={key.name} opacity={pointOpacity(visibility, dimmed)}>
            <BoardPoint value={value} selected={chosen} displayOnly={displayOnly} visibility={visibility} />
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

function canvasVisibility(hidden: Set<string>, faded?: Set<string>, outlined?: Set<string>) {
  const root = hidden.has(keyboardId)
    ? 'hidden'
    : outlined?.has(keyboardId)
      ? 'outline'
      : faded?.has(keyboardId) ? 'transparent' : undefined
  const groupFade = root === 'transparent' && !outlined?.size
  return { root, groupFade, hidden: hidden.remove(keyboardId), faded: groupFade ? undefined : faded }
}

function CompanionBoard({ companion, viewport, onActivate }: Readonly<{
  companion: Companion
  viewport: Viewport
  onActivate: Props['onActivate']
}>) {
  const { id, name, board, orderedKeys, hidden, faded, outlined, scene, offset, frame } = companion
  const layers = canvasVisibility(hidden, faded, outlined)
  const { x, y, width, height } = frame ?? keysFrame(orderedKeys) ?? padFrame()
  return (
    <g className="canvas-board canvas-companion" data-board-id={id}
      transform={boardTransform(offset)} data-board-visibility={layers.root}
      data-board-faded={layers.groupFade} onPointerDown={onActivate}>
      <title>{`Edit ${name}`}</title>
      <rect className="canvas-companion-target" x={x - width / 2} y={-y - height / 2}
        width={Math.max(width, 1)} height={Math.max(height, 1)} />
      <g {...companionAccessibility} className="canvas-companion-content">
        <g data-board-content={id} className="canvas-board-content">
          <BoardKeys board={board} orderedKeys={orderedKeys} hidden={layers.hidden} faded={layers.faded} outlined={outlined} scene={scene}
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
  const start = Math.ceil((center - reach) / spacing - 0.5)
  const count = Math.max(0, Math.floor((center + reach) / spacing - 0.5) - start + 1)
  return Array.from({ length: count }, (_, index) => (start + index + 0.5) * spacing)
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

function GridMargin({ spacing, grid }: { spacing: Vector; grid: Grid }) {
  if (spacing.x !== grid.width || spacing.y !== grid.height) return null
  const w = Math.min(grid.contentWidth, spacing.x)
  const h = Math.min(grid.contentHeight, spacing.y)
  const x = (spacing.x - w) / 2
  const y = (spacing.y - h) / 2
  return <path className="board-grid-margin" d={`M0 0h${spacing.x}v${spacing.y}H0Z M${x} ${y}h${w}v${h}h${-w}Z`} />
}

function MajorGrid({
  grid,
  center,
  extent,
  coverage,
  spacing,
}: Readonly<{
  center: Vector
  extent: number
  coverage: Frame
  grid: Grid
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
              x={-tile.width / 2}
              y={-tile.height / 2}
              width={tile.width}
              height={tile.height}
            >
              <GridMargin spacing={{ x: tile.width, y: tile.height }} grid={grid} />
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
        />
      )}
    </>
  )
}

function BoardGrid({
  pose = { x: 0, y: 0, r: 0 },
  frame,
  zoom,
  grid,
}: Readonly<{
  frame: Frame
  pose?: BoardPose
  zoom: number
  grid: Grid
}>) {
  const extent = Math.max(frame.width, frame.height)
  const reach = extent * 32
  const local = rotate({ x: frame.x - pose.x, y: frame.y - pose.y }, -(pose.r ?? 0))
  const major = readableSpacing({ x: grid.width, y: grid.height }, extent / 140)
  const minor = readableSpacing(minorSpacing(grid), extent / 380)
  const rect = {
    x: local.x - reach,
    y: -local.y - reach,
    width: reach * 2,
    height: reach * 2,
  }
  const center = { x: local.x, y: -local.y }
  const minorTile = Math.max(minor.x, minor.y) <= extent * 2
  return (
    <g className="board-grid" aria-hidden="true" transform={boardTransform(pose)}>
      <defs>
        {minorTile && (
          <pattern
            id="board-grid-dots"
            patternUnits="userSpaceOnUse"
            x={-minor.x / 2}
            y={-minor.y / 2}
            width={minor.x}
            height={minor.y}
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
        grid={grid}
        center={center}
        extent={extent}
        coverage={rect}
        spacing={major}
      />
    </g>
  )
}

export function Canvas({ caseView, ...plan }: Props) {
  if (!caseView) return <PlanCanvas {...plan} />
  if (caseView.view.plan)
    return <PlanCanvas {...plan} caseControl={<CasePlanButton view={caseView.view} />} />
  return (
      <section className="board-canvas" data-area="cases" aria-label="Board canvas">
        <div className="canvas-stage">
          <CaseView {...caseView} />
          {plan.crumbs}
        </div>
      </section>
    )
}

function PlanCanvas({
  focus,
  caseControl,
  capture,
  selection,
  area,
  grid,
  gridControls,
  scene,
  crumbs,
  toolActive,
  children,
  hidden,
  faded,
  outlined,
  visibility,
  board,
  activeBoardId,
  pose,
  companions,
  onActivate,
  gridPose,
  constructionOverlay,
  keyboardOverlay,
  orderedKeys,
  selected,
  viewport,
  handlers,
}: Omit<Props, 'caseView'> & { caseControl?: React.ReactNode }) {
  const shared = !!companions?.size
  const empty = emptyBoard(board)
  const transform = boardTransform(pose)
  const layers = canvasVisibility(hidden, faded, outlined)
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
      data-active-visibility={layers.root}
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
              pose={gridPose}
              frame={frame}
              zoom={viewport.zoom}
              grid={grid}
            />
          )}
          <g data-scene-bounds="true">
            {companions?.map((companion) => (
              <CompanionBoard key={companion.id} companion={companion} viewport={viewport} onActivate={onActivate} />
            ))}
            <g className="canvas-board" data-board-id={activeBoardId} data-active-board="true" transform={transform}
              data-board-visibility={layers.root} data-board-faded={layers.groupFade}>
              <g data-board-content={activeBoardId} className="canvas-board-content">
                <BoardKeys
                  scene={scene}
                  focus={focus}
                  area={area}
                  selection={selection}
                  board={board}
                  orderedKeys={orderedKeys ?? board.keys}
                  selected={selected}
                  viewport={viewport}
                  hidden={layers.hidden}
                  faded={layers.faded}
                  outlined={outlined}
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
        {caseControl}
        {!shared && empty && (
          <p className="canvas-empty">No geometry in this configuration</p>
        )}
        <CanvasTools
          viewport={viewport}
          handlers={handlers}
          grid={grid}
          gridControls={gridControls}
          toolActive={toolActive}
          visibility={visibility}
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
