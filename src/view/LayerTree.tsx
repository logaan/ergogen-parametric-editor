import {
  Box,
  Braces,
  ChevronDown,
  ChevronRight,
  CircuitBoard,
  Columns3,
  Cpu,
  FileText,
  Grid3X3,
  Keyboard,
  Layers3,
  ListOrdered,
  MapPin,
  PenTool,
  Plus,
  Rows3,
  Ruler,
  Shapes,
  SlidersHorizontal,
  X,
  type LucideIcon,
} from 'lucide-react'
import type { List } from 'immutable'
import type { CSSProperties, MouseEventHandler } from 'react'
import { workspaceShortcuts } from '../controllers/actions'
import {
  keepLayerButtonActivation,
  type treeHandlers,
} from '../controllers/layerTree'
import { keyboardId, type TreeRow } from '../models/layerTree'
import { isKeyDefaults } from '../models/tree'
import { VisibilityDrawer, visibilityIcon } from './VisibilityDrawer'
import './layerTree.css'

type LayerBoard = Readonly<{
  id: string
  name: string
  active: boolean
  handlers: ReturnType<typeof treeHandlers>
}>

type CloseHandler = MouseEventHandler<HTMLButtonElement>

type Props = Readonly<{
  boards: List<LayerBoard>
  onAdd: () => void
  onClose: CloseHandler
}>

const sectionIcons: Record<string, LucideIcon> = {
  cases: Box,
  keyboard: Keyboard,
  meta: FileText,
  outlines: PenTool,
  pcbs: CircuitBoard,
  points: MapPin,
  units: Ruler,
  variables: Braces,
}

const pointIcons: Record<string, LucideIcon> = {
  columns: Columns3,
  rows: Rows3,
  zones: Grid3X3,
}

const pcbIcons: Record<string, LucideIcon> = {
  footprints: Cpu,
  outlines: Layers3,
}

function pointGlyph(path: TreeRow['path']): LucideIcon {
  if (isKeyDefaults(path)) return SlidersHorizontal
  if (path.length >= 7 && path[5] === 'rows') return Keyboard
  const parent = pointIcons[String(path.at(-2))]
  return parent ?? MapPin
}

const branchIcons: Record<string, (path: TreeRow['path']) => LucideIcon> = {
  cases: (path) => (path.length === 2 ? Box : Layers3),
  outlines: (path) => (path.length === 2 ? Layers3 : Shapes),
  pcbs: (path) => pcbIcons[String(path[2])] ?? CircuitBoard,
  points: pointGlyph,
}

function glyph({ path }: TreeRow): LucideIcon {
  const section = String(path[0])
  if (path.length === 1) return sectionIcons[section] ?? FileText
  return (
    branchIcons[section]?.(path) ??
    (typeof path.at(-1) === 'number' ? ListOrdered : Braces)
  )
}

function TreeToggle({
  row,
  handlers,
}: Readonly<{ row: TreeRow; handlers: LayerBoard['handlers'] }>) {
  const Chevron = row.expanded ? ChevronDown : ChevronRight
  const title = `${row.expanded ? 'Collapse' : 'Expand'} ${row.label} (${row.expanded ? '←' : '→'})`
  return (
    <button
      type="button"
      className="layer-tree-toggle"
      data-path={JSON.stringify(row.path)}
      aria-hidden="true"
      tabIndex={-1}
      onClick={handlers.toggle}
      title={title}
    >
      <Chevron />
    </button>
  )
}

type RowProps = Readonly<{
  row: TreeRow
  handlers: LayerBoard['handlers']
  tabStop: boolean
}>

function workspaceShortcut(row: TreeRow) {
  const shortcut =
    workspaceShortcuts[row.path[0] as keyof typeof workspaceShortcuts]
  return row.path.length === 1 && shortcut ? `${shortcut} or ` : ''
}

function pointSource(row: TreeRow) {
  if (row.path[0] !== 'points' || row.path.length === 1) return ''
  const source = row.inherited ? 'Inherited at ' : ''
  return '\n' + source + row.path.join('.')
}

