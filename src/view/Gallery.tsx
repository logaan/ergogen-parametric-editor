import { Map, OrderedMap } from 'immutable'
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
import { templateHash, templates } from '../models/templates'
import { acceptedDesignFiles } from '../models/imports'
import githubMark from './github-mark.svg'
import './gallery.css'

const emptyTemplate = 'Empty YAML configuration'
const starters = OrderedMap<string, string>([
  ['Choc V1', '18 × 17 mm spacing'],
  ['Cherry MX', '19.05 × 19.05 mm spacing'],
])
const examples = templates
  .keySeq()
  .filter((name) => name !== emptyTemplate && !starters.has(name))
  .toArray()
const previews = import.meta.glob<string>('../templates/previews/*.png', {
  eager: true,
  import: 'default',
  query: '?url',
})

function source(author: string, file: string) {
  return { author, path: 'ergogen/ergogen-gui/blob/main/src/examples/' + file + '.ts' }
}

const credits = Map<string, Readonly<{ author: string; path: string }>>({
  'A. Dux': { author: 'tapioki', path: 'tapioki/cephalopoda/tree/main/Architeuthis%20dux' },
  Absolem: { author: 'MrZealot', path: 'mrzealot/absolem' },
  Alpha: source('jcmkk3', 'alpha'),
  Atreus: source('MrZealot', 'atreus'),
  'Briefs 56': source('ceoloide', 'briefs56'),
  'Corney Island': { author: 'ceoloide', path: 'ceoloide/corney-island' },
  'Curly-45': source('peterjc', 'curly45'),
  Plank: { author: 'cache.works', path: 'cacheworks/Plank' },
  Reviung41: source('jcmkk3', 'reviung41'),
  'Sweep-like': source('jcmkk3', 'sweeplike'),
  Tiny20: { author: 'enzocoralc', path: 'enzocoralc/Tiny20' },
  'Willy 50': source('ceoloide', 'willy50'),
  Wubbo: { author: 'cache.works', path: 'cacheworks/Wubbo' },
})

type Props = Readonly<{
  onChoose: MouseEventHandler<HTMLAnchorElement>
  onClose: () => void
  onUpload: ChangeEventHandler<HTMLInputElement>
  onOpenFile: () => void
  fileSupportError: string
  adding?: boolean
  hasBoard: boolean
  pending: boolean
  reading?: boolean
  executableName?: string
  onTrustImport?: () => void
  onCancelImport?: () => void
  error: string
  confirmation?: ReactNode
}>

function Preview({ name }: { name: string }) {
  return (
    <span className="gallery-preview">
      <img
        alt=""
        decoding="async"
        src={previews[`../templates/previews/${name}.png`]}
      />
    </span>
  )
}

type CardProps = {
  name: string
  disabled: boolean
  onChoose: Props['onChoose']
}

function TemplateCard({ name, disabled, onChoose, kind, description }: CardProps & {
  kind: 'starter' | 'example'
  description: string
}) {
  return (
    <a
      className="gallery-card"
      href={disabled ? undefined : templateHash(name)}
      role={disabled ? 'link' : undefined}
      aria-disabled={disabled || undefined}
      title={'Open the ' + name + ' ' + kind}
      data-name={name}
      onClick={disabled ? undefined : onChoose}
    >
      <Preview name={name} />
      <span className="gallery-card-details">
        <span>
          <strong>{name}</strong>
          <small>{description}</small>
        </span>
        <ArrowRight className="gallery-arrow" aria-hidden="true" />
      </span>
    </a>
  )
}

function ExampleCard(props: CardProps) {
  const { name } = props
  const { author, path } = credits.get(name)!
  const target = path.includes('/blob/') ? 'Ergogen configuration' : 'keyboard repository'
  const label = 'View ' + name + ' ' + target + ' on GitHub'
  return (
    <article className="gallery-example">
      <TemplateCard {...props} kind="example" description={'by ' + author} />
      <a
        className="gallery-credit"
        href={'https://github.com/' + path}
        title={label + ' in a new tab (Enter)'}
        aria-label={label}
        target="_blank"
        rel="noopener noreferrer"
      >
        <img src={githubMark} alt="" />
        <span>{path.split('/').slice(0, 2).join('/')}</span>
      </a>
    </article>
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
      <a
        className="gallery-start"
        href={pending ? undefined : templateHash(emptyTemplate)}
        role={pending ? 'link' : undefined}
        aria-disabled={pending || undefined}
        title="Start an empty YAML configuration"
        data-name={emptyTemplate}
        onClick={pending ? undefined : onChoose}
      >
        <span className="gallery-action-icon">
          <FilePlus2 aria-hidden="true" />
        </span>
        <span className="gallery-action-copy">
          <strong>Empty YAML Configuration</strong>
          <small>Start a keyboard design from scratch.</small>
        </span>
        <ArrowRight className="gallery-arrow" aria-hidden="true" />
      </a>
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
          <small>Upload YAML, JSON, JavaScript, or an Ergogen bundle.</small>
        </span>
        <ArrowRight className="gallery-arrow" aria-hidden="true" />
        <input
          type="file"
          aria-label="Upload configuration"
          title={uploadTitle}
          accept={acceptedDesignFiles}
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
              'Save to the original YAML or Ergogen JSON file. Other formats open as copies.'}
          </small>
        </span>
        <ArrowRight className="gallery-arrow" aria-hidden="true" />
      </button>
    </div>
  )
}

function TrustImport({
  executableName,
  onTrustImport,
  onCancelImport,
}: Pick<Props, 'executableName' | 'onTrustImport' | 'onCancelImport'>) {
  if (!executableName) return null
  return (
    <section className="discard-strip gallery-trust" aria-labelledby="import-trust-title">
      <div className="discard-message">
        <h2 id="import-trust-title">Run JavaScript from {executableName}?</h2>
        <p>Continue only if you trust its source. Ergogen runs this code in an isolated worker.</p>
      </div>
      <div className="discard-actions">
        <button type="button" title="Cancel and leave the current keyboard open" onClick={onCancelImport}>
          Cancel import
        </button>
        <button type="button" className="discard-confirm" title="Trust this input and run its JavaScript" onClick={onTrustImport}>
          Trust and open
        </button>
      </div>
    </section>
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
  reading,
  executableName,
  onTrustImport,
  onCancelImport,
  error,
  confirmation,
}: Props) {
  const loading = pending || reading
  const disabled = !!(loading || confirmation || executableName)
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
                disabled={pending || !!confirmation}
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
          <TrustImport
            executableName={executableName}
            onTrustImport={onTrustImport}
            onCancelImport={onCancelImport}
          />
          {loading && !confirmation && (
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
        <section className="gallery-examples" aria-labelledby="gallery-starters">
          <h2 id="gallery-starters">Starters</h2>
          <div className="gallery-starters">
            {starters.entrySeq().map(([name, description]) => (
              <TemplateCard key={name} name={name} kind="starter" description={description}
                disabled={disabled} onChoose={onChoose} />
            ))}
          </div>
        </section>
        <section
          className="gallery-examples"
          aria-labelledby="gallery-examples"
        >
          <h2 id="gallery-examples">Keyboard examples</h2>
          <div className="gallery-grid">
            {examples.map((name) => (
              <ExampleCard key={name} name={name} disabled={disabled} onChoose={onChoose} />
            ))}
          </div>
        </section>
      </main>
    </div>
  )
}
