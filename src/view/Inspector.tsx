import { RotateCw } from 'lucide-react'
import Prism from 'prismjs'
import 'prismjs/components/prism-yaml'
import type { inspectorHandlers } from '../controllers/inspector'
import type { Vector } from '../models/transform'
import type { Key } from '../models/design'
import './inspector.css'

type Handlers = ReturnType<typeof inspectorHandlers>
export type InspectorProps = Readonly<{
  busy: boolean
  center?: Vector
  selected: Key | undefined
  draft: string
  error: string
  dirty: boolean
  handlers: Handlers
}>

const fields = [
  { name: 'x', label: 'X', unit: 'mm' },
  { name: 'y', label: 'Y', unit: 'mm' },
  { name: 'width', label: 'Width', unit: 'mm', minimum: 0 },
  { name: 'height', label: 'Height', unit: 'mm', minimum: 0 },
  { name: 'r', label: 'Rotation', unit: '°' },
] as const

const groupLabels = {
  x: 'Center X',
  y: 'Center Y',
  width: 'Key width',
  height: 'Key height',
  r: 'Key rotation',
}

export function PointGeometry({
  center,
  selected,
  handlers,
  error,
}: InspectorProps) {
  if (!selected)
    return (
      <p className="details-empty">
        Select a point, column, or zone to edit its geometry.
      </p>
    )
  const values = { ...selected, ...center }
  return (
    <div className="inspector-geometry">
      <div className="inspector-fields">
        {fields.map((field) => {
          const value = Math.round(values[field.name] * 1000) / 1000
          const label = center ? groupLabels[field.name] : field.label
          return (
            <label className="inspector-field" key={field.name}>
              <span>
                {field.name === 'r' && <RotateCw />}
                {label}
              </span>
              <span className="inspector-input">
                <input
                  key={values.name + ':' + value}
                  name={field.name}
                  title={`Set ${label.toLowerCase()} (${field.unit}). Enter applies the value. Esc resets it.`}
                  type="number"
                  step="any"
                  min={'minimum' in field ? field.minimum : undefined}
                  defaultValue={value}
                  onBlur={handlers.geometryBlur}
                  onKeyDown={handlers.geometryKeyDown}
                />
                <span aria-hidden="true">{field.unit}</span>
              </span>
            </label>
          )
        })}
      </div>
      {error && (
        <p className="inspector-error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

function YamlEditor({
  draft,
  handlers,
}: Pick<InspectorProps, 'draft' | 'handlers'>) {
  const highlight =
    Prism.highlight(draft, Prism.languages.yaml, 'yaml') + '\u200b'
  return (
    <div className="inspector-editor">
      <div className="inspector-editor-body">
        <div className="inspector-line-numbers" aria-hidden="true">
          <div className="inspector-line-list">
            {draft.split('\n').map((_, index) => (
              <span key={index}>{index + 1}</span>
            ))}
          </div>
        </div>
        <pre className="inspector-highlight" aria-hidden="true">
          <code dangerouslySetInnerHTML={{ __html: highlight }} />
        </pre>
        <textarea
          className="inspector-source"
          aria-label="Ergogen YAML"
          title="Edit Ergogen YAML (Mod+Enter to apply)"
          autoCapitalize="off"
          autoComplete="off"
          spellCheck={false}
          wrap="off"
          value={draft}
          onChange={handlers.draftChange}
          onScroll={handlers.draftScroll}
        />
      </div>
    </div>
  )
}

export function SelectionYaml({
  draft,
  error,
  dirty,
  handlers,
}: InspectorProps) {
  return (
    <div className="inspector-config">
      <YamlEditor draft={draft} handlers={handlers} />
      {error && (
        <div className="inspector-error" role="alert">
          {error}
        </div>
      )}
      <div className="inspector-actions">
        <button
          type="button"
          className="inspector-reset"
          title="Reset unapplied YAML changes"
          disabled={!dirty && !error}
          onClick={handlers.resetDraft}
        >
          Reset
        </button>
        <button
          type="button"
          className="inspector-apply"
          title="Apply changes (Mod+Enter)"
          disabled={!dirty}
          onClick={handlers.apply}
        >
          Apply changes
        </button>
      </div>
    </div>
  )
}
