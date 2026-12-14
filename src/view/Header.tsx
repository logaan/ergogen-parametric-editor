import { CircleHelp, Download, Keyboard, Save, Search } from 'lucide-react'
import type { MouseEventHandler } from 'react'

type Props = Readonly<{
  help: () => void
  search: () => void
  name: string
  diskName?: string
  saving: boolean
  saved: boolean
  disabled: boolean
  onHome: MouseEventHandler<HTMLAnchorElement>
  onDownload: () => void
}>

export function Header({
  help,
  search,
  name,
  diskName,
  saving,
  saved,
  disabled,
  onHome,
  onDownload,
}: Props) {
  const [action, FileIcon] = diskName
    ? (['Save', Save] as const)
    : (['Download', Download] as const)
  const filename = diskName ?? name + '.yaml'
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
          disabled={disabled || saving}
          className="primary"
          title={`${action} configuration (Mod+S)`}
          onClick={onDownload}
        >
          <FileIcon aria-hidden="true" />
          {action}
        </button>
        {diskName && (
          <span role="status">{saving ? 'Saving…' : saved && 'Saved'}</span>
        )}
      </nav>
    </header>
  )
}
