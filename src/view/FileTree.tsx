import {
  Box, Braces, ChevronDown, ChevronRight, CircuitBoard, Columns3, Cpu, FileText,
  Grid3X3, Keyboard, Layers3, ListOrdered, MapPin, PanelLeftClose,
  PenTool, Rows3, Ruler, Shapes, type LucideIcon,
} from 'lucide-react'
import type { List } from 'immutable'
import type { CSSProperties } from 'react'
import type { treeHandlers } from '../controllers/fileTree'
import type { TreeRow } from '../models/fileTree'
import './fileTree.css'

type Props = Readonly<{
  rows: List<TreeRow>
  handlers: ReturnType<typeof treeHandlers>
}>

const sectionIcons: Record<string, LucideIcon> = {
  cases: Box,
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
  cases: path => path.length === 2 ? Box : Layers3,
  outlines: path => path.length === 2 ? Layers3 : Shapes,
  pcbs: path => pcbIcons[String(path[2])] ?? CircuitBoard,
  points: pointGlyph,
}

function glyph({ path, branch }: TreeRow): LucideIcon | undefined {
  const section = String(path[0])
  if (path.length === 1) return sectionIcons[section] ?? FileText
  if (!branch) return undefined
  return branchIcons[section]?.(path) ?? (typeof path.at(-1) === 'number' ? ListOrdered : Braces)
}

function TreeToggle({ row, handlers }: Readonly<{ row: TreeRow, handlers: Props['handlers'] }>) {
  const Chevron = row.expanded ? ChevronDown : ChevronRight
  const title = `${row.expanded ? 'Collapse' : 'Expand'} ${row.label}`
  return (
    <button type="button" className="file-tree-toggle" data-path={JSON.stringify(row.path)}
      aria-hidden="true" tabIndex={-1} onClick={handlers.toggle} title={title}>
      <Chevron />
    </button>
  )
}

type RowProps = Readonly<{ row: TreeRow, handlers: Props['handlers'], tabStop: boolean }>

function TreeButton({ row, handlers, tabStop }: RowProps) {
  const Icon = glyph(row)
  const title = [row.label, row.detail].filter(Boolean).join(' · ')
  return (
    <button type="button" className="file-tree-item" role="treeitem" data-path={JSON.stringify(row.path)}
      tabIndex={tabStop ? 0 : -1} aria-level={row.depth + 1}
      aria-selected={row.selected} aria-expanded={row.branch ? row.expanded : undefined}
      aria-description={row.inherited ? 'Inherited value' : undefined}
      ref={row.active ? handlers.reveal : undefined} onClick={handlers.select} onKeyDown={handlers.keyDown}
      title={title}>
      {Icon ? <Icon className="file-tree-symbol" aria-hidden="true" /> : <span className="file-tree-leaf" aria-hidden="true" />}
      <span className="file-tree-label">{row.label}</span>
      {row.detail && <span className="file-tree-detail">{row.detail}</span>}
    </button>
  )
}

function TreeItem(props: RowProps) {
  const { row, handlers } = props
  const style = { '--tree-depth': row.depth } as CSSProperties
  return (
    <div className="file-tree-row" role="presentation" style={style} data-depth={row.depth}
      data-selected={row.selected} data-active={row.active} data-inherited={row.inherited}>
      {row.branch && <TreeToggle row={row} handlers={handlers} />}
      <TreeButton {...props} />
    </div>
  )
}

export function FileTree({ rows, handlers }: Props) {
  const focused = rows.findIndex(row => row.active)
  return (
    <aside className="file-tree" aria-label="Layers">
      <div className="file-tree-heading">
        <Layers3 aria-hidden="true" />
        <h2 id="file-tree-title">Layers</h2>
        <button type="button" aria-label="Hide layers" title="Hide layers" onClick={handlers.collapse}>
          <PanelLeftClose aria-hidden="true" />
        </button>
      </div>
      <div className="file-tree-scroll" role="tree" aria-label="Layers" aria-multiselectable="true">
        {rows.map((row, index) => (
          <TreeItem key={JSON.stringify(row.path)} row={row} handlers={handlers} tabStop={index === Math.max(0, focused)} />
        ))}
      </div>
    </aside>
  )
}