function treeTitle(row: TreeRow, unavailable: boolean) {
  const shortcut = workspaceShortcut(row)
  const label = [row.label, row.detail].filter(Boolean).join(' · ')
  const branch = row.expanded ? '← to collapse' : '→ to expand'
  const activate = shortcut + 'Enter' + (row.branch ? ', ' + branch : '')
  const title = `${label} (${unavailable ? 'hidden' : activate})`
  const edit = row.editable && !unavailable ? '\nDouble-click to rename · Drag to reorder siblings' : ''
  return title + edit + pointSource(row)
}

function LayerName({ row, handlers }: RowProps) {
  const name = row.path.at(-1)!
  const value = typeof name === 'number' ? 'part' + (name + 1) : name
  const { edit } = handlers
  return (
    <div className="layer-name">
      <input autoFocus aria-label="Layer name" defaultValue={value}
        data-path={JSON.stringify(row.path)} aria-invalid={!!edit.state.error}
        title="Rename layer (Enter to save, Esc to cancel)"
        onFocus={edit.focus} onBlur={edit.blur} onKeyDown={edit.keyDown} />
      {edit.state.error && <span role="alert">{edit.state.error}</span>}
    </div>
  )
}

function TreeButton({ row, handlers, tabStop }: RowProps) {
  const Icon = glyph(row)
  const unavailable = row.hidden && row.path.length > 1
  const editable = row.editable && !unavailable
  const { edit } = handlers
  const drop = edit.state.target === JSON.stringify(row.path)
  return (
    <button
      type="button"
      className="layer-tree-item"
      role="treeitem"
      data-path={JSON.stringify(row.path)}
      tabIndex={tabStop ? 0 : -1}
      aria-level={row.depth + 1}
      aria-selected={row.selected}
      aria-disabled={unavailable}
      aria-expanded={row.branch ? row.expanded : undefined}
      aria-description={row.inherited ? 'Inherited value' : undefined}
      ref={row.active ? handlers.reveal : undefined}
      onClick={handlers.select}
      onDoubleClick={editable ? edit.begin : undefined}
      draggable={editable}
      data-drop={drop ? (edit.state.after ? 'after' : 'before') : undefined}
      onDragStart={edit.start}
      onDragOver={edit.over}
      onDragLeave={edit.leave}
      onDragEnd={edit.reset}
      onDrop={edit.drop}
      onKeyDown={handlers.keyDown}
      onFocus={handlers.onFocus}
      title={treeTitle(row, unavailable)}
    >
      <Icon className="layer-tree-symbol" aria-hidden="true" />
      <span className="layer-tree-label">{row.label}</span>
      {row.detail && <span className="layer-tree-detail">{row.detail}</span>}
    </button>
  )
}

function visibilityMode(hidden: boolean, outlined: boolean, faded: boolean) {
  if (hidden) return 'hidden'
  if (outlined) return 'outline'
  return faded ? 'transparent' : 'visible'
}

function inheritedVisibility(row: TreeRow) {
  if (row.hidden && !row.hiddenHere) return ' · Parent hidden'
  if (row.outlined && !row.outlinedHere) return ' · Parent outlines only'
  if (row.faded && !row.fadedHere) return ' · Parent at 50% opacity'
  return ''
}

function VisibilityButton({
  row,
  handlers,
}: Pick<RowProps, 'row' | 'handlers'>) {
  const state = visibilityMode(row.hidden, row.outlined, row.faded)
  const target = isKeyDefaults(row.path)
    ? 'points using ' + row.path.join('.')
    : row.label
  const label = 'Visibility options for ' + target
  const action = row.hiddenHere ? 'show' : 'hide'
  const inherited = inheritedVisibility(row)
  return (
    <button
      type="button"
      className="layer-tree-visibility"
      data-path={JSON.stringify(row.path)}
      aria-label={label}
      aria-expanded={handlers.drawer === JSON.stringify(row.path)}
      aria-keyshortcuts="Shift+H"
      title={`${label} (Shift+H) · Double-click to ${action}${inherited}`}
      onClick={handlers.toggleVisibility}
      onKeyDown={handlers.visibilityKey}
    >
      {visibilityIcon(state)}
    </button>
  )
}

