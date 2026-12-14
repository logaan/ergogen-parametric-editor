import { expressionField } from '../models/expressions'
import { ExpressionInput } from './ExpressionInput'
import { referenceSource, referenceValue } from '../models/references'
import { List, OrderedMap } from 'immutable'
import { Copy, Plus, X } from 'lucide-react'
import type { ToolProps } from '../controllers/tools'
import type { PropertyHandlers } from '../controllers/properties'
import { footprintFlags, controllerPins, conversions, editable, isSvgPathText, missing, options, polygonVertices } from '../models/fields'
import { bindingSides, layoutRows, columnRows, layoutOrigin, mirrorKeys } from '../models/points'
import { items } from '../models/objects'
import { definitionRoots, isDirective } from '../models/preprocess'
import { DefinitionForm, Preprocessing, PreprocessReferences, StockUnits } from './Preprocessing'
import { pcbTemplates } from '../models/catalog'
import { affectedAxes, anchorField } from '../models/anchors'
import { canPlace, placementField, type MatchPreview } from '../models/placement'
import { PlacementField } from './PlacementField'
import { AnchorBuilder } from './AnchorBuilder'
import { entries, isKeyDefaults, type Path } from '../models/tree'
import './properties.css'

type Props = ToolProps & {
  handlers: PropertyHandlers
  placementPreview?: MatchPreview
  appliedConfig?: ToolProps['config']
}
type FieldProps = Props & { field: Path }
const encode = JSON.stringify

function Extras({ field, handlers, config, board }: FieldProps) {
  const fields = missing(config, field, board.resolved).filter(([name]) => {
    if (name === 'padding' && isZoneRow(field)) return false
    return name !== 'where' || !canPlace(field)
  })
  const measure = ['units', 'variables'].includes(String(field[0]))
  const customLabel = field[0] === 'variables' ? 'Add variable' : measure ? 'Add unit' : 'Custom field'
  return (
    <div className="extras">
      {fields.length > 0 && (
        <select
          data-path={encode(field)}
          aria-label="Add property"
          title={`Add a known property to ${field.join(" → ")}`}
          value=""
          onChange={handlers.addField}
        >
          <option disabled value="">
            + Add property
          </option>
          {fields.map(([key]) => (
            <option key={key}>{key}</option>
          ))}
        </select>
      )}
      <details>
        <summary
          title={customLabel}
        >
          {customLabel}
        </summary>
        <form data-path={encode(field)} onSubmit={handlers.custom}>
          <input
            required
            name="field"
            aria-label="Property name"
            title="Name of the new property (Enter to add)"
            placeholder="Name"
          />
          {measure ? (
            <ExpressionInput name="value" aria-label="Initial value" placeholder="0 or expression"
              title="Initial number or unit expression (Enter to add)" />
          ) : <select
            name="kind"
            aria-label="Type"
            title="Value type of the new property"
            defaultValue={field.at(-1) === 'tags' ? 'boolean' : 'text'}
          >
            {['text', 'number', 'boolean', 'map', 'list'].map((name) => (
              <option key={name}>{name}</option>
            ))}
            {entries(config.getIn(field)).filter(([, value]) => OrderedMap.isOrderedMap(value)).map(([name]) => (
              <option key={name} value={'copy:' + name}>Copy of {name}</option>
            ))}
          </select>}
          <button title="Add field (Enter)">
            <Plus />
          </button>
        </form>
      </details>
    </div>
  )
}

function Scalar({ config, field, handlers, board }: FieldProps) {
  const value = config.getIn(field)
  const attrs = {
    'aria-label': field.join('.'),
    'data-path': encode(field),
    title: `Edit ${field.join('.')}`,
  }
  if (isSvgPathText(field))
    return (
      <textarea
        {...attrs}
        rows={3}
        value={String(value ?? '')}
        onChange={handlers.change}
        spellCheck={false}
      />
    )
  const choices = options(config, field, board.resolved)
  const leaf = String(field.at(-1))
  if (typeof value === 'boolean')
    return (
      <input
        {...attrs}
        type="checkbox"
        checked={value}
        onChange={handlers.change}
      />
    )
  if (choices.length)
    return (
      <select {...attrs} value={String(value)} onChange={handlers.change}>
        {[...new Set([String(value), ...choices])].map((choice) => (
          <option key={choice} value={choice}>
            {leaf === 'template' ? pcbTemplates[choice as keyof typeof pcbTemplates] ?? choice : choice}
          </option>
        ))}
      </select>
    )
  const Input = expressionField(field, value) ? ExpressionInput : 'input'
  const list = ['ref', 'where', 'orient'].includes(leaf)
    ? 'references'
    : undefined
  return (
    <Input
      {...attrs}
      list={list}
      value={String(value ?? '')}
      onChange={handlers.change}
      spellCheck={false}
    />
  )
}

