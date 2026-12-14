import { ExpressionInput } from './ExpressionInput'
import { List, is } from 'immutable'
import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react'
import type { PropertyHandlers } from '../controllers/properties'
import type { ToolProps } from '../controllers/tools'
import { print } from '../models/design'
import {
  effectiveParameters,
  inheritedSources,
  mappingPath,
  propertyReferences,
  refScalar,
  resolvedProperties,
  stockUnits,
  stringList,
} from '../models/preprocess'
import { entries, type Path } from '../models/tree'

type Props = Pick<ToolProps, 'config' | 'board' | 'tool'> & {
  field: Path
  appliedConfig?: ToolProps['config']
  handlers: PropertyHandlers['preprocessing']
}

const encode = JSON.stringify

export function PreprocessReferences({ config, board }: Pick<Props, 'config' | 'board'>) {
  const references = propertyReferences(config)
  const scalars = new Set(
    [...propertyReferences(board.resolved ?? config), ...references]
      .filter(({ value }) => refScalar(value)).map(({ name }) => name),
  )
  return (
    <>
      <datalist id="inheritance-sources">
        {references.map(({ name }) => <option key={name} value={name} />)}
      </datalist>
      <datalist id="concatenation-sources">
        {Array.from(scalars, (name) => <option key={name} value={name} />)}
      </datalist>
    </>
  )
}

export function DefinitionForm({ field, handlers, clone }: Pick<Props, 'field' | 'handlers'> & { clone?: boolean }) {
  const label = clone ? 'Save as definition' : 'New definition'
  return (
    <form className="preprocess-form" data-path={encode(field)} data-clone={clone} onSubmit={handlers.addDefinition}>
      <input name="name" required placeholder="Definition name" aria-label="Definition name"
        title={`Name for the reusable definition (Enter to ${clone ? 'save' : 'add'})`} />
      <button title={`${label} (Enter)`}><Plus />{label}</button>
    </form>
  )
}

function SourceList({ config, field, handlers }: Props) {
  const sources = inheritedSources(config, field)
  const path = encode(field)
  return (
    <>
      {sources.length > 0 && (
        <ol className="preprocess-list" aria-label="Inheritance sources in precedence order">
          {sources.map((source, index) => (
            <li key={source + index}>
              <code title={source}>{source}</code>
              <button type="button" title={`Move ${source} earlier`} data-path={path} data-index={index}
                data-step="-1" disabled={index === 0} onClick={handlers.changeInheritance}><ArrowUp /></button>
              <button type="button" title={`Move ${source} later`} data-path={path} data-index={index}
                data-step="1" disabled={index === sources.length - 1} onClick={handlers.changeInheritance}><ArrowDown /></button>
              <button type="button" title={`Remove inheritance from ${source}`} data-path={path} data-index={index}
                onClick={handlers.changeInheritance}><X /></button>
            </li>
          ))}
        </ol>
      )}
      <form className="preprocess-form" data-path={path} onSubmit={handlers.addInheritance}>
        <input name="source" list="inheritance-sources" required placeholder="templates.name"
          aria-label="Inheritance source" title="YAML path to inherit from (Enter to add)" />
        <button title="Add inheritance source (Enter)"><Plus />Inherit</button>
      </form>
      {sources.length > 1 && <small>Later sources override earlier sources. Local values apply last.</small>}
    </>
  )
}

function Arguments({ config, field, handlers }: Props) {
  const params = effectiveParameters(config, field)
  const args = config.getIn([...field, '$args'])
  const active = List.isList(args)
  if (!params.length) return null
  return (
    <>
      {active && (
        <div className="preprocess-args">
          {params.map((name, index) => (
            <label key={index}>
              <code>{name}</code>
              <ExpressionInput value={String(args.get(index) ?? '')} data-path={encode(field)} data-index={index}
                title={`Argument for ${name}`} onChange={handlers.argument} />
            </label>
          ))}
        </div>
      )}
      <button type="button" data-path={encode(field)} onClick={handlers.toggleArguments}
        title={active ? 'Remove local parameter arguments' : 'Supply arguments for these parameters'}>
        {active ? 'Remove arguments' : 'Set arguments'}
      </button>
    </>
  )
}

function Parameters(props: Props) {
  const { config, field, handlers } = props
  const local = stringList(config.getIn([...field, '$params']))
  const params = effectiveParameters(config, field)
  return (
    <details>
      <summary title="Edit parameter tokens and arguments">Parameters and arguments</summary>
      {params.length > 0 && (
        <ul className="preprocess-list" aria-label="Parameter tokens">
          {params.map((name, index) => (
            <li key={index}>
              <code>{name}</code>
              {local[index] === name
                ? <button type="button" title={`Remove parameter ${name}`} data-path={encode(field)}
                    data-index={index} onClick={handlers.removeParameter}><X /></button>
                : <small>Inherited</small>}
            </li>
          ))}
        </ul>
      )}
      <form className="preprocess-form" data-path={encode(field)} onSubmit={handlers.addParameter}>
        <input name="name" required placeholder="SIZE_TOKEN" aria-label="Parameter token"
          title="Token to replace in property values (Enter to add)" />
        <button title="Add parameter token (Enter)"><Plus />Parameter</button>
      </form>
      <Arguments {...props} />
    </details>
  )
}