type CloseControl = Readonly<{ id: string; onClose: CloseHandler }>

function CloseButton({ id, label, onClose }: CloseControl & { label: string }) {
  const title = `Close ${label} (Enter or Space)`
  return (
    <button
      type="button"
      className="layer-tree-visibility"
      data-id={id}
      aria-label={`Close ${label}`}
      title={title}
      onClick={onClose}
      onKeyDown={keepLayerButtonActivation}
    >
      <X aria-hidden="true" />
    </button>
  )
}

function TreeItem(props: RowProps & { close?: CloseControl }) {
  const { row, handlers } = props
  const style = { '--tree-depth': row.depth } as CSSProperties
  const path = JSON.stringify(row.path)
  return (
    <>
      <div
        className="layer-tree-row"
        role="presentation"
        style={style}
        data-depth={row.depth}
        data-selected={row.selected}
        data-active={row.active}
        data-inherited={row.inherited}
        data-faded={row.faded}
        data-faded-here={row.fadedHere}
        data-hidden={row.hidden}
        data-hidden-here={row.hiddenHere}
      >
        {row.branch && <TreeToggle row={row} handlers={handlers} />}
        {handlers.edit.state.editing === path ? <LayerName {...props} /> : <TreeButton {...props} />}
        {props.close && <CloseButton {...props.close} label={row.label} />}
        {row.path[0] !== 'keyboard' && (
          <VisibilityButton row={row} handlers={handlers} />
        )}
      </div>
      {handlers.drawer === path && (
        <VisibilityDrawer
          path={path}
          state={visibilityMode(
            row.hiddenHere,
            row.outlinedHere,
            row.fadedHere,
          )}
          onChoose={handlers.setVisibility}
        />
      )}
    </>
  )
}

function boardStatus(row: TreeRow) {
  if (row.hidden) return 'Hidden'
  if (row.outlined) return 'Outline only'
  return row.faded ? '50%' : ''
}

function BoardTree({
  board,
  onClose,
}: Readonly<{ board: LayerBoard; onClose?: CloseHandler }>) {
  const { id, name, active, handlers } = board
  const label = onClose ? name : 'Layers'
  return (
    <div
      className="layer-tree-board"
      data-current={onClose && active}
      role="tree"
      aria-label={label}
      aria-multiselectable="true"
      ref={active ? undefined : handlers.track}
    >
      {handlers.rows.map((row) => {
        const path = JSON.stringify(row.path)
        const close =
          onClose && path === keyboardId ? { id, onClose } : undefined
        return (
          <TreeItem
            key={path}
            row={{
              ...row,
              label: close ? name : row.label,
              detail: path === keyboardId ? boardStatus(row) : row.detail,
              active: active && row.active,
              selected: active && row.selected,
            }}
            handlers={handlers}
            tabStop={path === handlers.focused}
            close={close}
          />
        )
      })}
    </div>
  )
}

export function LayerTree({ boards, onAdd, onClose }: Props) {
  const construction = boards.find(board => board.active)?.handlers.construction
  const action = construction?.show ? 'Show' : 'Hide'
  const close = boards.size > 1 ? onClose : undefined
  return (
    <aside className="layer-tree" aria-label="Layers">
      <div className="layer-tree-heading">
        <Layers3 aria-hidden="true" />
        <h2 id="layer-tree-title">Layers</h2>
        {construction && (
          <button className="construction-toggle" type="button" onClick={construction.toggle}
            title={`${action} all outlines starting with _ on the active keyboard (Enter or Space)`}>
            {action} construction
          </button>
        )}
      </div>
      <div className="layer-tree-scroll">
        {boards.map((board) => (
          <BoardTree key={board.id} board={board} onClose={close} />
        ))}
      </div>
      <div className="layer-tree-footer">
        <button
          type="button"
          className="layer-tree-add"
          title="Open Home to add another keyboard (Enter or Space)"
          onClick={onAdd}
          onKeyDown={keepLayerButtonActivation}
        >
          <Plus aria-hidden="true" />
          Add another
        </button>
      </div>
    </aside>
  )
}