function shapeMode(field: Path, value: unknown) {
  if (field.at(-1) === 'size') return List.isList(value) ? 'Width × height' : 'Square'
  if (field.at(-1) === 'bind') return List.isList(value) ? 'Four sides' : 'All sides equal'
  return 'Type'
}

function Convert({ config, field, handlers }: FieldProps) {
  const mode = shapeMode(field, config.getIn(field))
  const variants = Object.entries(conversions(field, config.getIn(field)))
  if (!variants.length) return null
  return (
    <select
      className={mode === 'Type' ? 'convert' : 'convert shape-mode'}
      data-path={encode(field)}
      value=""
      aria-label={'Change ' + field.at(-1) + ' type'}
      title={`Change the value type of ${field.at(-1)}`}
      onChange={handlers.changeType}
    >
      <option disabled value="">
        {mode}
      </option>
      {variants.map(([key, label]) => (
        <option key={key} value={key}>
          {label}
        </option>
      ))}
    </select>
  )
}

function PlacementControl({ appliedConfig, board, config, field, handlers, tool, placementPreview }: FieldProps) {
  return (
    <PlacementField
      config={config}
      field={field}
      handlers={handlers.placement}
      anchors={handlers.anchors}
      activePick={tool.anchorPick}
      preview={placementPreview}
      inherited={board.resolved?.hasIn(field) && !appliedConfig?.hasIn(field)}
    />
  )
}

function AnchorControl({ config, field, handlers, tool }: FieldProps) {
  const label = String(field.at(-1))
  return (
    <section className="placement-field" aria-label={label}>
      <div className="placement-section-heading">
        <b>{label === 'adjust' ? 'Adjust' : 'Anchor'}</b>
        <button type="button" disabled={!config.hasIn(field)} title={'Remove ' + label} data-path={encode(field)} onClick={handlers.remove}>
          <X aria-hidden="true" />
        </button>
      </div>
      <AnchorBuilder field={field} value={config.getIn(field)} handlers={handlers.anchors} activePick={tool.anchorPick} />
    </section>
  )
}

function Vertices({ field, board, config, handlers }: FieldProps) {
  const points = entries(config.getIn(field))
  return (
    <section className="vertices">
      <h2>Polygon vertices</h2>
      <div className="vertex-row"><span>From</span><span>Shift X</span><span>Shift Y</span><span>Axes</span></div>
      {points.map(([index]) => {
        const path = [...field, index]
        const label = 'Vertex ' + (Number(index) + 1)
        const ref = String(config.getIn([...path, 'ref']) ?? '')
        return (
          <div className="vertex-row" key={index}>
            <select aria-label={label + ' reference'} title={label + ' starting point'}
              data-path={encode(path)} value={ref} onChange={handlers.anchors.onReference}>
              <option value="">{index ? 'Previous' : 'Placement'}</option>
              {board.keys.map(key => <option key={key.name}>{key.name}</option>)}
            </select>
            {['X', 'Y'].map((axis, i) => (
              <ExpressionInput key={axis} aria-label={label + ' shift ' + axis} title={label + ' shift ' + axis + ' in mm or units'}
                data-path={encode([...path, 'shift', i])} value={String(config.getIn([...path, 'shift', i]) ?? '')}
                onChange={handlers.change} />
            ))}
            <select aria-label={label + ' axes'} data-path={encode(path)} value={affectedAxes(config.getIn(path))}
              title={label + ' affected axes. Keep the previous position or rotation on omitted axes.'}
              onChange={handlers.anchors.onAffect}>
              {['xyr', 'xy', 'x', 'y', 'r', 'xr', 'yr', ''].map(axes => (
                <option key={axes} value={axes}>{axes.toUpperCase() || 'None'}</option>
              ))}
            </select>
            <button type="button" disabled={points.length <= 3} title={'Remove ' + label}
              data-path={encode(path)} onClick={handlers.remove}><X /></button>
          </div>
        )
      })}
      <button type="button" title="Append a relative polygon vertex" data-path={encode(field)}
        onClick={handlers.append}><Plus />Add vertex</button>
    </section>
  )
}

