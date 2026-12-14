import { ArrowLeft, Download, Keyboard } from 'lucide-react'
import type { outputHandlers } from '../controllers/outputs'
import {
  artifactLabel,
  artifactName,
  artifactPath,
  inspectable,
  sectionNames,
  visibleArtifacts,
  type Artifact,
  type OutputGroup,
  type Outputs as OutputState,
} from '../models/outputs'
import './commands.css'
import './outputs.css'

type Handlers = ReturnType<typeof outputHandlers>
type Props = {
  name: string
  status: 'pending' | 'empty' | 'ready'
  dirty: boolean
  state: OutputState
  handlers: Handlers
  onBack: () => void
}

function Preview({ artifact }: { artifact: Artifact }) {
  if (artifact.format === 'svg')
    return (
      <img
        className="output-preview"
        src={'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(artifact.content)}
        alt={artifactLabel(artifact)}
      />
    )
  return (
    <pre className="output-code" tabIndex={0} title={'Inspect ' + artifactPath(artifact)}>
      <code>{artifact.content}</code>
    </pre>
  )
}

function FileRow({ artifact, expanded, handlers }: {
  artifact: Artifact
  expanded: boolean
  handlers: Handlers
}) {
  const path = artifactPath(artifact)
  const label = artifactLabel(artifact)
  const inspect = expanded ? 'Hide inspection' : 'Inspect'
  return (
    <li className="output-item">
      <div className="output-row">
        <div className="output-file">
          {label}
          <code>{artifactName(artifact)}</code>
        </div>
        {inspectable(artifact) && (
          <button
            type="button"
            data-path={path}
            title={inspect + ' for ' + path}
            aria-expanded={expanded}
            onClick={handlers.onInspect}
          >
            {inspect}
          </button>
        )}
        <button
          type="button"
          data-path={path}
          title={'Download ' + path}
          aria-label={'Download ' + path}
          onClick={handlers.onDownload}
        >
          <Download aria-hidden="true" /> Download
        </button>
      </div>
      {expanded && <Preview artifact={artifact} />}
    </li>
  )
}

function FileGroups({ state, handlers }: Pick<Props, 'state' | 'handlers'>) {
  const groups = visibleArtifacts(state).groupBy((artifact) => artifact.group)
  if (groups.isEmpty())
    return (
      <p role="status">
        No public outlines, cases, or PCBs to download. Show debug files to inspect this configuration.
      </p>
    )
  return (Object.keys(sectionNames) as OutputGroup[]).map((group) => {
    const items = groups.get(group)
    if (!items) return null
    return (
      <section className="output-group" key={group}>
        <h2>{sectionNames[group]}</h2>
        <ul>
          {items.map((artifact) => (
            <FileRow
              key={artifactPath(artifact)}
              artifact={artifact}
              expanded={state.selected === artifactPath(artifact)}
              handlers={handlers}
            />
          ))}
        </ul>
      </section>
    )
  })
}

function OutputContents({ status, state, handlers }: Omit<Props, 'name' | 'dirty' | 'onBack'>) {
  if (status === 'pending')
    return <p role="status">Generating files…</p>
  if (status === 'empty')
    return <p role="status">Add at least one point to generate files.</p>
  if (state.error)
    return <p className="output-error" role="alert">{state.error}</p>
  return (
    <>
      <label className="output-debug">
        <input
          type="checkbox"
          checked={state.debug}
          title="Show debug files and private outputs with names beginning with an underscore"
          onChange={handlers.onDebug}
        />
        Show debug files
      </label>
      <FileGroups state={state} handlers={handlers} />
    </>
  )
}

export function Outputs({ name, dirty, onBack, ...contents }: Props) {
  return (
    <div className="commands-page">
      <header className="commands-header">
        <div className="commands-header-inner">
          <div className="commands-brand">
            <Keyboard aria-hidden="true" /> Ergogen Studio
          </div>
          <button
            type="button"
            className="commands-back"
            autoFocus
            aria-keyshortcuts="Escape"
            title="Back (Esc)"
            onClick={onBack}
          >
            <ArrowLeft aria-hidden="true" /> Back
          </button>
        </div>
      </header>
      <main className="commands-main" aria-labelledby="outputs-heading">
        <h1 id="outputs-heading">Generated files</h1>
        <p className="command-intro">{name}</p>
        {dirty && <p role="status">Files reflect the last applied configuration.</p>}
        <OutputContents {...contents} />
      </main>
    </div>
  )
}
