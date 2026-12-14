import {
  ChevronDown,
  Code2,
  Crosshair,
  FileCode2,
  KeyRound,
  RotateCw,
} from 'lucide-react'
import Prism from 'prismjs'
import 'prismjs/components/prism-yaml'
import type { inspectorHandlers, Scope } from '../controllers/inspector'
import type { Key } from '../models/design'
import './inspector.css'

type Handlers = ReturnType<typeof inspectorHandlers>
type Props = Readonly<{
  busy: boolean
  count: number
  selected: Key | undefined
  scope: Scope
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

function Selection({
  count,
  selected,
  handlers,
}: Pick<Props, 'selected' | 'handlers' | 'count'>) {
  return (
    <section
      className="inspector-selection"
      aria-labelledby="inspector-selection"
    >
      <h2 id="inspector-selection" className="inspector-section-title">
        <Crosshair />
        {count > 1 ? count + ' keys selected' : 'Selection'}
      </h2>
      {selected ? (
        <>
          <div className="inspector-selected-key">
            <span className="inspector-key-icon">
              <KeyRound />
            </span>
            <span title={selected.name}>
              {count > 1 ? 'Active key · ' : ''}
              {selected.name}
            </span>
          </div>
          <div className="inspector-fields">
            {fields.map((field) => {
              const value = Math.round(selected[field.name] * 1000) / 1000
              return (
                <label className="inspector-field" key={field.name}>
                  <span>
                    {field.name === 'r' && <RotateCw />}
                    {field.label}
                  </span>
                  <span className="inspector-input">
                    <input
                      key={selected.name + ':' + value}
                      name={field.name}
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
        </>
      ) : (
        <p className="inspector-no-selection">
          Select a key to edit its position, size, or rotation.
        </p>
      )}
    </section>
  )
}

function YamlEditor({ draft, handlers }: Pick<Props, 'draft' | 'handlers'>) {
  const highlight =
    Prism.highlight(draft, Prism.languages.yaml, 'yaml') + '\u200b'
  return (
    <div className="inspector-editor">
      <div className="inspector-editor-title">
        <FileCode2 />
        YAML
      </div>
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

export function Inspector({
  count,
  busy,
  selected,
  scope,
  draft,
  error,
  dirty,
  handlers,
}: Props) {
  return (
    <aside inert={busy} className="inspector" aria-label="Inspector">
      <Selection count={count} selected={selected} handlers={handlers} />
      <section className="inspector-config" aria-labelledby="inspector-config">
        <h2 id="inspector-config" className="inspector-section-title">
          <Code2 />
          Ergogen
        </h2>
        <label className="inspector-scope">
          <span>Scope</span>
          <span className="inspector-scope-select">
            <select value={scope} onChange={handlers.scopeChange}>
              <option value="key" disabled={!selected}>
                Key
              </option>
              <option value="column" disabled={!selected}>
                Column
              </option>
              <option value="zone" disabled={!selected}>
                Zone
              </option>
              <option value="config">Entire config</option>
              <optgroup label="Configuration sections">
                <option value="meta">Meta</option>
                <option value="units">Units</option>
                <option value="points">Points</option>
                <option value="outlines">Outlines</option>
                <option value="pcbs">PCBs</option>
                <option value="cases">Cases</option>
              </optgroup>
            </select>
            <ChevronDown aria-hidden="true" />
          </span>
        </label>
        <YamlEditor
          key={scope === 'config' ? scope : scope + selected?.name}
          draft={draft}
          handlers={handlers}
        />
        {error && (
          <div className="inspector-error" role="alert">
            {error}
          </div>
        )}
        <div className="inspector-actions">
          <button
            type="button"
            className="inspector-apply"
            disabled={!dirty}
            onClick={handlers.apply}
          >
            Apply changes
          </button>
        </div>
      </section>
    </aside>
  )
}
