import { Download, FilePlus2, Keyboard, Upload } from 'lucide-react'
import type { ChangeEventHandler } from 'react'

type Props = Readonly<{
  name: string
  disabled: boolean
  onNew: () => void
  onUpload: ChangeEventHandler<HTMLInputElement>
  onDownload: () => void
}>

export function Header({ name, disabled, onNew, onUpload, onDownload }: Props) {
  return (
    <header>
      <strong>
        <Keyboard />
        Ergogen Studio
      </strong>
      <span className="filename">{name}.yaml</span>
      <nav>
        <button onClick={onNew}>
          <FilePlus2 />
          New
        </button>
        <label className="open">
          <Upload />
          Open
          <input type="file" accept=".yaml,.yml,.json" onChange={onUpload} />
        </label>
        <button disabled={disabled} className="primary" onClick={onDownload}>
          <Download />
          Download
        </button>
      </nav>
    </header>
  )
}