function Field(props: FieldProps) {
  if (polygonVertices(props.config, props.field))
    return <><Vertices {...props} /><OrdinaryField {...props} collapsed /></>
  if (placementField(props.field)) return <PlacementControl {...props} />
  if (anchorField(props.field)) return <AnchorControl {...props} />
  return <OrdinaryField {...props} />
}

function OrdinaryField(props: FieldProps & { collapsed?: boolean }) {
  const { field, config, handlers, board } = props
  const leaf = field.at(-1)!
  const value = config.getIn(field)
  const nested = List.isList(value) || OrderedMap.isOrderedMap(value)
  const label = typeof leaf === 'number' ? '#' + (leaf + 1) : leaf
  const resolved = resolvedScalar(board, field)
  const remove = (
    <button
      className="remove-field"
      title={'Remove ' + label}
      data-path={encode(field)}
      onClick={handlers.remove}
    >
      <X />
    </button>
  )
  if (nested)
    return (
      <details className="branch" open={!props.collapsed && field.length <= props.path.length + 1}>
        <summary title={`Expand or collapse ${label}`}>
          <b>{label}</b>
          <small>{value.size}</small>
          <Convert {...props} />
          {remove}
        </summary>
        <div className="nested">
          <Fields {...props} />
        </div>
      </details>
    )
  return (
    <div className="field">
      <span title={String(label)}>
        {label}
        {resolved !== undefined && resolved !== value && (
          <small>{typeof resolved === 'number' ? `≈ ${Number(resolved.toFixed(3))}` : String(resolved)}</small>
        )}
        {value === '$unset' && <small>Unset</small>}
      </span>
      {value === '$unset' ? <code>$unset</code> : <Scalar {...props} />}
      {value !== '$unset' && <Convert {...props} />}
      {remove}
    </div>
  )
}

function Fields(props: FieldProps) {
  const { config, field, handlers } = props
  const value = config.getIn(field)
  const fields = entries(value).filter(([key]) => !isDirective(key) && !omit(field, key))
  return (
    <>
      {fields.map(([name]) => (
        <Field {...props} key={name} field={[...field, name]} />
      ))}
      <DefaultPlacement {...props} />
      {List.isList(value) ? (
        <button
          className="line-action"
          title="Add an item to this list"
          data-path={encode(field)}
          onClick={handlers.append}
        >
          <Plus />
          Add item
        </button>
      ) : (
        <>
          <Extras {...props} />
          <Preprocessing {...props} handlers={handlers.preprocessing} />
        </>
      )}
    </>
  )
}

function DefaultPlacement(props: FieldProps) {
  const field = [...props.field, 'where']
  if (!placementField(field) || props.config.hasIn(field)) return null
  return <PlacementControl {...props} field={field} />
}

const pointCollections: Partial<Record<number, string[]>> = {
  1: ['zones'],
  3: ['columns', 'rows'],
  5: ['rows'],
}

function isZoneRow(path: Path) {
  return path[0] === 'points' && path[1] === 'zones' && path[3] === 'rows' && path.length === 5
}

function omit(field: Path, key: string | number) {
  if (isZoneRow(field)) return key === 'padding'
  if (isKeyDefaults([...field, 'key']))
    return key === 'key' || pointCollections[field.length]?.includes(String(key))
  return (
    field[0] === 'pcbs' &&
    field.length === 2 &&
    ['footprints', 'outlines'].includes(String(key))
  )
}

function partObject(path: Path) {
  if (path[0] === 'pcbs') return path.length === 4
  return (path[0] === 'outlines' || path[0] === 'cases') && path.length === 3
}

function DuplicatePart({ path, handlers }: Props) {
  if (!partObject(path)) return null
  return (
    <button type="button" className="object-actions" aria-label="Duplicate part"
      title="Duplicate this part with its placement and settings at the end"
      onClick={handlers.duplicatePart}><Copy /></button>
  )
}

