import {
  Cable, Columns3, Crosshair, FlipHorizontal2, Grid2X2, SquarePlus, Plus, Rows3, Tag, X,
} from 'lucide-react'
import type { SVGProps } from 'react'
import type { pointsHandlers } from '../controllers/points'
import type { ToolProps } from '../controllers/tools'
import {
  canSetColumnField, creationZone, dragSpin, isMetadataField, mirrorAngle, mirrorScope, pointAction, pointGroup,
  pointSelectionKeys, pointSelectionPivot, referenceKeys, rotation, type MetadataField, type PointAction, type PointDrag,
} from '../models/points'
import { keysFrame, padFrame } from '../models/transform'
import './points.css'

type Props = ToolProps & { handlers: ReturnType<typeof pointsHandlers> }
type Events = Pick<SVGProps<SVGElement>, 'onPointerDown' | 'onPointerMove' | 'onPointerUp' | 'onPointerCancel' | 'onLostPointerCapture'>

const instructions = {
  zone: 'Click the canvas to place this zone, or create it at the origin. Separate names with commas.',
  point: 'Click to place a point, or start at the origin and choose an anchor in Properties.',
  anchor: 'Click a highlighted point to link the anchor, or click the canvas to place it.',
  mirror: 'Click or drag on the canvas to place the mirror axis.',
  stagger: 'Drag along the zone’s Y axis to change column stagger.',
  spread: 'Drag along the zone’s X axis to change column spread.',
  splay: 'Drag around the center of the selected column to change its splay.',
}

export function PointsTools({ config, path, tool, handlers }: Props) {
  const group = pointGroup(path)
  const canAdd = !!creationZone(config, path)
  const action = pointAction(tool.action)
  return <div className="points-tools" role="group" aria-label="Point tools" onKeyDown={handlers.onKeyDown}>
    <button type="button" data-action="zone" title="Place a zone with named columns and rows (Z)" aria-pressed={action === 'zone'} onClick={handlers.onAction}><Grid2X2 />Zone</button>
    <button type="button" data-action="point" title="Place a standalone point" aria-pressed={action === 'point'} onClick={handlers.onAction}><Plus />Point</button>
    <button type="button" disabled={!canAdd} title="Add a column (Shift+C)" onClick={handlers.addColumn}><Columns3 />Column</button>
    <button type="button" disabled={!canAdd} title="Add a row (Shift+R)" onClick={handlers.addRow}><Rows3 />Row</button>
    <button type="button" disabled={!canAdd} title="Add a key (Shift+K)" onClick={handlers.addKey}><SquarePlus />Key</button>
    <span className="points-divider" />
    <button type="button" data-action="anchor" title={instructions.anchor} disabled={!group.zone} aria-pressed={action === 'anchor'} onClick={handlers.onAction}><Crosshair />Anchor</button>
    <button type="button" data-action="mirror" title={instructions.mirror} aria-pressed={action === 'mirror'} onClick={handlers.onAction}><FlipHorizontal2 />Mirror</button>
    {(['spread', 'stagger', 'splay'] as const).map(field => <button
      key={field} type="button" data-action={field} title={instructions[field]} aria-pressed={action === field}
      disabled={!canSetColumnField(config, path, field)} onClick={handlers.onAction}
    >{field[0].toUpperCase() + field.slice(1)}</button>)}
    <span className="points-divider" />
    <button type="button" data-action="tags" title="Tag selected points" aria-pressed={action === 'tags'} onClick={handlers.onAction}><Tag />Tag</button>
    <button type="button" data-action="bind" title="Set binding margins for selected points" aria-pressed={action === 'bind'} onClick={handlers.onAction}><Cable />Bind</button>
  </div>
}

const metadataFields = {
  tags: { label: 'Tag name', title: 'Enter a tag name', placeholder: 'switch' },
  bind: { label: 'Binding margins', title: 'Enter binding margins in mm', placeholder: '1 or 1,2,1,2 mm' },
}

function MetadataForm({ field, handlers }: { field: MetadataField, handlers: Props['handlers'] }) {
  const { label, title, placeholder } = metadataFields[field]
  return <form className="points-metadata" onSubmit={handlers.onMetadata}>
    <label htmlFor="points-metadata">{label}</label>
    <input id="points-metadata" name="metadata" title={title + ' (Enter to apply, Esc to cancel)'} required autoFocus placeholder={placeholder} />
    <button type="submit" title="Apply to selected points (Enter)">Apply</button>
    <button type="button" title="Cancel point tool (Esc)" aria-label="Cancel" onClick={handlers.onAction}><X /></button>
  </form>
}

