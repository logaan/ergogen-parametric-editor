import { useContext } from 'react'
import { Completions } from './ExpressionInput'
import { Crosshair } from 'lucide-react'
import type {
  ComponentProps,
  KeyboardEventHandler,
  MouseEventHandler,
} from 'react'
import type { PanelResize as Panel } from '../controllers/panelResize'
import { isKeyDefaults } from '../models/tree'
import { PointGeometry, SelectionYaml, type InspectorProps } from './Inspector'
import { PanelResize } from './PanelResize'
import { hasLayoutGeometry, LayoutGeometry, Properties } from './Properties'
import './details.css'

const labels = {
  properties: 'Properties',
  geometry: 'Geometry',
  yaml: 'YAML',
}

export type DetailsTab = keyof typeof labels
type Props = Readonly<{
  tab: DetailsTab
  onTab: MouseEventHandler<HTMLButtonElement>
  onTabKeyDown?: KeyboardEventHandler<HTMLDivElement>
  identity?: string
  properties: ComponentProps<typeof Properties>
  inspector: InspectorProps
  keyboardGeometry?: React.ReactNode
  panel?: Panel
}>

export function Details({
  tab,
  onTab,
  onTabKeyDown,
  identity,
  properties,
  inspector,
  panel,
  keyboardGeometry,
}: Props) {
  const completions = useContext(Completions)
  const area = properties.path[0]
  const points = !area || area === 'points' || area === 'keys'
  return (
    <aside
      id="details-pane"
      onChangeCapture={completions?.change}
      className="details"
      aria-label="Selection"
      inert={properties.busy || inspector.busy}
      style={{ width: panel?.width }}
    >
      <div className="details-heading">
        <h2>
          <Crosshair aria-hidden="true" />
          Selection
        </h2>
        <p title={identity}>{identity ?? 'No selection'}</p>
      </div>
      <div
        className="details-tabs"
        role="tablist"
        aria-label="Selection details"
        onKeyDown={onTabKeyDown}
      >
        {(Object.keys(labels) as DetailsTab[]).map((item) => (
          <button
            key={item}
            id={`details-tab-${item}`}
            type="button"
            role="tab"
            title={`${labels[item]} for the selection`}
            data-tab={item}
            aria-selected={item === tab}
            aria-controls="details-panel"
            tabIndex={item === tab || !onTabKeyDown ? 0 : -1}
            onClick={onTab}
          >
            {labels[item]}
          </button>
        ))}
      </div>
      <div
        className="details-content"
        id="details-panel"
        role="tabpanel"
        aria-labelledby={`details-tab-${tab}`}
      >
        {tab === 'geometry' && keyboardGeometry ? (
          keyboardGeometry
        ) : (
          <DetailContent
            tab={tab}
            points={points}
            properties={properties}
            inspector={inspector}
          />
        )}
      </div>
      {panel && <PanelResize side="details" panel={panel} />}
    </aside>
  )
}

function DetailContent({
  tab,
  points,
  properties,
  inspector,
}: Pick<Props, 'tab' | 'properties' | 'inspector'> & { points: boolean }) {
  const edits = properties.tool.edits
  if (tab === 'yaml') {
    if (edits)
      return (
        <p className="details-empty">
          Finish or undo the property edit before editing YAML.
        </p>
      )
    return (
      <SelectionYaml key={JSON.stringify(properties.path)} {...inspector} />
    )
  }
  if (inspector.dirty)
    return (
      <p className="details-empty">
        Apply or reset your changes in YAML before editing fields.
      </p>
    )
  if (tab === 'geometry')
    return (
      <GeometryContent
        points={points}
        properties={properties}
        inspector={inspector}
      />
    )
  return <Properties {...properties} />
}

function GeometryContent({
  points,
  properties,
  inspector,
}: Pick<Props, 'properties' | 'inspector'> & { points: boolean }) {
  if (properties.path[0] === 'keyboard')
    return (
      <p className="details-empty">
        Keyboard metadata and units are available in Properties.
      </p>
    )
  if (isKeyDefaults(properties.path))
    return <p className="details-empty">Edit key defaults in Properties or YAML.</p>
  if (!points) return <Properties {...properties} geometry />
  if (hasLayoutGeometry(properties.path))
    return (
      <div className="group-geometry">
        <LayoutGeometry {...properties} />
        {properties.tool.error && <p className="inspector-error" role="alert">{properties.tool.error}</p>}
        <div inert={!!properties.tool.edits}>
          <PointGeometry {...inspector} />
        </div>
      </div>
    )
  if (properties.tool.edits)
    return (
      <p className="details-empty">
        Finish or undo the property edit before editing point geometry.
      </p>
    )
  return <PointGeometry {...inspector} />
}