function resolvedScalar(board: Props['board'], field: Path) {
  if (['units', 'variables'].includes(String(field[0]))) return board.units.get(String(field[1]))
  const value = board.resolved?.getIn(field)
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return value
}

function KeyboardConfiguration(props: Props) {
  const { config, handlers } = props
  return (
    <>
      <section className="property-group" id="keyboard-meta" aria-labelledby="keyboard-meta-heading"
        tabIndex={-1} title="Keyboard metadata (M)">
        <h2 id="keyboard-meta-heading">Meta</h2>
        <Fields {...props} field={['meta']} />
      </section>
      <section className="property-group" id="keyboard-units" aria-labelledby="keyboard-units-heading"
        tabIndex={-1} title="Keyboard units (U)">
        <h2 id="keyboard-units-heading">Units</h2>
        <Fields {...props} field={['units']} />
        <StockUnits {...props} field={['units']} handlers={handlers.preprocessing} />
      </section>
      <section className="property-group" aria-labelledby="keyboard-variables-heading">
        <h2 id="keyboard-variables-heading">Variables</h2>
        <Fields {...props} field={['variables']} />
      </section>
      <section className="property-group" aria-labelledby="keyboard-definitions-heading">
        <h2 id="keyboard-definitions-heading">Reusable definitions</h2>
        <DefinitionForm field={[]} handlers={handlers.preprocessing} />
        {definitionRoots(config).map((name) => <Field {...props} key={name} field={[name]} />)}
      </section>
    </>
  )
}

function OriginFields({ config, path, handlers }: Props) {
  const field = [...path, 'key', 'origin']
  const pair = layoutOrigin(config, path)
  return (
    <div className="field">
      <span>Splay origin</span>
      {['X', 'Y'].map((axis, index) => (
        <label className="origin-axis" key={axis}>
          {axis}
          <ExpressionInput data-path={encode(field)} data-axis={index} value={String(pair.get(index) ?? 0)}
            title={`Splay origin ${axis} in mm or a unit expression`} onChange={handlers.originValue} />
        </label>
      ))}
      {config.hasIn(field) && (
        <button type="button" className="remove-field" title="Remove the splay origin override"
          data-path={encode(field)} onClick={handlers.remove}><X /></button>
      )}
    </div>
  )
}

function ColumnKey(props: Props & { geometry?: boolean }) {
  const { config, path, handlers, geometry } = props
  const defaults = [...path, 'key']
  const asymmetry = [...defaults, 'asym']
  return (
    <section className="property-group">
      <h2>key</h2>
      {['stagger', 'spread', 'splay', 'width'].map(name => {
        const field = [...defaults, name]
        return (
          <label className="field" key={name}>
            <span>{name}</span>
            <ExpressionInput
              title={`Set column ${name} in ${name === 'splay' ? 'degrees' : 'mm'} or enter an expression`}
              data-path={encode(field)}
              value={String(config.getIn(field) ?? '')}
              placeholder="Inherited"
              onChange={handlers.layoutValue}
            />
          </label>
        )
      })}
      <OriginFields {...props} />
      {!geometry && (
        <label className="field">
          <span>Mirror side</span>
          <select title="Choose which side of the mirror includes this column (asym)"
            data-path={encode(asymmetry)} value={String(config.getIn(asymmetry) ?? '')}
            onChange={handlers.layoutValue}>
            <option value="">Inherited</option>
            {options(config, asymmetry).map(value => <option key={value}>{value}</option>)}
          </select>
        </label>
      )}
    </section>
  )
}

