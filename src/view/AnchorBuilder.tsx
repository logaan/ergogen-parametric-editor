import { ExpressionInput } from './ExpressionInput'
import { List } from 'immutable'
import { ArrowDown, ArrowUp, Crosshair, Plus, X } from 'lucide-react'
import type { AnchorHandlers } from '../controllers/anchorFields'
import { affectedAxes, anchorKind, anchorParts, anchorShift, anchorStep } from '../models/anchors'
import { anchorValue } from '../models/placement'
import { samePath } from '../models/shapes'
import type { Path } from '../models/tree'

type Props = {
  field: Path
  value: unknown
  handlers: AnchorHandlers
  expanded?: boolean
  activePick?: Path | null
}

const pathData = JSON.stringify
const structures = {
  step: 'Single anchor',
  sequence: 'Sequence',
  average: 'Average',
  intersect: 'Intersection',
}

function ItemActions({ field, index, size, fixed, handlers }: {
  field: Path
  index: number
  size: number
  fixed: boolean
  handlers: AnchorHandlers
}) {
  return (
    <div className="placement-buttons">
      <button type="button" data-path={pathData(field)} data-step={-1} title="Move anchor earlier" onClick={handlers.onReorder} disabled={index === 0}>
        <ArrowUp aria-hidden="true" />
      </button>
      <button type="button" data-path={pathData(field)} data-step={1} title="Move anchor later" onClick={handlers.onReorder} disabled={index === size - 1}>
        <ArrowDown aria-hidden="true" />
      </button>
      {!fixed && (
        <button type="button" data-path={pathData(field)} title="Remove this anchor" onClick={handlers.onRemove}>
          <X aria-hidden="true" />
        </button>
      )}
    </div>
  )
}

function AnchorList({ field, value, fixed, ...props }: Props & { fixed: boolean }) {
  const items = anchorParts(value)
  return (
    <div className="anchor-list">
      {items.map((item, index) => {
        const path = [...field, index]
        return (
          <fieldset key={index} className="placement-group">
            <legend>Anchor {index + 1}</legend>
            <ItemActions field={path} index={index} size={items.size} fixed={fixed} handlers={props.handlers} />
            <AnchorBuilder {...props} field={path} value={item} />
          </fieldset>
        )
      })}
      {!fixed && (
        <button type="button" data-path={pathData(field)} title="Append another anchor" onClick={props.handlers.onAppend}>
          <Plus aria-hidden="true" /> Add anchor
        </button>
      )}
    </div>
  )
}

function PointReference(props: Props) {
  const { field, value, handlers, activePick } = props
  const ref = anchorStep(value).get('ref')
  const nested = ref !== undefined && typeof ref !== 'string'
  const picking = !!activePick && samePath(field, activePick)
  return (
    <>
      {nested
        ? <AnchorBuilder {...props} field={[...field, 'ref']} value={ref} />
        : (
          <div className="anchor-reference">
            <label>
              Point reference
              <select data-path={pathData(field)} title="Choose a resolved point as this anchor's starting position" value={String(ref ?? '')} onChange={handlers.onReference}>
                <option value="">Relative</option>
                {[...new Set([ref, ...handlers.names])].filter((name): name is string => typeof name === 'string' && !!name).map((name) => (
                  <option value={name} key={name}>{name}</option>
                ))}
              </select>
            </label>
            <button type="button" data-path={pathData(field)} title="Pick a point on the board (Esc to cancel)" aria-label="Pick point on board" aria-pressed={picking} onClick={handlers.onPick} disabled={!handlers.names.size}>
              <Crosshair aria-hidden="true" />
            </button>
          </div>
        )}
      <button type="button" data-path={pathData(field)} title={nested ? 'Use a direct point reference' : 'Compose a nested anchor reference'} onClick={handlers.onReferenceType}>
        {nested ? 'Use direct reference' : 'Compose reference'}
      </button>
      {picking && <p className="placement-status" role="status">Choose a point on the board. Press Esc to cancel.</p>}
    </>
  )
}

function Angle({ setting, ...props }: Props & { setting: 'orient' | 'rotate' }) {
  const { field, value, handlers } = props
  const angle = anchorStep(value).get(setting)
  const nested = anchorValue(angle) || List.isList(angle)
  const label = setting === 'orient' ? 'Orient' : 'Rotate'
  return (
    <div className="anchor-angle">
      {nested
        ? <AnchorBuilder {...props} field={[...field, setting]} value={angle} />
        : (
          <label>
            {label}
            <ExpressionInput data-path={pathData(field)} data-key={setting} title={label + ' by an angle or unit expression'} value={String(angle ?? '')} spellCheck={false} onChange={handlers.onPose} />
          </label>
        )}
      <button type="button" data-path={pathData(field)} data-key={setting} title={nested ? label + ' by angle' : label + ' toward an anchor'} onClick={handlers.onAngleType}>
        {nested ? 'Use angle' : 'Use target'}
      </button>
    </div>
  )
}

function Transforms(props: Props) {
  const { value, field, handlers } = props
  const step = anchorStep(value)
  const shift = anchorShift(step.get('shift'))
  const axes = affectedAxes(step)
  return (
    <details className="anchor-transforms" open={props.expanded || (field[0] === 'points' && field.at(-1) === 'anchor')}>
      <summary title="Edit shift, orientation, rotation, and axis settings">Transforms</summary>
      <div className="anchor-transform-fields">
        <Angle {...props} setting="orient" />
        <div className="anchor-axes">
          {['X', 'Y'].map((axis, index) => (
            <label key={axis}>
              Shift {axis}
              <ExpressionInput data-path={pathData(field)} data-axis={index} title={'Shift along local ' + axis + ' in millimetres or units'} value={String(shift.get(index, 0))} spellCheck={false} onChange={handlers.onShift} />
            </label>
          ))}
        </div>
        <Angle {...props} setting="rotate" />
        <div className="placement-buttons" aria-label="Affected axes">
          {['x', 'y', 'r'].map((axis) => (
            <label key={axis}>
              <input type="checkbox" data-path={pathData(field)} name={axis} title={'Apply this anchor to ' + axis.toUpperCase()} checked={axes.includes(axis)} onChange={handlers.onAffect} />
              {axis.toUpperCase()}
            </label>
          ))}
          <label>
            <input type="checkbox" data-path={pathData(field)} data-key="resist" title="Resist mirroring for this anchor's transforms" checked={!!step.get('resist')} onChange={handlers.onPose} />
            Resist mirroring
          </label>
        </div>
      </div>
    </details>
  )
}

function AnchorContents({ kind, ...props }: Props & { kind: ReturnType<typeof anchorKind> }) {
  const { value, field } = props
  if (kind === 'sequence') return <AnchorList {...props} fixed={false} />
  const step = anchorStep(value)
  return (
    <>
      {kind === 'step'
        ? <PointReference {...props} />
        : <AnchorList {...props} field={[...field, 'aggregate', 'parts']} value={step.getIn(['aggregate', 'parts'])} fixed={kind === 'intersect'} />}
      <Transforms {...props} />
    </>
  )
}

export function AnchorBuilder(props: Props) {
  const { field, value, handlers } = props
  const kind = anchorKind(value)
  return (
    <div className="anchor-step">
      <label>
        Anchor structure
        <select data-path={pathData(field)} title="Choose a single anchor, a sequence, or a geometric aggregate" value={kind} onChange={handlers.onKind}>
          {Object.entries(structures).map(([option, label]) => <option key={option} value={option}>{label}</option>)}
        </select>
      </label>
      <AnchorContents {...props} kind={kind} />
    </div>
  )
}
