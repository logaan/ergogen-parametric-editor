import {
  Box,
  Braces,
  ChevronDown,
  ChevronRight,
  CircuitBoard,
  Columns3,
  Cpu,
  Eye,
  EyeOff,
  FileText,
  Grid3X3,
  Keyboard,
  Layers3,
  ListOrdered,
  MapPin,
  PanelLeftClose,
  PenTool,
  Rows3,
  Ruler,
  Shapes,
  type LucideIcon,
} from 'lucide-react'
import type { List } from 'immutable'
import type { CSSProperties } from 'react'
import { workspaceShortcuts } from '../controllers/actions'
import type { treeHandlers } from '../controllers/layerTree'
import type { TreeRow } from '../models/layerTree'
import './layerTree.css'

type Props = Readonly<{
  rows: List<TreeRow>
  handlers: ReturnType<typeof treeHandlers>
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
  key: Keyboard,
  rows: Rows3,
  zones: Grid3X3,
}

const pcbIcons: Record<string, LucideIcon> = {
  footprints: Cpu,
  outlines: Layers3,
}

function pointGlyph(path: TreeRow['path']): LucideIcon {
  if (path.length >= 7 && path[5] === 'rows') return Keyboard
  const name = pointIcons[String(path.at(-1))]
  const parent = pointIcons[String(path.at(-2))]
  return name ?? parent ?? MapPin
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
}: Readonly<{ row: TreeRow; handlers: Props['handlers'] }>) {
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
  handlers: Props['handlers']
  tabStop: boolean
}>

function workspaceShortcut(row: TreeRow) {
  const shortcut =
    workspaceShortcuts[row.path[0] as keyof typeof workspaceShortcuts]
  return row.path.length === 1 && shortcut ? `${shortcut} or ` : ''
}

function TreeButton({ row, handlers, tabStop }: RowProps) {
  const Icon = glyph(row)
  const shortcut = workspaceShortcut(row)
  const unavailable = row.hidden && row.path.length > 1
  const label = [row.label, row.detail].filter(Boolean).join(' · ')
  const title = `${label} (${unavailable ? 'hidden' : shortcut + 'Enter'})`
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
      onKeyDown={handlers.keyDown}
      onFocus={handlers.onFocus}
      title={title}
    >
      <Icon className="layer-tree-symbol" aria-hidden="true" />
      <span className="layer-tree-label">{row.label}</span>
      {row.detail && <span className="layer-tree-detail">{row.detail}</span>}
    </button>
  )
}

function VisibilityButton({
  row,
  handlers,
}: Pick<RowProps, 'row' | 'handlers'>) {
  const Icon = row.hidden ? EyeOff : Eye
  const action = row.hiddenHere ? 'Show' : 'Hide'
  const label = `${action} ${row.label}`
  const inherited = row.hidden && !row.hiddenHere ? ' · Parent hidden' : ''
  return (
    <button
      type="button"
      className="layer-tree-visibility"
      data-path={JSON.stringify(row.path)}
      aria-label={label}
      aria-keyshortcuts="Shift+H"
      title={`${label} (Shift+H)${inherited}`}
      onClick={handlers.toggleVisibility}
      onKeyDown={handlers.visibilityKey}
    >
      <Icon aria-hidden="true" />
    </button>
  )
}

function TreeItem(props: RowProps) {
  const { row, handlers } = props
  const style = { '--tree-depth': row.depth } as CSSProperties
  return (
    <div
      className="layer-tree-row"
      role="presentation"
      style={style}
      data-depth={row.depth}
      data-selected={row.selected}
      data-active={row.active}
      data-inherited={row.inherited}
      data-hidden={row.hidden}
      data-hidden-here={row.hiddenHere}
    >
      {row.branch && <TreeToggle row={row} handlers={handlers} />}
      <TreeButton {...props} />
      {row.path[0] !== 'keyboard' && (
        <VisibilityButton row={row} handlers={handlers} />
      )}
    </div>
  )
}

export function LayerTree({ rows, handlers }: Props) {
  return (
    <aside className="layer-tree" aria-label="Layers">
      <div className="layer-tree-heading">
        <Layers3 aria-hidden="true" />
        <h2 id="layer-tree-title">Layers</h2>
        <button
          type="button"
          aria-label="Hide layers"
          title="Hide layers (L)"
          onClick={handlers.collapse}
        >
          <PanelLeftClose aria-hidden="true" />
        </button>
      </div>
      <div
        className="layer-tree-scroll"
        role="tree"
        aria-label="Layers"
        aria-multiselectable="true"
        ref={handlers.track}
      >
        {rows.map((row) => (
          <TreeItem
            key={JSON.stringify(row.path)}
            row={row}
            handlers={handlers}
            tabStop={JSON.stringify(row.path) === handlers.focused}
          />
        ))}
      </div>
    </aside>
  )
}