function Wiring({ path, config, handlers }: Props) {
  const columns = entries(config.getIn([...path, 'columns']))
  const rows = entries(config.getIn([...path, 'rows']))
  const keys = layoutRows(config, path)
  function input(parent: Path, name: string, mirror = false) {
    const field = [...parent, ...(mirror ? ['mirror'] : []), name]
    const label = [...parent.slice(2), ...(mirror ? ['mirror'] : []), name].join(' ')
    return <input aria-label={label} title={`Set ${label} or clear to inherit`}
      value={String(config.getIn(field) ?? '')} data-path={encode(field)}
      placeholder="Inherited" onChange={handlers.layoutValue} />
  }
  function net(parent: Path, label: string, name: string) {
    return <div className="wiring-row" key={encode(parent) + name}>
      <span>{label}</span>{input(parent, name)}{input(parent, name, true)}
    </div>
  }
  return (
    <details className="branch layout-table">
      <summary title="Assign nets for this layout and its mirrored keys"><b>Wiring</b> · row, column and key nets</summary>
      <div className="wiring-row"><span>Defaults</span><span>Net</span><span>Mirror</span></div>
      {net([...path, 'key'], 'Column', 'column_net')}
      {net([...path, 'key'], 'Row', 'row_net')}
      {net([...path, 'key'], 'Key', 'key_net')}
      {!!columns.length && <div className="wiring-row"><span>Column</span><span>Net</span><span>Mirror</span><span>Mark</span></div>}
      {columns.map(([column]) => {
        const target = [...path, 'columns', column, 'key']
        return <div key={column} className="wiring-row">
          <span>{column}</span>{input(target, 'column_net')}{input(target, 'column_net', true)}{input(target, 'column_mark')}
        </div>
      })}
      {path.length === 3 && !!rows.length && <div className="wiring-row"><span>Row</span><span>Net</span><span>Mirror</span></div>}
      {path.length === 3 && rows.map(([row]) => net([...path, 'rows', row], String(row), 'row_net'))}
      {!keys.isEmpty() && <div className="wiring-row"><span>Key</span><span>Column net</span><span>Key net</span></div>}
      {keys.map(row => <div key={encode(row.path)} className="wiring-row">
        <span>{row.path[4]} / {row.label}</span>{input(row.path, 'column_net')}{input(row.path, 'key_net')}
      </div>)}
    </details>
  )
}

function Bindings({ config, path, handlers }: Props) {
  const keys = layoutRows(config, path).filter(row => !row.skipped)
  if (keys.isEmpty()) return null
  const names = ['Top', 'Right', 'Bottom', 'Left']
  return (
    <details className="branch layout-table">
      <summary title="Set per-key bind margins in millimeters or unit expressions"><b>Binding margins</b> · per key</summary>
      <p>Editing a key starts its other margins at zero. Clear a side for auto binding.</p>
      <div className="binding-row"><span>Key</span>{names.map(name => <span key={name}>{name}</span>)}</div>
      {keys.map(row => {
        const field = [...row.path, 'bind']
        const key = row.path[4] + ' / ' + row.label
        const sides = bindingSides(config.getIn(field))
        return <div key={encode(field)} className="binding-row">
          <span>{key}</span>
          {names.map((side, index) => {
            const value = sides.get(index)
            const label = key + ' ' + side.toLowerCase() + ' margin'
            return <ExpressionInput key={side} aria-label={label} title={label + ' in mm or units. Clear for auto binding.'}
              placeholder={value === -1 ? 'Auto' : '–'} value={value === -1 ? '' : String(value ?? '')}
              data-side={index} data-path={encode(field)} onChange={handlers.bindingSide} />
          })}
          <button type="button" className="remove-field" disabled={!config.hasIn(field)}
            title={'Remove binding overrides for ' + key} data-path={encode(field)} onClick={handlers.remove}><X /></button>
        </div>
      })}
    </details>
  )
}

function ColumnRows({ config, path, handlers }: Props) {
  const rows = columnRows(config, path)
  if (rows.isEmpty()) return null
  return (
    <section className="property-group">
      <h2>Keys in this column</h2>
      {rows.map(row => (
        <div className="column-row" key={row.label}>
          <label>
            <input type="checkbox" title={`Include the ${row.label} key in this column`}
              checked={!row.skipped} data-path={encode([...row.path, 'skip'])} onChange={handlers.toggleRow} />
            {row.label}
          </label>
          <button type="button" title={`Keep only ${row.label} and skip other rows in this column`}
            data-row={row.label} onClick={handlers.onlyRow}>Only</button>
        </div>
      ))}
    </section>
  )
}

export function hasLayoutGeometry(path: Path) {
  return path[0] === 'points' && path[1] === 'zones' &&
    (path.length === 3 || (path[3] === 'columns' && path.length === 5))
}

