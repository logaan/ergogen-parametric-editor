import { CircleHelp, Download, Keyboard, Search } from 'lucide-react'
import type { MouseEventHandler } from 'react'

type Props = Readonly<{
  help: () => void
  search: () => void
  name: string
  disabled: boolean
  onHome: MouseEventHandler<HTMLAnchorElement>
  onDownload: () => void
}>

export function Header({
  help,
  search,
  name,
  disabled,
  onHome,
  onDownload,
}: Props) {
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
      <span className="filename">{name}.yaml</span>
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
          disabled={disabled}
          className="primary"
          title="Download configuration (Mod+S)"
          onClick={onDownload}
        >
          <Download />
          Download
        </button>
      </nav>
    </header>
  )
}
