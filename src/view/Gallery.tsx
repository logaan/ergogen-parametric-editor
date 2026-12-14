import { Map } from 'immutable'
import {
  ArrowLeft,
  ArrowRight,
  FilePlus2,
  FolderOpen,
  Keyboard,
  LoaderCircle,
  Upload,
} from 'lucide-react'
import type { ChangeEventHandler, MouseEventHandler, ReactNode } from 'react'
import { templates } from '../models/templates'
import previewData from '../templates/previews.json'
import './gallery.css'

const emptyTemplate = 'Empty YAML configuration'
const examples = templates
  .keySeq()
  .filter((name) => name !== emptyTemplate)
  .toArray()
const previews = Map<string, { viewBox: string; keys: number[][] }>(previewData)

const authors = Map<string, string>({
  'A. Dux': 'tapioki',
  Absolem: 'MrZealot',
  Alpha: 'jcmkk3',
  Atreus: 'MrZealot',
  'Briefs 56': 'ceoloide',
  'Corney Island': 'ceoloide',
  'Curly-45': 'peterjc',
  Plank: 'cache.works',
  Reviung41: 'jcmkk3',
  'Sweep-like': 'jcmkk3',
  Tiny20: 'enzocoralc',
  'Willy 50': 'ceoloide',
  Wubbo: 'cache.works',
})

type Props = Readonly<{
  onChoose: MouseEventHandler<HTMLButtonElement>
  onClose: () => void
  onUpload: ChangeEventHandler<HTMLInputElement>
  onOpenFile: () => void
  fileSupportError: string
  adding?: boolean
  hasBoard: boolean
  pending: boolean
  error: string
  confirmation?: ReactNode
}>

function Preview({ name }: { name: string }) {
  const preview = previews.get(name)
  if (!preview) return null
  return (
    <span className="gallery-preview" aria-hidden="true">
      <svg viewBox={preview.viewBox}>
        {preview.keys.map(([x, y, angle, width, height], index) => (
          <rect
            key={index}
            x={-width / 2}
            y={-height / 2}
            width={width}
            height={height}
            rx={1.6}
            transform={`translate(${x} ${y}) rotate(${angle})`}
          />
        ))}
      </svg>
    </span>
  )
}

function GalleryActions({
  onChoose,
  onUpload,
  onOpenFile,
  fileSupportError,
  pending,
}: Pick<
  Props,
  'onChoose' | 'onUpload' | 'onOpenFile' | 'fileSupportError' | 'pending'
>) {
  const uploadTitle = fileSupportError
    ? 'Upload configuration (Mod+O)'
    : 'Upload configuration'
  const openTitle = fileSupportError || 'Open configuration (Mod+O)'
  return (
    <div className="gallery-actions">
      <button
        type="button"
        className="gallery-start"
        title="Start an empty YAML configuration"
        data-name={emptyTemplate}
        onClick={onChoose}
        disabled={pending}
      >
        <span className="gallery-action-icon">
          <FilePlus2 aria-hidden="true" />
        </span>
        <span className="gallery-action-copy">
          <strong>Empty YAML Configuration</strong>
          <small>Start a keyboard design from scratch.</small>
        </span>
        <ArrowRight className="gallery-arrow" aria-hidden="true" />
      </button>
      <label
        className="open gallery-upload"
        title={uploadTitle}
        data-disabled={pending}
      >
        <span className="gallery-action-icon">
          <Upload aria-hidden="true" />
        </span>
        <span className="gallery-action-copy">
          <strong>Upload configuration</strong>
          <small>Edit a copy and download your changes.</small>
        </span>
        <ArrowRight className="gallery-arrow" aria-hidden="true" />
        <input
          type="file"
          aria-label="Upload configuration"
          title={uploadTitle}
          accept=".yaml,.yml,.json"
          onChange={onUpload}
          disabled={pending}
        />
      </label>
      <button
        type="button"
        className="gallery-disk"
        aria-label="Open configuration"
        aria-describedby="gallery-disk-description"
        title={openTitle}
        onClick={onOpenFile}
        disabled={pending || !!fileSupportError}
        data-unavailable={!!fileSupportError}
      >
        <span className="gallery-action-icon">
          <FolderOpen aria-hidden="true" />
        </span>
        <span className="gallery-action-copy">
          <strong>Open configuration</strong>
          <small id="gallery-disk-description">
            {fileSupportError ||
              'Save to the original file. Saving rewrites formatting and removes comments.'}
          </small>
        </span>
        <ArrowRight className="gallery-arrow" aria-hidden="true" />
      </button>
    </div>
  )
}

export function Gallery({
  onChoose,
  onClose,
  onUpload,
  onOpenFile,
  fileSupportError,
  hasBoard,
  adding,
  pending,
  error,
  confirmation,
}: Props) {
  const disabled = pending || !!confirmation
  return (
    <div className="gallery">
      {confirmation ?? (
        <header className="gallery-header">
          <div className="gallery-header-inner">
            <strong className="gallery-brand">
              <Keyboard aria-hidden="true" />
              Ergogen Studio
            </strong>
            {hasBoard && (
              <button
                type="button"
                className="gallery-return"
                title="Return to editor (Esc)"
                onClick={onClose}
                disabled={disabled}
              >
                <ArrowLeft aria-hidden="true" /> Return to editor
              </button>
            )}
          </div>
        </header>
      )}
      <main className="gallery-content" aria-labelledby="gallery-title">
        <section className="gallery-intro">
          <h1 id="gallery-title">Home</h1>
          <p>
            {adding
              ? 'Add another keyboard below the open boards.'
              : 'Start a keyboard design, use an existing configuration, or choose an example.'}
          </p>
          <GalleryActions
            onChoose={onChoose}
            onUpload={onUpload}
            onOpenFile={onOpenFile}
            fileSupportError={fileSupportError}
            pending={disabled}
          />
          {pending && (
            <p className="gallery-status" role="status">
              <LoaderCircle aria-hidden="true" /> Loading board…
            </p>
          )}
          {error && (
            <p className="gallery-status gallery-error" role="alert">
              {error}
            </p>
          )}
        </section>
        <section
          className="gallery-examples"
          aria-labelledby="gallery-examples"
        >
          <h2 id="gallery-examples">Keyboard examples</h2>
          <div className="gallery-grid">
            {examples.map((name) => (
              <button
                type="button"
                className="gallery-card"
                title={`Open the ${name} example`}
                key={name}
                data-name={name}
                onClick={onChoose}
                disabled={disabled}
              >
                <Preview name={name} />
                <span className="gallery-card-details">
                  <span>
                    <strong>{name}</strong>
                    <small>by {authors.get(name)}</small>
                  </span>
                  <ArrowRight className="gallery-arrow" aria-hidden="true" />
                </span>
              </button>
            ))}
          </div>
        </section>
      </main>
    </div>
  )
}