const zoneFields = [
  ['name', 'Zone name', 'Automatic', 'Name this zone'],
  ['columns', 'Columns', 'column1', 'Column names separated by commas, in layout order'],
  ['spread', 'Column spread', 'Inherited', 'Spacing between successive columns in mm or a unit expression'],
  ['rows', 'Rows', 'row1', 'Row names separated by commas, bottom to top'],
  ['padding', 'Row padding', 'Inherited', 'Spacing between rows in mm or a unit expression'],
]

function ZoneForm({ tool, handlers }: Pick<Props, 'tool' | 'handlers'>) {
  const layout = tool.zoneFields.get('layout', 'matrix')
  const count = { single: 1, columns: 3, matrix: 5 }[layout]
  return <form className="points-metadata zone-fields" onSubmit={handlers.onZoneSubmit}>
    <label>Layout
      <select name="layout" title="Choose named rows and columns, columns without named rows, or one standalone point"
        value={layout} onChange={handlers.onZoneField}>
        <option value="matrix">Matrix (named keys)</option>
        <option value="columns">Columns only</option>
        <option value="single">Single point (no rows or columns)</option>
      </select>
    </label>
    {zoneFields.slice(0, count).map(([name, label, placeholder, title]) => (
      <label key={name}>{label}
        <input name={name} title={title + ' (Enter to create at origin, Esc to cancel)'}
          placeholder={placeholder} value={tool.zoneFields.get(name, '')} onChange={handlers.onZoneField} />
      </label>
    ))}
    <button type="submit" title="Create this zone at the origin (Enter)">Create at origin</button>
    <button type="button" title="Cancel zone placement (Esc)" aria-label="Cancel" onClick={handlers.onAction}><X /></button>
  </form>
}

function PointForm({ tool, handlers }: Pick<Props, 'tool' | 'handlers'>) {
  return (
    <form className="points-metadata zone-fields" onSubmit={handlers.onZoneSubmit}>
      <label>Point name
        <input name="pointName" placeholder="Automatic" value={tool.zoneFields.get('pointName', '')}
          title="Name this standalone point (Enter to create at origin, Esc to cancel)" onChange={handlers.onZoneField} />
      </label>
      <label>Point tags
        <input name="pointTags" placeholder="helper, screw" value={tool.zoneFields.get('pointTags', '')}
          title="Optional comma-separated tags for placement filters (Enter to create at origin, Esc to cancel)"
          onChange={handlers.onZoneField} />
      </label>
      <button type="submit" title="Start this standalone point at the origin (Enter)">Create at origin</button>
      <button type="button" title="Cancel point placement (Esc)" aria-label="Cancel" onClick={handlers.onAction}><X /></button>
    </form>
  )
}

function pointHint(action?: PointAction) {
  if (action && !isMetadataField(action)) return instructions[action]
}

export function PointToolDetails({ tool, handlers }: Pick<Props, 'tool' | 'handlers'>) {
  const action = pointAction(tool.action)
  if (!action && !tool.error) return null
  const hint = pointHint(action)
  return <div className="points-tool-details" onKeyDown={handlers.onKeyDown}>
    {action === 'point' && <PointForm tool={tool} handlers={handlers} />}
    {action === 'zone' && <ZoneForm tool={tool} handlers={handlers} />}
    {isMetadataField(action) && <MetadataForm key={action} field={action} handlers={handlers} />}
    {hint && <output className="points-hint">{hint}</output>}
    {tool.error && <output className="points-error" role="alert">{tool.error}</output>}
  </div>
}

