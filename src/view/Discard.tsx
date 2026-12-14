import { TriangleAlert } from 'lucide-react'
import { focusDiscard } from '../controllers/editor'
import './discard.css'

type Props = Readonly<{
  closing?: string
  onDiscard: () => void
  onCancel: () => void
}>

export function Discard({ onDiscard, onCancel, closing }: Props) {
  return (
    <section className="discard-strip" aria-labelledby="discard-title">
      <div className="discard-copy">
        <span className="discard-icon" aria-hidden="true">
          <TriangleAlert />
        </span>
        <div className="discard-message">
          <h2 id="discard-title">
            {closing ? 'Close ' + closing + '?' : 'Discard changes?'}
          </h2>
          <p id="discard-description">
            {closing
              ? 'Unsaved changes to this configuration will be lost.'
              : 'Your unapplied edits will be lost.'}
          </p>
        </div>
      </div>
      <div className="discard-actions">
        <button
          type="button"
          ref={focusDiscard}
          title="Keep editing"
          aria-describedby="discard-title discard-description"
          onClick={onCancel}
        >
          Keep editing
        </button>
        <button
          type="button"
          className="discard-confirm"
          title={closing ? 'Close keyboard' : 'Discard unapplied changes'}
          onClick={onDiscard}
        >
          {closing ? 'Close keyboard' : 'Discard changes'}
        </button>
      </div>
    </section>
  )
}
