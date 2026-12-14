import {
  Box,
  CircuitBoard,
  FileText,
  Keyboard,
  MousePointer2,
  PenTool,
  Plus,
  SlidersHorizontal,
} from 'lucide-react'
import type { ToolProps } from '../controllers/tools'
import type { PropertyHandlers } from '../controllers/properties'
import type { pointsHandlers } from '../controllers/points'
import type { shapeHandlers } from '../controllers/shapes'
import type { pcbHandlers } from '../controllers/pcb'
import { workspaces, type Workspace } from '../models/objects'
import { workspaceShortcuts } from '../controllers/actions'
import { footprintDefaults } from '../models/pcb'
import { Points, PointsTools } from './Points'
import { Pcb, PcbTools } from './Pcb'
import { Shapes, ShapeTools } from './Shapes'

const icons = {
  keys: MousePointer2,
  points: Keyboard,
  outlines: PenTool,
  pcbs: CircuitBoard,
  cases: Box,
  units: SlidersHorizontal,
  meta: FileText,
}
type Props = ToolProps & {
  properties: PropertyHandlers
  points: ReturnType<typeof pointsHandlers>
  shapes: ReturnType<typeof shapeHandlers>
  pcb: ReturnType<typeof pcbHandlers>
}

export function Modes({ properties, path }: Props) {
  return (
    <div className="modes" role="toolbar" aria-label="Workspaces">
      {(Object.keys(workspaces) as Workspace[]).map((area) => {
        const Icon = icons[area]
        return (
          <button
            type="button"
            aria-label={workspaces[area]}
            aria-keyshortcuts={workspaceShortcuts[area]}
            title={`${workspaces[area]} (${workspaceShortcuts[area]})`}
            data-area={area}
            key={area}
            aria-pressed={(path[0] ?? 'keys') === area}
            onClick={properties.switchArea}
          >
            <Icon />
            {workspaces[area]}
          </button>
        )
      })}
    </div>
  )
}

export function Overlay(props: Props) {
  const area = props.path[0]
  if (area === 'points') return <Points {...props} handlers={props.points} />
  if (area === 'pcbs') return <Pcb {...props} handlers={props.pcb} />
  if (area === 'outlines' || area === 'cases')
    return <Shapes {...props} handlers={props.shapes} />
  return null
}

function OutlineActions({ properties, path }: Props) {
  return (
    <>
      <button data-kind="new-outline" onClick={properties.create}>
        <Plus />
        New outline
      </button>
      {path.length >= 2 && (
        <select
          value=""
          onChange={properties.addPart}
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
      <button data-kind="new-pcb" onClick={properties.create}>
        <Plus />
        New PCB
      </button>
      {path.length >= 2 && (
        <>
          <select
            value=""
            onChange={properties.addPart}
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
          <button data-kind="edge" onClick={properties.create}>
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
      <button data-kind="new-case" onClick={properties.create}>
        <Plus />
        New case
      </button>
      {path.length >= 2 && (
        <button data-kind="extrude" onClick={properties.create}>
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