export function LayoutGeometry(props: Props) {
  const config = props.tool.edits ?? props.config
  return (
    <div className="properties layout-geometry">
      {props.path.length === 5 && <ColumnKey {...props} config={config} geometry />}
      {props.path.length === 3 && (
        <AnchorControl {...props} config={config} field={[...props.path, 'anchor']} />
      )}
    </div>
  )
}

function MirrorReference({ path, config, board, handlers }: Props) {
  if (config.hasIn([...path, 'mirror'])) return null
  const keys = mirrorKeys(config, board, path[2] as string | undefined)
  if (keys.isEmpty()) return null
  return (
    <label className="mirror-reference">
      Mirror by reference
      <select title="Mirror around a point with an initial separation of 20 mm" value=""
        onChange={handlers.mirrorReference}>
        <option value="" disabled>Choose a point</option>
        {keys.map(key => <option key={key.name}>{key.name}</option>)}
      </select>
    </label>
  )
}

function LayoutProperties(props: Props) {
  const { path, config, handlers } = props
  const key = [...path, 'key']
  return (
    <>
      <Wiring {...props} />
      <Bindings {...props} />
      {path.length === 5 && <ColumnKey {...props} />}
      {config.hasIn(key) && (
        <button type="button" data-path={encode(key)} onClick={handlers.selectObject}
          title="Edit the key properties for this selection">Edit key</button>
      )}
      {path.length === 5 && <ColumnRows {...props} />}
    </>
  )
}

function PointContents(props: Props) {
  const { path, config, handlers } = props
  const padding = [...path, 'padding']
  return (
    <>
      {hasLayoutGeometry(path) && <LayoutProperties {...props} />}
      {isZoneRow(path) && (
        <label className="field">
          <span>padding</span>
          <ExpressionInput title="Set row padding to the next row in mm or enter an expression. Clear to inherit."
            data-path={encode(padding)} value={String(config.getIn(padding) ?? '')}
            placeholder="Inherited" onChange={handlers.layoutValue} />
        </label>
      )}
      {(path.length === 1 || path.length === 3) && <MirrorReference {...props} />}
      <Fields {...props} field={path} />
    </>
  )
}

function FootprintFlags({ config, handlers, path, board }: Props) {
  const flags = footprintFlags(config, path, board.resolved)
  if (!flags.length) return null
  return (
    <details className="branch">
      <summary title="Toggle footprint settings without adding individual parameters"><b>Footprint options</b></summary>
      {flags.map(({ name, field, value, fallback }) => (
        <label className="field footprint-flag" key={name}>
          <span>{name.replaceAll('_', ' ')}</span>
          <input type="checkbox" title={`Toggle ${name} (library default ${fallback ? 'on' : 'off'})`}
            data-path={encode(field)} checked={value} onChange={handlers.change} />
        </label>
      ))}
    </details>
  )
}

function PinAssignments({ config, handlers, path }: Props) {
  const pins = controllerPins(config, path)
  if (!pins.length) return null
  return (
    <details className="branch">
      <summary title="Assign controller pin nets and silkscreen labels"><b>Pin assignments</b></summary>
      <button type="button" title="Use pin names for assigned nets without an explicit label" onClick={handlers.labelPins}>
        Label assigned pins
      </button>
      <div className="pin-row"><span>Pin</span><span>Net</span><span>Label</span></div>
      {pins.map(pin => (
        <div className="pin-row" key={pin}>
          <span>{pin}</span>
          {['', '_label'].map(suffix => {
            const field = [...path, 'params', pin + suffix]
            const label = pin + (suffix ? ' label' : ' net')
            return (
              <input key={suffix} aria-label={label} title={`Set ${label} or clear to inherit`}
                data-path={encode(field)} list={suffix ? undefined : 'references'}
                value={String(config.getIn(field) ?? '')} placeholder={suffix ? 'Default' : pin}
                onChange={handlers.layoutValue} />
            )
          })}
        </div>
      ))}
    </details>
  )
}

