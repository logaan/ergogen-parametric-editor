import { Map } from 'immutable'
import { ArrowUpRight, Plus, X } from 'lucide-react'
import type { MouseEventHandler } from 'react'
import { templates } from '../models/templates'
import previewData from '../templates/previews.json'
import './gallery.css'

const previews = Map<string, { viewBox: string, keys: number[][] }>(previewData)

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
}>

function Preview({ name }: { name: string }) {
  const preview = previews.get(name)
  return <span className="gallery-preview" aria-hidden="true">
    {preview
      ? <svg viewBox={preview.viewBox}>
        {preview.keys.map(([x, y, angle, width, height], index) =>
          <rect key={index} x={-width / 2} y={-height / 2}
            width={width} height={height} rx={1.6}
            transform={`translate(${x} ${y}) rotate(${angle})`} />)}
      </svg>
      : <Plus className="gallery-plus" />}
  </span>
}

export function Gallery({ onChoose, onClose }: Props) {
  return <div className="gallery-overlay">
    <section className="gallery" role="dialog" aria-modal="true" aria-labelledby="gallery-title">
      <div className="gallery-heading">
        <div>
          <h2 id="gallery-title">New Board</h2>
          <p>Choose a keyboard template or start with an empty configuration.</p>
        </div>
        <button type="button" className="gallery-close" aria-label="Close template gallery" onClick={onClose} autoFocus>
          <X aria-hidden="true" />
        </button>
      </div>
      <div className="gallery-grid">
        {templates.keySeq().map(name =>
          <button type="button" className="gallery-card" key={name} data-name={name} onClick={onChoose}>
            <Preview name={name} />
            <span className="gallery-card-details">
              <span>
                <strong>{name}</strong>
                {authors.has(name) && <small>by {authors.get(name)}</small>}
              </span>
              <ArrowUpRight className="gallery-arrow" aria-hidden="true" />
            </span>
          </button>).toArray()}
      </div>
    </section>
  </div>
}
