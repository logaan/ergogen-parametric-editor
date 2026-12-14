import { CircleHelp, Download, Files, Keyboard, Save, Search } from 'lucide-react'
import type { MouseEventHandler } from 'react'

type Props = Readonly<{
  help: () => void
  search: () => void
  name: string
  diskName?: string
  bundleExtension?: string
  saving: boolean
  saved: boolean
  saveError: string
  downloadCopy: () => void
  dismissSaveError: () => void
  disabled: boolean
  onHome: MouseEventHandler<HTMLAnchorElement>
  onDownload: () => void
  onOutputs: () => void
}>

function SaveFailure({
  saveError,
  downloadCopy,
  dismissSaveError,
  disabled,
}: Props) {
  return (
    <section className="discard-strip save-failure" role="alert">
      <div className="discard-message">
        <h2>Save failed</h2>
        <p>{saveError}</p>
      </div>
      <div className="discard-actions">
        <button
          title="Download a YAML copy of the applied changes"
          disabled={disabled}
          onClick={downloadCopy}
        >
          Download copy
        </button>
        <button
          title="Dismiss save error and keep editing"
          onClick={dismissSaveError}
        >
          Dismiss
        </button>
      </div>
    </section>
  )
}

export function Header(props: Props) {
  if (props.saveError) return <SaveFailure {...props} />
  return <FileHeader {...props} />
}

function FileHeader({
  help,
  search,
  name,
  diskName,
  bundleExtension,
  saving,
  saved,
  disabled,
  onHome,
  onDownload,
  onOutputs,
}: Props) {
  const [action, FileIcon] = diskName
    ? (['Save', Save] as const)
    : (['Download', Download] as const)
  const filename = diskName ?? name + '.' + (bundleExtension ?? 'yaml')
  const target = bundleExtension ? 'Ergogen bundle' : 'configuration'
  return (
    <header>
      <a
        className="studio-home"
        href="#home"
        aria-label="Ergogen Studio Home"
        aria-keyshortcuts="Home"
        title="Go to Home (Home key)"
        onClick={onHome}
      >
        <Keyboard aria-hidden="true" />
        <span>Ergogen Studio</span>
      </a>
      <span className="filename" title={filename}>
        {filename}
      </span>
      <nav>
        {diskName && (
          <span className="file-status" role="status">
            {saving ? 'Saving…' : saved ? 'Saved' : 'Unsaved'}
          </span>
        )}
        <button
          title="Find an action (/)"
          aria-label="Find an action"
          onClick={search}
        >
          <Search />
        </button>
        <button
          title="Keyboard shortcuts (?)"
          aria-label="Keyboard shortcuts"
          onClick={help}
        >
          <CircleHelp />
        </button>
        <button
          type="button"
          title="View generated files and debug output"
          onClick={onOutputs}
        >
          <Files aria-hidden="true" />
          Generated files
        </button>
        <button
          disabled={disabled || saving}
          className="primary"
          title={`${action} ${target} (Mod+S)`}
          onClick={onDownload}
        >
          <FileIcon aria-hidden="true" />
          {action}{bundleExtension && ' bundle'}
        </button>
      </nav>
    </header>
  )
}
