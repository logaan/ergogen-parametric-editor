import { List } from 'immutable'
import { Plus, X } from 'lucide-react'
import type { PlacementHandlers } from '../controllers/placementFields'
import {
  filterFields,
  matchFrom,
  placementKind,
  type MatchPreview,
} from '../models/placement'
import type { Config } from '../models/design'
import type { Path } from '../models/tree'
import { AnchorBuilder } from './AnchorBuilder'
import './placement.css'

type Props = {
  config: Config
  field: Path
  anchors: import('../controllers/anchorFields').AnchorHandlers
  handlers: PlacementHandlers
  preview?: MatchPreview
  activePick?: Path | null
  inherited?: boolean
}

type FilterProps = Pick<Props, 'handlers' | 'field'> & { value: unknown; depth: number }
const pathData = JSON.stringify
const whereTypes = {
  default: 'Default origin',
  all: 'All points',
  none: 'No points',
  rule: 'Filter rule',
  group: 'Filter groups',
  anchor: 'Anchor',
}

function FilterRule({ field, handlers, value, depth }: FilterProps) {
  const match = matchFrom(value)
  const scope = depth ? 'Rule ' + (Number(field.at(-1)) + 1) : 'Filter'
  const data = { 'data-path': pathData(field), onChange: handlers.onRule }
  if (typeof value === 'boolean')
    return (
      <span className="placement-constant" title={value ? 'Always matches' : 'Never matches'}>
        {value ? 'All points' : 'No points'}
      </span>
    )
  return (
    <div className="placement-rule">
      <label>
        Fields
        <input
          {...data}
          name="fields"
          list="placement-filter-fields"
          value={match.fields}
          placeholder="Point name or tags"
          aria-label={scope + ' metadata fields'}
          title="Filter by point metadata or coordinates. Separate multiple field paths with commas."
          spellCheck={false}
        />
      </label>
      <label>
        {match.regex ? 'Pattern' : 'Value'}
        <input
          {...data}
          name="value"
          value={match.value}
          aria-label={scope + (match.regex ? ' pattern' : ' value')}
          title={match.regex ? 'Regular expression pattern without delimiters' : 'Text to match in the selected fields'}
          spellCheck={false}
        />
      </label>
      <div className="placement-rule-options">
        <label>
          <input {...data} name="negative" type="checkbox" checked={match.negative} title="Match points that fail this rule" />
          Negate
        </label>
        <label>
          <input {...data} name="regex" type="checkbox" checked={match.regex} title="Match using a regular expression" />
          Regex
        </label>
        {match.regex && (
          <label className="placement-flags">
            Flags
            <input
              {...data}
              name="flags"
              value={match.flags}
              aria-label={scope + ' regex flags'}
              title="JavaScript regular expression flags such as i for case-insensitive matching"
              spellCheck={false}
            />
          </label>
        )}
      </div>
    </div>
  )
}

function FilterGroup({ handlers, field, depth, value }: FilterProps & { value: List<unknown> }) {
  const operation = depth % 2 === 0 ? 'OR' : 'AND'
  return (
    <fieldset className="placement-group">
      <legend>{operation === 'OR' ? 'OR · Any match' : 'AND · Every match'}</legend>
      {value.map((item, index) => (
        <FilterItem key={index} value={item} field={[...field, index]} depth={depth + 1} handlers={handlers} />
      ))}
      <div className="placement-buttons">
        <button type="button" data-path={pathData(field)} title={'Add a rule to this ' + operation + ' group'} onClick={handlers.onAddRule}>
          <Plus aria-hidden="true" /> Rule
        </button>
        <button type="button" data-path={pathData(field)} data-kind="group" title={'Add a nested ' + (operation === 'OR' ? 'AND' : 'OR') + ' group'} onClick={handlers.onAddRule}>
          <Plus aria-hidden="true" /> Group
        </button>
      </div>
    </fieldset>
  )
}

function FilterItem({ value, field, depth, handlers }: FilterProps) {
  return (
    <div className="placement-item">
      <button
        type="button"
        className="placement-remove"
        data-path={pathData(field)}
        title={'Remove filter item ' + (Number(field.at(-1)) + 1)}
        onClick={handlers.onRemove}
      >
        <X aria-hidden="true" />
      </button>
      {List.isList(value)
        ? <FilterGroup value={value} field={field} depth={depth} handlers={handlers} />
        : <FilterRule value={value} field={field} depth={depth} handlers={handlers} />}
    </div>
  )
}

function Matches({ preview }: { preview?: MatchPreview }) {
  if (!preview) return <p className="placement-status" role="status">Checking matches…</p>
  if (preview.error) return <p className="placement-status placement-error" role="status">{preview.error}</p>
  const names = preview.positions.map((point) =>
    point.name ?? `Placement at ${Number(point.x.toFixed(2))}, ${Number(point.y.toFixed(2))}`,
  )
  if (!names.size) return <p className="placement-status" role="status">No matching points</p>
  const count = names.size === 1 ? '1 placement' : names.size + ' placements'
  return (
    <details className="placement-matches">
      <summary title="Show or hide matching points">{count}</summary>
      <ul>{names.map((name, index) => <li key={index}>{name}</li>)}</ul>
    </details>
  )
}

function WhereBuilder({ value, ...props }: Props & { value: unknown }) {
  if (List.isList(value) && placementKind(value) === 'group')
    return <FilterGroup {...props} value={value} depth={0} />
  if (placementKind(value) === 'anchor')
    return <AnchorBuilder field={props.field} handlers={props.anchors} activePick={props.activePick} value={value} />
  if (placementKind(value) === 'rule')
    return <FilterRule {...props} value={value} depth={0} />
  return null
}

export function PlacementField(props: Props) {
  const { config, field, handlers, preview } = props
  const value = config.getIn(field)
  const inherited = props.inherited && value === undefined
  const choices = new Set([...filterFields, ...(preview?.fields ?? [])])
  return (
    <section className="placement-field" aria-label="Placement">
      <label className="placement-heading">
        Where
        <select value={placementKind(value)} data-path={pathData(field)} title="Choose how to place this part" onChange={handlers.onKind}>
          {Object.entries(whereTypes).map(([kind, label]) => (
            <option key={kind} value={kind}>{kind === 'default' && inherited ? 'Inherited placement' : label}</option>
          ))}
        </select>
      </label>
      {inherited && (
        <button type="button" data-path={pathData(field)} title="Copy the resolved placement to this part so you can edit it" onClick={handlers.onUseResolved}>
          Edit inherited placement
        </button>
      )}
      <WhereBuilder {...props} value={value} />
      <datalist id="placement-filter-fields">
        {[...choices].map((name) => <option key={name} value={name} />)}
      </datalist>
      <Matches preview={preview} />
    </section>
  )
}
