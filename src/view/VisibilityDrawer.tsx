import { Blend, Eye, EyeOff, Square } from 'lucide-react'
import type { MouseEventHandler } from 'react'
import { keepLayerButtonActivation } from '../controllers/layerTree'
import type { Visibility } from '../models/visibility'
import './visibilityDrawer.css'

const options = {
  visible: { icon: Eye, label: 'Visible' },
  transparent: { icon: Blend, label: '50% opacity' },
  outline: { icon: Square, label: 'Outline only' },
  hidden: { icon: EyeOff, label: 'Hidden' },
}

export function visibilityIcon(state: Visibility) {
  const Icon = options[state].icon
  return <Icon aria-hidden="true" />
}

type Props = Readonly<{
  state: Visibility
  onChoose: MouseEventHandler<HTMLButtonElement>
  path?: string
}>

export function VisibilityDrawer({ state, onChoose, path }: Props) {
  return (
    <div
      className="visibility-drawer"
      id={path ? undefined : 'canvas-visibility-drawer'}
      role="group"
      aria-label="Visibility options"
    >
      {(Object.keys(options) as Visibility[]).map((mode) => (
        <button
          key={mode}
          type="button"
          data-path={path}
          data-visibility={mode}
          title={options[mode].label + ' (Enter or Space)'}
          aria-label={options[mode].label}
          aria-pressed={mode === state}
          autoFocus={!path && mode === state}
          onClick={onChoose}
          onKeyDown={keepLayerButtonActivation}
        >
          {visibilityIcon(mode)}
        </button>
      ))}
    </div>
  )
}