function ReferenceEditor({ config, handlers, tool, board }: Props) {
  const { field, operation } = tool.reference!
  const value = referenceValue(config, field, board.resolved)
  const scalar = operation === 'zone rotation' || operation === 'distance'
  const name = operation === 'distance' ? 'distance' : 'rotate'
  return (
    <section className="placement-field reference-editor">
      <div className="placement-section-heading">
        <b>Edit {operation}</b>
        <button type="button" title="Return to all properties" onClick={handlers.closeReference}>
          <X aria-hidden="true" />
        </button>
      </div>
      <small>{field.join(' → ')}</small>
      {scalar ? (
        <label>
          {name}
          <ExpressionInput data-path={encode(field)} data-key={name} onChange={handlers.anchors.onPose}
            title={name === 'rotate' ? 'Set zone rotation in degrees or units' : 'Set mirror distance in mm or units'}
            value={String(referenceValue(config, [...field, name], board.resolved) ?? '')} />
        </label>
      ) : (
        <AnchorBuilder field={field} value={value} handlers={handlers.anchors} activePick={tool.anchorPick} expanded />
      )}
    </section>
  )
}

function Contents(props: Props) {
  if (props.tool.reference) return <ReferenceEditor {...props} />
  const { path, handlers, config } = props
  if (path[0] === 'keyboard') return <KeyboardConfiguration {...props} />
  if (isKeyDefaults(path))
    return (
      <>
        <button type="button" data-path={encode(path.slice(0, -1))} onClick={handlers.selectObject}
          title="Return to the parent of these key defaults">← Back to {String(path.at(-2))}</button>
        <Fields {...props} field={path} />
      </>
    )
  if (path[0] === 'points') return <PointContents {...props} />
  if (path.length === 1 && ['pcbs', 'outlines', 'cases'].includes(String(path[0])))
    return (
      <>
        <p>Create an object with the toolbar above the canvas.</p>
        <Preprocessing {...props} field={path} handlers={handlers.preprocessing} />
      </>
    )
  if (path.length === 2 && ['outlines', 'cases'].includes(String(path[0])))
    return (
      <>
        <div className="part-list">
          {items(config, path).map((child) => (
            <button key={child.label} title={`Inspect ${child.label}`} data-path={encode(child.path)}
              onClick={handlers.selectObject}>
              {child.label}
            </button>
          ))}
        </div>
        <Preprocessing {...props} field={path} handlers={handlers.preprocessing} />
      </>
    )
  return <><FootprintFlags {...props} /><PinAssignments {...props} /><Fields {...props} field={path} /></>
}

const geometryFields = new Set([
  'accuracy',
  'adjust',
  'anchor',
  'asym',
  'bevel',
  'bound',
  'corner',
  'extrude',
  'expand',
  'fillet',
  'flip_horizontally',
  'flip_vertically',
  'joints',
  'origin',
  'paths',
  'points',
  'radius',
  'resist',
  'rotate',
  'scale',
  'segments',
  'shift',
  'size',
  'where',
])

function ObjectGeometry(props: Props) {
  const { config, path } = props
  const fields = entries(config.getIn(path)).filter(([key]) =>
    geometryFields.has(String(key)),
  )
  if (!fields.length && !canPlace(path))
    return (
      <p className="details-empty">
        Select a part or footprint to edit its geometry. Add geometry fields in
        Properties.
      </p>
    )
  return (
    <>
      {fields.map(([key]) => <Field {...props} key={key} field={[...path, key]} />)}
      <DefaultPlacement {...props} field={path} />
    </>
  )
}

export function Properties(
  props: Props & { error: string; busy: boolean; geometry?: boolean },
) {
  const { board, path, config, tool, error, busy, geometry } = props
  const current = tool.edits ?? referenceSource(config, board.resolved, tool.reference)
  const source = editable(current, path, board.resolved)
  const message = tool.error || error
  const keyboard = path[0] === 'keyboard'
  const values = { ...props, config: source, appliedConfig: config }
  return (
    <div className="properties" inert={busy}>
      <div className="property-scroll" key={encode(path)}>
        {!keyboard && !geometry && !tool.reference && <DuplicatePart {...props} />}
        {geometry ? <ObjectGeometry {...values} /> : <Contents {...values} />}
        {!geometry && <PreprocessReferences config={source} board={board} />}
        <datalist id="references">
          {board.keys.map((key) => (
            <option key={key.name} value={key.name} />
          ))}
        </datalist>
      </div>
      {message && <p className="property-error" role="alert">{message}</p>}
    </div>
  )
}
