import type { Set } from 'immutable'
import { isHidden, keyHidden } from '../models/visibility'
import { FileText, Plus, SlidersHorizontal } from 'lucide-react'
import type { ToolProps } from '../controllers/tools'
import type { PropertyHandlers } from '../controllers/properties'
import type { pointsHandlers } from '../controllers/points'
import type { shapeHandlers } from '../controllers/shapes'
import type { pcbHandlers } from '../controllers/pcb'
import { workspaces } from '../models/objects'
import { workspaceShortcuts } from '../controllers/actions'
import { footprintDefaults } from '../models/pcb'
import { Points, PointsTools } from './Points'
import { PcbTools } from './Pcb'
import { ShapeTools } from './Shapes'

const icons = {
  units: SlidersHorizontal,
  meta: FileText,
}
type Props = ToolProps & {
  properties: PropertyHandlers
  points: ReturnType<typeof pointsHandlers>
  shapes: ReturnType<typeof shapeHandlers>
  pcb: ReturnType<typeof pcbHandlers>
}

export function Modes({
  properties,
  path,
  tool,
  propertiesVisible,
  toggle,
}: Props & { propertiesVisible: boolean; toggle: () => void }) {
  return (
    <div className="modes" role="toolbar" aria-label="Configuration">
      {(Object.keys(icons) as (keyof typeof icons)[]).map((area) => {
        const Icon = icons[area]
        return (
          <button
            type="button"
            aria-label={workspaces[area]}
            aria-keyshortcuts={workspaceShortcuts[area]}
            title={`${workspaces[area]} (${workspaceShortcuts[area]})`}
            data-area={area}
            key={area}
            aria-pressed={path[0] === area}
            onClick={properties.switchArea}
          >
            <Icon />
            {workspaces[area]}
          </button>
        )
      })}
      {!tool.path.length && (
        <PointPanelSwitch properties={propertiesVisible} toggle={toggle} />
      )}
    </div>
  )
}

function OutlineActions({ properties, path }: Props) {
  return (
    <>
      <button
        title="Create an outline"
        data-kind="new-outline"
        onClick={properties.create}
      >
        <Plus />
        New outline
      </button>
      {path.length >= 2 && (
        <select
          value=""
          onChange={properties.addPart}
          title="Add outline part"
          aria-label="Add outline part"
        >
          <option disabled value="">
            + Add part
          </option>
          <option value="rectangle">Rectangle</option>
          <option value="circle">Circle</option>
          <option value="keycaps">Key rectangles</option>
          <option value="hull">Hull</option>
          <option value="polygon">Polygon</option>
          <option value="outline">Outline reference</option>
        </select>
      )}
    </>
  )
}

function BoardActions({ properties, path }: Props) {
  return (
    <>
      <button
        title="Create a PCB"
        data-kind="new-pcb"
        onClick={properties.create}
      >
        <Plus />
        New PCB
      </button>
      {path.length >= 2 && (
        <>
          <select
            value=""
            onChange={properties.addPart}
            title="Add footprint"
            aria-label="Add footprint"
          >
            <option disabled value="">
              + Add footprint
            </option>
            {Object.keys(footprintDefaults).map((kind) => (
              <option value={kind} key={kind}>
                {kind.split('/')[1].replaceAll('_', ' ')}
              </option>
            ))}
          </select>
          <button
            title="Add a PCB outline"
            data-kind="edge"
            onClick={properties.create}
          >
            <Plus />
            PCB outline
          </button>
        </>
      )}
    </>
  )
}

function CaseActions({ properties, path }: Props) {
  return (
    <>
      <button
        title="Create a case"
        data-kind="new-case"
        onClick={properties.create}
      >
        <Plus />
        New case
      </button>
      {path.length >= 2 && (
        <button
          title="Extrude an outline"
          data-kind="extrude"
          onClick={properties.create}
        >
          <Plus />
          Extrude outline
        </button>
      )}
    </>
  )
}

export function WorkspaceTools(props: Props) {
  const area = props.path[0]
  return (
    <div className="workspace-tools">
      {area === 'points' && <PointsTools {...props} handlers={props.points} />}
      {area === 'outlines' && <OutlineActions {...props} />}
      {area === 'cases' && <CaseActions {...props} />}
      {['outlines', 'cases'].includes(String(area)) && (
        <ShapeTools {...props} handlers={props.shapes} />
      )}
      {area === 'pcbs' && (
        <>
          <BoardActions {...props} />
          <PcbTools {...props} handlers={props.pcb} />
        </>
      )}
      {area === 'units' && (
        <span>Define named measurements and expressions in Properties.</span>
      )}
      {area === 'meta' && (
        <span>
          Edit the board name, author, engine and version in Properties.
        </span>
      )}
    </div>
  )
}

function PointPanelSwitch({
  properties,
  toggle,
}: {
  properties: boolean
  toggle: () => void
}) {
  return (
    <button
      className="point-panel-switch"
      title={
        properties ? 'Edit geometry and Ergogen YAML' : 'Edit point properties'
      }
      onClick={toggle}
    >
      {properties ? <FileText /> : <SlidersHorizontal />}
      {properties ? 'Geometry & YAML' : 'Properties'}
    </button>
  )
}

export function PointOverlay(
  props: Props & { hidden: Set<string>; editing: boolean },
) {
  const { board, hidden, path, editing } = props
  if (path[0] !== 'points' || !editing) return null
  const mirror = path.slice(0, 3).concat('mirror')
  const keys = board.keys.filter((key) => !keyHidden(hidden, key, board))
  return (
    <Points
      {...props}
      board={{ ...board, keys }}
      handlers={props.points}
      showGroup={props.tool.path.length > 0}
      showMirror={!isHidden(hidden, mirror)}
    />
  )
}
