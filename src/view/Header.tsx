import {
  Download,
  FilePlus2,
  Keyboard,
  Upload,
  Search,
  CircleHelp,
} from 'lucide-react'
import type { ChangeEventHandler } from 'react'

type Props = Readonly<{
  help: () => void
  search: () => void
  name: string
  disabled: boolean
  onNew: () => void
  onUpload: ChangeEventHandler<HTMLInputElement>
  onDownload: () => void
}>

export function Header({
  help,
  search,
  name,
  disabled,
  onNew,
  onUpload,
  onDownload,
}: Props) {
  return (
    <header>
      <strong>
        <Keyboard />
        Ergogen Studio
      </strong>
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
        <button onClick={onNew} title="New board (N)">
          <FilePlus2 />
          New
        </button>
        <label className="open" title="Open configuration (Mod+O)">
          <Upload />
          Open
          <input
            type="file"
            title="Open configuration (Mod+O)"
            accept=".yaml,.yml,.json"
            onChange={onUpload}
          />
        </label>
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