function Group({ props, events }: { props: Props, events: Events }) {
  const { board, path, tool } = props
  const keys = pointSelectionKeys(board, path, tool.selection)
  const frame = keysFrame(keys)
  const pivot = pointSelectionPivot(board, path, tool.selection)
  const drag = tool.drag as PointDrag | undefined
  if (!frame || !pivot) return null
  const left = frame.x - frame.width / 2
  const top = -frame.y - frame.height / 2
  const { spin, dx, dy } = preview(drag)
  const anchor = tool.selection.size < 2 && pointGroup(path).scope === 'zone'
  const ghost = drag?.kind && drag.kind !== 'mirror'
  return <g className="points-group" transform={`translate(${dx},${dy}) rotate(${-spin} ${pivot.x} ${-pivot.y})`}>
    {keys.map(key => <rect className={ghost ? 'points-ghost' : 'points-member'} key={key.name}
      x={-key.width / 2} y={-key.height / 2} width={key.width} height={key.height} rx={1.5}
      transform={`translate(${key.x},${-key.y}) rotate(${-key.r})`} />)}
    <rect className="points-group-frame" x={left - 1.6} y={top - 1.6}
      width={frame.width + 3.2} height={frame.height + 3.2} rx={2.6} />
    <g className="points-handle points-move" data-points-handle="move" {...events}>
      <title>{anchor ? 'Move zone anchor (arrow keys to nudge, Shift+arrow keys for larger steps)' : 'Move selection (arrow keys to nudge, Shift+arrow keys for larger steps)'}</title>
      <rect x={pivot.x - 2.4} y={-pivot.y - 2.4} width={4.8} height={4.8} rx={0.7} />
      <path d={`M ${pivot.x - 1.15} ${-pivot.y} h 2.3 M ${pivot.x} ${-pivot.y - 1.15} v 2.3`} />
    </g>
    <path className="points-rotate-stem" d={`M ${frame.x} ${top - 1.6} v -5.4`} />
    <g className="points-handle points-rotate" data-points-handle="rotate" {...events}>
      <title>Rotate selection</title>
      <circle cx={frame.x} cy={top - 7} r={2.2} />
    </g>
  </g>
}

function preview(drag: PointDrag | undefined) {
  if (!drag || drag.kind === 'mirror') return { spin: 0, dx: 0, dy: 0 }
  if (drag.kind === 'rotate' || drag.kind === 'splay') return { spin: dragSpin(drag), dx: 0, dy: 0 }
  return { spin: 0, dx: drag.end.x - drag.start.x, dy: drag.start.y - drag.end.y }
}

function Mirror({ props, events }: { props: Props, events: Events }) {
  const { board, path, tool } = props
  const drag = tool.drag as PointDrag | undefined
  const angle = mirrorAngle(board, path)
  const axis = drag?.kind === 'mirror'
    ? rotation(drag.end, -angle).x
    : board.mirrors.get(mirrorScope(path))
  if (axis === undefined) return null
  const frame = padFrame(keysFrame(board.keys))
  const center = rotation(frame, -angle).y
  const radius = Math.hypot(frame.width, frame.height) / 2
  const start = rotation({ x: axis, y: center - radius }, angle)
  const end = rotation({ x: axis, y: center + radius }, angle)
  return <g className="points-mirror" data-points-handle="mirror" {...events}>
    <title>Drag mirror axis</title>
    <line className="points-mirror-visible" x1={start.x} y1={-start.y} x2={end.x} y2={-end.y} />
    <line className="points-mirror-target" x1={start.x} y1={-start.y} x2={end.x} y2={-end.y} />
  </g>
}

function Placement({ props, events }: { props: Props, events: Events }) {
  const { config, board, path, tool } = props
  const action = pointAction(tool.action)
  if (!action || isMetadataField(action)) return null
  const zone = pointGroup(path).zone
  const references = action === 'anchor' && zone ? referenceKeys(config, board, zone) : []
  return <g className="points-placement">
    <rect x={-1e7} y={-1e7} width={2e7} height={2e7} className="points-placement-target" {...events}>
      <title>{instructions[action]}</title>
    </rect>
    {Array.from(references, key => <g
      key={key.name} data-points-ref={key.name} className="points-reference"
      transform={`translate(${key.x},${-key.y}) rotate(${-key.r})`} {...events}
    >
      <title>Anchor to {key.name}</title>
      <rect x={-key.width / 2} y={-key.height / 2} width={key.width} height={key.height} rx={2} />
      <circle r={1} />
    </g>)}
  </g>
}

export function Points(props: Props & { showGroup?: boolean; showMirror?: boolean }) {
  const { tool, handlers, showGroup = true, showMirror = true } = props
  const hint = pointHint(pointAction(tool.action))
  const events: Events = {
    onPointerDown: handlers.onPointerDown,
    onPointerMove: handlers.onPointerMove,
    onPointerUp: handlers.onPointerUp,
    onPointerCancel: handlers.onPointerCancel,
    onLostPointerCapture: handlers.onPointerCancel,
  }
  return <g className="points-overlay" onKeyDown={handlers.onKeyDown}>
    {showGroup && !!tool.selection.size && <Group props={props} events={events} />}
    {showMirror && <Mirror props={props} events={events} />}
    <Placement props={props} events={events} />
    {hint && <title>{hint}</title>}
  </g>
}