function ConcatPart({ label, name }: Readonly<{ label: string; name: string }>) {
  return (
    <fieldset>
      <legend>{label}</legend>
      <select name={`${name}-kind`} aria-label={`${label} type`} title={`Use literal text or a property reference as the ${label.toLowerCase()}`}>
        <option value="text">Text</option>
        <option value="reference">Reference</option>
      </select>
      <input name={name} list="concatenation-sources" placeholder="Text or path"
        aria-label={label} title={`${label} of the concatenated value`} />
    </fieldset>
  )
}

function Concat({ config, field, handlers }: Props) {
  const keys = entries(config.getIn(field)).filter(([, val]) => refScalar(val))
  return (
    <details>
      <summary title="Build a string from text or other properties">Concatenate values</summary>
      <form className="preprocess-concat" data-path={encode(field)} onSubmit={handlers.concat}>
        <input name="target" list={`concat-${field.join('-')}`} required placeholder="Destination property"
          aria-label="Concatenation destination property" title="Property that will receive the result" />
        <datalist id={`concat-${field.join('-')}`}>
          {keys.map(([key]) => <option key={key} value={key} />)}
        </datalist>
        <ConcatPart label="First part" name="first" />
        <ConcatPart label="Second part" name="second" />
        <button title="Set the concatenated property value (Enter)"><Plus />Set concatenation</button>
      </form>
    </details>
  )
}

function ResolvedRows({ config, appliedConfig = config, board, field, handlers, tool }: Props) {
  const rows = resolvedProperties(appliedConfig, board.resolved, field).filter(({ field }) =>
    is(appliedConfig.getIn(field), config.getIn(field)),
  )
  if (!rows.length) return null
  return (
    <div className="resolved-properties">
      <h3>Resolved properties</h3>
      {tool.edits && <small>Values from the last applied configuration.</small>}
      {rows.map(({ field, value, source, inherited }) => (
        <div className="resolved-property" key={encode(field)}>
          <div>
            <b>{field.at(-1)}</b>
            {source && <small>From <code>{source.join('.')}</code></small>}
            <pre>{print(value).trim()}</pre>
          </div>
          {(inherited || source) && (
            <div className="resolved-property-actions">
              {inherited && (
                <button type="button" title={`Override ${field.at(-1)}`} data-path={encode(field)}
                  onClick={handlers.override}>Override</button>
              )}
              <button type="button" title={`Unset ${field.at(-1)} so it is removed from the resolved object`}
                data-path={encode(field)} onClick={handlers.unset}>Unset</button>
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

function Generation({ config, field, handlers }: Props) {
  const skip = config.getIn([...field, '$skip'])
  return (
    <label className="preprocess-generation">
      <span>Generation</span>
      <select aria-label="Include this object in generation" title="Inherit, include, or skip this object"
        data-path={encode(field)} value={skip === undefined ? 'inherit' : String(skip)} onChange={handlers.skip}>
        <option value="inherit">Inherit</option>
        <option value="false">Include</option>
        <option value="true">Skip</option>
      </select>
    </label>
  )
}

export function Preprocessing(props: Props) {
  const { config, field, handlers } = props
  if (!mappingPath(config, field)) return null
  return (
    <details className="preprocessing">
      <summary title="Edit reusable definitions, inheritance, and preprocessing">Preprocessing</summary>
      <div>
        <SourceList {...props} />
        <ResolvedRows {...props} />
        <Parameters {...props} />
        <Generation {...props} />
        <Concat {...props} />
        <DefinitionForm field={field} handlers={handlers} clone />
      </div>
    </details>
  )
}

export function StockUnits({ config, board, handlers }: Props) {
  return (
    <details className="stock-units">
      <summary title="View or override the Ergogen stock units and key defaults">Stock units and defaults</summary>
      <ul className="preprocess-list">
        {Object.entries(stockUnits).map(([name, raw]) => {
          const local = config.hasIn(['units', name]) || config.hasIn(['variables', name])
          return (
            <li key={name}>
              <div>
                <code>{name}</code>
                <small>{board.units.get(name) ?? raw}</small>
              </div>
              {local ? <small>Overridden</small> : (
                <button type="button" title={`Add a local override for ${name}`} data-unit={name}
                  onClick={handlers.overrideUnit}>Override</button>
              )}
            </li>
          )
        })}
      </ul>
    </details>
  )
}
